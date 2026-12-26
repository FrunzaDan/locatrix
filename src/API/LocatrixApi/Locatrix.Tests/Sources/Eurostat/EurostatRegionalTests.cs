using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Sources.Eurostat;

/// <summary>
/// ADR-0035: Eurostat tables at NUTS 2 and NUTS 3 with more than one breakdown (an indicator's own filters), values below
/// zero where a spec allows them, and a dimension the spec does not fix.
/// </summary>
public sealed class EurostatRegionalTests : IDisposable
{
    private const string SpecPath = "Countries/RO/Specs/health/ro-test-eurostat.json";

    private readonly string _rawDirectory = Directory.CreateTempSubdirectory("locatrix-test-").FullName;

    // Cut from the live demo_r_mlifexp response of 2026-12-04 (Eurostat update 2026-11-13): both sexes and women, at
    // birth and at 65, the country and three regions, 2023–2024. Values and flags as Eurostat published them.
    private const string LifeExpectancySample = """
        {"label":"Life expectancy by age, sex and NUTS 2 region","updated":"2026-11-13T23:00:00+0100","id":["freq","unit","sex","age","geo","time"],"size":[1,1,2,2,4,2],
         "value":{"24":19.0,"25":19.1,"26":19.3,"27":19.3,"28":19.0,"29":19.2,"30":18.3,"31":18.5,"16":80.2,"17":80.3,"18":80.4,"19":80.3,"20":80.8,"21":81.0,"22":79.5,"23":79.8,
                  "8":17.2,"9":17.3,"10":17.5,"11":17.6,"12":17.3,"13":17.4,"14":16.8,"15":17.0,"0":76.3,"1":76.5,"2":76.9,"3":77.0,"4":77.6,"5":77.8,"6":76.4,"7":76.4},
         "status":{"0":"e","1":"e","25":"e"},
         "dimension":{"freq":{"category":{"index":{"A":0}}},"unit":{"category":{"index":{"YR":0}}},"sex":{"category":{"index":{"T":0,"F":1}}},
                      "age":{"category":{"index":{"Y_LT1":0,"Y65":1}}},"geo":{"category":{"index":{"RO":0,"RO12":1,"RO32":2,"RO42":3}}},
                      "time":{"category":{"index":{"2023":0,"2024":1}}}},
         "extension":{"status":{"label":{"e":"estimated"}}}}
        """;

    // Cut from the live demo_r_gind3 response of 2026-12-04 (update 2026-07-21): population and natural change in 2024.
    private const string PopulationChangeSample = """
        {"label":"Population change - Demographic balance and crude rates at regional level (NUTS 3) ","updated":"2026-07-21T23:00:00+0200",
         "id":["freq","indic_de","geo","time"],"size":[1,2,5,1],
         "value":{"0":19067576,"1":2288061,"2":325697,"3":2305447,"4":1721784,"5":-100938,"6":-8420,"7":-1826,"8":-6953,"9":-6897},
         "status":{"0":"e","1":"e","2":"e","3":"e","4":"e"},
         "dimension":{"freq":{"category":{"index":{"A":0}}},"indic_de":{"category":{"index":{"JAN":0,"NATGROW":1}}},
                      "geo":{"category":{"index":{"RO":0,"RO12":1,"RO121":2,"RO32":3,"RO321":4}}},"time":{"category":{"index":{"2024":0}}}},
         "extension":{"status":{"label":{"e":"estimated"}}}}
        """;

