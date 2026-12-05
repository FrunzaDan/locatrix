using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// One year of local budget execution, matched to today's geography: every UAT's budget, each county's UAT budgets as the
/// Ministry totals them (sections B+C+D; Bucharest's whole sheet), each county council's budget (section A) and the
/// national value of the county councils (their sum, computed by Locatrix; null when a council is missing). Values follow
/// the year's layout.
/// </summary>
public sealed record LocalBudgetEdition(
    string Year,
    SourceInfo Source,
    string ResourceName,
    string Url,
    DateTimeOffset RetrievedAt,
    BudgetLayout Layout,
    double Scale,
    IReadOnlyDictionary<string, IReadOnlyList<double>> Uats,
    IReadOnlyDictionary<string, IReadOnlyList<double>> Counties,
    IReadOnlyDictionary<string, IReadOnlyList<double>> Councils,
    IReadOnlyList<double>? NationalCouncils,
    IReadOnlyList<BuildIssue> CommonIssues,
    IReadOnlyList<BuildIssue> UatIssues,
    IReadOnlyList<BuildIssue> CouncilIssues);

/// <summary>Every year read, with the issues found reading the packages, and the packages' metadata.</summary>
public sealed record LocalBudgetSnapshot(
    IReadOnlyList<LocalBudgetEdition> Editions,
    IReadOnlyList<BuildIssue> Issues,
    IReadOnlyDictionary<string, string?> PackagesModified);

/// <summary>The issues of one year, by the datasets they concern.</summary>
public sealed class LocalBudgetIssues
{
    public IssueLog Common { get; } = new();

    public IssueLog Uat { get; } = new();

    public IssueLog Council { get; } = new();
}

/// <summary>
/// Reads MDLPA's local budget workbooks once per build for the ten local-budget datasets: the current package
/// (<see cref="CurrentPackage"/>, CC BY 4.0, 2024) and the archive package (<see cref="ArchivePackage"/>, OGL-ROU-1.0,
/// 1999–2014), each package's licence read from CKAN on every build.
/// </summary>
public sealed partial class LocalBudgetSource : IDisposable
{
    public const string CurrentPackage = "politici-fiscale-si-bugetare-locale";
    public const string ArchivePackage = "situatia-venituri-si-cheltuieli-uat-uri-1999-2014";
    public const string RawSource = "data-gov-ro";

    private readonly SemaphoreSlim gate = new(1, 1);
    private (string Key, LocalBudgetSnapshot Snapshot)? cached;

    public static string PackageUrl(string package) => "https://data.gov.ro/dataset/" + package;

    /// <summary>The catalog source a package's CKAN licence stands for, or null for a licence not checked yet.</summary>
    public static SourceInfo? SourceForLicence(string? ckanLicenceId) => ckanLicenceId switch
    {
        SourceRegistry.CkanCcBy40 => SourceRegistry.MdlpaLocalBudgets,
        SourceRegistry.CkanOglRou10 => SourceRegistry.MdlpaLocalBudgetsOgl,
        _ => null,
    };

    /// <summary>
    /// The year of a budget resource: "Situația veniturilor și cheltuielilor - 2024.xlsx" (current package) or
    /// "Venituri si cheltuieli - anul 2014" (archive); other resources (population files) → null.
    /// </summary>
    public static string? YearOf(string? resourceName)
    {
        var key = NameNormalizer.Key(resourceName);
        var m = ResourceName().Match(key);
        return m.Success ? m.Groups[1].Value + m.Groups[2].Value : null;
    }

