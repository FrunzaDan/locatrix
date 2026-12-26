using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>How a census table lays out its places.</summary>
public enum CensusTableLayout
{
    /// <summary>
    /// One label column (table 1.06.2): ROMANIA, then each county's row (its name, no prefix) followed by its
    /// municipalities, towns and communes, with no empty row between counties; Bucharest is one row at the end.
    /// </summary>
    CountyRows,

    /// <summary>
    /// Three label columns (table 5.29): county (A: "R O M A N I A", "JUDETUL ALBA", "MUNICIPIUL BUCURESTI"), area of
    /// residence (B: "Urban", "Rural" subtotal rows) and locality (C), each row filling one of them.
    /// </summary>
    UrbanRuralColumns,

    /// <summary>
    /// One label column by region (table 5.16): blocks for both sexes, each sex and each area of residence, every block
    /// with macroregions, development regions and their counties. Only the first block ("Ambele sexe") is read, down to
    /// the counties; the table has no municipalities.
    /// </summary>
    Regions,
}

/// <summary>
/// One census table published per UAT (<see cref="CensusTableBuilder"/>): its number on the results page, sheet, layout and
/// columns. <see cref="Indicators"/> are INS's data columns 1 … n in order; <see cref="Identities"/> are the additions INS's
/// columns must satisfy within every row (0-based column indexes: total = sum of parts), checked where nothing is hidden.
/// <see cref="XlsxSheet"/> is the 0-based worksheet of an .xlsx file (the identity tables keep their per-UAT sheet second);
/// <see cref="OneConfidentialIssue"/> reports the confidential cells of all columns in one issue instead of one per column.
/// <see cref="Groups"/> (with <see cref="DataColumns"/>, the table's own number of columns) names the 0-based columns each
/// indicator adds up, when the table has columns that are not published on their own; null: indicator i is column i.
/// </summary>
public sealed record CensusTableSpec(
    string DatasetId,
    string Table,
    string? Sheet,
    CensusTableLayout Layout,
    IReadOnlyList<string> HeaderWords,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<IndicatorDefinition> Indicators,
    IReadOnlyList<(int Total, int[] Parts)> Identities,
    IReadOnlyList<string> Notes,
    int XlsxSheet = 0,
    bool OneConfidentialIssue = false,
    int? DataColumns = null,
    IReadOnlyList<int[]>? Groups = null)
{
    /// <summary>The table's data columns, published or not.</summary>
    public int Columns => DataColumns ?? Indicators.Count;

    /// <summary>The 0-based columns an indicator is made of.</summary>
    public IReadOnlyList<int> ColumnsOf(int indicator) => Groups is null ? [indicator] : Groups[indicator];

    /// <summary>How the build report names a column: by its indicator, or by INS's number when indicators are groups.</summary>
    public string ColumnName(int column) => Groups is null ? Indicators[column].Id : string.Create(CultureInfo.InvariantCulture, $"column {column + 1}");
}

/// <summary>A row of a census table with the rows it must add up to (its localities, or its urban and rural subtotals).</summary>
public sealed record CensusSubtotal(string Where, CensusRow Total, IReadOnlyList<CensusRow> Parts);

/// <summary>
/// One parse of a census table: INS's ROMANIA row, one block per county, the subtotals to check, and the development
/// regions' rows when the table has them. <c>Repairs</c> says what was read otherwise than INS's file labels it (reported).
/// </summary>
public sealed record CensusTableData(
    CensusRow National, IReadOnlyList<CensusBlock> Blocks, IReadOnlyList<CensusSubtotal> Subtotals, IReadOnlyList<CensusRow>? Regions = null,
    IReadOnlyList<string>? Repairs = null);

