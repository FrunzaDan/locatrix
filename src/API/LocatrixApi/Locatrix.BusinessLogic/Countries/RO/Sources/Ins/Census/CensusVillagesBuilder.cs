using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;

/// <summary>
/// One municipality's row of census table 1.22 with its localities: the residents of each village or town locality, null
/// where INS hides the number.
/// </summary>
public sealed record VillageUat(string Code, string Name, double Residents, IReadOnlyList<double?> Localities);

/// <summary>Table 1.22 read: the municipalities, and INS's own population rows of the counties and the country.</summary>
public sealed record VillageTable(IReadOnlyList<VillageUat> Uats, IReadOnlyList<(string Name, double Residents)> Counties, double National);

/// <summary>
/// Villages and town localities with residents by size, per municipality (census 2021, table 1.22). A UAT row carries its
/// SIRUTA code, so places are matched by code. Bucharest counts as one locality: the table's rows under it are its sectors.
/// Where INS hides a locality's residents ("*") it is counted apart and never put in a size class or worked out; the small
/// classes and shares of such places are lower bounds, flagged <see cref="CensusTableBuilder.AtLeastFlag"/>.
/// </summary>
public sealed class CensusVillagesBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string Table = "1.22";

    private const string BucharestCode = "179132";

    private static readonly IReadOnlyList<string> Above = [GeoLevels.Nuts3, GeoLevels.Nuts2, GeoLevels.Country];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        Count("localities", "Villages and town localities with residents (census 2021)",
            "Villages of communes and localities of towns and municipalities where at least one resident was counted on 1 December 2021."),
        Count("localities_under_100", "Localities with fewer than 100 residents (census 2021)",
            "Villages and town localities with fewer than 100 residents. Localities whose number of residents INS hides are not in this count."),
        Count("localities_100_to_499", "Localities with 100 to 499 residents (census 2021)",
            "Villages and town localities with 100 to 499 residents."),
        Count("localities_500_to_999", "Localities with 500 to 999 residents (census 2021)",
            "Villages and town localities with 500 to 999 residents."),
        Count("localities_1000_and_more", "Localities with 1,000 residents or more (census 2021)",
            "Villages and town localities with 1,000 residents or more. A town or city itself is one of them."),
        Count("localities_hidden", "Localities whose number of residents is hidden (census 2021)",
            "Villages and town localities whose residents INS does not give (confidential), so their size is not known."),
        Share("residents_in_localities_under_100_share", "Residents in localities under 100 (census 2021)",
            "The share of a place's residents who live in a village or town locality with fewer than 100 residents.",
            "residents of localities with fewer than 100 residents ÷ all residents × 100"),
        Share("residents_in_localities_under_500_share", "Residents in localities under 500 (census 2021)",
            "The share of a place's residents who live in a village or town locality with fewer than 500 residents.",
            "residents of localities with fewer than 500 residents ÷ all residents × 100"),
    ];

    public string DatasetId => "ro-census-2021-villages-uat";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks
    {
        get
        {
            string[] counts = [.. Indicators.Where(i => i.Aggregation == Aggregation.Sum).Select(i => i.Id)];
            string[] shares = [.. Indicators.Where(i => i.Aggregation != Aggregation.Sum).Select(i => i.Id)];
            return new(DatasetId,
                [new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, counts, null, IssueSeverity.Error), new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Nuts2, counts, null, IssueSeverity.Error), new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, counts, null, IssueSeverity.Error)],
                [new RangeCheck(counts, 0, null, null, IssueSeverity.Error), new RangeCheck(shares, 0, 100, null, IssueSeverity.Error)],
                [], [], Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var sourceId = SourceRegistry.InsCensus.Id;
        var page = await context.Raw.GetAsync(sourceId, CensusAgeBuilder.ResultsPage, ct);
        var url = CensusTableBuilder.FindTableFile(await File.ReadAllTextAsync(page.Path, ct), Table);
        var file = await context.Raw.GetAsync(sourceId, url, ct);
        var rows = XlsxReader.ReadFirstSheet(file.ReadAllBytes());
        context.RowsRead = rows.Count;
        var observations = Count(Read(rows), context.Geography, context.Issues);

        var draft = new DatasetDraft(
            DatasetId,
            "Census 2021: villages and town localities by number of residents",
            "How many villages and town localities of each municipality, town and commune (UAT) have residents, how big they are, and what share of the people live in the small ones, from the 2021 census (INS).",
            Categories.Demographics, ["villages", "localities", "settlements", "census", "uat"],
            [sourceId], TemporalResolution.Snapshot, "Every 10 years (census)",
            Indicators, [CensusAgeBuilder.ResultsPage, url], file.RetrievedAt, null,
            [
                "Source: INS, table 1.22 of the 2021 census, residents by county, municipality, town, commune and village, on 1 December 2021.",
                "The table lists the villages of communes and the localities of towns and municipalities that have residents. A village with nobody living in it is not listed.",
                "A town or city is itself one locality, beside the villages that belong to it. Bucharest counts as one locality: the table lists only its sectors under it.",
                "INS hides some very small numbers of residents (\"*\"). Such a locality is counted as hidden and is in no size group, and its number is never worked out. Where a place has one, its number of localities under 100 and its shares may be slightly higher.",
                "Clar adds up municipalities to counties, regions and the country, and checks that the residents add up to INS's county and national numbers.",
            ],
            observations.Any(o => o.Flag is not null) ? new Dictionary<string, string>(StringComparer.Ordinal) { [CensusTableBuilder.AtLeastFlag] = CensusTableBuilder.AtLeastLabel } : null);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The sheet's rows from ROMÂNIA on: a county row has a name in column C and no code, a municipality row a SIRUTA code,
    /// and the localities under it a code and a name indented by two spaces. Public for tests.
    /// </summary>
    public static VillageTable Read(IReadOnlyList<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        static string Cell(string[] row, int i) => i < row.Length ? row[i] ?? "" : "";
        var start = Enumerable.Range(0, rows.Count).FirstOrDefault(i => NameNormalizer.Key(Cell(rows[i], 0)) == "ROMANIA", -1);
        if (start < 0 || !rows.Take(start).Any(r => r.Any(c => c is not null && c.Contains("SATE", StringComparison.Ordinal))))
        {
            throw new InvalidDataException($"Census table {Table}: no ROMANIA row under a header naming the villages.");
        }

        var national = Number(Cell(rows[start], 3), "ROMANIA") ?? throw new InvalidDataException($"Census table {Table}: ROMANIA is hidden.");
        var uats = new List<(string Code, string Name, double Residents, List<double?> Localities)>();
        var counties = new List<(string, double)>();
        foreach (var row in rows.Skip(start + 1))
        {
            var (code, name) = (Cell(row, 1).Trim(), Cell(row, 2));
            if (name.Length == 0)
            {
                continue; // blank lines and the footnotes, which stand in column A
            }

            var residents = Number(Cell(row, 3), name.Trim());
            if (code.Length == 0)
            {
                counties.Add((name.Trim(), residents ?? throw new InvalidDataException($"Census table {Table}: county '{name}' is hidden.")));
            }
            else if (name.StartsWith("  ", StringComparison.Ordinal))
            {
                var uat = uats.Count > 0 ? uats[^1] : throw new InvalidDataException($"Census table {Table}: locality '{name}' comes before a municipality.");
                uat.Localities.Add(residents);
            }
            else
            {
                uats.Add((code, name.Trim(), residents ?? throw new InvalidDataException($"Census table {Table}: municipality '{name}' is hidden."), []));
            }
        }

        return new VillageTable(
            [.. uats.Select(u => new VillageUat(u.Code, u.Name, u.Residents, u.Code == BucharestCode ? [u.Residents] : u.Localities))],
            counties, national);
    }

    /// <summary>Counts and shares per municipality and above. Public for tests.</summary>
    public static List<Observation> Count(VillageTable table, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var totals = new Dictionary<string, Tally>(StringComparer.Ordinal);
        var unmatched = new List<string>();
        var mismatch = new List<string>();
        var hiddenUats = 0;
        var hiddenLocalities = 0;
        foreach (var uat in table.Uats)
        {
            var own = Tally.Of(uat);
            var shown = uat.Localities.Sum(l => l ?? 0);
            if (own.Hidden == 0 ? shown != uat.Residents : shown > uat.Residents)
            {
                mismatch.Add(string.Create(CultureInfo.InvariantCulture, $"{uat.Name} ({shown} of {uat.Residents})"));
                continue;
            }

            if (geography.Matcher.ByLocalCode(uat.Code) is not { Level: GeoLevels.Lau } place)
            {
                unmatched.Add($"{uat.Name} ({uat.Code})");
                continue;
            }

            hiddenUats += own.Hidden > 0 ? 1 : 0;
            hiddenLocalities += own.Hidden;
            if (!totals.TryAdd(place.Id, own))
            {
                throw new InvalidDataException($"Census table {Table}: two rows for {place.Id}.");
            }

            // The county, the development region it is a member of, and the country.
            var county = place.ParentId is { } parent ? geography.Matcher.ById(parent) : null;
            string?[] above = [county?.Id, .. county?.MemberOf ?? [], county?.ParentId];
            foreach (var id in above.OfType<string>().Where(id => geography.Matcher.ById(id) is { } e && Above.Contains(e.Level, StringComparer.Ordinal)))
            {
                totals[id] = totals.GetValueOrDefault(id, Tally.Empty).Add(own);
            }
        }

        if (unmatched.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"{unmatched.Count} municipalities of table {Table} have a SIRUTA code the geography does not have; left out, so their county is too low: {string.Join(", ", unmatched.Take(10))}.");
        }

        if (mismatch.Count > 0)
        {
            issues.Warning("census.sum-mismatch", $"{mismatch.Count} municipalities whose localities do not add up to them are left out: {string.Join(", ", mismatch.Take(10))}.");
        }

        CheckCounties(table, geography, totals, issues);
        if (hiddenLocalities > 0)
        {
            issues.Info("census.confidential", $"INS hides the residents of {hiddenLocalities} localities in {hiddenUats} municipalities (\"*\"); they are counted as hidden, in no size group.");
        }

        var observations = new List<Observation>();
        foreach (var (geo, tally) in totals.OrderBy(t => t.Key, StringComparer.Ordinal))
        {
            var lower = tally.Hidden > 0 ? CensusTableBuilder.AtLeastFlag : null;
            double[] counts = [tally.All, tally.Under100, tally.To499, tally.To999, tally.More, tally.Hidden];
            observations.AddRange(counts.Select((value, i) => new Observation(Indicators[i].Id, geo, "2021", value, i == 1 ? lower : null)));
            if (tally.Residents > 0)
            {
                observations.Add(new Observation(Indicators[6].Id, geo, "2021", Percent(tally.In100, tally.Residents), lower));
                observations.Add(new Observation(Indicators[7].Id, geo, "2021", Percent(tally.In500, tally.Residents), lower));
            }
        }

        return observations;
    }

    /// <summary>The municipalities' residents against INS's county and ROMANIA rows.</summary>
    private static void CheckCounties(VillageTable table, GeographyReference geography, Dictionary<string, Tally> totals, IssueLog issues)
    {
        var wrong = new List<string>();
        foreach (var (name, residents) in table.Counties)
        {
            var county = geography.Matcher.MatchName(GeoLevels.Nuts3, name).Entity;
            var sum = county is null ? 0 : totals.GetValueOrDefault(county.Id, Tally.Empty).Residents;
            if (sum != residents)
            {
                wrong.Add(string.Create(CultureInfo.InvariantCulture, $"{name}: {sum} added up, {residents} in INS's row"));
            }
        }

        var all = totals.GetValueOrDefault(geography.CountryCode, Tally.Empty).Residents;
        if (all != table.National)
        {
            wrong.Add(string.Create(CultureInfo.InvariantCulture, $"ROMANIA: {all} added up, {table.National} in INS's row"));
        }

        if (wrong.Count > 0)
        {
            issues.Warning("census.county-mismatch", $"Residents of the municipalities do not add up to INS's rows: {string.Join("; ", wrong.Take(10))}.");
        }
    }

    private static double Percent(double part, double whole) => Math.Round(part / whole * 100, 1, MidpointRounding.AwayFromZero);

    private static double? Number(string cell, string where)
    {
        var text = cell.Trim();
        return text switch
        {
            "*" => null,
            "-" => 0,
            _ => Numbers.TryParseFinite(text, out var value) && value >= 0
                ? value
                : throw new InvalidDataException($"Census table {Table}: '{text}' is not a number of residents ({where})."),
        };
    }

    private static IndicatorDefinition Count(string id, string name, string description) =>
        new(id, name, description, "localities", Aggregation.Sum, 0, Above);

    private static IndicatorDefinition Share(string id, string name, string description, string formula) =>
        new(id, name, description, "%", Aggregation.None, 1, Above, formula);

    /// <summary>Localities by size and the residents of the small ones, for one place.</summary>
    private sealed record Tally(int All, int Under100, int To499, int To999, int More, int Hidden, double Residents, double In100, double In500)
    {
        public static readonly Tally Empty = new(0, 0, 0, 0, 0, 0, 0, 0, 0);

        public static Tally Of(VillageUat uat)
        {
            var shown = uat.Localities.Where(l => l is not 0).ToList(); // a locality with nobody is not one with residents
            var known = shown.OfType<double>().ToList();
            return new Tally(
                shown.Count, known.Count(r => r < 100), known.Count(r => r is >= 100 and < 500), known.Count(r => r is >= 500 and < 1000),
                known.Count(r => r >= 1000), shown.Count - known.Count, uat.Residents,
                known.Where(r => r < 100).Sum(), known.Where(r => r < 500).Sum());
        }

        public Tally Add(Tally other) => new(All + other.All, Under100 + other.Under100, To499 + other.To499, To999 + other.To999,
            More + other.More, Hidden + other.Hidden, Residents + other.Residents, In100 + other.In100, In500 + other.In500);
    }
}
