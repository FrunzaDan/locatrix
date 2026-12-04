using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>A row of an INS census table: its label and its numbers (null where INS marks the value confidential, "*").</summary>
public sealed record CensusRow(string Label, IReadOnlyList<double?> Values);

/// <summary>One county of a census table: the county's own row, then its municipalities, towns and communes.</summary>
public sealed record CensusBlock(CensusRow County, IReadOnlyList<CensusRow> Localities);

/// <summary>
/// Resident population on 1 December 2021 by broad age group per municipality (UAT), from table 1.03 of the final
/// results of the 2021 Population and Housing Census (RPL2021) on recensamantromania.ro. INS publishes 5-year age bands;
/// the broad groups (0–14, 15–64, 65+) are sums of INS's bands. County values are INS's county rows and the national
/// value is INS's ROMANIA row (sheet 1.03.1); nothing is summed across places. The table names places without SIRUTA
/// codes, so UATs are matched by name within their county; anything unmatched is reported, never dropped silently.
/// </summary>
public sealed partial class CensusAgeBuilder : IDatasetBuilder
{
    public const string ResultsPage = "https://www.recensamantromania.ro/rezultate-rpl-2021/rezultate-definitive/";

    /// <summary>The census year; the reference moment is 1 December 2021, 00:00.</summary>
    public const string Period = "2021";

    /// <summary>INS's age bands in table 1.03: 0–4, 5–9 … 80–84, 85 and over.</summary>
    public const int AgeBands = 18;