    public async Task<LocalBudgetSnapshot> LoadAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, RawSource, "https://data.gov.ro");
        var issues = new IssueLog();
        var modified = new Dictionary<string, string?>(StringComparer.Ordinal);
        var resources = new List<(string Year, SourceInfo Source, CkanResource Resource)>();
        foreach (var name in new[] { CurrentPackage, ArchivePackage })
        {
            var package = await ckan.PackageShowAsync(name, ct);
            modified[name] = package.MetadataModified;
            if (SourceForLicence(package.LicenseId) is not { } source)
            {
                issues.Warning("source.licence_unsupported",
                    $"Package '{name}' is under licence '{package.LicenseId ?? "none"}', not CC BY 4.0 or OGL-ROU-1.0; its years are left out until the terms are checked.", PackageUrl(name));
                continue;
            }

            foreach (var resource in package.Resources)
            {
                if (YearOf(resource.Name) is not { } year)
                {
                    continue;
                }

                if (resources.Any(r => r.Year == year))
                {
                    issues.Info("source.duplicate_edition", $"{year} is in more than one package; the one in '{CurrentPackage}' is used, '{resource.Name}' in '{name}' is not.", resource.Url);
                    continue;
                }

                resources.Add((year, source, resource));
            }
        }

        if (resources.Count == 0)
        {
            throw new InvalidDataException("Local budgets: no budget workbook in either package.");
        }

        var files = new List<(string Year, SourceInfo Source, CkanResource Resource, Abstractions.RawFile File)>();
        foreach (var (year, source, resource) in resources.OrderBy(r => r.Year, StringComparer.Ordinal))
        {
            files.Add((year, source, resource, await context.Raw.GetAsync(RawSource, resource.Url, ct)));
        }

        var key = $"{context.Geography.Edition}|{string.Join(",", files.Select(f => f.File.Sha256))}|{string.Join(",", modified.Values)}";
        await gate.WaitAsync(ct);
        try
        {
            if (cached is { } hit && hit.Key == key)
            {
                return hit.Snapshot;
            }

            var newest = files.Max(f => f.Year)!;
            var editions = new List<LocalBudgetEdition>();
            foreach (var (year, source, resource, file) in files)
            {
                try
                {
                    var sheets = XlsReader.ReadSheets(file.ReadAllBytes());
                    var workbook = LocalBudgetReader.ReadWorkbook(sheets, year);
                    var log = new LocalBudgetIssues();
                    log.Common.Info("source.edition",
                        $"{year}: \"{resource.Name}\" ({source.Id}), {workbook.Counties.Count} county sheets and {workbook.Summaries.Count} summary sheets, table layout {workbook.Layout.Name} ({workbook.Layout.Columns.Count} columns){(workbook.Scale == 1 ? "" : ", amounts in millions of old lei converted to lei")}.",
                        resource.Url);
                    var matched = Match(workbook, context.Geography, log, year == newest);
                    editions.Add(matched with
                    {
                        Source = source,
                        ResourceName = resource.Name ?? year,
                        Url = resource.Url,
                        RetrievedAt = file.RetrievedAt,
                        CommonIssues = log.Common.Issues,
                        UatIssues = log.Uat.Issues,
                        CouncilIssues = log.Council.Issues,
                    });
                }
                catch (InvalidDataException e)
                {
                    issues.Warning(IssueCodes.SourceSchemaChanged, $"{year} (\"{resource.Name}\") is left out: {e.Message}", resource.Url);
                }
            }

            var snapshot = new LocalBudgetSnapshot(editions, issues.Issues, modified);
            cached = (key, snapshot);
            return snapshot;
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>
    /// Matches a workbook's county sheets and rows to today's counties and UATs, checks the Ministry's subtotals, summary
    /// sheets and every row's arithmetic, and returns the values by place. Every problem is reported; a row that cannot be
    /// matched stays out of the UAT values (it is still in the county's subtotals, which give the county value).
    /// </summary>
    /// <param name="newest">The latest year: UATs with no row are a warning there, and the kind of each UAT is checked.</param>
    public static LocalBudgetEdition Match(LocalBudgetWorkbook workbook, GeographyReference geography, LocalBudgetIssues issues, bool newest)
    {
        var year = workbook.Year;
        var layout = workbook.Layout;
        var n = layout.Columns.Count;
        var tolerance = workbook.Scale == 1 ? 0.5 : 0.05 * workbook.Scale;
        var checks = new LocalBudgetChecks(layout, tolerance, workbook.Scale == 1 ? 2 : 0.5 * workbook.Scale);
        foreach (var remark in workbook.Remarks)
        {
            issues.Common.Info("source.sheet_form", $"{year}: {remark}.");
        }

        var uats = new Dictionary<string, IReadOnlyList<double>>(StringComparer.Ordinal);
        var counties = new Dictionary<string, IReadOnlyList<double>>(StringComparer.Ordinal);
        var councils = new Dictionary<string, IReadOnlyList<double>>(StringComparer.Ordinal);
        var bySheet = new Dictionary<string, (LocalBudgetSheet Sheet, GeoEntity County)>(StringComparer.Ordinal);
        var country = workbook.Summaries.FirstOrDefault(s => s.Section == 'T');
        var byName = 0;
        foreach (var sheet in workbook.Counties)
        {
            if (CountyOf(sheet, country, geography, issues.Common, year) is not { } county)
            {
                continue;
            }

            if (bySheet.Values.Any(v => v.County.Id == county.Id))
            {
                issues.Common.Warning(IssueCodes.DuplicateObservation, $"{year}: sheet {sheet.SheetName} is a second sheet for {county.Name}; left out.", county.Id);
                continue;
            }

            bySheet[sheet.Number] = (sheet, county);
            var where = $"{year} {county.Name}";
            foreach (var remark in sheet.Remarks)
            {
                issues.Common.Info("source.sheet_form", $"{where} (sheet {sheet.SheetName}): {remark}.", county.Id);
            }

            foreach (var problem in sheet.Problems ?? [])
            {
                issues.Common.Warning(IssueCodes.ValueInvalid, $"{where} (sheet {sheet.SheetName}): {problem}.", county.Id);
            }

            checks.CheckSheet(sheet, where, issues);
            foreach (var row in sheet.EmptyRows)
            {
                issues.Uat.Info("source.empty_row",
                    $"{where}, sheet {sheet.SheetName} row {row.Line}: '{row.Name}'{(row.Siruta.Length > 0 ? $" (SIRUTA {row.Siruta})" : "")} is listed in section {row.Section} with no amount; left out (an unused line of the form).",
                    county.Id);
            }

            foreach (var row in sheet.UnnamedRows)
            {
                var amounts = Enumerable.Range(0, n).Where(c => row.Values[c] != 0).Select(c => $"{layout.Columns[c].Id} {Format(row.Values[c])}").Take(6);
                issues.Uat.Info("source.unnamed_row",
                    $"{where}, sheet {sheet.SheetName} row {row.Line} (section {row.Section}) has no name but holds {string.Join(", ", amounts)}; left out (the section subtotal is checked without it).",
                    county.Id);
            }

            var countyUats = geography.AtLevel(GeoLevels.Lau).Where(e => e.ParentId == county.Id).ToList();
            var total = sheet.Subtotals['T'];
            if (countyUats.Count == 1)
            {
                // Bucharest: one UAT whose budget is the general city budget plus the six sectors', as the sheet's total.
                var uat = countyUats[0];
                uats[uat.Id] = total;
                counties[county.Id] = total;
                var a = Section(sheet, 'A', n);
                issues.Uat.Info("geo.single_uat_county",
                    $"{where} is one UAT ({uat.Id}); its value is the sheet's total ({string.Join(", ", sheet.Rows.Select(r => r.Name.Trim()))}{(a.Any(v => v != 0) ? "; section A, the general budget of the municipality, included" : "")}).",
                    uat.Id);
                if (a.Any(v => v != 0))
                {
                    issues.Council.Info("geo.no_county_council",
                        $"{where}: section A ({Format(a[0])} lei revenue) is the general budget of the Municipality of Bucharest, which has no county council; it is counted in the Bucharest UAT, not as a county council.", county.Id);
                }

                continue;
            }

            counties[county.Id] = Sum(n, Section(sheet, 'B', n), Section(sheet, 'C', n), Section(sheet, 'D', n));
            if (sheet.Subtotals.TryGetValue('A', out var council))
            {
                councils[county.Id] = council;
            }
            else
            {
                issues.Council.Warning(IssueCodes.GeoUnmatched, $"{where} (sheet {sheet.SheetName}): no county council row (section A) was found; no county council value that year.", county.Id);
            }

            var found = new Dictionary<string, LocalBudgetRow>(StringComparer.Ordinal);
            var namesDiffer = new List<string>();
            var loose = new List<string>();
            foreach (var row in sheet.Rows.Where(r => r.Section != 'A'))
            {
                if (MatchRow(geography, county, row, namesDiffer, loose, issues.Uat, where, layout) is not { } uat)
                {
                    continue;
                }

                if (row.Siruta.Length == 0)
                {
                    byName++;
                }

                if (!found.TryAdd(uat.Id, row))
                {
                    issues.Uat.Warning(IssueCodes.DuplicateObservation,
                        $"{where}, row {row.Line}: '{row.Name}' is a second row for {uat.Id} ({uat.Name}); left out (it stays in the county subtotal).", county.Id);
                    continue;
                }

                uats[uat.Id] = row.Values;
                if (newest && uat.Kind is { } kind && SectionKinds.TryGetValue(row.Section, out var expected) && kind != expected)
                {
                    issues.Uat.Info("source.section_kind",
                        $"{where}, row {row.Line}: '{row.Name}' is listed in section {row.Section} ({expected}) but {uat.Name} is a {kind} in SIRUTA.", county.Id);
                }
            }

            if (loose.Count > 0)
            {
                issues.Uat.Info(IssueCodes.GeoFuzzyMatch,
                    $"{where}: {loose.Count} rows matched to a UAT by an older spelling (î for â) or an abbreviated or longer name, the only UAT of the county the name fits: {string.Join("; ", loose)}",
                    county.Id);
            }

            if (namesDiffer.Count > 0)
            {
                issues.Uat.Info(IssueCodes.GeoFuzzyMatch,
                    $"{where}: {namesDiffer.Count} rows matched by SIRUTA code whose name is spelt differently or with a prefix: {string.Join("; ", namesDiffer.Take(15))}{(namesDiffer.Count > 15 ? "; …" : "")}",
                    county.Id);
            }
        }

        if (byName > 0)
        {
            issues.Uat.Info(IssueCodes.GeoFuzzyMatch, $"{year}: {byName} rows give no SIRUTA code and were matched to today's UATs by name within their county.");
        }

        CheckCodeRows(workbook, issues.Common);
        checks.CheckSummaries(workbook, bySheet, geography, issues);

        var unlisted = geography.AtLevel(GeoLevels.Lau).Where(e => !uats.ContainsKey(e.Id) && bySheet.Values.Any(s => s.County.Id == e.ParentId))
            .Select(e => $"{e.Name} ({e.Id})").ToList();
        if (unlisted.Count > 0)
        {
            var message = $"{year}: {unlisted.Count} of today's UATs have no budget row and no value{(newest ? "" : " (most were founded later; their territory was then part of another UAT, whose row covers it)")}: {string.Join(", ", unlisted.Take(25))}{(unlisted.Count > 25 ? ", …" : "")}";
            if (newest)
            {
                issues.Uat.Warning(IssueCodes.GeoUnmatched, message);
            }
            else
            {
                issues.Uat.Info(IssueCodes.GeoUnmatched, message);
            }
        }

        var national = NationalCouncils(workbook, bySheet, councils, geography, tolerance, issues.Council);
        return new LocalBudgetEdition(year, SourceRegistry.MdlpaLocalBudgets, year, "", DateTimeOffset.MinValue, layout, workbook.Scale,
            uats, counties, councils, national, [], [], []);
    }

    /// <summary>
    /// The national value of the county councils: the sum of every county council's own budget (row A), computed by
    /// Locatrix, line by line, only where every county that has a county council (all but Bucharest) has a value for the
    /// line; otherwise that line has no national value (reported). The Ministry's "total CJ" row is checked against the sum
    /// and the difference reported: in 2000–2007 and 2009 it also holds Bucharest's general budget, which is not a county
    /// council, and in 2008 it differs from the county sheets.
    /// </summary>
    public static List<double>? NationalCouncils(
        LocalBudgetWorkbook workbook, IReadOnlyDictionary<string, (LocalBudgetSheet Sheet, GeoEntity County)> bySheet,
        IReadOnlyDictionary<string, IReadOnlyList<double>> councils, GeographyReference geography, double tolerance, IssueLog issues)
    {
        var year = workbook.Year;
        var layout = workbook.Layout;
        var n = layout.Columns.Count;
        var withCouncil = geography.AtLevel(GeoLevels.Nuts3)
            .Where(c => geography.AtLevel(GeoLevels.Lau).Count(u => u.ParentId == c.Id) > 1)
            .ToList();
        var missing = withCouncil.Where(c => !councils.ContainsKey(c.Id)).Select(c => c.Name).ToList();
        if (missing.Count > 0)
        {
            issues.Info("value.national_incomplete",
                $"{year}: {missing.Count} of the {withCouncil.Count} county councils have no value ({string.Join(", ", missing.Take(10))}{(missing.Count > 10 ? ", …" : "")}); no national value is published for the county councils that year.");
            return null;
        }

        var sum = new List<double>(n);
        var gaps = new List<string>();
        for (var c = 0; c < n; c++)
        {
            var without = withCouncil.Where(k => double.IsNaN(councils[k.Id][c])).Select(k => k.Name).ToList();
            sum.Add(without.Count == 0 ? withCouncil.Sum(k => councils[k.Id][c]) : double.NaN);
            if (without.Count > 0 && layout.Columns[c].Group != BudgetGroup.NotBudget)
            {
                gaps.Add($"{layout.Columns[c].Id} ({string.Join(", ", without)})");
            }
        }

        if (gaps.Count > 0)
        {
            issues.Info("value.national_incomplete",
                $"{year}: no national county-council value for {gaps.Count} lines, because a county council has no amount there: {string.Join("; ", gaps)}.");
        }

        var summary = workbook.Summaries.FirstOrDefault(s => s.Section == 'A');
        if (summary?.Total is not { } total)
        {
            issues.Info("source.no_national_total", $"{year}: no \"total CJ\" row to check the sum of the {withCouncil.Count} county councils against.");
            return sum;
        }

        var differing = Enumerable.Range(0, n).Where(c => !double.IsNaN(sum[c]) && Math.Abs(total[c] - sum[c]) > tolerance).ToList();
        if (differing.Count == 0)
        {
            issues.Info("source.national_total_checked",
                $"{year}: the national county-council value is the sum of the {withCouncil.Count} county councils (computed by Locatrix); it equals the Ministry's \"total CJ\" row.");
            return sum;
        }

        var bucharest = bySheet.Values.FirstOrDefault(v => !withCouncil.Contains(v.County));
        var a = bucharest.Sheet is null ? null : Section(bucharest.Sheet, 'A', n);
        var isBucharest = a is not null && differing.All(c => Math.Abs(total[c] - sum[c] - a[c]) <= tolerance);
        issues.Info("source.national_total_differs",
            $"{year}: the Ministry's \"total CJ\" row ({Format(total[0])} lei revenue) is not the sum of the {withCouncil.Count} county councils ({Format(sum[0])} lei; {differing.Count} columns differ){(isBucharest ? "; the difference is section A of the Bucharest sheet, the general budget of the Municipality of Bucharest, which is not a county council" : "")}. The national value published is the sum of the county councils, computed by Locatrix.");
        return sum;
    }

    /// <summary>The county of a sheet: the county the national summary lists under the sheet's number, checked against the sheet's title.</summary>
    private static GeoEntity? CountyOf(LocalBudgetSheet sheet, LocalBudgetSummary? country, GeographyReference geography, IssueLog issues, string year)
    {
        var row = country?.Rows.FirstOrDefault(r => r.Number == sheet.Number);
        var title = NameNormalizer.Key(sheet.Title + " " + sheet.SheetName);
        GeoEntity? county = null;
        if (row is not null)
        {
            county = geography.Matcher.MatchName(GeoLevels.Nuts3, row.Name).Entity;
        }

        if (county is null)
        {
            var candidates = geography.AtLevel(GeoLevels.Nuts3).Where(c => title.Contains(NameNormalizer.Key(c.Name).Split(' ')[0], StringComparison.Ordinal)).ToList();
            if (candidates.Count == 1)
            {
                county = candidates[0];
                issues.Info("source.county_by_title", $"{year}: sheet {sheet.SheetName} is {county.Name} by its title (the national summary has no row {sheet.Number}).", county.Id);
            }
            else
            {
                issues.Warning(IssueCodes.GeoUnmatched, $"{year}: sheet {sheet.SheetName} ('{sheet.Title}') matches no county; its {sheet.Rows.Count} rows are left out.");
                return null;
            }
        }

        // Many titles leave the county blank ("JUDETUL ....."); only a title naming another county is a problem.
        var words = title.Split(' ').ToHashSet(StringComparer.Ordinal);
        string FirstWord(GeoEntity c) => NameNormalizer.Key(c.Name).Split(' ')[0];
        if (!words.Contains(FirstWord(county)) && geography.AtLevel(GeoLevels.Nuts3).FirstOrDefault(c => words.Contains(FirstWord(c))) is { } other)
        {
            issues.Warning(IssueCodes.GeoAmbiguous,
                $"{year}: sheet {sheet.SheetName} is row {sheet.Number} ({county.Name}) of the national summary, but its title names {other.Name}: '{sheet.Title}'.", county.Id);
        }

        return county;
    }

    /// <summary>
    /// The UAT of a row: by its SIRUTA code (a UAT or, for Bucharest's sectors, a locality of one) within the sheet's
    /// county; otherwise by name within the county (<see cref="UatNameMatcher.Match"/>), then by a cited rename
    /// (<see cref="LocalBudgetRenames"/>), then by a unique loose match (<see cref="LooseMatch"/>). A row that matches no
    /// UAT of today (one that no longer exists, or a name that changed with no cited act) is reported with its revenue.
    /// </summary>
    public static GeoEntity? MatchRow(GeographyReference geography, GeoEntity county, LocalBudgetRow row, List<string> namesDiffer, List<string> loose, IssueLog issues, string where, BudgetLayout layout)
    {
        var name = LocalBudgetBuilder.CleanName(row.Name);
        if (row.Siruta.Length > 0)
        {
            if (geography.MunicipalityOf(row.Siruta) is { } byCode && byCode.ParentId == county.Id)
            {
                var byName = geography.Matcher.MatchName(GeoLevels.Lau, name, county.Id);
                if (byName.Entity is { } other && other.Id != byCode.Id)
                {
                    // Codes shifted by a row (Ilfov 2012) or copied from another row (Covasna 2009–2012): the name, which
                    // names one UAT of the county exactly, is used.
                    issues.Warning(IssueCodes.GeoAmbiguous,
                        $"{where}, row {row.Line}: SIRUTA {row.Siruta} is {byCode.Name} but the name '{row.Name}' is {other.Name}; the name is used.", county.Id);
                    return other;
                }
                else if (byName.Entity is null && (byCode.Codes.Siruta == row.Siruta.Trim() || !NameNormalizer.Key(row.Name).StartsWith("SECTOR", StringComparison.Ordinal)))
                {
                    namesDiffer.Add($"'{row.Name.Trim()}' = {byCode.Name} ({row.Siruta})");
                }

                return byCode;
            }

            issues.Info(IssueCodes.GeoFuzzyMatch,
                $"{where}, row {row.Line}: SIRUTA code '{row.Siruta}' ('{row.Name}') is not a UAT or locality of {county.Name} in SIRUTA; matching by name.", county.Id);
        }

        var scratch = new IssueLog();
        var match = UatNameMatcher.Match(geography, county, name, scratch);
        foreach (var info in scratch.Issues.Where(i => i.Severity == IssueSeverity.Info))
        {
            issues.Info(info.Code, $"{where}: {info.Message}", info.Context);
        }

        if (match.Entity is null && match.Kind != MatchKind.Ambiguous && LocalBudgetRenames.Find(geography, county, name) is { } renamed)
        {
            issues.Info("geo.renamed",
                $"{where}, row {row.Line}: '{row.Name.Trim()}' is {renamed.Uat.Id} ({renamed.Uat.Name}), renamed by {renamed.Rename.Act}{(renamed.Rename.Remark is null ? "" : $"; {renamed.Rename.Remark}")} ({renamed.Rename.Url}).",
                county.Id);
            return renamed.Uat;
        }

        if (match.Entity is null && match.Kind != MatchKind.Ambiguous && LooseMatch(geography, county, name) is { } similar)
        {
            loose.Add($"'{row.Name.Trim()}' = {similar.Name} ({similar.Id})");
            return similar;
        }

        if (match.Entity is null)
        {
            var revenue = layout.IndexOf(LocalBudgetLayouts.Revenue.Id);
            issues.Warning(match.Kind == MatchKind.Ambiguous ? IssueCodes.GeoAmbiguous : IssueCodes.GeoUnmatched,
                $"{where}, row {row.Line}: '{row.Name.Trim()}' (section {row.Section}, revenue {Format(row.Values[revenue])} lei) matches {(match.Kind == MatchKind.Ambiguous ? "more than one" : "no")} UAT of today's {county.Name}; it is left out of the UAT values and stays in the county and national totals.",
                county.Id);
        }

        return match.Entity;
    }

    /// <summary>
    /// The one UAT of the county an older spelling or abbreviation can only mean, or null: the spelling before the 1993
    /// rule that writes "â" for "î" inside words ("BIRSA" = Bârsa, "SINTANA" = Sântana), and names whose words are each the
    /// start of the other's words ("OC. MURES" = Ocna Mureș, "GALDA" = Galda de Jos, "PIANU DE SUS" = Pianu), "ie" after a
    /// vowel for today's "e", and the abbreviations "TG", "RM", "VF", "DR TR". A name that
    /// fits more than one UAT matches none. Every such match is reported.
    /// </summary>
    public static GeoEntity? LooseMatch(GeographyReference geography, GeoEntity county, string name)
    {
        var expanded = Expand(NameNormalizer.KeyWithoutPrefix(name));
        var variants = Spellings(expanded).Concat(Spellings(VowelIe().Replace(expanded, "E"))).Distinct(StringComparer.Ordinal).ToList();
        var uats = geography.AtLevel(GeoLevels.Lau).Where(e => e.ParentId == county.Id).ToList();
        var exact = uats.Where(u => variants.Contains(NameNormalizer.KeyWithoutPrefix(u.Name))).ToList();
        if (exact.Count == 1)
        {
            return exact[0];
        }

        var prefix = uats.Where(u => variants.Any(v => WordsAlign(v, NameNormalizer.KeyWithoutPrefix(u.Name)))).ToList();
        return exact.Count == 0 && prefix.Count == 1 ? prefix[0] : null;
    }

    /// <summary>The usual abbreviations written out: "TG" Târgu, "RM" Râmnicu, "DR TR" Drobeta-Turnu, "VF" Vârfu.</summary>
    private static string Expand(string key)
    {
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (words.Count > 2 && words[0] == "DR" && words[1] == "TR")
        {
            words.RemoveAt(1);
            words[0] = "DROBETA TURNU";
        }

        return string.Join(' ', words.Select(w => w switch
        {
            "TG" => "TARGU",
            "RM" => "RAMNICU",
            "VF" => "VARFU",
            _ => w,
        }));
    }

    /// <summary>"ie" after a vowel, written "e" today: "BUZOIESTI" = Buzoești, "MALDAIENI" = Măldăeni.</summary>
    [GeneratedRegex("(?<=[AEIOU])IE")]
    private static partial Regex VowelIe();

    /// <summary>The name with every "I" inside a word read as "I" or "A" (old "î" for today's "â").</summary>
    private static IEnumerable<string> Spellings(string key)
    {
        var inner = Enumerable.Range(1, Math.Max(0, key.Length - 2)).Where(i => key[i] == 'I' && key[i - 1] != ' ' && key[i + 1] != ' ').Take(6).ToList();
        for (var mask = 0; mask < 1 << inner.Count; mask++)
        {
            var chars = key.ToCharArray();
            for (var b = 0; b < inner.Count; b++)
            {
                if ((mask & (1 << b)) != 0)
                {
                    chars[inner[b]] = 'A';
                }
            }

            yield return new string(chars);
        }
    }

    /// <summary>
    /// "OC MURES" and "OCNA MURES", "IRATOS" and "IRATOSU", "GALDA" and "GALDA DE JOS": word by word the same, or one with a
    /// Romanian article ending the other lacks (-u, -l, -ul, -a, -lui, -ului, plural -i), or a first word abbreviated to at most three
    /// letters in a name of several words, or a later word of the row's name cut short ("TOPOLOVATU M" = Topolovățu Mare,
    /// "CEHU S" = Cehu Silvaniei); one name may add "de jos" / "de sus".
    /// </summary>
    private static bool WordsAlign(string a, string b)
    {
        var x = a.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var y = b.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var common = Math.Min(x.Length, y.Length);
        if (common == 0 || x.Skip(common).Concat(y.Skip(common)).Any(w => w is not ("DE" or "JOS" or "SUS")))
        {
            return false;
        }

        return Enumerable.Range(0, common).All(i => TokenFits(x[i], y[i], i == 0 && Math.Max(x.Length, y.Length) > 1 && common > 1)
            || (i > 0 && y[i].StartsWith(x[i], StringComparison.Ordinal)));
    }

    private static bool TokenFits(string a, string b, bool mayAbbreviate)
    {
        if (a == b)
        {
            return true;
        }

        var (shorter, longer) = a.Length <= b.Length ? (a, b) : (b, a);
        if (!longer.StartsWith(shorter, StringComparison.Ordinal))
        {
            return false;
        }

        return longer[shorter.Length..] is "U" or "L" or "UL" or "A" or "LUI" or "ULUI" or "I" || (mayAbbreviate && shorter.Length <= 3);
    }

    /// <summary>County sheets whose budget-code row differs from the one most county sheets of the year give (information).</summary>
    private static void CheckCodeRows(LocalBudgetWorkbook workbook, IssueLog issues)
    {
        var common = workbook.Counties.GroupBy(s => s.CodeRow, StringComparer.Ordinal).OrderByDescending(g => g.Count()).First().Key.Split('|');
        var differing = new List<string>();
        foreach (var sheet in workbook.Counties)
        {
            var codes = sheet.CodeRow.Split('|');
            var columns = Enumerable.Range(0, Math.Min(codes.Length, common.Length)).Where(c => codes[c] != common[c])
                .Select(c => $"{workbook.Layout.Columns[c].Id} '{codes[c]}' (most: '{common[c]}')").ToList();
            if (columns.Count > 0)
            {
                differing.Add($"sheet {sheet.SheetName}: {string.Join(", ", columns.Take(3))}{(columns.Count > 3 ? ", …" : "")}");
            }
        }

        if (differing.Count > 0)
        {
            issues.Info("source.header_codes",
                $"{workbook.Year}: {differing.Count} county sheets print other budget codes above some columns than most sheets do; the headings, which match, are used: {string.Join("; ", differing.Take(8))}{(differing.Count > 8 ? "; …" : "")}.");
        }
    }

    internal static IReadOnlyList<double> Section(LocalBudgetSheet sheet, char section, int n) =>
        sheet.Subtotals.TryGetValue(section, out var values) ? values : new double[n];

    internal static List<double> Sum(int n, params IReadOnlyList<double>[] vectors) =>
        Enumerable.Range(0, n).Select(c => vectors.Sum(v => v[c])).ToList();

    internal static string Format(double value) => value.ToString("#,0.##", CultureInfo.InvariantCulture);

    /// <summary>Which kind of UAT each section lists (SIRUTA's kind), for a plausibility check.</summary>
    private static readonly Dictionary<char, string> SectionKinds = new()
    {
        ['B'] = "municipiu",
        ['C'] = "oraș",
        ['D'] = "comună",
    };

    public void Dispose() => gate.Dispose();

    [GeneratedRegex(@"^(?:SITUATIA VENITURILOR SI CHELTUIELILOR (\d{4}) XLSX|VENITURI SI CHELTUIELI ANUL (\d{4}))$")]
    private static partial Regex ResourceName();
}

