using System.Globalization;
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

/// <summary>One parse of census table 7.12: INS's ROMANIA row and one block per county (Bucharest's block holds its sectors).</summary>
public sealed record CensusDwellingsTable(CensusRow National, IReadOnlyList<CensusBlock> Blocks);

/// <summary>
/// Buildings, conventional dwellings, living rooms and their floor area on 1 December 2021 per municipality (UAT), from
/// table 7.12 of the final results of the 2021 Population and Housing Census (RPL2021) on recensamantromania.ro (revised
/// file of February 2026). County values are INS's county rows and the national value is INS's ROMANIA row; Locatrix sums
/// nothing, it only checks that the rows add up. The table names places without SIRUTA codes, so UATs are matched by
/// name within their county (<see cref="UatNameMatcher.Match"/>); anything unmatched is reported.
/// </summary>
public sealed class CensusDwellingsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>INS's data columns 1–10 of table 7.12.</summary>
    public const int Columns = 10;

    public static readonly IndicatorDefinition BuildingsWithDwellings = new(
        "buildings_with_dwellings", "Buildings with conventional dwellings (census 2021)",
        "Buildings that contain at least one conventional dwelling, on 1 December 2021 (INS: clădiri cu locuințe convenționale).",
        "buildings", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Dwellings = new(
        "conventional_dwellings", "Conventional dwellings (census 2021)",
        "Conventional dwellings on 1 December 2021, occupied or not (INS: locuințe convenționale).",
        "dwellings", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition OccupiedDwellings = new(
        "occupied_dwellings", "Occupied conventional dwellings (census 2021)",
        "Conventional dwellings occupied on 1 December 2021 (INS: locuințe convenționale ocupate).",
        "dwellings", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition LivingRooms = new(
        "living_rooms", "Living rooms (census 2021)",
        "Rooms used for living on 1 December 2021 (INS: camere de locuit); rooms used only for professional, commercial or similar purposes are not included.",
        "rooms", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition LivingFloorArea = new(
        "living_floor_area", "Living floor area (census 2021)",
        "Floor area of the rooms used for living on 1 December 2021, in square metres (INS: suprafața camerelor de locuit); rooms used only for professional, commercial or similar purposes are not included.",
        "m²", Aggregation.Sum, 0, []);

    /// <summary>The published indicators and the 0-based value column each comes from (INS column number − 1).</summary>
    public static readonly IReadOnlyList<(IndicatorDefinition Indicator, int Column)> Published =
        [(BuildingsWithDwellings, 1), (Dwellings, 2), (OccupiedDwellings, 3), (LivingRooms, 5), (LivingFloorArea, 8)];

    public string DatasetId => "ro-census-2021-dwellings";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => Published.Select(p => p.Indicator).ToList();

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var sourceId = SourceRegistry.InsCensus.Id;
        var page = await context.Raw.GetAsync(sourceId, CensusAgeBuilder.ResultsPage, ct);
        var url = CensusAgeBuilder.FindTable(await File.ReadAllTextAsync(page.Path, ct), "7.12");
        var file = await context.Raw.GetAsync(sourceId, url, ct);
        var rows = XlsxReader.ReadFirstSheet(file.ReadAllBytes());
        context.RowsRead = rows.Count;

        var table = Read(rows);
        var observations = Match(table, context.Geography, context.Issues);

        var draft = new DatasetDraft(
            DatasetId,
            "Census 2021: buildings, dwellings and living space per municipality (UAT)",
            "Buildings with dwellings, conventional dwellings (all and occupied), living rooms and their floor area on 1 December 2021 for every municipality, town and commune (UAT), with INS's county and national figures. From the final results of the 2021 Population and Housing Census.",
            Categories.Housing, ["housing", "dwellings", "census", "living space", "uat"],
            [sourceId, SirutaRegister.Source.Id], TemporalResolution.Snapshot, "Every 10 years (census)",
            DraftIndicators, [CensusAgeBuilder.ResultsPage, url], file.RetrievedAt, null,
            [
                "INS, Recensământul populației și locuințelor din anul 2021 (RPL2021), date definitive: table 7.12, \"Clădiri, locuințe, camere de locuit și suprafața camerelor de locuit\" (revised).",
                "Reference moment: 1 December 2021. The period 2021 is the census year." + (CensusAgeBuilder.UploadMonth(url) is { } month ? $" INS uploaded this file in {month}." : ""),
                "Every value is INS's: municipalities from their rows, counties from INS's county rows, the country from the ROMANIA row. Locatrix checks that municipalities add up to their county and counties to the country.",
                "Conventional dwellings include unoccupied ones (holiday homes, dwellings for sale or rent, abandoned dwellings); the occupied ones are given separately.",
                "The living floor area is that of all conventional dwellings, occupied or not.",
                "Places are matched by name within their county, because the table gives no SIRUTA codes. Bucharest is one UAT: INS's sector rows are checked against the city row, not published.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Reads table 7.12: after the column-number row ("A", "1" … "10"), the ROMANIA row, then for each county its row,
    /// an empty row and its municipalities, towns and communes. The next county starts at the next row followed by an
    /// empty row; Bucharest's row is followed by its sector rows ("BUCUREȘTI SECTORUL 1" …) instead.
    /// </summary>
    public static CensusDwellingsTable Read(IReadOnlyList<string[]> rows)
    {
        var start = DataStart(rows);
        var data = new List<(string[] Row, bool CountyRow)>();
        for (var i = start; i < rows.Count; i++)
        {
            var label = Cell(rows[i], 0);
            if (IsBlank(rows[i]))
            {
                continue;
            }

            if (IsFooter(label))
            {
                break;
            }

            var next = i + 1 < rows.Count ? rows[i + 1] : [];
            data.Add((rows[i], IsBlank(next) || (IsSector(Cell(next, 0)) && !IsSector(label))));
        }

        if (data.Count == 0 || NameNormalizer.Key(Cell(data[0].Row, 0)) != "ROMANIA")
        {
            throw new InvalidDataException("Census table 7.12: the first row is not ROMANIA.");
        }

        var national = ParseRow(data[0].Row);
        var blocks = new List<CensusBlock>();
        CensusRow? county = null;
        var localities = new List<CensusRow>();
        foreach (var (row, countyRow) in data.Skip(1))
        {
            if (countyRow)
            {
                if (county is not null)
                {
                    blocks.Add(new CensusBlock(county, localities));
                }

                (county, localities) = (ParseRow(row), []);
            }
            else
            {
                localities.Add(county is null
                    ? throw new InvalidDataException($"Census table 7.12: '{Cell(row, 0)}' comes before any county row.")
                    : ParseRow(row));
            }
        }

        if (county is not null)
        {
            blocks.Add(new CensusBlock(county, localities));
        }

        return new CensusDwellingsTable(national, blocks);
    }

    /// <summary>Turns the table into observations, matching counties and UATs and checking every total INS gives.</summary>
    public static List<Observation> Match(CensusDwellingsTable table, GeographyReference geography, IssueLog issues)
    {
        var observations = new List<Observation>();
        var matchedUats = new HashSet<string>(StringComparer.Ordinal);
        var countySums = new double[Columns];
        var countyCount = 0;
        CheckRow(table.National, "ROMANIA", issues);

        foreach (var block in table.Blocks)
        {
            if (geography.Matcher.MatchName(GeoLevels.Nuts3, block.County.Label).Entity is not { } county)
            {
                issues.Warning(IssueCodes.GeoUnmatched,
                    $"County '{block.County.Label}' matches no county; its row and {block.Localities.Count} localities are left out.");
                continue;
            }

            countyCount++;
            for (var i = 0; i < Columns; i++)
            {
                countySums[i] += block.County.Values[i] ?? double.NaN;
            }

            CheckRow(block.County, county.Name, issues);
            CheckSums(block.County, block.Localities, county.Name, "its localities", issues);
            observations.AddRange(ObservationsOf(block.County, county.Id, county.Name, issues));

            var uats = geography.AtLevel(GeoLevels.Lau).Where(e => e.ParentId == county.Id).ToList();
            if (uats.Count == 1)
            {
                // Bucharest: one UAT; INS's city row serves both, its sector rows are only checked (CheckSums above).
                issues.Info("geo.single_uat_county",
                    $"{county.Name} is one UAT ({uats[0].Id}); INS's city row is used for both, and its {block.Localities.Count} sector rows were checked against it.",
                    county.Id);
                observations.AddRange(ObservationsOf(block.County, uats[0].Id, uats[0].Name, issues));
                matchedUats.Add(uats[0].Id);
                continue;
            }

            foreach (var locality in block.Localities)
            {
                var match = UatNameMatcher.Match(geography, county, locality.Label, issues);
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

                CheckRow(locality, $"{locality.Label} ({county.Name})", issues);
                observations.AddRange(ObservationsOf(locality, uat.Id, $"{uat.Name} ({county.Name})", issues));
            }
        }

        var unlisted = geography.AtLevel(GeoLevels.Lau).Where(e => !matchedUats.Contains(e.Id)).Select(e => $"{e.Name} ({e.Id})").ToList();
        if (unlisted.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched,
                $"{unlisted.Count} UATs have no row in census table 7.12 and no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        if (countyCount != counties)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"Census table 7.12 has {countyCount} matched counties; the geography has {counties}.");
        }

        for (var i = 0; i < Columns; i++)
        {
            if (table.National.Values[i] is { } value && Math.Abs(countySums[i] - value) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid,
                    $"Column {i + 1}: the national value ({Format(value)}) differs from the sum of the county rows ({Format(countySums[i])}).");
            }
        }

        observations.AddRange(ObservationsOf(table.National, geography.CountryCode, "ROMANIA", issues));
        return observations;
    }

    private static IEnumerable<Observation> ObservationsOf(CensusRow row, string geoId, string name, IssueLog issues)
    {
        foreach (var (indicator, column) in Published)
        {
            if (row.Values[column] is { } value)
            {
                yield return new Observation(indicator.Id, geoId, CensusAgeBuilder.Period, value);
            }
            else
            {
                issues.Info("value.confidential", $"{name}: {indicator.Name.ToLowerInvariant()} is confidential in the source (\"*\"); no value.", geoId);
            }
        }
    }

    /// <summary>
    /// Within a row: buildings with dwellings ≤ all buildings (1, 2), occupied ≤ all dwellings (3, 4), rooms = living +
    /// professional rooms (5 = 6 + 7), area = living + professional area (8 = 9 + 10). Checked when no value is hidden.
    /// </summary>
    private static void CheckRow(CensusRow row, string name, IssueLog issues)
    {
        var v = row.Values;
        if (v[1] > v[0] || v[3] > v[2])
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{name}: a part is larger than its total (buildings {Format(v[0])}/{Format(v[1])}, dwellings {Format(v[2])}/{Format(v[3])}).");
        }

        foreach (var (total, a, b) in new[] { (4, 5, 6), (7, 8, 9) })
        {
            if (v[total] is { } t && v[a] is { } x && v[b] is { } y && Math.Abs(x + y - t) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{name}: columns {a + 1} + {b + 1} ({Format(x + y)}) differ from column {total + 1} ({Format(t)}).");
            }
        }
    }

    /// <summary>A row must equal the sum of its parts, for every column with no hidden value.</summary>
    private static void CheckSums(CensusRow total, IReadOnlyList<CensusRow> parts, string name, string what, IssueLog issues)
    {
        for (var i = 0; i < Columns; i++)
        {
            if (total.Values[i] is { } value && parts.All(p => p.Values[i] is not null))
            {
                var sum = parts.Sum(p => p.Values[i]!.Value);
                if (Math.Abs(sum - value) > 0.5)
                {
                    issues.Warning(IssueCodes.ValueInvalid, $"{name} column {i + 1}: INS's row ({Format(value)}) differs from the sum of {what} ({Format(sum)}).");
                }
            }
        }
    }

    private static int DataStart(IReadOnlyList<string[]> rows)
    {
        for (var i = 0; i < rows.Count; i++)
        {
            var row = rows[i];
            if (Cell(row, 0) == "A" && Enumerable.Range(1, Columns).All(c => Cell(row, c) == c.ToString(CultureInfo.InvariantCulture)))
            {
                // The column labels sit in the three rows just above (the title is further up); check the ones the
                // published indicators come from.
                var labels = rows.Take(i).Skip(Math.Max(0, i - 3)).Select(r => string.Join(" | ", r.Select(NameNormalizer.Key))).ToList();
                string[] expected = ["CLADIRI CU LOCUINTE CONVENTIONALE", "LOCUINTE CONVENTIONALE OCUPATE", "CAMERE DE LOCUIT", "SUPRAFATA CAMERELOR DE LOCUIT"];
                var missing = expected.Where(e => !labels.Any(l => l.Contains(e, StringComparison.Ordinal))).ToList();
                if (missing.Count > 0 || !rows.Take(i).Any(r => NameNormalizer.Key(Cell(r, 0)).StartsWith("7 12", StringComparison.Ordinal)))
                {
                    throw new InvalidDataException($"Census table 7.12: unexpected header (missing: {string.Join(", ", missing.DefaultIfEmpty("title 7.12"))}).");
                }

                return i + 1;
            }
        }

        throw new InvalidDataException($"Census table 7.12: no column-number row (A, 1 … {Columns}).");
    }

    private static CensusRow ParseRow(string[] row)
    {
        var values = new double?[Columns];
        for (var c = 1; c <= Columns; c++)
        {
            var text = Cell(row, c);
            values[c - 1] = text switch
            {
                "*" => null,
                "-" => 0,
                _ when Numbers.TryParseFinite(text, out var v) && v >= 0 && v == Math.Floor(v) => v,
                _ => throw new InvalidDataException($"Census table 7.12: '{Cell(row, 0)}' column {c} holds '{text}', not a count."),
            };
        }

        return new CensusRow(Cell(row, 0), values);
    }

    private static bool IsBlank(string[] row) => row.All(string.IsNullOrWhiteSpace);

    private static bool IsSector(string label) => NameNormalizer.Key(label).Contains("SECTORUL", StringComparison.Ordinal);

    private static bool IsFooter(string label) =>
        NameNormalizer.Key(label).StartsWith("SURSA", StringComparison.Ordinal) || label.StartsWith('*');

    private static string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

    private static string Format(double? value) => value?.ToString("0.##", CultureInfo.InvariantCulture) ?? "*";
}
