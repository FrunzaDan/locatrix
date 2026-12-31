using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// Reads MDLPA's local budget workbooks once per build for the ten local-budget datasets: the current package
/// (<see cref="CurrentPackage"/>, CC BY 4.0, 2024) and the archive package (<see cref="ArchivePackage"/>, OGL-ROU-1.0,
/// 1999–2014), each package's licence read from CKAN on every build; then the years neither package has (2015–2023 and
/// 2025) from the Ministry's own page <see cref="SitePage"/> (licence not stated, O16). A year in a package is always taken
/// from it; a year with no table layout (a later year, or a part-year file) is reported and not read.
/// </summary>
public sealed partial class LocalBudgetSource : IDisposable
{
    public const string CurrentPackage = "politici-fiscale-si-bugetare-locale";
    public const string ArchivePackage = "situatia-venituri-si-cheltuieli-uat-uri-1999-2014";
    public const string RawSource = "data-gov-ro";

    /// <summary>The Ministry's page "Venituri și cheltuieli UAT", which links one workbook per year (dpfbl.mdrap.ro).</summary>
    public const string SitePage = "http://www.dpfbl.mdrap.ro/sit_ven_si_chelt_uat.html";

    public const string SiteRawSource = "mdlpa-dpfbl";

    /// <summary>The catalog source of the years read from <see cref="SitePage"/>.</summary>
    public static SourceInfo SiteSource => SourceRegistry.ById("mdlpa-local-budgets-site");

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

