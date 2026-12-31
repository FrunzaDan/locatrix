using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anofm;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;

/// <summary>
/// ANCPI's monthly "Volumul datelor imobilelor gestionate la nivel de UAT" on data.gov.ro (organisation <c>ancpi</c>, 14
/// packages, one file per month, verified 2026-12-04): per UAT (SIRUTA) and per intravilan/extravilan row, the land
/// properties (<c>NUMAR_IMOBILE_TEREN</c>), their area (<c>SUPRAFATA_CADASTRATA_HA</c>), the UAT's area
/// (<c>SUPRAFATA_UAT_HA</c>) and the apartments (<c>NR_APARTAMENTE</c>) in ANCPI's cadastre and land book records.
/// Layouts and source defects handled (all seen in the files): CSV with ',' or ';', a "COD SIRUTA" / "NR_CRT" / "NR. CRT."
/// column, XLSX with numbers as text (2022 on); the six Bucharest sectors and three villages given by their locality
/// code (counted in their UAT); a UAT row repeated under another county (summed); files that repeat another month's
/// values and a month far below both neighbours (left out); missing months. Parsing: <see cref="AncpiCadastreFile"/>.
/// </summary>
public sealed class AncpiCadastreBuilder : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>The CKAN package names of the series all start with this (the 2016 one ends "…-la-nivel-uat").</summary>
    public const string PackagePrefix = "volumul-datelor-imobilelor-gestionate-la-nivel";

    /// <summary>A month whose national count of land properties is this much below each neighbouring month is left out.</summary>
    public const double InconsistentDrop = 0.02;

    private const string Organization = "ancpi";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Properties = new(
        "cadastre_land_properties", "Land properties registered (cadastre)",
        "Land properties (imobile teren) recorded in ANCPI's cadastre and land book records for the UAT on the first day of the month, inside and outside the built-up area together.",
        "properties", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition PropertiesIntravilan = new(
        "cadastre_land_properties_intravilan", "Land properties registered — inside the built-up area",
        "Land properties recorded by ANCPI in the UAT's built-up area (intravilan).",
        "properties", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition PropertiesExtravilan = new(
        "cadastre_land_properties_extravilan", "Land properties registered — outside the built-up area",
        "Land properties recorded by ANCPI outside the UAT's built-up area (extravilan).",
        "properties", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition Area = new(
        "cadastre_registered_area", "Registered land area (cadastre)",
        "Area of the land properties recorded by ANCPI in the UAT, inside and outside the built-up area together, in hectares.",
        "hectares", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition Apartments = new(
        "cadastre_apartments", "Apartments registered (cadastre)",
        "Apartments recorded by ANCPI in the UAT (ANCPI: the total number of apartments in the built-up area of each UAT).",
        "apartments", Aggregation.Sum, 0, Derived);

    public static readonly IndicatorDefinition Share = new(
        "cadastre_registered_area_share", "Registered land area as a share of the UAT's area",
        "Registered land area divided by the UAT's area given in the same ANCPI file, in percent. It can be above 100 % where ANCPI's registered area is larger than its UAT area.",
        "% of area", Aggregation.None, 1, Derived);

    public string DatasetId => "ro-cadastre-uat";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Properties, PropertiesIntravilan, PropertiesExtravilan, Area, Apartments, Share];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var packages = (await ckan.PackageSearchAsync("volumul datelor imobilelor", $"organization:{Organization}", 100, ct))
            .Where(p => p.Name.StartsWith(PackagePrefix, StringComparison.Ordinal))
            .OrderBy(p => p.Name, StringComparer.Ordinal)
            .ToList();
        if (packages.Count == 0)
        {
            context.Issues.Error(IssueCodes.SourceMissingResource, $"No data.gov.ro package of organisation '{Organization}' starts with '{PackagePrefix}'.");
            return new DatasetBuildOutput(Draft([], DateTimeOffset.MinValue, null, []), []);
        }

        var months = new SortedDictionary<string, AncpiCadastreMonth>(StringComparer.Ordinal);
        var oglPeriods = new SortedSet<string>(StringComparer.Ordinal);
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? sourceUpdated = null;
        foreach (var package in packages)
        {
            var licensed = SourceForLicence(package.LicenseId);
            if (licensed is null)
            {
                context.Issues.Warning("source.licence_unsupported",
                    $"Package '{package.Name}' is under licence '{package.LicenseId ?? "none"}', not CC BY 4.0 or OGL-ROU-1.0; skipped until its terms are checked.");
                continue;
            }

            foreach (var resource in package.Resources.Where(r => AncpiCadastreFile.IsTable(r.Url)).OrderBy(r => r.Url, StringComparer.Ordinal))
            {
                var period = AncpiCadastreFile.PeriodOfFile(resource.Url);
                if (period is null)
                {
                    context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"No date in the file name of '{resource.Url}' ({package.Name}); skipped.");
                    continue;
                }

                if (months.ContainsKey(period))
                {
                    context.Issues.Warning(IssueCodes.DuplicateObservation, $"A second file for {period}: '{resource.Url}' ({package.Name}) skipped.", period);
                    continue;
                }

                var file = await context.Raw.GetAsync(SourceRegistry.AncpiCadastre.Id, resource.Url, ct);
                var table = AncpiCadastreFile.ReadTable(file.ReadAllBytes());
                var month = AncpiCadastreFile.ParseMonth(table, period, context.Issues);
                if (month is null)
                {
                    continue;
                }

                context.RowsRead += month.Rows.Count;
                months[period] = month;
                urls.Add(resource.Url);
                retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
                var modified = resource.LastModified is { Length: >= 10 } m ? m[..10] : null;
                sourceUpdated = modified is not null && string.CompareOrdinal(modified, sourceUpdated) > 0 ? modified : sourceUpdated;
                if (licensed == SourceRegistry.AncpiCadastreOgl)
                {
                    oglPeriods.Add(period);
                }
            }
        }

        var notes = new List<string>();
        var kept = LeaveOutCopies(months, context.Issues, notes);
        oglPeriods.IntersectWith(kept.Select(m => m.Period));
        ReportLayouts(kept, context.Issues);
        var log = new AncpiCadastreMatchLog();
        var uatMonths = kept.ToDictionary(m => m.Period, m => AncpiCadastreFile.ToUats(m, context.Geography, log), StringComparer.Ordinal);
        var inconsistent = InconsistentMonths([.. uatMonths.Select(p => (p.Key, (double)p.Value.Values.Sum(u => u.Properties)))], InconsistentDrop);
        foreach (var period in inconsistent)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange,
                string.Create(CultureInfo.InvariantCulture,
                    $"The national count of land properties in {period} ({uatMonths[period].Values.Sum(u => u.Properties):N0}) is more than {InconsistentDrop:P0} below each neighbouring month's; the month is left out."),
                period);
            uatMonths.Remove(period);
            oglPeriods.Remove(period);
        }

        if (inconsistent.Count > 0)
        {
            notes.Add($"Months left out because their national count is below both neighbouring months: {string.Join(", ", inconsistent)}.");
        }

        log.Report(context.Issues, [.. uatMonths.Keys]);
        var observations = new List<Observation>();
        var incomplete = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        var withheld = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        foreach (var (period, uats) in uatMonths.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            observations.AddRange(AncpiCadastreFile.Observations(period, uats, context.Geography, incomplete, withheld));
        }

        ReportCoverage(uatMonths, context.Geography, incomplete, context.Issues);
        ReportWithheld(withheld, context.Issues);
        ReportOverHundred(uatMonths, context.Issues);
        ReportUatAreaChanges(uatMonths, context.Issues);
        ReportMissingMonths(uatMonths.Keys, context.Issues);
        if (uatMonths.Count > 0)
        {
            var last = uatMonths.Keys.Max()!;
            context.Issues.Info(IssueCodes.SourceMissingPeriod,
                $"The latest file on data.gov.ro is for {last} ({urls.Last(u => AncpiCadastreFile.PeriodOfFile(u) == last)}); ANCPI published no later month there.", last);
            notes.Add($"The latest month ANCPI published on data.gov.ro is {last}.");
        }

        if (oglPeriods.Count > 0)
        {
            notes.Add($"Licences differ by package on data.gov.ro: {AnofmUnemploymentBuilder.MonthRanges(oglPeriods)} are under OGL-ROU-1.0 (https://data.gov.ro/pages/licence), the other months under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Commercial use is allowed under both.");
        }

        return new DatasetBuildOutput(Draft(urls, retrievedAt, sourceUpdated, notes, oglPeriods.Count > 0), observations);
    }

    private DatasetDraft Draft(IReadOnlyList<string> urls, DateTimeOffset retrievedAt, string? sourceUpdated, IReadOnlyList<string> extraNotes, bool withOgl = false) => new(
        DatasetId,
        "Cadastre: registered land properties and apartments per UAT",
        "Monthly counts from the cadastre and land book records of the National Agency for Cadastre and Land Registration (ANCPI), per UAT: land properties registered (inside and outside the built-up area), apartments, the registered land area and its share of the UAT's area.",
        Categories.Land, ["cadastre", "land book", "property", "monthly", "uat"],
        withOgl ? [SourceRegistry.AncpiCadastre.Id, SourceRegistry.AncpiCadastreOgl.Id] : [SourceRegistry.AncpiCadastre.Id],
        TemporalResolution.Monthly, "Monthly, as ANCPI publishes them on data.gov.ro",
        DraftIndicators, urls, retrievedAt, sourceUpdated,
        [
            "Each month is ANCPI's count on the first day of that month, the date in the file name: the 2016 files are titled \"la data de 01 <month>\", and the 2022–2024 files (e.g. 20240201) are listed on data.gov.ro under the month before (\"Ianuarie 2024\").",
            "ANCPI gives two rows per UAT, inside (intravilan) and outside (extravilan) the built-up area; the totals add up the rows the file lists. Apartments are only in the intravilan rows.",
            "The share divides the registered area by the UAT area in the same file (SUPRAFATA_UAT_HA), which is close to the area Clar measures from ANCPI's polygons (dataset “Area per municipality (UAT)”). ANCPI's registered area is larger than its UAT area in some UATs: those shares are published as computed, above 100 %, and counted in the update report.",
            "Where ANCPI registers more than twice a UAT's area, the registered area and its share are not shown: Pișchia (Timiș) has 41 times its own area in the files. A county or the country whose share such places raise by 2 percentage points or more has no registered area and no share either: Timiș, for example, and Romania in every month. The counts of properties and apartments are not affected.",
            "Rows given under a locality code (the six Bucharest sectors; three villages in some 2016–2017 files) are counted in their UAT, as in the SIRUTA register.",
            "These are counts of what ANCPI's records hold, not of every property that exists: land not yet registered is not in them.",
            .. extraNotes,
        ]);

    /// <summary>The catalog source of a package's CKAN licence: CC BY 4.0 (2019 on) or OGL-ROU-1.0 (2016–2018); else null.</summary>
    public static SourceInfo? SourceForLicence(string? ckanLicenceId) => ckanLicenceId switch
    {
        SourceRegistry.CkanCcBy40 => SourceRegistry.AncpiCadastre,
        SourceRegistry.CkanOglRou10 => SourceRegistry.AncpiCadastreOgl,
        _ => null,
    };

    /// <summary>
    /// Leaves out a month whose rows are exactly another, earlier month's (seen: October 2017 repeats October 2016, July
    /// 2020 repeats June 2020): a republished file, not that month's count.
    /// </summary>
    public static IReadOnlyList<AncpiCadastreMonth> LeaveOutCopies(
        IReadOnlyDictionary<string, AncpiCadastreMonth> months, IssueLog issues, List<string> notes)
    {
        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        var kept = new List<AncpiCadastreMonth>();
        var copies = new List<string>();
        foreach (var month in months.Values.OrderBy(m => m.Period, StringComparer.Ordinal))
        {
            var fingerprint = month.Fingerprint();
            if (seen.TryGetValue(fingerprint, out var original))
            {
                issues.Warning(IssueCodes.DuplicateObservation,
                    $"The file for {month.Period} holds exactly the values of {original}'s file; {month.Period} is left out.", month.Period);
                copies.Add($"{month.Period} (= {original})");
                continue;
            }

            seen[fingerprint] = month.Period;
            kept.Add(month);
        }

        if (copies.Count > 0)
        {
            notes.Add($"Months left out because their file repeats another month's values: {string.Join(", ", copies)}.");
        }

        return kept;
    }

    /// <summary>
    /// Months whose total is more than <paramref name="tolerance"/> below every neighbouring month's (a cumulative count
    /// that drops and comes back: February 2020 is 11 % below January and March, in nearly every UAT).
    /// </summary>
    public static IReadOnlyList<string> InconsistentMonths(IReadOnlyList<(string Period, double Total)> totals, double tolerance)
    {
        var ordered = totals.OrderBy(t => t.Period, StringComparer.Ordinal).ToList();
        var result = new List<string>();
        for (var i = 0; i < ordered.Count; i++)
        {
            var neighbours = new[] { i > 0 ? ordered[i - 1].Total : (double?)null, i + 1 < ordered.Count ? ordered[i + 1].Total : null }
                .OfType<double>().ToList();
            if (neighbours.Count > 0 && neighbours.All(n => ordered[i].Total < n * (1 - tolerance)))
            {
                result.Add(ordered[i].Period);
            }
        }

        return result;
    }

    private static void ReportLayouts(IReadOnlyList<AncpiCadastreMonth> months, IssueLog issues)
    {
        string? layout = null;
        foreach (var month in months)
        {
            if (month.Layout != layout)
            {
                issues.Info(IssueCodes.SourceSchemaChanged,
                    layout is null ? $"Layout from {month.Period}: {month.Layout}." : $"Layout changes in {month.Period}: {month.Layout} (before: {layout}).",
                    month.Period);
                layout = month.Layout;
            }
        }
    }

    private static void ReportCoverage(
        Dictionary<string, Dictionary<string, AncpiCadastreUat>> months, GeographyReference geography,
        SortedDictionary<string, SortedSet<string>> incomplete, IssueLog issues)
    {
        var uats = geography.AtLevel(GeoLevels.Lau).ToList();
        var missing = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        foreach (var (period, values) in months)
        {
            foreach (var uat in uats.Where(u => !values.ContainsKey(u.Id)))
            {
                (missing.TryGetValue($"{uat.Id} ({uat.Name})", out var set) ? set : missing[$"{uat.Id} ({uat.Name})"] = new(StringComparer.Ordinal)).Add(period);
            }
        }

        if (missing.Count > 0)
        {
            issues.Info(IssueCodes.SourceMissingPeriod,
                $"UATs missing from some of ANCPI's files (no value those months): {string.Join("; ", missing.Select(m => $"{m.Key}: {AnofmUnemploymentBuilder.MonthRanges(m.Value)}"))}.");
        }

        if (incomplete.Count > 0)
        {
            issues.Info(IssueCodes.SourceMissingPeriod,
                $"No county value (and no national value) where a county's UAT is missing: {string.Join("; ", incomplete.Select(c => $"{c.Key}: {AnofmUnemploymentBuilder.MonthRanges(c.Value)}"))}.");
        }
    }

    /// <summary>One warning with every place whose registered area and share are left out, and the months.</summary>
    public static void ReportWithheld(SortedDictionary<string, SortedSet<string>> withheld, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(withheld);
        ArgumentNullException.ThrowIfNull(issues);
        if (withheld.Count == 0)
        {
            return;
        }

        issues.Warning("source.value_withheld",
            $"The registered area and its share are left out where ANCPI registers more than {AncpiCadastreFile.MaxShare:0} % of a UAT's area, and for a county or the country whose share such UATs raise by {AncpiCadastreFile.MaxShareRaised:0} points or more: {string.Join("; ", withheld.Select(w => $"{w.Key}: {AnofmUnemploymentBuilder.MonthRanges(w.Value)}"))}.");
    }

    private static void ReportOverHundred(Dictionary<string, Dictionary<string, AncpiCadastreUat>> months, IssueLog issues)
    {
        if (months.Count == 0)
        {
            return;
        }

        var counts = months.OrderBy(m => m.Key, StringComparer.Ordinal)
            .Select(m => (Period: m.Key, Over: m.Value.Where(u => u.Value.ShareOfUat is > 100).OrderBy(u => u.Key, StringComparer.Ordinal).ToList()))
            .ToList();
        var last = counts[^1];
        if (counts.All(c => c.Over.Count == 0))
        {
            return;
        }

        issues.Warning(IssueCodes.ValueOutOfRange,
            $"ANCPI's registered area is larger than the UAT area in its own file for {counts[0].Over.Count} UATs in {counts[0].Period} and {last.Over.Count} in {last.Period} (published as computed, not capped, up to {AncpiCadastreFile.MaxShare:0} %). {last.Period}: "
            + string.Join(", ", last.Over.Take(15).Select(u => $"{u.Key} {u.Value.ShareOfUat!.Value.ToString("0.0", CultureInfo.InvariantCulture)} %"))
            + (last.Over.Count > 15 ? $" and {last.Over.Count - 15} more." : "."));
    }

    private static void ReportUatAreaChanges(Dictionary<string, Dictionary<string, AncpiCadastreUat>> months, IssueLog issues)
    {
        var changes = new List<string>();
        Dictionary<string, AncpiCadastreUat>? previous = null;
        var previousPeriod = "";
        foreach (var (period, uats) in months.OrderBy(m => m.Key, StringComparer.Ordinal))
        {
            if (previous is not null)
            {
                foreach (var (id, uat) in uats.OrderBy(u => u.Key, StringComparer.Ordinal))
                {
                    if (previous.TryGetValue(id, out var before) && before.UatAreaHa is { } a && uat.UatAreaHa is { } b && Math.Abs(a - b) > 0.005)
                    {
                        changes.Add(string.Create(CultureInfo.InvariantCulture, $"{id} {previousPeriod}→{period} ({a:0.##} → {b:0.##} ha)"));
                    }
                }
            }

            previous = uats;
            previousPeriod = period;
        }

        if (changes.Count > 0)
        {
            issues.Info(IssueCodes.SourceSchemaChanged,
                $"ANCPI's UAT area (the share's denominator) changes {changes.Count} times between published months: "
                + string.Join("; ", changes.Take(20)) + (changes.Count > 20 ? $"; and {changes.Count - 20} more." : "."));
        }
    }

    private static void ReportMissingMonths(IEnumerable<string> periods, IssueLog issues)
    {
        var list = periods.Order(StringComparer.Ordinal).ToList();
        if (list.Count < 2)
        {
            return;
        }

        var first = DateOnly.ParseExact(list[0] + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var last = DateOnly.ParseExact(list[^1] + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture);
        var have = list.ToHashSet(StringComparer.Ordinal);
        var missing = new List<string>();
        for (var d = first; d <= last; d = d.AddMonths(1))
        {
            var p = Periods.Monthly(d.Year, d.Month);
            if (!have.Contains(p))
            {
                missing.Add(p);
            }
        }

        if (missing.Count > 0)
        {
            issues.Info(IssueCodes.SourceMissingPeriod,
                $"{missing.Count} month(s) between {list[0]} and {list[^1]} have no value (not published on data.gov.ro, or left out above): {AnofmUnemploymentBuilder.MonthRanges(missing)}.");
        }
    }
}