    public static readonly IndicatorDefinition Resident = new(
        "resident_population", "Resident population (census 2021)",
        "Usually resident population on 1 December 2021 (census reference moment): people living in the place for at least 12 months, whatever their legal domicile.",
        "persons", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Age0To14 = new(
        "population_0_14", "Residents aged 0–14",
        "Usually resident population aged 0 to 14 on 1 December 2021: sum of INS's age bands 0–4, 5–9 and 10–14.",
        "persons", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Age15To64 = new(
        "population_15_64", "Residents aged 15–64",
        "Usually resident population aged 15 to 64 on 1 December 2021: sum of INS's ten 5-year age bands from 15–19 to 60–64.",
        "persons", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Age65Plus = new(
        "population_65_plus", "Residents aged 65 and over",
        "Usually resident population aged 65 and over on 1 December 2021: sum of INS's age bands 65–69, 70–74, 75–79, 80–84 and 85 and over.",
        "persons", Aggregation.Sum, 0, []);

    /// <summary>Broad age groups as ranges of INS's bands (index 0 = 0–4 years).</summary>
    public static readonly IReadOnlyList<(IndicatorDefinition Indicator, int First, int Last)> BroadGroups =
        [(Age0To14, 0, 2), (Age15To64, 3, 12), (Age65Plus, 13, 17)];

    /// <summary>
    /// Census names that differ from the SIRUTA name of the same UAT (checked 2026-12-02 against SIRUTA 2026 and TEMPO's
    /// locality labels; tables 1.03 and 7.12): county id and normalised census name → UAT id and the reason, which is reported with the match.
    /// </summary>
    public static readonly IReadOnlyDictionary<(string County, string Key), (string UatId, string Reason)> Renamed =
        new Dictionary<(string, string), (string, string)>
        {
            [("RO121", "ANTREGALDE")] = ("RO_4981", "SIRUTA spells it Întregalde (4981)"),
            [("RO121", "RAMETEA")] = ("RO_6592", "SIRUTA spells it Rimetea; TEMPO labels it 6592 RAMETEA"),
            [("RO111", "ABRAMUT")] = ("RO_27169", "the commune was renamed Petreu after the census (Senate bill L684/2022); SIRUTA 27169 still holds the village Abrămuț (27178)"),
            [("RO113", "RASCA")] = ("RO_59238", "SIRUTA spells it Rișca; TEMPO labels it 59238 RASCA (table 7.12)"),
        };

    public string DatasetId => "ro-census-2021-uat";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Resident, Age0To14, Age15To64, Age65Plus];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var sourceId = SourceRegistry.InsCensus.Id;
        var page = await context.Raw.GetAsync(sourceId, ResultsPage, ct);
        var url = FindTable(await File.ReadAllTextAsync(page.Path, ct), "1.03");
        var file = await context.Raw.GetAsync(sourceId, url, ct);
        var sheets = XlsReader.ReadSheets(file.ReadAllBytes());

        var countrySheet = Sheet(sheets, "1 03 1");
        var uatSheet = Sheet(sheets, "1 03 2");
        context.RowsRead = countrySheet.Rows.Count + uatSheet.Rows.Count;

        var national = ReadNational(countrySheet.Rows);
        var blocks = ReadBlocks(uatSheet.Rows);
        var observations = Match(blocks, national, context.Geography, context.Issues);

        var draft = new DatasetDraft(
            DatasetId,
            "Census 2021: resident population by age group per municipality (UAT)",
            "Usually resident population on 1 December 2021 and its broad age groups (0–14, 15–64, 65 and over) for every municipality, town and commune (UAT), with INS's county and national figures. From the final results of the 2021 Population and Housing Census.",
            Categories.Demographics, ["population", "census", "age", "ageing", "uat"],
            [sourceId, SourceRegistry.InsSiruta.Id], TemporalResolution.Snapshot, "Every 10 years (census)",
            DraftIndicators, [ResultsPage, url], file.RetrievedAt, null,
            [
                "INS, Recensământul populației și locuințelor din anul 2021 (RPL2021), date definitive: table 1.03, \"Populația rezidentă pe sexe și grupe de vârstă\" (sheets 1.03.1 and 1.03.2).",
                "Reference moment: 1 December 2021. The period 2021 is the census year." + (UploadMonth(url) is { } month ? $" INS uploaded this file in {month}." : ""),
                "Resident population counts people where they usually live (at least 12 months), unlike the population by domicile (dataset ro-population-uat), which counts legal addresses and includes many people living abroad.",
                "The broad age groups are sums of INS's 5-year age bands, made by Locatrix. County values are INS's county rows and the national value is INS's ROMANIA row.",
                "INS hides some small values as confidential (\"*\"). A UAT with a hidden band has no value for the broad age group that contains it; its resident population is still given.",
                "Places are matched by name within their county, because the table gives no SIRUTA codes. Bucharest is a single row (one UAT, sectors not given).",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The link to a final-results table on the census results page, e.g. table "1.03" → its .xls/.xlsx file.</summary>
    public static string FindTable(string html, string table)
    {
        var pattern = new Regex(
            "href=\"(https://www\\.recensamantromania\\.ro/wp-content/uploads/[^\"]*Tabel-" + Regex.Escape(table) + "[^\"]*\\.xlsx?)\"",
            RegexOptions.IgnoreCase | RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
        var links = pattern.Matches(html).Select(m => m.Groups[1].Value).Distinct(StringComparer.Ordinal).ToList();
        return links.Count == 1
            ? links[0]
            : throw new InvalidDataException($"Census results page: expected one link to table {table}, found {links.Count}.");
    }

    /// <summary>
    /// Reads sheet 1.03.2: after the column-number row ("A", "1", "2" …), blocks separated by empty rows, each a county
    /// row followed by its localities. Each row has the total (column 1) and the <see cref="AgeBands"/> bands.
    /// </summary>
    public static IReadOnlyList<CensusBlock> ReadBlocks(IReadOnlyList<string[]> rows)
    {
        var start = DataStart(rows);
        var blocks = new List<CensusBlock>();
        CensusRow? county = null;
        var localities = new List<CensusRow>();
        foreach (var row in rows.Skip(start))
        {
            var label = Cell(row, 0);
            if (row.All(string.IsNullOrWhiteSpace) || IsFooter(label))
            {
                if (county is not null)
                {
                    blocks.Add(new CensusBlock(county, localities));
                }

                (county, localities) = (null, []);
                if (IsFooter(label))
                {
                    break;
                }

                continue;
            }

            var parsed = ParseRow(row);
            if (county is null)
            {
                county = parsed;
            }
            else
            {
                localities.Add(parsed);
            }
        }

        if (county is not null)
        {
            blocks.Add(new CensusBlock(county, localities));
        }

        return blocks;
    }

    /// <summary>INS's ROMANIA row of sheet 1.03.1 (the first one: both sexes, urban and rural).</summary>
    public static CensusRow ReadNational(IReadOnlyList<string[]> rows) =>
        rows.Skip(DataStart(rows)).Where(r => NameNormalizer.Key(Cell(r, 0)) == "ROMANIA").Select(ParseRow).FirstOrDefault()
        ?? throw new InvalidDataException("Census table 1.03.1: no ROMANIA row.");

    /// <summary>Turns the blocks into observations, matching counties and UATs and checking every total INS gives.</summary>
    public static List<Observation> Match(IReadOnlyList<CensusBlock> blocks, CensusRow national, GeographyReference geography, IssueLog issues)
    {
        var observations = new List<Observation>();
        var matchedUats = new HashSet<string>(StringComparer.Ordinal);
        var countySums = new double[1 + AgeBands];
        var countyCount = 0;
        CheckBands(national, "ROMANIA", issues);

        foreach (var block in blocks)
        {
            var countyMatch = geography.Matcher.MatchName(GeoLevels.Nuts3, block.County.Label);
            if (countyMatch.Entity is not { } county)
            {
                issues.Warning(IssueCodes.GeoUnmatched,
                    $"County '{block.County.Label}' matches no county; its row and {block.Localities.Count} localities are left out.");
                continue;
            }

            countyCount++;
            for (var i = 0; i < countySums.Length; i++)
            {
                countySums[i] += block.County.Values[i] ?? double.NaN;
            }

            CheckBands(block.County, county.Name, issues);
            observations.AddRange(ObservationsOf(block.County, county.Id, county.Name, issues));

            var uats = geography.AtLevel(GeoLevels.Lau).Where(e => e.ParentId == county.Id).ToList();
            if (block.Localities.Count == 0 && uats.Count == 1)
            {
                // Bucharest: the county is one UAT and INS gives one row for both.
                issues.Info("geo.single_uat_county", $"{county.Name} is one UAT ({uats[0].Id}); INS's single row is used for both.", county.Id);
                observations.AddRange(ObservationsOf(block.County, uats[0].Id, uats[0].Name, issues));
                matchedUats.Add(uats[0].Id);
                continue;
            }

            CheckCountySums(block, county.Name, issues);
            foreach (var locality in block.Localities)
            {
                var match = MatchUat(geography, county, locality.Label, issues);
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

                CheckBands(locality, $"{locality.Label} ({county.Name})", issues);
                observations.AddRange(ObservationsOf(locality, uat.Id, $"{uat.Name} ({county.Name})", issues));
            }
        }

        var unlisted = geography.AtLevel(GeoLevels.Lau).Where(e => !matchedUats.Contains(e.Id)).Select(e => $"{e.Name} ({e.Id})").ToList();
        if (unlisted.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched,
                $"{unlisted.Count} UATs have no row in the census table and no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        if (countyCount != counties)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"The census table has {countyCount} matched counties; the geography has {counties}.");
        }

        for (var i = 0; i < countySums.Length; i++)
        {
            if (national.Values[i] is { } value && Math.Abs(countySums[i] - value) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid,
                    $"{ColumnName(i)}: the national value ({Format(value)}) differs from the sum of the county rows ({Format(countySums[i])}).");
            }
        }

        observations.AddRange(ObservationsOf(national, geography.CountryCode, "ROMANIA", issues));
        return observations;
    }

    /// <summary>
    /// Matches a census locality name to a UAT of <paramref name="county"/>: by name, then through <see cref="Renamed"/>
    /// (reported). An unmatched or ambiguous name is reported as a warning and returned without an entity.
    /// </summary>
    public static GeoMatch MatchUat(GeographyReference geography, GeoEntity county, string label, IssueLog issues)
    {
        var match = geography.Matcher.MatchName(GeoLevels.Lau, label, county.Id);
        if (match.Entity is null
            && Renamed.TryGetValue((county.Id, NameNormalizer.KeyWithoutPrefix(label)), out var renamed)
            && geography.Matcher.ById(renamed.UatId) is { } target && target.ParentId == county.Id)
        {
            issues.Info(IssueCodes.GeoFuzzyMatch, $"'{label}' ({county.Name}) is {target.Id} ({target.Name}): {renamed.Reason}.", county.Id);
            match = new GeoMatch(MatchKind.Exact, target, label);
        }

        if (match.Entity is null)
        {
            issues.Warning(match.Kind == MatchKind.Ambiguous ? IssueCodes.GeoAmbiguous : IssueCodes.GeoUnmatched,
                $"'{label}' ({county.Name}) matches {(match.Kind == MatchKind.Ambiguous ? "more than one UAT" : "no UAT")}; its values are left out (they stay in the county total).",
                county.Id);
        }

        return match;
    }

    private static IEnumerable<Observation> ObservationsOf(CensusRow row, string geoId, string name, IssueLog issues)
    {
        if (row.Values[0] is not { } total)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{name}: the resident population is hidden; no value.", geoId);
            yield break;
        }

        yield return new Observation(Resident.Id, geoId, Period, total);
        foreach (var (indicator, first, last) in BroadGroups)
        {
            var bands = Enumerable.Range(first, last - first + 1).Select(b => row.Values[1 + b]).ToList();
            if (bands.Any(b => b is null))
            {
                issues.Info("value.confidential",
                    $"{name}: {bands.Count(b => b is null)} of the age bands of {indicator.Name.ToLowerInvariant()} are confidential in the source (\"*\"); no value for that group.",
                    geoId);
                continue;
            }

            yield return new Observation(indicator.Id, geoId, Period, bands.Sum(b => b!.Value));
        }
    }

    /// <summary>The 5-year bands of a row must add up to its total (checked when none is hidden).</summary>
    private static void CheckBands(CensusRow row, string name, IssueLog issues)
    {
        var bands = row.Values.Skip(1).ToList();
        if (row.Values[0] is { } total && bands.All(b => b is not null) && Math.Abs(bands.Sum(b => b!.Value) - total) > 0.5)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{name}: the age bands add up to {Format(bands.Sum(b => b!.Value))}, not to the total {Format(total)}.");
        }
    }

    /// <summary>A county row must equal the sum of its localities, for every column with no hidden value.</summary>
    private static void CheckCountySums(CensusBlock block, string county, IssueLog issues)
    {
        for (var i = 0; i < block.County.Values.Count; i++)
        {
            if (block.County.Values[i] is { } value && block.Localities.All(l => l.Values[i] is not null))
            {
                var sum = block.Localities.Sum(l => l.Values[i]!.Value);
                if (Math.Abs(sum - value) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid, $"{county} {ColumnName(i)}: the county row ({Format(value)}) differs from the sum of its localities ({Format(sum)}).");
                }
            }
        }
    }

    private static int DataStart(IReadOnlyList<string[]> rows)
    {
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (Cell(row, 0) == "A" && Enumerable.Range(1, 1 + AgeBands).All(c => Cell(row, c) == c.ToString(CultureInfo.InvariantCulture)))
            {
                // The age-band labels sit just above: the first must be 0–4 and the last 85 and over.
                var bandRow = rows.Take(i).LastOrDefault(r => NameNormalizer.Key(Cell(r, 2)) == "0 4");
                if (bandRow is null || !NameNormalizer.Key(Cell(bandRow, 1 + AgeBands)).StartsWith("85", StringComparison.Ordinal))
                {
                    throw new InvalidDataException("Census table 1.03: the age bands are not 0–4 … 85 and over.");
                }

                return i + 1;
            }
        }

        throw new InvalidDataException($"Census table 1.03: no column-number row (A, 1 … {1 + AgeBands}).");
    }

