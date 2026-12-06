using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// Population by domicile per UAT from INS TEMPO matrix POP107D. Locality labels embed the SIRUTA code
/// ("1017 MUNICIPIUL ALBA IULIA"), giving an exact join. County and national values are derived by summing UATs
/// (population is additive) when every UAT of the county has a value for that year, and checked against INS's own
/// TOTAL rows. Where some UATs have no value (UATs created after 1992 have none for the years before), INS's TOTAL row
/// is published instead, and reported.
/// </summary>
public sealed partial class TempoUatPopulationBuilder(TempoClient tempo) : IDatasetBuilder
{
    private const string Matrix = "POP107D";
    /// <summary>First year of POP107D (1992–2026, 35 years; checked 2026-12-03). All years are published.</summary>
    public const int FirstYear = 1992;

    /// <summary>
    /// Years from here on are asked for in the query the builder sent when it published from 2015 only, so that query (and
    /// its raw-cache key) is unchanged; the earlier years go in a second query per county.
    /// </summary>
    private const int SplitYear = 2015;

    private static readonly IndicatorDefinition Population = new(
        "population_domicile", "Population by domicile",
        "Population by domicile (legal residence) on 1 January. Differs from the resident population published by Eurostat.",
        "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3, GeoLevels.Country], Concept: IndicatorConcept.PopulationDomicile);

    public string DatasetId => "ro-population-uat";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Population];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var matrix = await tempo.GetMatrixAsync(Matrix, ct);
        var dims = matrix.Dimensions;
        if (dims.Count != 6)
        {
            throw new InvalidDataException($"{Matrix}: expected 6 dimensions, found {dims.Count}.");
        }

        var age = Dim(dims, "VARSTE");
        var sex = Dim(dims, "SEXE");
        var county = Dim(dims, "JUDETE");
        var locality = Dim(dims, "LOCALITATI");
        var years = Dim(dims, "ANI");
        var unit = Dim(dims, "UM");

        var ageTotal = Single(age, "TOTAL");
        var sexTotal = Single(sex, "TOTAL");
        var yearOptions = years.Options
            .Select(o => (Option: o, Year: ParseYear(o.Label)))
            .Where(y => y.Year >= FirstYear)
            .ToList();
        var yearGroups = new[]
            {
                yearOptions.Where(y => y.Year >= SplitYear).Select(y => y.Option.Id).ToList(),
                yearOptions.Where(y => y.Year < SplitYear).Select(y => y.Option.Id).ToList(),
            }
            .Where(g => g.Count > 0)
            .ToList();

        var observations = new List<Observation>();
        var urls = new List<string> { $"{TempoClient.BaseUrl}/matrix/{Matrix}" };
        var geography = context.Geography;
        var retrievedAt = DateTimeOffset.MinValue;

        foreach (var countyOption in county.Options.Where(o => NameNormalizer.Key(o.Label) != "TOTAL"))
        {
            var localities = locality.Options.Where(o => o.ParentId == countyOption.Id).ToList();
            if (localities.Count == 0)
            {
                context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"No localities listed for county '{countyOption.Label}'.", Matrix);
                continue;
            }

            var rows = new List<string[]>();
            foreach (var yearIds in yearGroups)
            {
                var selection = new IReadOnlyList<int>[]
                {
                    [ageTotal.Id], [sexTotal.Id], [countyOption.Id], localities.Select(l => l.Id).ToList(),
                    yearIds, unit.Options.Select(o => o.Id).Take(1).ToList(),
                };

                var table = await tempo.QueryAsync(Matrix, matrix, selection, ct);
                if (table.RetrievedAt > retrievedAt)
                {
                    retrievedAt = table.RetrievedAt;
                }

                rows.AddRange(table.Rows);
            }