/// <summary>The arithmetic checks of a year's table: row identities, section subtotals and the national summary sheets.</summary>
public sealed class LocalBudgetChecks(BudgetLayout layout, double tolerance, double rounding)
{
    private readonly int n = layout.Columns.Count;

    /// <summary>Each section subtotal against its rows, the county total against A+B+C+D, and every row's identities.</summary>
    public void CheckSheet(LocalBudgetSheet sheet, string where, LocalBudgetIssues issues)
    {
        foreach (var section in "ABCD")
        {
            var rows = sheet.Rows.Concat(sheet.EmptyRows).Where(r => r.Section == section).ToList();
            if (rows.Count == 0)
            {
                continue; // a subtotal row with no rows under it: the county council, or Bucharest's one row in 1999
            }

            var log = section == 'A' ? issues.Council : issues.Uat;
            ReportDifferences(LocalBudgetSource.Section(sheet, section, n), LocalBudgetSource.Sum(n, [.. rows.Select(r => r.Values)]),
                $"{where}: section {section} subtotal", "the sum of its rows", log);
        }

        var abcd = LocalBudgetSource.Sum(n, [.. "ABCD".Select(s => LocalBudgetSource.Section(sheet, s, n))]);
        ReportDifferences(sheet.Subtotals['T'], abcd, $"{where}: county total (A+B+C+D)", "the sum of A, B, C and D", issues.Common);
        foreach (var (section, values) in sheet.Subtotals)
        {
            CheckIdentities(values, $"{where} section {section}", section == 'A' ? issues.Council : issues.Uat);
        }

        foreach (var row in sheet.Rows)
        {
            CheckIdentities(row.Values, $"{where} row {row.Line} ('{row.Name.Trim()}')", row.Section == 'A' ? issues.Council : issues.Uat);
        }
    }

