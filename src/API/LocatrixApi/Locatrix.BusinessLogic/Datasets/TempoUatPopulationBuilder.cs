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
/// (population is additive) and only when every UAT of the county has a value for that year.
/// </summary>
public sealed partial class TempoUatPopulationBuilder(TempoClient tempo) : IDatasetBuilder
{
    private const string Matrix = "POP107D";
    private const int FromYear = 2015;

    private static readonly IndicatorDefinition Population = new(
        "population_domicile", "Population by domicile",
        "Population by domicile (legal residence) on 1 January. Differs from the resident population published by Eurostat.",
        "persons", Aggregation.Sum, 0, [GeoLevels.Nuts3, GeoLevels.Country]);

    public string DatasetId => "ro-population-uat";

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
            .Where(y => y.Year >= FromYear)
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

            var selection = new IReadOnlyList<int>[]
            {
                [ageTotal.Id], [sexTotal.Id], [countyOption.Id], localities.Select(l => l.Id).ToList(),
                yearOptions.Select(y => y.Option.Id).ToList(), unit.Options.Select(o => o.Id).Take(1).ToList(),
            };

            var table = await tempo.QueryAsync(Matrix, matrix, selection, ct);
            if (table.RetrievedAt > retrievedAt)
            {
                retrievedAt = table.RetrievedAt;
            }

            foreach (var row in table.Rows)
            {
                context.RowsRead++;
                var sirutaMatch = SirutaPrefix().Match(row[3]);
                var entity = sirutaMatch.Success ? geography.Matcher.BySiruta(sirutaMatch.Groups[1].Value) : null;
                if (entity is null || entity.Level != GeoLevels.Lau)
                {
                    context.Issues.Warning(IssueCodes.GeoUnmatched, $"Locality '{row[3]}' has no matching UAT in the SIRUTA edition.", countyOption.Label);
                    continue;
                }

                var year = ParseYear(row[4]);
                if (year < FromYear || !double.TryParse(row[^1], NumberStyles.Number, CultureInfo.InvariantCulture, out var value) || value < 0)
                {
                    context.Issues.Info(IssueCodes.ValueInvalid, $"Missing or invalid value '{row[^1]}' for {entity.Id} ({row[4]}).", Matrix);
                    continue;
                }

                observations.Add(new Observation(Population.Id, entity.Id, Periods.Annual(year), value));
            }
        }

        observations.AddRange(DeriveSums(observations, geography, context.Issues));

        var draft = new DatasetDraft(
            DatasetId,
            "Population by domicile per municipality (UAT)",
            "Population by domicile on 1 January for every municipality, town and commune (UAT), with county and national totals computed by Locatrix from the UAT values.",
            Categories.Demographics, ["population", "uat", "municipality", "commune"],
            [SourceRegistry.InsTempo.Id, SourceRegistry.InsSiruta.Id], TemporalResolution.Annual, "Annual",
            [Population], urls, retrievedAt, ToIsoDate(matrix.LastUpdate),
            [
                $"INS TEMPO matrix {Matrix}: {matrix.MatrixName.Trim()}",
                "UATs are joined by the SIRUTA code embedded in TEMPO locality labels.",
                "County and national values are sums of UAT values (derived by Locatrix).",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Sums UAT values into county and national totals when coverage is complete.</summary>
    public static IEnumerable<Observation> DeriveSums(IReadOnlyList<Observation> uatObservations, GeographyReference geography, IssueLog issues)
    {
        var uatsByCounty = geography.AtLevel(GeoLevels.Lau)
            .GroupBy(e => e.ParentId ?? "")
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);

        var countySums = uatObservations
            .Select(o => (Obs: o, Entity: geography.Matcher.ById(o.GeoId)))
            .Where(x => x.Entity?.ParentId is not null)
            .GroupBy(x => (County: x.Entity!.ParentId!, x.Obs.Period, x.Obs.IndicatorId))
            .ToList();

        var derived = new List<Observation>();
        foreach (var g in countySums)
        {
            var expected = uatsByCounty.GetValueOrDefault(g.Key.County);
            if (g.Count() != expected)
            {
                issues.Warning(IssueCodes.SourceMissingPeriod,
                    $"County {g.Key.County} {g.Key.Period}: {g.Count()} of {expected} UATs have values; county total not derived.");
                continue;
            }

            derived.Add(new Observation(g.Key.IndicatorId, g.Key.County, g.Key.Period, g.Sum(x => x.Obs.Value)));
        }

        var counties = geography.AtLevel(GeoLevels.Nuts3).Count();
        foreach (var g in derived.GroupBy(o => (o.Period, o.IndicatorId)).ToList())
        {
            if (g.Count() == counties)
            {
                derived.Add(new Observation(g.Key.IndicatorId, geography.CountryCode, g.Key.Period, g.Sum(o => o.Value)));
            }
        }

        return derived;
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
