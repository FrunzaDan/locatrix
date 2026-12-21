using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Countries.RO.Specs;

/// <summary>
/// Justice per county (wave 15 K, ADR-0048): INS TEMPO JUS109A/JUS107B, JUS104C/JUS107A, TFT0522 and Eurostat
/// crim_gen_reg, one dataset per stage, every indicator sensitive (justice) and lower-is-better (ADR-0098).
/// </summary>
public sealed class JusticeSpecsTests
{
    private static readonly string[] Ids =
    [
        "ro-offences-solved-police-county", "ro-persons-convicted-county", "ro-domestic-violence-victims-county", "ro-offences-by-type-nuts3",
    ];

    [Fact]
    public void Every_justice_indicator_is_sensitive_and_lower_is_better_in_the_safety_category()
    {
        var specs = DatasetSpecs.Embedded;
        var indicators = specs.Of<TempoCountySpec>().Where(s => Ids.Contains(s.DatasetId)).SelectMany(s => s.Indicators.Select(i => (s.Category, i.Definition)))
            .Concat(specs.Of<EurostatDatasetSpec>().Where(s => Ids.Contains(s.DatasetId)).SelectMany(s => s.Indicators.Select(i => (s.Category, i.Definition))))
            .ToList();

        Assert.Equal(4 + 3 + 14, indicators.Count);
        Assert.All(indicators, i =>
        {
            Assert.Equal(Categories.Safety, i.Category);
            Assert.Equal(IndicatorSensitivity.Justice, i.Definition.Sensitivity);
            Assert.Equal(IndicatorDirection.LowerIsBetter, i.Definition.Direction);
            // Rates are never added up the levels; counts only where INS or Eurostat give no total.
            Assert.Equal(i.Definition.Unit.Contains("100,000", StringComparison.Ordinal) ? Aggregation.None : Aggregation.Sum, i.Definition.Aggregation);
        });
    }

    [Fact]
    public void Theft_of_2019_carries_the_break_eurostat_states_and_other_types_do_not()
    {
        var spec = DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>("ro-offences-by-type-nuts3");
        var issues = new IssueLog();
        // crim_gen_reg, Romania, as published on 2026-06-29: theft 2018 and 2019, homicide 2019; one value Eurostat flags itself.
        var flagged = EurostatRegionalBuilder.FlagSeriesBreaks(
        [
            new Observation("offences_theft", "RO", "2018", 100_407),
            new Observation("offences_theft", "RO", "2019", 66_801),
            new Observation("offences_theft", "RO113", "2019", 1_970, "p"),
            new Observation("offences_homicide", "RO", "2019", 255),
        ], spec.Indicators, issues, spec.EurostatCode);

        Assert.Equal([null, "definition_changed", "p", null], flagged.Select(o => o.Flag));
        Assert.Contains(issues.Issues, i => i.Code == "value.series_break" && i.Message.StartsWith("1 values of 2019 carry the flag 'definition_changed'", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "value.series_break" && i.Message.Contains("offences_theft 2019", StringComparison.Ordinal));
    }

    [Fact]
    public void A_eurostat_break_must_fall_after_the_first_year()
    {
        const string spec = """
            {
              "kind": "eurostat-regional", "id": "ro-test-crime",
              "title": { "en": "Test", "ro": "Test" }, "description": { "en": "Test.", "ro": "Test." },
              "category": "safety", "tags": ["justice"], "eurostatCode": "crim_gen_reg", "sinceYear": 2015,
              "geoLevels": ["nuts3"], "filters": { "freq": "A" }, "indicatorDimension": "iccs",
              "indicators": [{
                "code": "ICCS0502", "id": "offences_theft", "name": { "en": "Thefts", "ro": "Furturi" },
                "description": { "en": "Thefts.", "ro": "Furturi." }, "unit": { "en": "offences", "ro": "infracțiuni" },
                "aggregation": "sum", "decimals": 0, "sensitivity": "justice", "direction": "lower-is-better",
                "seriesBreaks": [{ "year": 2015, "code": "definition_changed", "label": { "en": "break", "ro": "întrerupere" } }]
              }],
              "notes": [{ "en": "A note.", "ro": "O notă." }]
            }
            """;
        var error = Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([("Countries/RO/Specs/safety/ro-test-crime.json", spec)], ["ro"]));
        Assert.Contains("'seriesBreaks' year 2015 must fall after 'sinceYear'", error.Message, StringComparison.Ordinal);

        var loaded = DatasetSpecLoader.Load([("Countries/RO/Specs/safety/ro-test-crime.json", spec.Replace("\"year\": 2015", "\"year\": 2019", StringComparison.Ordinal))], ["ro"]);
        var eurostat = Assert.Single(loaded.Of<EurostatDatasetSpec>());
        Assert.Equal(["A note."], eurostat.Notes);
        Assert.Equal(2019, Assert.Single(eurostat.Indicators.Single().SeriesBreaks!).Year);
    }
}