    /// <summary>
    /// The arithmetic of a budget row: total revenue = the revenue lines that are not "of which" parts of own revenue;
    /// total expenditure = the sum of the economic titles = the sum of the functional chapters (where the table has them).
    /// </summary>
    public void CheckIdentities(IReadOnlyList<double> v, string what, IssueLog issues)
    {
        var columns = layout.Columns;
        double Sum(Func<BudgetLine, bool> which) => Enumerable.Range(0, n).Where(c => which(columns[c])).Sum(c => v[c]);
        var revenueAt = layout.IndexOf(LocalBudgetLayouts.Revenue.Id);
        var expenditureAt = layout.IndexOf(LocalBudgetLayouts.Expenditure.Id);
        var revenue = Sum(l => l.Group == BudgetGroup.Revenue && !l.Within && l.Id != LocalBudgetLayouts.Revenue.Id);
        if (Math.Abs(revenue - v[revenueAt]) > tolerance)
        {
            Report(Math.Abs(revenue - v[revenueAt]), $"{what}: total revenue {Format(v[revenueAt])} ≠ the sum of its lines {Format(revenue)}.", issues);
        }

        var titles = Sum(l => l.Group == BudgetGroup.Title && l.Id != LocalBudgetLayouts.Expenditure.Id);
        var hasChapters = columns.Any(l => l.Group == BudgetGroup.Chapter);
        var chapters = Sum(l => l.Group == BudgetGroup.Chapter);
        var gap = Math.Max(Math.Abs(titles - v[expenditureAt]), hasChapters ? Math.Abs(chapters - v[expenditureAt]) : 0);
        if (gap > tolerance)
        {
            Report(gap, $"{what}: total expenditure {Format(v[expenditureAt])}, sum of titles {Format(titles)}{(hasChapters ? $", sum of chapters {Format(chapters)}" : "")} differ.", issues);
        }
    }