            foreach (var row in rows)
            {
                context.RowsRead++;
                var sirutaMatch = SirutaPrefix().Match(row[3]);
                var entity = sirutaMatch.Success ? geography.Matcher.ByLocalCode(sirutaMatch.Groups[1].Value) : null;
                if (entity is null || entity.Level != GeoLevels.Lau)
                {
                    context.Issues.Warning(IssueCodes.GeoUnmatched, $"Locality '{row[3]}' has no matching UAT in the SIRUTA edition.", countyOption.Label);
                    continue;
                }

                var year = ParseYear(row[4]);
                if (year < FirstYear || !Numbers.TryParseFinite(row[^1], NumberStyles.Number, out var value) || value < 0)
                {
                    context.Issues.Info(IssueCodes.ValueInvalid, $"Missing or invalid value '{row[^1]}' for {entity.Id} ({row[4]}).", Matrix);
                    continue;
                }

                observations.Add(new Observation(Population.Id, entity.Id, Periods.Annual(year), value));
            }
        }

        // INS's own county and national TOTAL rows: one small query per county (all years) and one for the country.
        var localityTotal = Single(locality, "TOTAL");
        var insTotals = new Dictionary<(string GeoId, string Period), double>();
        var countyIds = new Dictionary<int, string>();
        foreach (var countyOption in county.Options)
        {
            var isCountry = NameNormalizer.Key(countyOption.Label) == "TOTAL";
            var geoId = isCountry ? geography.CountryCode : CountyOf(countyOption, locality, geography);
            if (geoId is null)
            {
                context.Issues.Warning(IssueCodes.GeoAmbiguous, $"County '{countyOption.Label.Trim()}': its localities do not belong to one county; INS's total not used.", Matrix);
                continue;
            }

            var table = await tempo.QueryAsync(Matrix, matrix,
                [[ageTotal.Id], [sexTotal.Id], [countyOption.Id], [localityTotal.Id], yearOptions.Select(y => y.Option.Id).ToList(), unit.Options.Select(o => o.Id).Take(1).ToList()], ct);
            context.RowsRead += table.Rows.Count;
            foreach (var row in table.Rows)
            {
                var year = ParseYear(row[4]);
                if (year >= FirstYear && Numbers.TryParseFinite(row[^1], NumberStyles.Number, out var value) && value >= 0)
                {
                    insTotals[(geoId, Periods.Annual(year))] = value;
                }
            }
        }

        observations.AddRange(DeriveSums(observations, geography, context.Issues, insTotals));

        var draft = new DatasetDraft(
            DatasetId,
            "Population by domicile per municipality (UAT)",
            "Population by domicile on 1 January for every municipality, town and commune (UAT), from 1992, with county and national totals: sums of the UAT values, or INS's own totals for years in which a UAT did not exist yet.",
            Categories.Demographics, ["population", "uat", "municipality", "commune"],
            [SourceRegistry.InsTempo.Id, SourceRegistry.InsSiruta.Id], TemporalResolution.Annual, "Annual",
            DraftIndicators, urls, retrievedAt, ToIsoDate(matrix.LastUpdate),
            [
                $"INS TEMPO matrix {Matrix}: {matrix.MatrixName.Trim()}",
                "UATs are joined by the SIRUTA code embedded in TEMPO locality labels.",
                "County and national values are sums of UAT values (derived by Locatrix), checked against INS's own totals.",
                "UATs created after 1992 have no values for the years before they existed; for a county (and the country) with such a UAT in a year, INS's own total is published instead of a sum.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Sums UAT values into county and national totals when coverage is complete. <paramref name="insTotals"/> (INS's
    /// county and national TOTAL rows, by geo id and period) are checked against the sums and published where the sum
    /// is incomplete.
    /// </summary>
    public static IEnumerable<Observation> DeriveSums(
        IReadOnlyList<Observation> uatObservations, GeographyReference geography, IssueLog issues,
        IReadOnlyDictionary<(string GeoId, string Period), double>? insTotals = null)
    {
        insTotals ??= new Dictionary<(string, string), double>();
        var uatsByCounty = geography.AtLevel(GeoLevels.Lau)
            .GroupBy(e => e.ParentId ?? "")
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);

        var countySums = uatObservations
            .Select(o => (Obs: o, Entity: geography.Matcher.ById(o.GeoId)))
            .Where(x => x.Entity?.ParentId is not null)
            .GroupBy(x => (County: x.Entity!.ParentId!, x.Obs.Period, x.Obs.IndicatorId))
            .ToList();

        var derived = new List<Observation>();
        var incomplete = new List<string>(); // "RO121 1992 (76/78)": county-years published from INS's total
        var fromIns = new HashSet<(string, string)>();
        foreach (var g in countySums)
        {
            var expected = uatsByCounty.GetValueOrDefault(g.Key.County);
            var hasIns = insTotals.TryGetValue((g.Key.County, g.Key.Period), out var ins);
            if (g.Count() != expected)
            {
                if (hasIns)
                {
                    derived.Add(new Observation(g.Key.IndicatorId, g.Key.County, g.Key.Period, ins));
                    incomplete.Add($"{g.Key.County} {g.Key.Period} ({g.Count()}/{expected})");
                    fromIns.Add((g.Key.County, g.Key.Period));
                }
                else
                {
                    issues.Warning(IssueCodes.SourceMissingPeriod,
                        $"County {g.Key.County} {g.Key.Period}: {g.Count()} of {expected} UATs have values and INS gives no county total; county total not published.");
                }

                continue;
            }

            var sum = g.Sum(x => x.Obs.Value);
            CheckAgainstIns(g.Key.County, g.Key.Period, sum);
            derived.Add(new Observation(g.Key.IndicatorId, g.Key.County, g.Key.Period, sum));
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        foreach (var g in derived.GroupBy(o => (o.Period, o.IndicatorId)).ToList())
        {
            var complete = g.Count() == counties && g.All(o => !fromIns.Contains((o.GeoId, o.Period)));
            if (complete)
            {
                var sum = g.Sum(o => o.Value);
                CheckAgainstIns(geography.CountryCode, g.Key.Period, sum);
                derived.Add(new Observation(g.Key.IndicatorId, geography.CountryCode, g.Key.Period, sum));
            }
            else if (insTotals.TryGetValue((geography.CountryCode, g.Key.Period), out var national))
            {
                derived.Add(new Observation(g.Key.IndicatorId, geography.CountryCode, g.Key.Period, national));
            }
        }

        if (incomplete.Count > 0)
        {
            issues.Info("value.ins_total_used",
                $"{incomplete.Count} county-years have UATs without a value (UATs created later); INS's county total is published for them, and INS's national total for those years: {string.Join(", ", incomplete.Take(15))}{(incomplete.Count > 15 ? ", …" : "")}");
        }

        return derived;

        void CheckAgainstIns(string geoId, string period, double sum)
        {
            if (insTotals.TryGetValue((geoId, period), out var total) && Math.Abs(total - sum) > 0.5)
            {
                issues.Warning(IssueCodes.ValueInvalid,
                    $"{geoId} {period}: the sum of the UATs ({sum.ToString(CultureInfo.InvariantCulture)}) differs from INS's total ({total.ToString(CultureInfo.InvariantCulture)}); the sum is published.");
            }
        }
    }

    /// <summary>The county (NUTS 3) id of a TEMPO county option, from the SIRUTA codes of its localities.</summary>
    private static string? CountyOf(TempoOption countyOption, TempoDimension locality, GeographyReference geography)
    {
        var parents = locality.Options
            .Where(o => o.ParentId == countyOption.Id)
            .Select(o => SirutaPrefix().Match(o.Label))
            .Where(m => m.Success)
            .Select(m => geography.Matcher.ByLocalCode(m.Groups[1].Value))
            .Where(e => e?.Level == GeoLevels.Lau)
            .Select(e => e!.ParentId)
            .Distinct(StringComparer.Ordinal)
            .ToList();
        return parents.Count == 1 ? parents[0] : null;
    }

    private static TempoDimension Dim(IReadOnlyList<TempoDimension> dims, string keyword) =>
        dims.SingleOrDefault(d => NameNormalizer.Key(d.Label).StartsWith(keyword, StringComparison.Ordinal))
        ?? throw new InvalidDataException($"{Matrix}: dimension '{keyword}' not found.");

    private static TempoOption Single(TempoDimension dim, string label) =>
        dim.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == label)
        ?? throw new InvalidDataException($"{Matrix}: option '{label}' not found in '{dim.Label}'.");

    private static int ParseYear(string label)
    {
        var m = YearRegex().Match(label);
        return m.Success ? int.Parse(m.Value, CultureInfo.InvariantCulture) : -1;
    }

    private static string? ToIsoDate(string? ddMMyyyy) =>
        DateOnly.TryParseExact(ddMMyyyy, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : ddMMyyyy;

    [GeneratedRegex(@"^(\d+)\s")]
    private static partial Regex SirutaPrefix();

    [GeneratedRegex(@"\b(19|20)\d{2}\b")]
    private static partial Regex YearRegex();
}
