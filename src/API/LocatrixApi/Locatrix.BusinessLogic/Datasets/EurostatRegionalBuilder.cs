using System.Text;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>Configuration for one Eurostat regional (NUTS) dataset.</summary>
public sealed record EurostatDatasetSpec(
    string DatasetId,
    string EurostatCode,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyDictionary<string, string> FixedFilters,
    string IndicatorDimension,
    IReadOnlyDictionary<string, IndicatorDefinition> IndicatorsByCode,
    int SinceYear,
    IReadOnlyList<string> GeoLevels);

/// <summary>
/// Generic builder for annual Eurostat datasets at NUTS level. Geo codes are requested explicitly from the
/// geography reference (country + NUTS 3), so no country is hard-coded here. Each value keeps the status flag Eurostat
/// gives it (JSON-stat <c>status</c>), with Eurostat's label from <c>extension.status.label</c> (ADR-0009 amendment).
/// </summary>
public sealed class EurostatRegionalBuilder(EurostatDatasetSpec spec) : IDatasetBuilder
{
    private const string ApiBase = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";

    public string DatasetId => spec.DatasetId;

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var geography = context.Geography;
        var geoCodes = geography.Entities
            .Where(e => spec.GeoLevels.Contains(e.Level))
            .Select(e => e.Codes.Nuts ?? e.Id)
            .ToList();

        var url = new StringBuilder($"{ApiBase}/{spec.EurostatCode}?format=JSON&lang=EN&sinceTimePeriod={spec.SinceYear}");
        foreach (var (dim, value) in spec.FixedFilters)
        {
            url.Append('&').Append(dim).Append('=').Append(value);
        }

        foreach (var code in spec.IndicatorsByCode.Keys)
        {
            url.Append('&').Append(spec.IndicatorDimension).Append('=').Append(code);
        }

        foreach (var geo in geoCodes)
        {
            url.Append("&geo=").Append(geo);
        }

        var file = await context.Raw.GetAsync(SourceRegistry.Eurostat.Id, url.ToString(), ct);
        var data = JsonStatReader.Read(file.ReadAllBytes());
        context.RowsRead = data.Cells.Count;

        var observations = new List<Observation>(data.Cells.Count);
        foreach (var cell in data.Cells)
        {
            var geoCode = cell.Categories["geo"];
            var entity = geography.Matcher.ById(geoCode);
            if (entity is null)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"Eurostat geo code '{geoCode}' is not in the geography reference.", spec.EurostatCode);
                continue;
            }

            if (!spec.IndicatorsByCode.TryGetValue(cell.Categories[spec.IndicatorDimension], out var indicator))
            {
                continue;
            }

            if (!int.TryParse(cell.Categories["time"], out var year))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"Unexpected time code '{cell.Categories["time"]}'.", spec.EurostatCode);
                continue;
            }

            if (cell.Value < 0)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange, $"Negative value {cell.Value} for {geoCode} {year}.", spec.EurostatCode);
                continue;
            }

            observations.Add(new Observation(indicator.Id, entity.Id, Periods.Annual(year), cell.Value, cell.Status));
        }

        var expectedCounties = geography.AtLevel(Domain.Geography.GeoLevels.Nuts3).Count();
        var coveredCounties = observations.Select(o => o.GeoId).Distinct().Count(id => geography.Matcher.ById(id)?.Level == Domain.Geography.GeoLevels.Nuts3);
        if (coveredCounties < expectedCounties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"Only {coveredCounties} of {expectedCounties} counties have data.", spec.EurostatCode);
        }

        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.Eurostat.Id], TemporalResolution.Annual, "Annual (Eurostat regional statistics)",
            [.. spec.IndicatorsByCode.Values], [url.ToString()], file.RetrievedAt, data.Updated,
            [
                $"Eurostat dataset {spec.EurostatCode}: {data.Label}",
                "Values keep Eurostat's status flags (such as provisional or estimated), shown in Eurostat's own words; " +
                "flag codes: https://ec.europa.eu/eurostat/web/main/data/database",
            ],
            data.StatusLabels,
            SeriesBreakFlags: [EurostatFlags.SeriesBreak]);

        return new DatasetBuildOutput(draft, observations);
    }

    public static EurostatRegionalBuilder Population() => new(new EurostatDatasetSpec(
        "ro-population-nuts3", "demo_r_pjanaggr3",
        "Population on 1 January",
        "Resident population on 1 January by county (NUTS 3), all ages, both sexes.",
        Categories.Demographics, ["population", "demography", "nuts3"],
        new Dictionary<string, string> { ["sex"] = "T", ["age"] = "TOTAL", ["freq"] = "A" },
        "unit",
        new Dictionary<string, IndicatorDefinition>
        {
            ["NR"] = new("population", "Population", "Resident population on 1 January.", "persons", Aggregation.Sum, 0, []),
        },
        SinceYear: 2014,
        GeoLevels: [Domain.Geography.GeoLevels.Country, Domain.Geography.GeoLevels.Nuts3]));

    public static EurostatRegionalBuilder Gdp() => new(new EurostatDatasetSpec(
        "ro-gdp-nuts3", "nama_10r_3gdp",
        "Gross domestic product by county",
        "GDP at current market prices by county (NUTS 3): total (million EUR) and per inhabitant (EUR).",
        Categories.Economy, ["gdp", "economy", "nuts3"],
        new Dictionary<string, string> { ["freq"] = "A" },
        "unit",
        new Dictionary<string, IndicatorDefinition>
        {
            ["EUR_HAB"] = new("gdp_per_inhabitant", "GDP per inhabitant", "GDP at current market prices per inhabitant.", "EUR per inhabitant", Aggregation.None, 0, [], Direction: IndicatorDirection.HigherIsBetter),
            ["MIO_EUR"] = new("gdp_total", "GDP", "GDP at current market prices.", "million EUR", Aggregation.Sum, 1, []),
        },
        SinceYear: 2010,
        GeoLevels: [Domain.Geography.GeoLevels.Country, Domain.Geography.GeoLevels.Nuts3]));
}