    /// <summary>The test counties with their three regions (NUTS 2024 codes).</summary>
    private static GeographyReference RegionGeography()
    {
        var counties = TestGeography.Create().Entities;
        GeoEntity[] regions =
        [
            new("RO12", "RO", GeoLevels.Nuts2, "Centru", "RO", RomanianCodes.Of(nuts: "RO12")),
            new("RO32", "RO", GeoLevels.Nuts2, "București-Ilfov", "RO", RomanianCodes.Of(nuts: "RO32")),
            new("RO42", "RO", GeoLevels.Nuts2, "Vest", "RO", RomanianCodes.Of(nuts: "RO42")),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", [counties[0], .. regions, .. counties.Skip(1)], codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private async Task<(DatasetBuildOutput Output, IssueLog Issues, string Url)> Build(string datasetId, string json, GeographyReference geography)
    {
        var issues = new IssueLog();
        var raw = new SampleRawStore(json, _rawDirectory);
        var output = await new EurostatRegionalBuilder(DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>(datasetId))
            .BuildAsync(new BuildContext(raw, geography, issues), TestContext.Current.CancellationToken);
        return (output, issues, raw.Urls.Single());
    }

    [Fact]
    public void County_only_tables_are_summed_where_every_county_has_a_value()
    {
        var levels = new Dictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        Observation[] counties =
        [
            new("people", "RO121", "2030", 10, "e"), new("people", "RO422", "2030", 20), new("people", "RO321", "2030", 30),
            new("people", "RO121", "2035", 11), new("share", "RO321", "2030", 5),
        ];

        var sums = EurostatRegionalBuilder.SumCounties(counties, new HashSet<string> { "people" }, RegionGeography(), levels);

        // 2030: each region has its one test county, the country all three; 2035 has one county only, so no country value.
        Assert.Contains(new Observation("people", "RO", "2030", 60, "e"), sums);
        Assert.Contains(new Observation("people", "RO12", "2030", 10, "e"), sums);
        Assert.Contains(new Observation("people", "RO12", "2035", 11), sums);
        Assert.DoesNotContain(sums, o => o.GeoId == "RO" && o.Period == "2035");
        Assert.DoesNotContain(sums, o => o.IndicatorId == "share");
        Assert.Equal([GeoLevels.Country, GeoLevels.Nuts2], levels["people"]);
    }

    [Fact]
    public async Task An_indicators_own_filters_pick_its_cells_at_the_regions()
    {
        var (output, issues, url) = await Build("ro-life-expectancy-nuts2", LifeExpectancySample, RegionGeography());

        Assert.Equal("https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_mlifexp?format=JSON&lang=EN&sinceTimePeriod=1990"
            + "&freq=A&unit=YR&sex=T&sex=M&sex=F&age=Y_LT1&age=Y65&geo=RO&geo=RO12&geo=RO32&geo=RO42", url);
        Assert.Equal(32, output.Observations.Count);
        Assert.Contains(new Observation("life_expectancy_birth", "RO", "2024", 76.5, "e"), output.Observations);
        Assert.Contains(new Observation("life_expectancy_birth", "RO12", "2024", 77.0), output.Observations);
        Assert.Contains(new Observation("life_expectancy_65_women", "RO", "2024", 19.1, "e"), output.Observations);
        Assert.Contains(new Observation("life_expectancy_65_women", "RO32", "2024", 19.2), output.Observations);
        Assert.Contains(new Observation("life_expectancy_birth_women", "RO42", "2023", 79.5), output.Observations);
        Assert.DoesNotContain(output.Observations, o => o.IndicatorId.EndsWith("_men", StringComparison.Ordinal)); // not in the sample
        Assert.DoesNotContain(issues.Issues, i => i.Severity != IssueSeverity.Info);
        Assert.Equal([GeoLevels.Country, GeoLevels.Nuts2], DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>("ro-life-expectancy-nuts2").GeoLevels);
    }

    [Fact]
    public async Task Values_below_zero_are_kept_where_the_spec_allows_them_and_missing_places_are_reported_per_level()
    {
        var (output, issues, url) = await Build("ro-population-change-nuts3", PopulationChangeSample, RegionGeography());

        Assert.EndsWith("&geo=RO&geo=RO12&geo=RO32&geo=RO42&geo=RO121&geo=RO422&geo=RO321", url, StringComparison.Ordinal);
        Assert.Contains(new Observation("natural_change", "RO", "2024", -100938), output.Observations);
        Assert.Contains(new Observation("natural_change", "RO12", "2024", -8420), output.Observations);
        Assert.Contains(new Observation("population", "RO32", "2024", 2305447, "e"), output.Observations);
        Assert.Equal(10, output.Observations.Count);
        Assert.Equal(["Only 2 of 3 development regions have data.", "Only 2 of 3 counties have data."],
            issues.Issues.Where(i => i.Severity == IssueSeverity.Warning && i.Code == IssueCodes.SourceMissingPeriod).Select(i => i.Message));
        // Vâlcea is not in the sample: a place flag no value carries is reported.
        Assert.Contains("0 values of deaths", Assert.Single(issues.Issues, i => i.Code == "value.place_flag" && i.Severity == IssueSeverity.Warning).Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_value_below_zero_is_reported_and_left_out_where_the_spec_does_not_allow_it()
    {
        var json = PopulationChangeSample.Replace("\"JAN\":0,\"NATGROW\":1", "\"LBIRTH\":0,\"DEATH\":1", StringComparison.Ordinal);

        var (output, issues, _) = await Build("ro-population-change-nuts3", json, RegionGeography());

        Assert.Equal(5, output.Observations.Count);
        Assert.All(output.Observations, o => Assert.Equal("live_births", o.IndicatorId));
        Assert.Equal(5, issues.Issues.Count(i => i.Code == IssueCodes.ValueOutOfRange));
    }

    [Fact]
    public async Task A_dimension_the_spec_does_not_fix_fails_the_build()
    {
        var json = """
            {"id":["freq","unit","sex","geo","time"],"size":[1,1,2,1,1],"value":{"0":6900,"1":7000},
             "dimension":{"freq":{"category":{"index":{"A":0}}},"unit":{"category":{"index":{"EUR_HAB":0}}},"sex":{"category":{"index":{"M":0,"F":1}}},
                          "geo":{"category":{"index":{"RO121":0}}},"time":{"category":{"index":{"2024":0}}}}}
            """;

        var problem = await Assert.ThrowsAsync<InvalidDataException>(() => Build("ro-gdp-nuts3", json, TestGeography.Create()));

        Assert.Contains("no code for 'sex' (M, F)", problem.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_spec_without_own_filters_asks_for_the_same_url_as_before()
    {
        var json = """
            {"id":["unit","geo","time"],"size":[1,1,1],"value":{"0":1},
             "dimension":{"unit":{"category":{"index":{"EUR_HAB":0}}},"geo":{"category":{"index":{"RO121":0}}},"time":{"category":{"index":{"2024":0}}}}}
            """;

        var (_, _, url) = await Build("ro-gdp-nuts3", json, RegionGeography());

        // The cache key of the published GDP dataset: the regions of the geography are not asked for.
        Assert.Equal("https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/nama_10r_3gdp?format=JSON&lang=EN&sinceTimePeriod=2010"
            + "&freq=A&unit=EUR_HAB&unit=MIO_EUR&geo=RO&geo=RO121&geo=RO422&geo=RO321", url);
    }

    [Fact]
    public void A_combined_break_code_is_a_series_break()
    {
        Assert.Equal(["b", "be", "bu"], EurostatFlags.SeriesBreaks(["e", "bu", "b", "be", "p"]));
        Assert.Equal(["b"], EurostatFlags.SeriesBreaks(["p", "e"]));
    }

    private const string Spec = """
        {
          "kind": "eurostat-regional",
          "id": "ro-test-eurostat",
          "title": { "en": "Test life expectancy", "ro": "Speranța de viață de test" },
          "description": { "en": "A test.", "ro": "Un test." },
          "category": "health",
          "tags": ["health"],
          "eurostatCode": "demo_r_mlifexp",
          "sinceYear": 1990,
          "geoLevels": ["country", "nuts2"],
          "filters": { "freq": "A", "unit": "YR" },
          "indicatorDimension": "sex",
          "indicators": [
            { "code": "T", "id": "at_birth", "name": { "en": "At birth", "ro": "La naștere" }, "description": { "en": "At birth.", "ro": "La naștere." },
              "unit": { "en": "years", "ro": "ani" }, "aggregation": "none", "decimals": 1, "filters": { "age": "Y_LT1" } },
            { "code": "T", "id": "at_65", "name": { "en": "At 65", "ro": "La 65 de ani" }, "description": { "en": "At 65.", "ro": "La 65 de ani." },
              "unit": { "en": "years", "ro": "ani" }, "aggregation": "none", "decimals": 1, "filters": { "age": "Y65" }, "allowNegative": true }
          ]
        }
        """;

    private static string Problem(Action<JsonObject> edit)
    {
        var node = JsonNode.Parse(Spec)!.AsObject();
        edit(node);
        return Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([(SpecPath, node.ToJsonString())], ["ro"])).Message;
    }

    [Fact]
    public void The_loader_reads_an_indicators_own_filters_and_checks_them()
    {
        var spec = Assert.Single(DatasetSpecLoader.Load([(SpecPath, Spec)], ["ro"]).Of<EurostatDatasetSpec>());
        Assert.Equal(["T|age=Y_LT1", "T|age=Y65"], spec.Indicators.Select(i => EurostatIndicator.KeyOf(i.Code, i.Filters)));
        Assert.Equal([false, true], spec.Indicators.Select(i => i.AllowNegative));

        Assert.Contains("must name the same dimensions as the first indicator's (age)",
            Problem(o => o["indicators"]![1]!.AsObject().Remove("filters")), StringComparison.Ordinal);
        Assert.Contains("indicator code and filters 'T|age=Y_LT1' is listed twice",
            Problem(o => o["indicators"]![1]!["filters"]!["age"] = "Y_LT1"), StringComparison.Ordinal);
        Assert.Contains("filter 'unit' must fix a dimension other than",
            Problem(o =>
            {
                o["indicators"]![0]!["filters"] = new JsonObject { ["unit"] = "YR" };
                o["indicators"]![1]!["filters"] = new JsonObject { ["unit"] = "PC" };
            }), StringComparison.Ordinal);
        Assert.Contains("filter 'sex' must fix a dimension other than",
            Problem(o =>
            {
                o["indicators"]![0]!["filters"] = new JsonObject { ["sex"] = "M" };
                o["indicators"]![1]!["filters"] = new JsonObject { ["sex"] = "F" };
            }), StringComparison.Ordinal);
    }

    [Fact]
    public void Every_eurostat_spec_names_its_levels_and_rates_never_add_up()
    {
        foreach (var spec in DatasetSpecs.Embedded.Of<EurostatDatasetSpec>())
        {
            Assert.Contains(GeoLevels.Country, spec.GeoLevels);
            Assert.All(spec.Indicators.Where(i => i.Definition.Unit is "%" or "years"), i => Assert.Equal(Aggregation.None, i.Definition.Aggregation));
            Assert.All(spec.Indicators.Where(i => i.Definition.Aggregation == Aggregation.Sum), i => Assert.NotEqual(IndicatorDirection.HigherIsBetter, i.Definition.Direction)); // ADR-0097
        }
    }

    public void Dispose() => Directory.Delete(_rawDirectory, recursive: true);

    private sealed class SampleRawStore(string json, string directory) : IRawStore
    {
        public List<string> Urls { get; } = [];

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            Urls.Add(url);
            var path = Path.Combine(directory, $"{Guid.NewGuid():N}.json");
            File.WriteAllText(path, json);
            return Task.FromResult(new RawFile(url, path, "test", DateTimeOffset.UnixEpoch, FromCache: true));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