        var page = await context.Raw.GetAsync(SiteRawSource, SitePage, ct);
        modified[SitePage] = page.LastModified;
        var site = SiteLinks(System.Text.Encoding.Latin1.GetString(page.ReadAllBytes()), SitePage);
        if (site.Count == 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, "The Ministry's page lists no yearly workbook (its links changed?); only the data.gov.ro years are read.", SitePage);
        }

        var both = new List<string>();
        foreach (var (year, name, url) in site)
        {
            if (resources.Any(r => r.Year == year))
            {
                both.Add(year);
            }
            else if (!LocalBudgetLayouts.All.Any(l => l.Years.Contains(year)))
            {
                issues.Info("source.edition_not_read",
                    $"{year} (\"{name}\") is on the Ministry's page but no table layout is defined for that year (see the module README); left out until one is added.", url);
            }
            else
            {
                resources.Add((year, SiteSource, new CkanResource(name, null, url, null)));
            }
        }

        if (both.Count > 0)
        {
            issues.Info("source.duplicate_edition",
                $"{string.Join(", ", both)} are also on the Ministry's page; the data.gov.ro files, whose licence is stated, are used.", SitePage);
        }

        if (resources.Count == 0)
        {
            throw new InvalidDataException("Local budgets: no budget workbook in either package or on the Ministry's page.");
        }

        var files = new List<(string Year, SourceInfo Source, CkanResource Resource, RawFile File)>();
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
                if (ReadSheets(file, year, resource, issues) is not { } sheets)
                {
                    continue;
                }

                try
                {
                    var workbook = LocalBudgetReader.ReadWorkbook(sheets, year);
                    var log = new LocalBudgetIssues();
                    log.Common.Info("source.edition",
                        $"{year}: \"{resource.Name}\" ({source.Id}), {(workbook.Stacked ? $"{workbook.Counties.Count} county tables read from stacked sheets and {workbook.Summaries.Count} per-county summaries" : $"{workbook.Counties.Count} county sheets and {workbook.Summaries.Count} summary sheets")}, table layout {workbook.Layout.Name} ({workbook.Layout.Columns.Count} columns){(workbook.Scale == 1 ? "" : ", amounts in millions of old lei converted to lei")}.",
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
        if (workbook.Stacked)
        {
            issues.Common.Info("source.layout_break",
                $"{year}: the workbook has a new form: the counties are stacked one below the other in a few sheets, each holding a part of the table, instead of one sheet per county with national summary sheets. Its columns keep the numbers, budget codes and headings of the {LocalBudgetLayouts.All.First(l => l.Columns.SequenceEqual(layout.Columns)).Name} table, so they are read into the same lines and the series continue; the rows give the town hall's fiscal code instead of the SIRUTA code, so every UAT is matched by name within its county, and there is no national row (\"total TARA\", \"total CJ\") to check against.");
        }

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

            counties[county.Id] = WithSummaryValues(workbook, sheet, Sum(n, Section(sheet, 'B', n), Section(sheet, 'C', n), Section(sheet, 'D', n)), where, issues.Uat, county.Id);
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
                if (LocalBudgetUatMatcher.Row(geography, county, row, namesDiffer, loose, issues.Uat, where, layout) is not { } uat)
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

        LocalBudgetCopies.Withhold(year, layout, uats, counties, geography, issues.Uat);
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

        var gaps = Enumerable.Range(0, n)
            .Where(c => layout.Columns[c].Group != BudgetGroup.NotBudget)
            .Select(c => (Line: layout.Columns[c].Id, Without: counties.Where(p => double.IsNaN(p.Value[c])).Select(p => geography.AtLevel(GeoLevels.Nuts3).FirstOrDefault(e => e.Id == p.Key)?.Name ?? p.Key).Order(StringComparer.Ordinal).ToList()))
            .Where(g => g.Without.Count > 0)
            .ToList();
        if (gaps.Count > 0)
        {
            issues.Uat.Info("value.national_incomplete",
                $"{year}: no national UAT value for {gaps.Count} lines, because a county has no amount there: {string.Join("; ", gaps.Select(g => $"{g.Line} ({string.Join(", ", g.Without)})"))}.");
        }

        var national = NationalCouncils(workbook, bySheet, councils, geography, tolerance, issues.Council);
        return new LocalBudgetEdition(year, SourceRegistry.MdlpaLocalBudgets, year, "", DateTimeOffset.MinValue, layout, workbook.Scale,
            uats, counties, councils, national, [], [], [], workbook.NotApplicable);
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
                $"{year}: the national county-council value is the sum of the {withCouncil.Count} county councils (computed by Clar); it equals the Ministry's \"total CJ\" row.");
            return sum;
        }

        var bucharest = bySheet.Values.FirstOrDefault(v => !withCouncil.Contains(v.County));
        var a = bucharest.Sheet is null ? null : Section(bucharest.Sheet, 'A', n);
        var isBucharest = a is not null && differing.All(c => Math.Abs(total[c] - sum[c] - a[c]) <= tolerance);
        issues.Info("source.national_total_differs",
            $"{year}: the Ministry's \"total CJ\" row ({Format(total[0])} lei revenue) is not the sum of the {withCouncil.Count} county councils ({Format(sum[0])} lei; {differing.Count} columns differ){(isBucharest ? "; the difference is section A of the Bucharest sheet, the general budget of the Municipality of Bucharest, which is not a county council" : "")}. The national value published is the sum of the county councils, computed by Clar.");
        return sum;
    }

    /// <summary>
    /// A county's UAT value (sections B+C+D) with the lines its sheet leaves out taken from the Ministry's national
    /// summary sheets: a column the county sheet has no heading and no amount for (Vrancea 2008: 11.02.04, which every
    /// other sheet lists) has no value in the sheet, while the summary sheets for municipalities, towns and communes give the
    /// county's amount of that line (0 lei for Vrancea 2008). Their sum is the county value of the line, so the national
    /// sum has it; the county's UATs still have no value for it. A line with no summary row stays without a value. Reported.
    /// </summary>
    public static IReadOnlyList<double> WithSummaryValues(LocalBudgetWorkbook workbook, LocalBudgetSheet sheet, IReadOnlyList<double> county, string where, IssueLog issues, string? context = null)
    {
        var missing = Enumerable.Range(0, county.Count).Where(c => double.IsNaN(county[c])).ToList();
        if (missing.Count == 0)
        {
            return county;
        }

        var rows = "BCD".Select(s => workbook.Summaries.FirstOrDefault(x => x.Section == s)?.Rows.FirstOrDefault(r => r.Number == sheet.Number)).ToList();
        if (rows.Any(r => r is null))
        {
            return county;
        }

        var filled = county.ToList();
        var taken = new List<string>();
        foreach (var c in missing.Where(c => rows.All(r => !double.IsNaN(r!.Values[c]))))
        {
            filled[c] = rows.Sum(r => r!.Values[c]);
            taken.Add($"{workbook.Layout.Columns[c].Id} {Format(filled[c])} lei");
        }

        if (taken.Count > 0)
        {
            issues.Info("source.summary_value",
                $"{where} (sheet {sheet.SheetName}): the county sheet has no amount column for {string.Join(", ", taken.Select(t => t.Split(' ')[0]))}; the county value of {(taken.Count == 1 ? "that line" : "those lines")} is the sum of the county's rows in the Ministry's national summary sheets for municipalities, towns and communes ({string.Join("; ", taken)}), so the national value has it. The county's UATs have no value for {(taken.Count == 1 ? "it" : "them")}.",
                context);
        }

        return filled;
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

    /// <summary>
    /// The yearly workbooks the Ministry's page links: anchors to <c>…/venituri_si_cheltuieli_uat/…</c> whose text names
    /// "Anul YYYY" ("Situaţia veniturilor şi cheltuielilor - Anul 2023 - lei RON"), each year once (the first link), with
    /// absolute URLs resolved against the page and the text's HTML entities decoded.
    /// </summary>
    public static IReadOnlyList<(string Year, string Name, string Url)> SiteLinks(string html, string pageUrl)
    {
        var links = new List<(string Year, string Name, string Url)>();
        foreach (Match m in SiteLink().Matches(html))
        {
            var name = Whitespace().Replace(System.Net.WebUtility.HtmlDecode(Tags().Replace(m.Groups["text"].Value, " ")), " ").Trim();
            if (SiteYear().Match(name) is not { Success: true } year || links.Any(l => l.Year == year.Groups[1].Value))
            {
                continue;
            }

            var url = new Uri(new Uri(pageUrl), System.Net.WebUtility.HtmlDecode(m.Groups["href"].Value)).AbsoluteUri;
            links.Add((year.Groups[1].Value, name, url));
        }

        return [.. links.OrderBy(l => l.Year, StringComparer.Ordinal)];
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

    [GeneratedRegex(@"<a\s[^>]*href\s*=\s*""(?<href>[^""]*venituri_si_cheltuieli_uat/[^""]+)""[^>]*>(?<text>.*?)</a>", RegexOptions.IgnoreCase | RegexOptions.Singleline)]
    private static partial Regex SiteLink();

    [GeneratedRegex(@"\bAnul\s+((?:19|20)\d{2})\b", RegexOptions.IgnoreCase)]
    private static partial Regex SiteYear();

    [GeneratedRegex("<[^>]+>")]
    private static partial Regex Tags();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Whitespace();
}