    private static CensusRow ParseRow(string[] row)
    {
        var values = new double?[1 + AgeBands];
        for (var c = 1; c <= 1 + AgeBands; c++)
        {
            var text = Cell(row, c);
            values[c - 1] = text switch
            {
                "*" => null,
                "-" => 0,
                _ when double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var v) && v >= 0 && v == Math.Floor(v) => v,
                _ => throw new InvalidDataException($"Census table 1.03: '{Cell(row, 0)}' column {c} holds '{text}', not a count."),
            };
        }

        return new CensusRow(Cell(row, 0), values);
    }

    private static Worksheet Sheet(IReadOnlyList<Worksheet> sheets, string key) =>
        sheets.SingleOrDefault(s => NameNormalizer.Key(s.Name).Contains(key, StringComparison.Ordinal))
        ?? throw new InvalidDataException($"Census table 1.03: no sheet '{key}' (sheets: {string.Join(", ", sheets.Select(s => s.Name))}).");

    private static bool IsFooter(string label) =>
        NameNormalizer.Key(label).StartsWith("SURSA", StringComparison.Ordinal) || label.StartsWith('*');

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

    private static string ColumnName(int index) => index == 0 ? "total" : $"age band {index}";

    private static string Format(double value) => value.ToString("0.##", CultureInfo.InvariantCulture);

    /// <summary>The upload month in the file's address ("…/uploads/2023/05/…" → "2023-05"); the site gives no exact date.</summary>
    public static string? UploadMonth(string url) =>
        UploadFolder().Match(url) is { Success: true } m ? $"{m.Groups[1].Value}-{m.Groups[2].Value}" : null;

    [GeneratedRegex(@"/uploads/(\d{4})/(\d{2})/")]
    private static partial Regex UploadFolder();
}
