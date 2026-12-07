using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ms;

/// <summary>
/// Hospitals and hospital beds by county from the Ministry of Health on data.gov.ro, from two kinds of file of the same
/// scope (hospitals under the ministry, local administrations and the Romanian Academy):
/// the yearly table "SPITALE (UNITĂŢI- PATURI) la 31.XII.YYYY" (.xls; 2014 and 2024 found) and the "Lista unităților cu
/// paturi … la 31 decembrie YYYY" (.xlsx; 2015 and 2018 found), whose sheet "Spitale" has a subtotal row per county
/// (name in capitals, units, beds) above that county's hospitals. Verified table layouts: "JUDEŢUL" with "UNITĂŢI" /
/// "PATURI" in the same header row (2014) or the next (2024), "TOTAL" below them, a "Total Ţară" row, then one numbered
/// row per county with abbreviated names ("Bistriţa-N.", "Caraş-S.", "M.Bucureşti"). Only the totals are read; the
/// national value is the file's own, checked against the counties.
/// </summary>
public sealed partial class HospitalBedsCountyBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Package = "spitale-unitati-paturi";

    /// <summary>The packages read, with the CKAN licence each was verified under (2026-12-03) and its source entry.</summary>
    public static IReadOnlyList<(string Package, string CkanLicence, SourceInfo Source)> Packages { get; } =
    [
        (Package, SourceRegistry.CkanCcBy40, SourceRegistry.MsHospitals),
        ("unitati-sanitare-si-paturi-in-unitati-sanitare", SourceRegistry.CkanOglRou10, SourceRegistry.MsHospitalsOgl),
        ("nitati-sanitare-si-paturi-in-unitati-sanitare", SourceRegistry.CkanOglRou10, SourceRegistry.MsHospitalsOgl),
        ("lista-unitatilor-cu-paturi-publice", SourceRegistry.CkanOglRou10, SourceRegistry.MsHospitalsOgl),
        (Package2016, SourceRegistry.CkanOglRou10, SourceRegistry.MsHospitalsOgl),
        (InspPackage, SourceRegistry.CkanCcBy40, SourceRegistry.InspHospitals),
    ];

    /// <summary>INSP's package: the same table for 2020, 2021 and 2022 side by side in one workbook ("Spitale (unitati-paturi) 2020-2022").</summary>
    public const string InspPackage = "unitati-cu-paturi";

    /// <summary>One file per county on 31 December 2016 (title and all 42 resource names say 2016; the notes say 2015).</summary>
    public const string Package2016 = "unitati-sanitare-si-paturi-in-unitati-sanitare-31-decembrie-2016";

    public static readonly IndicatorDefinition Hospitals = new(
        "hospitals", "Hospitals (Ministry of Health table)",
        "Hospitals on 31 December under the Ministry of Health, local administrations and the Romanian Academy, as listed in the Ministry of Health's table.",
        "units", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Beds = new(
        "hospital_beds", "Hospital beds (Ministry of Health table)",
        "Beds in those hospitals on 31 December.",
        "beds", Aggregation.Sum, 0, []);

    public string DatasetId => "ro-ms-hospital-beds-county";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Hospitals, Beds];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var periods = new HashSet<string>(StringComparer.Ordinal);
        var countyFiles = new Dictionary<string, List<Observation>>(StringComparer.Ordinal);
        foreach (var (name, licence, source) in Packages)
        {
            var package = await ckan.PackageShowAsync(name, ct);
            CountySeries.RequireLicence(package, licence);
            updated = string.CompareOrdinal(package.MetadataModified, updated) > 0 ? package.MetadataModified : updated;
            var skipped = new List<string>();
            foreach (var resource in package.Resources)
            {
                var kind = KindOf(resource);
                var period = kind switch
                {
                    HospitalFile.Table => PeriodOf(resource.Name ?? "") ?? PeriodOf(Uri.UnescapeDataString(resource.Url)),
                    HospitalFile.UnitList or HospitalFile.CountyFile => ListPeriodOf(resource.Name ?? "") ?? ListPeriodOf(Uri.UnescapeDataString(resource.Url)),
                    _ => null,
                };
                if (period is null && kind == HospitalFile.Table && YearRangeRegex().IsMatch(resource.Name ?? ""))
                {
                    var multi = await context.Raw.GetAsync(source.Id, resource.Url, ct);
                    urls.Add(resource.Url);
                    retrievedAt = multi.RetrievedAt > retrievedAt ? multi.RetrievedAt : retrievedAt;
                    foreach (var (year, rows) in YearBlocks(XlsReader.ReadSheets(multi.ReadAllBytes())[0].Rows))
                    {
                        if (!periods.Add(year))
                        {
                            context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one hospital file for {year}; the {year} columns of '{resource.Name}' ({name}) skipped.", year);
                            continue;
                        }

                        observations.AddRange(ParseTable(rows, year, context));
                    }

                    continue;
                }

                if (period is null)
                {
                    skipped.Add(resource.Name ?? resource.Url);
                    continue;
                }

                // A year comes from one file, or from one file per county (2016).
                var countyFile = kind == HospitalFile.CountyFile;
                if (countyFile ? periods.Contains(period) && !countyFiles.ContainsKey(period) : !periods.Add(period))
                {
                    context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one hospital file for {period}; '{resource.Name}' ({name}) skipped.", period);
                    continue;
                }

                var file = await context.Raw.GetAsync(source.Id, resource.Url, ct);
                urls.Add(resource.Url);
                retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
                var sheets = XlsReader.ReadSheets(file.ReadAllBytes());
                if (countyFile)
                {
                    periods.Add(period);
                    var county = countyFiles.TryGetValue(period, out var list) ? list : countyFiles[period] = [];
                    county.AddRange(ParseCountyFile(sheets[0].Rows, resource.Name ?? "", period, context));
                    continue;
                }

                observations.AddRange(kind == HospitalFile.Table
                    ? ParseTable(sheets[0].Rows, period, context)
                    : ParseUnitList(UnitListSheet(sheets, period), period, context));
            }

            if (skipped.Count > 0)
            {
                context.Issues.Info("source.resource_skipped", $"{skipped.Count} resources of {name} are not a county hospital table or list of units with beds; not read: {string.Join("; ", skipped)}");
            }
        }

        foreach (var (period, county) in countyFiles)
        {
            observations.AddRange(CountyFileTotals(county, period, context));
        }

        if (observations.Count == 0)
        {
            throw new InvalidDataException($"No hospital table read from {string.Join(", ", Packages.Select(p => p.Package))}.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Hospitals and hospital beds by county (Ministry of Health)",
            "Hospitals and hospital beds on 31 December by county, from the Ministry of Health's yearly table on data.gov.ro (published by the ministry, and for 2020–2022 by the National Institute of Public Health, INSP). It covers hospitals under the Ministry of Health, local administrations and the Romanian Academy.",
            Categories.Health, ["health", "hospitals", "hospital beds", "county"],
            [SourceRegistry.MsHospitals.Id, SourceRegistry.MsHospitalsOgl.Id, SourceRegistry.InspHospitals.Id], TemporalResolution.Annual, "Yearly (irregular: the years published)",
            DraftIndicators,
            urls, retrievedAt, updated,
            [
                "The table's owner columns (Ministry of Health, local administration, Romanian Academy) add up to its totals: private hospitals and hospitals of other ministries are not in it.",
                "Years: 2014 and 2024 from the Ministry of Health's yearly table \"SPITALE (UNITĂŢI- PATURI) la 31.XII.YYYY\"; 2015 and 2018 from the ministry's \"Lista unităților cu paturi\" (same scope), whose county subtotal rows are read; 2020, 2021 and 2022 from the same table published by INSP (\"Spitale (unitati-paturi) 2020-2022\", same columns and scope: its owner columns add up to its totals every year). No file for 2017, 2019 or 2023 was found on data.gov.ro (checked 2026-12-04).",
                "2016: beds only, from the 42 files \"Situatia unităţilor sanitare şi paturi in unitati sanitare - 31 decembrie 2016 - <county>\" (one per county; the package's notes say 31 December 2015, its title and every resource name 2016, and the values differ from the 2015 list). Each file's last \"TOTAL JUDEŢ\" row is read: where there are two, the first (\"din care\") also counts hospitals of other ministries (railway, defence), which the other years leave out. The files list hospitals without saying which ones the total covers, so there is no hospital count for 2016, and the national value is the sum of the counties.",
                "2024 is CC BY 4.0 (Ministry of Health, package spitale-unitati-paturi); 2020–2022 are CC BY 4.0 (INSP, package unitati-cu-paturi); 2014, 2015, 2016 and 2018 are OGL-ROU-1.0 (Ministry of Health).",
                "INS's TEMPO series of health units and beds (SAN101B, SAN102C, published per municipality as separate datasets) count units by ownership, private ones included, so their totals differ from this table.",
                "The national value is the table's \"Total Ţară\" row; it is checked against the sum of the counties.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Which kind of hospital file a resource is, from its name (or file name).</summary>
    public enum HospitalFile
    {
        Other,
        Table,
        UnitList,
        CountyFile,
    }

    public static HospitalFile KindOf(CkanResource resource)
    {
        var text = NameNormalizer.Key(resource.Name) + " " + NameNormalizer.Key(Path.GetFileName(Uri.UnescapeDataString(resource.Url)));
        if (!resource.Url.Contains(".xls", StringComparison.OrdinalIgnoreCase))
        {
            return HospitalFile.Other;
        }

        if (text.StartsWith("SPITALE UNITATI PATURI", StringComparison.Ordinal))
        {
            return HospitalFile.Table;
        }

        if (text.StartsWith("SITUATIA UNITATILOR SANITARE SI PATURI", StringComparison.Ordinal))
        {
            return HospitalFile.CountyFile;
        }

        return text.StartsWith("LISTA UNITATILOR CU PATURI", StringComparison.Ordinal) ? HospitalFile.UnitList : HospitalFile.Other;
    }

    /// <summary>
    /// Beds of one county file of 2016 (rows as <see cref="XlsReader"/> returns them): the county is the part of the
    /// resource name after the last " - " ("… 31 decembrie 2016 - Timis"), checked against the sheet's title ("judeţul
    /// T I M I Ş", spaced letters) when there is one; beds are column 2 ("PATURI ÎN SPITALE FĂRĂ ÎNSOŢITORI") of the last
    /// "TOTAL JUDEŢ" row. Public for tests.
    /// </summary>
    public static List<Observation> ParseCountyFile(IReadOnlyList<string[]> rows, string resourceName, string period, BuildContext context)
    {
        var place = resourceName[(resourceName.LastIndexOf(" - ", StringComparison.Ordinal) + 1)..].Trim(' ', '-');
        context.RowsRead++;
        if (CountySeries.MatchCounty(context, place, period) is not { } geoId)
        {
            return [];
        }

        static string Squeezed(string text) => NameNormalizer.Key(text).Replace(" ", "", StringComparison.Ordinal);
        var title = rows.Take(3).SelectMany(r => r).Select(Squeezed).FirstOrDefault(c => c.StartsWith("JUDETUL", StringComparison.Ordinal) || c.StartsWith("MUNICIPIUL", StringComparison.Ordinal));
        var entity = context.Geography.Matcher.Entities.First(e => e.Id == geoId);
        if (title is not null && !title.Contains(Squeezed(entity.Name), StringComparison.Ordinal))
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"'{resourceName}' is titled '{title}', not {entity.Name}; skipped.", period);
            return [];
        }

        if (!rows.Any(r => r.Length > 2 && Squeezed(r[2]).StartsWith("PATURIINSPI", StringComparison.Ordinal)))
        {
            throw new InvalidDataException($"Hospital file {period} for {entity.Name}: no 'PATURI ÎN SPITALE' column.");
        }

        var total = rows.LastOrDefault(r => r.Length > 2 && Squeezed(r[1]).StartsWith("TOTALJUDET", StringComparison.Ordinal));
        if (total is null || !Numbers.TryParseFinite(total[2].Trim(), out var beds) || beds < 0 || beds != Math.Floor(beds))
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"'{resourceName}': no 'TOTAL JUDEŢ' row with a bed count.", period);
            return [];
        }

        return [new Observation(Beds.Id, geoId, period, beds)];
    }

    /// <summary>The county values of a year read from one file per county, plus their sum as the national value.</summary>
    private static List<Observation> CountyFileTotals(List<Observation> county, string period, BuildContext context)
    {
        var duplicates = county.GroupBy(o => o.GeoId).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one file for {string.Join(", ", duplicates)}; none of them published.", period);
            county = county.Where(o => !duplicates.Contains(o.GeoId)).ToList();
        }

        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        context.Issues.Info("source.no_hospital_count", $"Beds only: the per-county files list hospitals without saying which ones the total covers, so no hospital count is published.", period);
        if (county.Count < counties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {county.Count} of {counties} counties have a file; no national value.", period);
            return county;
        }

        return [.. county, new Observation(Beds.Id, context.Geography.CountryCode, period, county.Sum(o => o.Value))];
    }

    /// <summary>"…la 31 decembrie 2018" or "…-31-12-2015.xlsx" → the year.</summary>
    public static string? ListPeriodOf(string text) =>
        ListDateRegex().Match(text) is { Success: true } match ? match.Groups["year"].Value : null;

    /// <summary>The list's sheet of all hospitals ("Spitale"), checked to be titled with the year.</summary>
    private static IReadOnlyList<string[]> UnitListSheet(IReadOnlyList<Worksheet> sheets, string period)
    {
        var sheet = sheets.FirstOrDefault(s => NameNormalizer.Key(s.Name) == "SPITALE")
            ?? throw new InvalidDataException($"List of units with beds {period}: no sheet 'Spitale'.");
        var title = sheet.Rows.Take(8).SelectMany(r => r).FirstOrDefault(c => c.Contains("31 decembrie", StringComparison.OrdinalIgnoreCase)) ?? "";
        if (ListPeriodOf(title) != period)
        {
            throw new InvalidDataException($"List of units with beds {period}: sheet 'Spitale' is titled '{title}'.");
        }

        return sheet.Rows;
    }

    /// <summary>
    /// County subtotals of the list of units with beds (sheet "Spitale"): a "TOTAL" row, then per county a row with an
    /// empty first cell, the county's name, its number of units and beds, followed by its numbered hospitals (not read).
    /// Public for tests.
    /// </summary>
    public static List<Observation> ParseUnitList(IReadOnlyList<string[]> rows, string period, BuildContext context)
    {
        var header = -1;
        for (var r = 0; r < rows.Count && header < 0; r++)
        {
            header = rows[r].Any(c => NameNormalizer.Key(c) == "NR PATURI") ? r : -1;
        }

        if (header < 0)
        {
            throw new InvalidDataException($"List of units with beds {period}: header 'Nr. Paturi' not found.");
        }

        var units = Array.FindIndex(rows[header], c => NameNormalizer.Key(c).StartsWith("NR UNITATI", StringComparison.Ordinal));
        var beds = Array.FindIndex(rows[header], c => NameNormalizer.Key(c) == "NR PATURI");
        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(header + 1))
        {
            var cell = (int column) => column < row.Length ? row[column].Trim() : "";
            if (cell(0).Length > 0 || cell(1).Length == 0 || !Numbers.TryParseFinite(cell(units), out var unitCount))
            {
                // Hospitals (numbered), sections listed under them (no unit count) and blank rows; a "NaN" count is none of them.
                if (cell(0).Length == 0 && cell(1).Length > 0 && Numbers.IsNonFinite(cell(units)))
                {
                    context.Issues.Warning(IssueCodes.ValueInvalid, $"Invalid units '{cell(units)}' for '{cell(1)}'.", period);
                }

                continue;
            }

            context.RowsRead++;
            var name = cell(1);
            var geoId = NameNormalizer.Key(name) == "TOTAL" ? country : CountySeries.MatchCounty(context, name, period);
            if (geoId is null)
            {
                continue;
            }

            if (!seen.Add(geoId))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate subtotal row for {geoId} ('{name}').", period);
                continue;
            }

            if (!Numbers.TryParseFinite(cell(beds), out var bedCount) || unitCount < 0 || bedCount < 0)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"Invalid units '{cell(units)}' or beds '{cell(beds)}' for {geoId}.", period);
                continue;
            }

            result.Add(new Observation(Hospitals.Id, geoId, period, unitCount));
            result.Add(new Observation(Beds.Id, geoId, period, bedCount));
        }

        CheckCoverage(result, seen, period, context);
        return result;
    }

    private static void CheckCoverage(List<Observation> result, HashSet<string> seen, string period, BuildContext context)
    {
        var country = context.Geography.CountryCode;
        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        var found = seen.Count(id => id != country);
        if (found < counties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {found} of {counties} counties in the file.", period);
        }

        if (!seen.Contains(country))
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, "No national total row; no national value.", period);
        }

        CountySeries.CheckNationalTotal(result, Hospitals.Id, country, period, context.Issues);
        CountySeries.CheckNationalTotal(result, Beds.Id, country, period, context.Issues);
    }

    /// <summary>"…la 31.XII.2024.xls" → "2024".</summary>
    public static string? PeriodOf(string text) =>
        YearEndRegex().Match(text) is { Success: true } match ? match.Groups["year"].Value : null;

    /// <summary>Reads the county and national totals of one table (rows as <see cref="XlsReader"/> returns them). Public for tests.</summary>
    public static List<Observation> ParseTable(IReadOnlyList<string[]> rows, string period, BuildContext context)
    {
        var headerRow = -1;
        var nameColumn = -1;
        for (var r = 0; r < rows.Count && headerRow < 0; r++)
        {
            nameColumn = Array.FindIndex(rows[r], c => NameNormalizer.Key(c) == "JUDETUL");
            headerRow = nameColumn >= 0 ? r : -1;
        }

        if (headerRow < 0 || headerRow + 2 >= rows.Count)
        {
            throw new InvalidDataException($"Hospital table {period}: header row with 'JUDEŢUL' not found.");
        }

        // "UNITĂŢI" / "PATURI" share the "JUDEŢUL" row (2014) or are in the next row (2024); "TOTAL" is right below them.
        var labels = Array.FindIndex(rows[headerRow], c => NameNormalizer.Key(c) == "UNITATI") >= 0 ? headerRow : headerRow + 1;
        var units = Array.FindIndex(rows[labels], c => NameNormalizer.Key(c) == "UNITATI");
        var beds = Array.FindIndex(rows[labels], c => NameNormalizer.Key(c) == "PATURI");
        string Sub(int column) => column >= 0 && column < rows[labels + 1].Length ? NameNormalizer.Key(rows[labels + 1][column]) : "";
        if (units < 0 || beds < 0 || Sub(units) != "TOTAL" || Sub(beds) != "TOTAL")
        {
            throw new InvalidDataException($"Hospital table {period}: 'UNITĂŢI'/'PATURI' columns with a 'TOTAL' below not found.");
        }

        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(labels + 2))
        {
            var first = row.Length > 0 ? NameNormalizer.Key(row[0]) : "";
            var name = row.Length > nameColumn ? row[nameColumn].Trim() : "";
            if (first.Length == 0 && name.Length == 0)
            {
                continue;
            }

            string? geoId;
            if (first.StartsWith("TOTAL", StringComparison.Ordinal) || (first.Length == 0 && NameNormalizer.Key(name).StartsWith("TOTAL", StringComparison.Ordinal)))
            {
                geoId = country;
            }
            else if (name.Length == 0 || !int.TryParse(first, NumberStyles.None, CultureInfo.InvariantCulture, out _))
            {
                // Header repeats, notes: nothing to read.
                continue;
            }
            else
            {
                geoId = CountySeries.MatchCounty(context, name, period);
            }

            context.RowsRead++;
            if (geoId is null)
            {
                continue;
            }

            if (!seen.Add(geoId))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate row for {geoId} ('{name}').", period);
                continue;
            }

            foreach (var (indicator, column) in new[] { (Hospitals, units), (Beds, beds) })
            {
                var cell = column < row.Length ? row[column].Trim() : "";
                if (!Numbers.TryParseFinite(cell, out var value) || value < 0 || value != Math.Floor(value))
                {
                    context.Issues.Warning(IssueCodes.ValueInvalid, $"Invalid {indicator.Id} '{cell}' for {geoId}.", period);
                    continue;
                }

                result.Add(new Observation(indicator.Id, geoId, period, value));
            }
        }

        CheckCoverage(result, seen, period, context);
        return result;
    }

    /// <summary>
    /// The year blocks of INSP's workbook: a row with "AN 2020", "AN 2021", "AN 2022" above each block of 13 columns
    /// (units total/urban/rural, beds total/per 1,000/urban/rural, units and beds per owner); each block is returned with the
    /// two leading columns (number, county) as a table <see cref="ParseTable"/> reads. Public for tests.
    /// </summary>
    public static List<(string Year, IReadOnlyList<string[]> Rows)> YearBlocks(IReadOnlyList<string[]> rows)
    {
        var yearRow = rows.Take(10).FirstOrDefault(r => r.Any(c => YearBlockRegex().IsMatch(c.Trim())))
            ?? throw new InvalidDataException("Hospital table 2020-2022: no row with \"AN YYYY\" above the year columns.");
        var starts = Enumerable.Range(0, yearRow.Length).Where(c => YearBlockRegex().IsMatch(yearRow[c].Trim())).ToList();
        var blocks = new List<(string, IReadOnlyList<string[]>)>();
        for (var i = 0; i < starts.Count; i++)
        {
            var start = starts[i];
            // The last block runs to the widest row (the year row may end at its "AN YYYY" cell).
            var end = i + 1 < starts.Count ? starts[i + 1] : rows.Max(r => r.Length);
            var sliced = rows.Select(r => r.Take(2).Concat(Enumerable.Range(start, Math.Max(0, end - start)).Select(c => c < r.Length ? r[c] : "")).ToArray()).ToList();
            blocks.Add((YearBlockRegex().Match(yearRow[start].Trim()).Groups["year"].Value, sliced));
        }

        return blocks;
    }

    [GeneratedRegex(@"^AN\s+(?<year>(19|20)\d{2})$", RegexOptions.IgnoreCase)]
    private static partial Regex YearBlockRegex();

    [GeneratedRegex(@"(19|20)\d{2}\s*-\s*(19|20)\d{2}")]
    private static partial Regex YearRangeRegex();

    [GeneratedRegex(@"31\.XII\.(?<year>(19|20)\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex YearEndRegex();

    [GeneratedRegex(@"31(\s+decembrie\s+|-12-)(?<year>(19|20)\d{2})", RegexOptions.IgnoreCase)]
    private static partial Regex ListDateRegex();
}