    private void Report(double gap, string message, IssueLog issues)
    {
        if (gap <= rounding)
        {
            issues.Info("value.rounding", message + " (a rounding difference)");
        }
        else
        {
            issues.Warning(IssueCodes.ValueInvalid, message);
        }
    }

    /// <summary>Each national summary row must equal the matching section of its county sheet, and its TOTAL the sum of its rows.</summary>
    public void CheckSummaries(LocalBudgetWorkbook workbook, IReadOnlyDictionary<string, (LocalBudgetSheet Sheet, GeoEntity County)> bySheet, GeographyReference geography, LocalBudgetIssues issues)
    {
        var year = workbook.Year;
        var missing = "TABCD".Where(s => workbook.Summaries.All(x => x.Section != s)).ToList();
        if (missing.Count > 0)
        {
            issues.Common.Warning(IssueCodes.SourceSchemaChanged, $"{year}: the workbook has no national summary sheet for section(s) {string.Join(", ", missing)}; those totals are not checked.");
        }

        foreach (var summary in workbook.Summaries)
        {
            var log = summary.Section == 'A' ? issues.Council : summary.Section == 'T' ? issues.Common : issues.Uat;
            foreach (var row in summary.Rows)
            {
                if (!bySheet.TryGetValue(row.Number, out var entry))
                {
                    log.Warning(IssueCodes.SourceSchemaChanged, $"{year}: summary '{summary.SheetName}' row {row.Number} ('{row.Name}') has no county sheet.");
                    continue;
                }

                ReportDifferences(row.Values, LocalBudgetSource.Section(entry.Sheet, summary.Section, n),
                    $"{year}: summary '{summary.SheetName}' row {row.Number} ('{row.Name}')", $"section {summary.Section} of sheet {entry.Sheet.SheetName}", log);
            }

            if (summary.Total is null)
            {
                log.Warning(IssueCodes.SourceSchemaChanged, $"{year}: summary '{summary.SheetName}' has no TOTAL row.");
                continue;
            }

            ReportDifferences(summary.Total, LocalBudgetSource.Sum(n, [.. summary.Rows.Select(r => r.Values)]), $"{year}: summary '{summary.SheetName}' TOTAL", "the sum of its county rows", log);
            if (summary.Rows.Count < geography.AtLevel(GeoLevels.Nuts3).Count() - 1 || summary.Rows.Count > geography.AtLevel(GeoLevels.Nuts3).Count())
            {
                log.Warning(IssueCodes.SourceSchemaChanged, $"{year}: summary '{summary.SheetName}' has {summary.Rows.Count} county rows.");
            }
        }
    }

    /// <summary>
    /// Reports where a stated total and a computed one differ, budget columns only. Differences up to <see cref="rounding"/>
    /// (a few units of the sheet's last digit, from rounding the parts) are information; larger ones are warnings.
    /// </summary>
    private void ReportDifferences(IReadOnlyList<double> stated, IReadOnlyList<double> computed, string what, string against, IssueLog issues)
    {
        var columns = Enumerable.Range(0, n)
            .Where(c => layout.Columns[c].Group != BudgetGroup.NotBudget && Math.Abs(stated[c] - computed[c]) > tolerance)
            .ToList();
        if (columns.Count == 0)
        {
            return;
        }

        var message = $"{what} differs from {against}: {string.Join("; ", columns.Take(5).Select(c => $"{layout.Columns[c].Id}: {Format(stated[c])} vs {Format(computed[c])}"))}{(columns.Count > 5 ? "; …" : "")}.";
        if (columns.All(c => Math.Abs(stated[c] - computed[c]) <= rounding))
        {
            issues.Info("value.rounding", message + " (a rounding difference)");
        }
        else
        {
            issues.Warning(IssueCodes.ValueInvalid, message);
        }
    }

    private static string Format(double value) => LocalBudgetSource.Format(value);
}