/// <summary>
/// A table of the final results of the 2021 Population and Housing Census (RPL2021) published per municipality (UAT) on
/// recensamantromania.ro, one indicator per data column (<see cref="CensusTableSpec"/>): table 5.29, active and inactive
/// population (<c>ro-census-2021-activity</c>), and table 1.06.2, residents by place of birth (<c>ro-census-2021-birthplace</c>).
/// Counties are INS's county rows and the country INS's ROMANIA row; Locatrix sums nothing, it checks that every row adds
/// up. Places are matched by name within their county (<see cref="UatNameMatcher.Match"/>). <c>*</c> = confidential
/// (no value, reported), <c>-</c> = none (0).
/// </summary>
public sealed partial class CensusTableBuilder(CensusTableSpec spec) : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>The flag of a group in which INS hides a cell: the value is the sum of the cells it shows.</summary>
    public const string AtLeastFlag = "at_least";

    public const string AtLeastLabel = "the true value may be slightly higher: INS hides a very small number in one of the groups added up here";

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Id)];

    public CensusTableSpec Spec => spec;

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var sourceId = SourceRegistry.InsCensus.Id;
        var page = await context.Raw.GetAsync(sourceId, CensusAgeBuilder.ResultsPage, ct);
        var url = FindTableFile(await File.ReadAllTextAsync(page.Path, ct), spec.Table);
        var file = await context.Raw.GetAsync(sourceId, url, ct);
        var rows = url.EndsWith(".xls", StringComparison.OrdinalIgnoreCase)
            ? SheetOf(XlsReader.ReadSheets(file.ReadAllBytes()), spec).Rows
            : spec.XlsxSheet == 0 ? XlsxReader.ReadFirstSheet(file.ReadAllBytes()) : XlsxReader.StreamRows(file.Path, spec.XlsxSheet).ToList();
        context.RowsRead = rows.Count;

        var table = Read(rows, spec, context.Geography);
        var observations = Match(table, spec, context.Geography, context.Issues);

        var notes = spec.Layout == CensusTableLayout.Regions
            ? new[]
            {
                "Every value is INS's: counties, development regions and the country from their rows. Clar checks that counties add up to their region, regions to the country, and the columns of every row to its totals.",
            }
            :
            [
                "Every value is INS's: municipalities from their rows, counties from INS's county rows, the country from the ROMANIA row. Clar checks that municipalities add up to their county, counties to the country, and the columns of every row to its totals.",
                "INS hides some small values as confidential (\"*\"); those values are left out, the rest of the row is kept.",
                "Places are matched by name within their county, because the table gives no SIRUTA codes. Bucharest is a single row (one UAT, sectors not given).",
            ];
        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [sourceId, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "Every 10 years (census)",
            spec.Indicators, [CensusAgeBuilder.ResultsPage, url], file.RetrievedAt, null,
            [
                .. spec.Notes,
                "Reference moment: 1 December 2021. The period 2021 is the census year." + (CensusAgeBuilder.UploadMonth(url) is { } month ? $" INS uploaded this file in {month}." : ""),
                .. notes,
            ],
            observations.Any(o => o.Flag == AtLeastFlag) ? new Dictionary<string, string>(StringComparer.Ordinal) { [AtLeastFlag] = AtLeastLabel } : null);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The link to a final-results table on the census results page: the file named after the table number, with or
    /// without "Tabel-"/"Tabel_"/"RPL2021_" before it ("1.06_1.06.1-si-1.06.2.xls", "Tabel_5.29.xlsx"). Exactly one.
    /// </summary>
    public static string FindTableFile(string html, string table)
    {
        var pattern = new Regex(
            "href=\"(https://www\\.recensamantromania\\.ro/wp-content/uploads/[^\"]*/(?:RPL2021_)?(?:Tabel[-_.])?" + Regex.Escape(table) + "(?:[-_][^\"/]*)?\\.xlsx?)\"",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant | RegexOptions.NonBacktracking);
        var links = pattern.Matches(html).Select(m => m.Groups[1].Value).Distinct(StringComparer.Ordinal).ToList();
        return links.Count == 1
            ? links[0]
            : throw new InvalidDataException($"Census results page: expected one link to table {table}, found {links.Count}.");
    }

    /// <summary>Reads the table's rows into the national row, the county blocks and the subtotals to check.</summary>
    public static CensusTableData Read(IReadOnlyList<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        var start = DataStart(rows, spec);
        var data = rows.Skip(start).TakeWhile(r => !IsFooter(Cell(r, 0))).Where(r => !r.All(string.IsNullOrWhiteSpace)).ToList();
        return spec.Layout switch
        {
            CensusTableLayout.CountyRows => ReadCountyRows(data, spec, geography),
            CensusTableLayout.Regions => ReadRegions(data, spec, geography),
            _ => ReadUrbanRural(data, spec, geography),
        };
    }

    /// <summary>
    /// The first block of a <see cref="CensusTableLayout.Regions"/> table: "ROMANIA" (no values), "Ambele sexe" (the
    /// national row), then macroregions (skipped), regions and their counties, up to the block of the first sex.
    /// </summary>
    private static CensusTableData ReadRegions(List<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        if (rows.Count < 2 || Compact(Cell(rows[0], 0)) != "ROMANIA" || NameNormalizer.Key(Cell(rows[1], 0)) != "AMBELE SEXE")
        {
            throw new InvalidDataException($"Census table {spec.Table}: the first rows are not ROMANIA and 'Ambele sexe'.");
        }

        var national = ParseRow(rows[1], 1, spec);
        var regions = new List<(CensusRow Row, List<CensusRow> Counties)>();
        foreach (var row in rows.Skip(2).TakeWhile(r => NameNormalizer.Key(Cell(r, 0)) != "MASCULIN"))
        {
            var label = Cell(row, 0);
            if (NameNormalizer.Key(label).StartsWith("MACROREGIUNEA", StringComparison.Ordinal))
            {
                continue;
            }

            if (geography.Matcher.MatchName(GeoLevels.Nuts2, label).Entity is not null)
            {
                regions.Add((ParseRow(row, 1, spec), []));
                continue;
            }

            if (regions.Count == 0)
            {
                throw new InvalidDataException($"Census table {spec.Table}: '{label}' comes before any development region.");
            }

            regions[^1].Counties.Add(ParseRow(row, 1, spec));
        }

        return new CensusTableData(
            national,
            [.. regions.SelectMany(r => r.Counties).Select(c => new CensusBlock(c, []))],
            [
                .. regions.Select(r => new CensusSubtotal(r.Row.Label, r.Row, r.Counties)),
                new CensusSubtotal("ROMANIA regions", national, [.. regions.Select(r => r.Row)]),
            ],
            [.. regions.Select(r => r.Row)]);
    }

    private static CensusTableData ReadCountyRows(List<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        if (rows.Count == 0 || Compact(Cell(rows[0], 0)) != "ROMANIA")
        {
            throw new InvalidDataException($"Census table {spec.Table}: the first row is not ROMANIA.");
        }

        var national = ParseRow(rows[0], 1, spec);
        var blocks = new List<CensusBlock>();
        CensusRow? county = null;
        var localities = new List<CensusRow>();
        for (var i = 1; i < rows.Count; i++)
        {
            var row = rows[i];
            var label = Cell(row, 0);
            // A county that is one UAT (Bucharest) may be listed twice, as the county row and as its one locality row.
            var repeatsCounty = county is not null && localities.Count == 0 && label == county.Label;
            if (!repeatsCounty && IsCountyRow(label, i + 1 < rows.Count ? Cell(rows[i + 1], 0) : null, geography))
            {
                if (county is not null)
                {
                    blocks.Add(new CensusBlock(county, localities));
                }

                (county, localities) = (ParseRow(row, 1, spec), []);
            }
            else
            {
                localities.Add(county is null
                    ? throw new InvalidDataException($"Census table {spec.Table}: '{label}' comes before any county row.")
                    : ParseRow(row, 1, spec));
            }
        }

        if (county is not null)
        {
            blocks.Add(new CensusBlock(county, localities));
        }

        return new CensusTableData(national, blocks, [.. blocks.Where(b => b.Localities.Count > 0).Select(b => new CensusSubtotal(b.County.Label, b.County, b.Localities))]);
    }

    /// <summary>
    /// A county row of a <see cref="CensusTableLayout.CountyRows"/> table: a county's name without an administrative
    /// prefix ("ALBA") followed by the county's first city or town (INS lists municipalities and towns first, so a commune
    /// named like a county, such as Călărași in Botoșani, is not taken for one), or the one row of a county that is a
    /// single UAT ("MUNICIPIUL BUCURESTI").
    /// </summary>
    private static bool IsCountyRow(string label, string? next, GeographyReference geography)
    {
        if (geography.Matcher.MatchName(GeoLevels.Nuts3, label).Entity is not { } county)
        {
            return false;
        }

        if (geography.AtLevel(GeoLevels.Lau).Count(e => e.ParentId == county.Id) == 1)
        {
            return true;
        }

        var nextKey = NameNormalizer.Key(next);
        return NameNormalizer.KeyWithoutPrefix(label) == NameNormalizer.Key(label)
               && (nextKey.StartsWith("MUNICIPIUL ", StringComparison.Ordinal) || nextKey.StartsWith("ORAS ", StringComparison.Ordinal));
    }

    /// <summary>
    /// The rows of a <see cref="CensusTableLayout.UrbanRuralColumns"/> table. One slip of INS's is repaired: in table 5.30
    /// Galați's row is labelled "b" and its name stands on the "Urban" row below it (read 2026-12-26).
    /// </summary>
    private static CensusTableData ReadUrbanRural(List<string[]> rows, CensusTableSpec spec, GeographyReference geography)
    {
        var repairs = new List<string>();
        CensusRow? national = null;
        var blocks = new List<CensusBlock>();
        var subtotals = new List<CensusSubtotal>();
        CensusRow? county = null;
        var countyParts = new List<CensusRow>(); // its Urban and Rural rows
        var localities = new List<CensusRow>();
        CensusRow? area = null;
        var areaParts = new List<CensusRow>();

        void CloseArea()
        {
            if (area is not null && areaParts.Count > 0)
            {
                subtotals.Add(new CensusSubtotal($"{county?.Label ?? "ROMANIA"} {area.Label}", area, areaParts));
            }

            (area, areaParts) = (null, []);
        }

        void CloseCounty()
        {
            CloseArea();
            if (county is not null)
            {
                blocks.Add(new CensusBlock(county, localities));
                if (countyParts.Count > 0)
                {
                    subtotals.Add(new CensusSubtotal($"{county.Label} urban + rural", county, countyParts));
                }
            }
            else if (national is not null && countyParts.Count > 0)
            {
                subtotals.Add(new CensusSubtotal("ROMANIA urban + rural", national, countyParts));
            }

            (county, countyParts, localities) = (null, [], []);
        }

        foreach (var row in rows)
        {
            var (place, areaLabel, locality) = (Cell(row, 0), Cell(row, 1), Cell(row, 2));
            if (place.Length > 0 && areaLabel.Length > 0 && locality.Length == 0
                && county is not null && area is null && countyParts.Count == 0
                && geography.Matcher.MatchName(GeoLevels.Nuts3, county.Label).Entity is null
                && geography.Matcher.MatchName(GeoLevels.Nuts3, place).Entity is not null)
            {
                repairs.Add($"the row labelled '{county.Label}' is {place}: INS wrote the county's name on its '{areaLabel}' row");
                (county, place) = (county with { Label = place }, "");
            }

            var filled = new[] { place, areaLabel, locality }.Count(c => c.Length > 0);
            if (filled != 1)
            {
                throw new InvalidDataException($"Census table {spec.Table}: a row fills {filled} of the label columns A–C ('{place}', '{areaLabel}', '{locality}').");
            }

            if (place.Length > 0)
            {
                CloseCounty();
                var parsed = ParseRow(row, 3, spec);
                if (national is null)
                {
                    national = Compact(place) == "ROMANIA"
                        ? parsed
                        : throw new InvalidDataException($"Census table {spec.Table}: the first row is not ROMANIA.");
                }
                else
                {
                    county = parsed;
                }
            }
            else if (areaLabel.Length > 0)
            {
                CloseArea();
                area = ParseRow(row, 3, spec);
                countyParts.Add(area);
            }
            else if (area is null || county is null)
            {
                throw new InvalidDataException($"Census table {spec.Table}: locality '{locality}' comes before a county and an Urban/Rural row.");
            }
            else
            {
                var parsed = ParseRow(row, 3, spec);
                areaParts.Add(parsed);
                localities.Add(parsed);
            }
        }

        CloseCounty();
        return new CensusTableData(national ?? throw new InvalidDataException($"Census table {spec.Table}: no ROMANIA row."), blocks, subtotals, Repairs: repairs);
    }

    /// <summary>
    /// Turns the table into observations of <paramref name="period"/> (the census year), matching counties and UATs and
    /// checking every total INS gives.
    /// </summary>
    public static List<Observation> Match(
        CensusTableData table, CensusTableSpec spec, GeographyReference geography, IssueLog issues, string period = CensusAgeBuilder.Period)
    {
        var observations = new List<Observation>();
        var matchedUats = new HashSet<string>(StringComparer.Ordinal);
        var hidden = new Dictionary<string, List<string>>(StringComparer.Ordinal); // indicator → places with a "*"
        var countySums = new double[spec.Columns];
        var countyCount = 0;
        var gaps = new List<CensusGap>(); // UAT rows whose published parts fall short of their total
        var hiddenTotals = new List<string>(); // UAT rows whose total itself is confidential
        var uatRows = 0;
        var atLeast = 0; // values of a group with a hidden cell
        var hiddenInCounties = new double[spec.Columns]; // per column: county rows minus their UAT rows, where a UAT cell is hidden

        void Add(CensusRow row, string geoId, string name, bool uat = false)
        {
            CheckIdentities(row, name, spec, issues);
            if (uat)
            {
                uatRows++;
                foreach (var (total, parts) in spec.Identities.Where(x => x.Parts.Any(p => row.Values[p] is null)))
                {
                    if (row.Values[total] is not { } t)
                    {
                        hiddenTotals.Add($"{name} {geoId}");
                        continue;
                    }

                    gaps.Add(new CensusGap(geoId, name, spec.ColumnName(total), t - parts.Sum(p => row.Values[p] ?? 0), t));
                }
            }

            for (var i = 0; i < spec.Indicators.Count; i++)
            {
                var cells = spec.ColumnsOf(i).Select(c => row.Values[c]).ToList();
                if (cells.Any(c => c is not null))
                {
                    observations.Add(new Observation(
                        spec.Indicators[i].Id, geoId, period, cells.Sum(c => c ?? 0), cells.Contains(null) ? AtLeastFlag : null));
                    atLeast += cells.Contains(null) ? 1 : 0;
                }
                else
                {
                    (hidden.TryGetValue(spec.Indicators[i].Id, out var list) ? list : hidden[spec.Indicators[i].Id] = []).Add(name);
                }
            }
        }

        foreach (var repair in table.Repairs ?? [])
        {
            issues.Info("source.label_repaired", $"Census table {spec.Table}: {repair}.");
        }

        foreach (var subtotal in table.Subtotals)
        {
            CheckSums(subtotal, spec, issues);
        }

        foreach (var block in table.Blocks)
        {
            if (geography.Matcher.MatchName(GeoLevels.Nuts3, block.County.Label).Entity is not { } county)
            {
                issues.Warning(IssueCodes.GeoUnmatched,
                    $"County '{block.County.Label}' matches no county; its row and {block.Localities.Count} localities are left out.");
                continue;
            }

            countyCount++;
            for (var i = 0; i < spec.Columns; i++)
            {
                countySums[i] += block.County.Values[i] ?? double.NaN;
                if (block.County.Values[i] is { } countyValue && block.Localities.Any(l => l.Values[i] is null))
                {
                    hiddenInCounties[i] += countyValue - block.Localities.Sum(l => l.Values[i] ?? 0);
                }
            }

            Add(block.County, county.Id, county.Name);
            if (table.Regions is not null)
            {
                continue; // the table stops at the counties
            }

            var uats = geography.AtLevel(GeoLevels.Lau).Where(e => e.ParentId == county.Id).ToList();
            if (block.Localities.Count == 0 && uats.Count == 1)
            {
                // Bucharest: the county is one UAT and INS gives one row for both.
                issues.Info("geo.single_uat_county", $"{county.Name} is one UAT ({uats[0].Id}); INS's single row is used for both.", county.Id);
                Add(block.County, uats[0].Id, uats[0].Name, uat: true);
                matchedUats.Add(uats[0].Id);
                continue;
            }

            foreach (var locality in block.Localities)
            {
                var match = MatchLocality(geography, county, locality.Label, issues);
                if (match.Entity is not { } uat)
                {
                    continue;
                }

                if (!matchedUats.Add(uat.Id))
                {
                    issues.Warning(IssueCodes.DuplicateObservation, $"'{locality.Label}' ({county.Name}) is a second row for {uat.Id}; left out.", county.Id);
                    continue;
                }

                if (match.Kind != MatchKind.Exact)
                {
                    issues.Info(IssueCodes.GeoFuzzyMatch, $"'{locality.Label}' ({county.Name}) matched {uat.Id} ({uat.Name}) by {match.Kind.ToString().ToLowerInvariant()}.", county.Id);
                }

                Add(locality, uat.Id, $"{uat.Name} ({county.Name})", uat: true);
            }
        }

        foreach (var row in table.Regions ?? [])
        {
            var region = geography.Matcher.MatchName(GeoLevels.Nuts2, row.Label).Entity!;
            Add(row, region.Id, region.Name);
        }

        var unlisted = table.Regions is not null
            ? []
            : geography.AtLevel(GeoLevels.Lau).Where(e => !matchedUats.Contains(e.Id)).Select(e => $"{e.Name} ({e.Id})").ToList();
        if (unlisted.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched,
                $"{unlisted.Count} UATs have no row in census table {spec.Table} and no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        if (countyCount != counties)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"Census table {spec.Table} has {countyCount} matched counties; the geography has {counties}.");
        }

        for (var i = 0; i < spec.Columns; i++)
        {
            if (table.National.Values[i] is { } value && Math.Abs(countySums[i] - value) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid,
                    $"Column {i + 1}: the national value ({Format(value)}) differs from the sum of the county rows ({Format(countySums[i])}).");
            }
        }

        Add(table.National, geography.CountryCode, "ROMANIA");
        CensusConfidentialGaps.Report(spec, gaps, hiddenTotals, uatRows, hiddenInCounties, issues);
        if (atLeast > 0)
        {
            issues.Info("value.at_least", $"{atLeast} values add up columns of which INS hides at least one (\"*\"); each is the sum of the cells INS shows, flagged {AtLeastFlag}.");
        }

        if (spec.OneConfidentialIssue && hidden.Count > 0)
        {
            var cells = hidden.Values.Sum(p => p.Count);
            var places = hidden.Values.SelectMany(p => p).Distinct(StringComparer.Ordinal).Count();
            issues.Info("value.confidential",
                $"{cells} confidential cells (\"*\") in {hidden.Count} columns across {places} places have no value and are left out: " +
                string.Join(", ", hidden.OrderBy(h => h.Key, StringComparer.Ordinal).Select(h => $"{h.Key} {h.Value.Count}")));
            return observations;
        }

        foreach (var (indicator, places) in hidden.OrderBy(h => h.Key, StringComparer.Ordinal))
        {
            issues.Info("value.confidential",
                $"{indicator}: {places.Count} places have a confidential value (\"*\") and no value: {string.Join(", ", places.Take(10))}{(places.Count > 10 ? ", …" : "")}");
        }

        return observations;
    }

    /// <summary>
    /// <see cref="UatNameMatcher.Match"/>, after one repair: table 1.06.2 drops the letter I after Ț in some names
    /// (the file stores "CERU-BACAINȚ", "VADU MOȚLOR", "GALAȚI BISTRIȚEI" for Galații Bistriței; checked in its bytes, 2026-12-04). A name that matches
    /// no UAT is tried with an I after each Ț, and taken only when that gives exactly one UAT of the county (reported).
    /// </summary>
    private static GeoMatch MatchLocality(GeographyReference geography, GeoEntity county, string label, IssueLog issues)
    {
        if (geography.Matcher.MatchName(GeoLevels.Lau, label, county.Id).Entity is null)
        {
            var positions = label.Select((c, i) => (c, i)).Where(x => x.c is 'Ț' or 'Ţ').Select(x => x.i).ToList();
            var candidates = positions.Select(i => label.Insert(i + 1, "I"))
                .Append(positions.OrderDescending().Aggregate(label, (text, i) => text.Insert(i + 1, "I")))
                .Select(name => geography.Matcher.MatchName(GeoLevels.Lau, name, county.Id).Entity)
                .Where(e => e is not null)
                .DistinctBy(e => e!.Id)
                .ToList();
            if (positions.Count > 0 && candidates.Count == 1 && candidates[0] is { } uat)
            {
                issues.Info(IssueCodes.GeoFuzzyMatch,
                    $"'{label}' ({county.Name}) is {uat.Id} ({uat.Name}) with the letter I restored after Ț; the table drops it in some names.", county.Id);
                return new GeoMatch(MatchKind.Exact, uat, label);
            }
        }

        return UatNameMatcher.Match(geography, county, label, issues);
    }

    /// <summary>Within a row, every total INS gives must equal the sum of its parts (checked when none is hidden).</summary>
    private static void CheckIdentities(CensusRow row, string name, CensusTableSpec spec, IssueLog issues)
    {
        foreach (var (total, parts) in spec.Identities)
        {
            if (row.Values[total] is { } t && parts.All(p => row.Values[p] is not null))
            {
                var sum = parts.Sum(p => row.Values[p]!.Value);
                if (Math.Abs(sum - t) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid,
                        $"{name}: columns {string.Join(" + ", parts.Select(p => p + 1))} ({Format(sum)}) differ from column {total + 1} ({Format(t)}).");
                }
            }
        }
    }

    /// <summary>A row must equal the sum of its parts, for every column with no hidden value.</summary>
    private static void CheckSums(CensusSubtotal subtotal, CensusTableSpec spec, IssueLog issues)
    {
        for (var i = 0; i < spec.Columns; i++)
        {
            if (subtotal.Total.Values[i] is { } value && subtotal.Parts.All(p => p.Values[i] is not null))
            {
                var sum = subtotal.Parts.Sum(p => p.Values[i]!.Value);
                if (Math.Abs(sum - value) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid,
                        $"{subtotal.Where} column {i + 1}: INS's row ({Format(value)}) differs from the sum of its {subtotal.Parts.Count} parts ({Format(sum)}).");
                }
            }
        }
    }

    /// <summary>
    /// The row after the column-number row ("A" [, "B", "C"], "1" … n), checked against the table number in the title and
    /// the header words of the columns the indicators come from.
    /// </summary>
    private static int DataStart(IReadOnlyList<string[]> rows, CensusTableSpec spec)
    {
        var labels = spec.Layout == CensusTableLayout.UrbanRuralColumns ? new[] { "A", "B", "C" } : ["A"];
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (labels.Select((l, c) => Cell(row, c) == l).All(x => x)
                && Enumerable.Range(1, spec.Columns).All(c => Cell(row, labels.Length + c - 1) == c.ToString(CultureInfo.InvariantCulture)))
            {
                var header = string.Join(" | ", rows.Take(i).SelectMany(r => r).Select(c => NameNormalizer.Key(c).Replace(" ", "", StringComparison.Ordinal)));
                var missing = spec.HeaderWords.Where(w => !header.Contains(NameNormalizer.Key(w).Replace(" ", "", StringComparison.Ordinal), StringComparison.Ordinal)).ToList();
                if (missing.Count > 0)
                {
                    throw new InvalidDataException($"Census table {spec.Table}: unexpected header (missing: {string.Join(", ", missing)}).");
                }

                return i + 1;
            }
        }

        throw new InvalidDataException($"Census table {spec.Table}: no column-number row ({string.Join(", ", labels)}, 1 … {spec.Columns}).");
    }

    private static CensusRow ParseRow(string[] row, int firstValue, CensusTableSpec spec)
    {
        var values = new double?[spec.Columns];
        var label = string.Join(" ", Enumerable.Range(0, firstValue).Select(c => Cell(row, c)).Where(c => c.Length > 0));
        for (var c = 0; c < spec.Columns; c++)
        {
            values[c] = ParseCount(Cell(row, firstValue + c), spec.Table, label, c + 1);
        }

        return new CensusRow(label, values);
    }

    /// <summary>One cell of a census table: a count, <c>-</c> (none, 0) or <c>*</c> (confidential, null). Anything else stops the step.</summary>
    internal static double? ParseCount(string text, string table, string label, int column) => text switch
    {
        "*" or "**" => null, // "**" is one typo of "*" in table 2.03 (Țăndărei, Czech), read as confidential
        "-" => 0,
        _ when Numbers.TryParseFinite(text, out var v) && v >= 0 && v == Math.Floor(v) => v,
        _ => throw new InvalidDataException($"Census table {table}: '{label}' column {column} holds '{text}', not a count."),
    };

    private static Worksheet SheetOf(IReadOnlyList<Worksheet> sheets, CensusTableSpec spec) =>
        sheets.SingleOrDefault(s => spec.Sheet is not null && NameNormalizer.Key(s.Name).Contains(spec.Sheet, StringComparison.Ordinal))
        ?? throw new InvalidDataException($"Census table {spec.Table}: no sheet '{spec.Sheet}' (sheets: {string.Join(", ", sheets.Select(s => s.Name))}).");

    /// <summary>"R O M A N I A" → "ROMANIA".</summary>
    private static string Compact(string label) => NameNormalizer.Key(label).Replace(" ", "", StringComparison.Ordinal);

    private static bool IsFooter(string label) =>
        NameNormalizer.Key(label).StartsWith("SURSA", StringComparison.Ordinal) || label.TrimStart().StartsWith('*');

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

    private static string Format(double? value) => value?.ToString("0.##", CultureInfo.InvariantCulture) ?? "*";
}
