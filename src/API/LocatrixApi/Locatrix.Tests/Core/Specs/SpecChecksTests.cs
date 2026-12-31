using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Core.Specs;

/// <summary>Checks declared in spec files (ADR-0055): the loader reads the block strictly, the runner reports failures.</summary>
public class SpecChecksTests
{
    private const string TempoPath = "Countries/RO/Specs/housing/ro-test-tempo.json";

    private const string Tempo = """
        {
          "kind": "tempo-locality",
          "id": "ro-test-tempo",
          "title": { "en": "Test dwellings", "ro": "Locuințe de test" },
          "description": { "en": "A test.", "ro": "Un test." },
          "category": "housing",
          "tags": ["housing"],
          "indicators": [
            {
              "matrix": "LOC104B", "option": "Total", "id": "dwellings_completed",
              "name": { "en": "Dwellings completed", "ro": "Locuințe terminate" },
              "description": { "en": "New dwellings.", "ro": "Locuințe noi." },
              "unit": { "en": "dwellings", "ro": "locuințe" },
              "aggregation": "sum", "decimals": 0
            },
            {
              "matrix": "LOC104B", "option": "Urban", "id": "urban_share",
              "name": { "en": "Urban share", "ro": "Ponderea urbană" },
              "description": { "en": "A share.", "ro": "O pondere." },
              "unit": "percent",
              "aggregation": "none", "decimals": 1
            }
          ],
          "notes": [{ "en": "A note.", "ro": "O notă." }]
        }
        """;

    private static string WithChecks(string checks)
    {
        var node = JsonNode.Parse(Tempo)!.AsObject();
        node["checks"] = JsonNode.Parse(checks);
        return node.ToJsonString();
    }

    private static DatasetSpecs Load(string json) => DatasetSpecLoader.Load([(TempoPath, json)], ["ro"]);

    private static string Problem(string checks) => Assert.Throws<InvalidDataException>(() => Load(WithChecks(checks))).Message;

    [Fact]
    public void A_checks_block_is_read_with_its_defaults()
    {
        var specs = Load(WithChecks("""
            {
              "sumsTo": [{ "from": "lau", "to": "nuts3" }],
              "range": [{ "indicators": ["urban_share"], "min": 0, "max": 100 }],
              "coverage": [{ "level": "nuts3", "atLeast": 2, "fromYear": 2015 }],
              "noRepeatedPeriod": [{ "level": "nuts3", "indicators": ["dwellings_completed"], "severity": "error" }],
              "comments": ["Why something is not declared."]
            }
            """));

        var checks = specs.Checks["ro-test-tempo"];
        var sums = Assert.Single(checks.SumsTo);
        Assert.Equal(["dwellings_completed"], sums.Indicators); // every additive indicator, not the share
        Assert.Equal(IssueSeverity.Warning, sums.Severity);
        Assert.Null(sums.Tolerance);
        Assert.Equal(["dwellings_completed", "urban_share"], Assert.Single(checks.Coverage).Indicators);
        Assert.Equal(IssueSeverity.Error, Assert.Single(checks.RepeatedPeriods).Severity);
        Assert.Equal(3, checks.RepeatedPeriods[0].MinPlaces);
        Assert.Equal(1, checks.Decimals["urban_share"]);
    }

    [Fact]
    public void A_file_without_checks_has_none()
    {
        Assert.Empty(Load(Tempo).Checks);
    }

    [Theory]
    [InlineData("{}", "declares no check")]
    [InlineData("""{ "sumsTo": [] }""", "'sumsTo' is empty")]
    [InlineData("""{ "sumsTo": [{ "from": "nuts3", "to": "lau" }] }""", "must be a finer level")]
    [InlineData("""{ "sumsTo": [{ "from": "lau", "to": "locality" }] }""", "must be levels of")]
    [InlineData("""{ "sumsTo": [{ "from": "lau", "to": "nuts3", "indicators": ["urban_share"] }] }""", "is not additive")]
    [InlineData("""{ "sumsTo": [{ "from": "lau", "to": "nuts3", "tolerance": -1 }] }""", "'tolerance'")]
    [InlineData("""{ "range": [{ "indicators": ["nope"], "min": 0 }] }""", "'nope' is not an indicator of the file")]
    [InlineData("""{ "range": [{ "min": 5, "max": 1 }] }""", "'min' is above 'max'")]
    [InlineData("""{ "range": [{ "levels": ["lau"] }] }""", "give 'min', 'max' or both")]
    [InlineData("""{ "coverage": [{ "level": "nuts3", "atLeast": 0 }] }""", "'atLeast' must be 1 or more")]
    [InlineData("""{ "noRepeatedPeriod": [{ "level": "nuts3", "severity": "fatal" }] }""", "unknown severity 'fatal'")]
    [InlineData("""{ "noRepeatedPeriod": [{ "level": "nuts3", "minPlaces": 1 }] }""", "'minPlaces'")]
    [InlineData("""{ "range": [{ "min": 0, "indicators": [] }] }""", "'indicators' is empty")]
    [InlineData("""{ "range": [{ "min": 0, "minimum": 0 }] }""", "minimum")]
    [InlineData("""{ "sumTo": [{ "from": "lau", "to": "nuts3" }] }""", "sumTo")]
    [InlineData("""{ "step": [{ "level": "nuts3", "maxFactor": 1 }] }""", "'maxFactor' must be a number above 1")]
    [InlineData("""{ "step": [{ "level": "region", "maxFactor": 2 }] }""", "'level' must be one of")]
    [InlineData("""{ "step": [] }""", "'step' is empty")]
    public void A_bad_checks_block_stops_the_build_naming_the_file(string checks, string expected)
    {
        var message = Problem(checks);
        Assert.StartsWith($"Dataset spec {TempoPath}:", message, StringComparison.Ordinal);
        Assert.Contains(expected, message, StringComparison.Ordinal);
    }

    /// <summary>Two counties of one region (A: two UATs, B: one), a second region with no county here, the country.</summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Testland", null, RomanianCodes.Of(nuts: "RO")),
            new("ROA1", "RO", GeoLevels.Nuts2, "Region A1", "RO", RomanianCodes.Of(nuts: "ROA1")),
            new("ROB1", "RO", GeoLevels.Nuts2, "Region B1", "RO", RomanianCodes.Of(nuts: "ROB1")),
            new("ROA11", "RO", GeoLevels.Nuts3, "County A", "RO", RomanianCodes.Of(siruta: "10", nuts: "ROA11", countyCode: "1")),
            new("ROA12", "RO", GeoLevels.Nuts3, "County B", "RO", RomanianCodes.Of(siruta: "20", nuts: "ROA12", countyCode: "2")),
            new("RO_1", "RO", GeoLevels.Lau, "One", "ROA11", RomanianCodes.Of(siruta: "1", lau: "RO_1")),
            new("RO_2", "RO", GeoLevels.Lau, "Two", "ROA11", RomanianCodes.Of(siruta: "2", lau: "RO_2")),
            new("RO_3", "RO", GeoLevels.Lau, "Three", "ROA12", RomanianCodes.Of(siruta: "3", lau: "RO_3")),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private static DatasetChecks Checks(
        IReadOnlyList<SumsToCheck>? sums = null, IReadOnlyList<RangeCheck>? ranges = null, IReadOnlyList<CoverageCheck>? coverage = null,
        IReadOnlyList<RepeatedPeriodCheck>? repeated = null, IReadOnlyList<StepCheck>? steps = null) =>
        new("ro-test", sums ?? [], ranges ?? [], coverage ?? [], repeated ?? [], new Dictionary<string, int> { ["n"] = 0, ["r"] = 1 }, steps);

    private static IssueLog Run(DatasetChecks checks, params Observation[] observations)
    {
        var issues = new IssueLog();
        SpecChecks.Run(checks, observations, Geography(), issues);
        return issues;
    }

    [Fact]
    public void Sums_compare_complete_parts_only_and_name_the_place_and_period()
    {
        var checks = Checks(sums: [new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, ["n"], null, IssueSeverity.Warning)]);
        var issues = Run(checks,
            new("n", "RO_1", "2020", 10), new("n", "RO_2", "2020", 5), new("n", "ROA11", "2020", 15), // adds up
            new("n", "RO_1", "2021", 10), new("n", "RO_2", "2021", 5), new("n", "ROA11", "2021", 16), // off by 1
            new("n", "RO_3", "2021", 7), new("n", "ROA12", "2021", 7),
            new("n", "RO_1", "2022", 10), new("n", "ROA11", "2022", 99)); // RO_2 has no value: not compared

        var warning = Assert.Single(issues.Issues, i => i.Severity == IssueSeverity.Warning);
        Assert.Equal(SpecChecks.SumsCode, warning.Code);
        Assert.Equal("n", warning.Context);
        Assert.Contains("1 of 3 nuts3 values", warning.Message, StringComparison.Ordinal);
        Assert.Contains("ROA11 2021 (16, sum 15)", warning.Message, StringComparison.Ordinal);
        var info = Assert.Single(issues.Issues, i => i.Severity == IssueSeverity.Info);
        Assert.Contains("1 nuts3 values not compared", info.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Sums_go_up_by_nesting_NUTS_codes_and_take_a_declared_tolerance()
    {
        var region = Checks(sums: [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Nuts2, ["n"], 2, IssueSeverity.Warning)]);
        Assert.Empty(Run(region, new("n", "ROA11", "2020", 10), new("n", "ROA12", "2020", 5), new("n", "ROA1", "2020", 17)).Issues);
        Assert.Single(Run(region, new("n", "ROA11", "2020", 10), new("n", "ROA12", "2020", 5), new("n", "ROA1", "2020", 18)).Issues);

        // UATs to the country: through their county's parent, every UAT of the geography needed.
        var country = Checks(sums: [new SumsToCheck(GeoLevels.Lau, GeoLevels.Country, ["n"], null, IssueSeverity.Error)]);
        var issues = Run(country, new("n", "RO_1", "2020", 1), new("n", "RO_2", "2020", 2), new("n", "RO_3", "2020", 3), new("n", "RO", "2020", 7));
        Assert.Equal(IssueSeverity.Error, Assert.Single(issues.Issues).Severity);
    }

    [Fact]
    public void The_default_tolerance_allows_the_rounding_of_decimals()
    {
        // One decimal, two parts: (2 + 1) × 0.05 = 0.15.
        var checks = Checks(sums: [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Nuts2, ["r"], null, IssueSeverity.Warning)]);
        Assert.Empty(Run(checks, new("r", "ROA11", "2020", 1.1), new("r", "ROA12", "2020", 2.2), new("r", "ROA1", "2020", 3.4)).Issues);
        Assert.Single(Run(checks, new("r", "ROA11", "2020", 1.1), new("r", "ROA12", "2020", 2.2), new("r", "ROA1", "2020", 3.5)).Issues);
    }

    [Fact]
    public void Range_reports_values_outside_the_bounds_at_the_declared_levels()
    {
        var checks = Checks(ranges: [new RangeCheck(["r"], 0, 100, [GeoLevels.Lau], IssueSeverity.Warning)]);
        var issues = Run(checks, new("r", "RO_1", "2020", 100), new("r", "RO_2", "2020", 100.5), new("r", "RO_3", "2020", -1), new("r", "ROA11", "2020", 400));

        var issue = Assert.Single(issues.Issues);
        Assert.Equal(SpecChecks.RangeCode, issue.Code);
        Assert.Contains("2 values outside 0–100: RO_2 2020 (100.5); RO_3 2020 (-1)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Coverage_counts_places_of_the_level_per_period_from_the_first_year()
    {
        var checks = Checks(coverage: [new CoverageCheck(GeoLevels.Lau, 3, ["n"], 2020, IssueSeverity.Warning)]);
        var issues = Run(checks,
            new("n", "RO_1", "2019", 1), // before fromYear
            new("n", "RO_1", "2020", 1), new("n", "RO_2", "2020", 1), new("n", "RO_3", "2020", 1),
            new("n", "RO_1", "2021", 1), new("n", "RO_2", "2021", 1), new("n", "ROA11", "2021", 2));

        var issue = Assert.Single(issues.Issues);
        Assert.Equal(SpecChecks.CoverageCode, issue.Code);
        Assert.Contains("1 periods within the lau series (2019–2021) with fewer than 3 places: 2021 (2)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Coverage_ignores_national_years_before_and_after_the_level_but_not_a_gap_inside()
    {
        var checks = Checks(coverage: [new CoverageCheck(GeoLevels.Nuts3, 2, ["n"], null, IssueSeverity.Warning)]);
        Observation[] county(string period) => [new("n", "ROA11", period, 1), new("n", "ROA12", period, 1)];
        var issues = Run(checks,
        [
            new("n", "RO", "2018", 2), // the national series starts earlier
            .. county("2019"), new("n", "RO", "2019", 2),
            new("n", "RO", "2020", 2), // a gap inside the county series
            .. county("2021"), new("n", "RO", "2021", 2),
            new("n", "RO", "2022", 2), // the newest year, national only
        ]);

        var issue = Assert.Single(issues.Issues);
        Assert.Contains("1 periods within the nuts3 series (2019–2021) with fewer than 2 places: 2020 (0)", issue.Message, StringComparison.Ordinal);
        Assert.Contains("no nuts3 place", Assert.Single(Run(checks, new Observation("n", "RO", "2020", 1)).Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_repeated_period_or_one_value_everywhere_is_reported_and_zeros_pass()
    {
        var checks = Checks(repeated: [new RepeatedPeriodCheck(GeoLevels.Lau, ["n"], 3, IssueSeverity.Warning)]);
        var issues = Run(checks,
            new("n", "RO_1", "2019", 0), new("n", "RO_2", "2019", 0), new("n", "RO_3", "2019", 0), // all zero: passes
            new("n", "RO_1", "2020", 1), new("n", "RO_2", "2020", 2), new("n", "RO_3", "2020", 3),
            new("n", "RO_1", "2021", 1), new("n", "RO_2", "2021", 2), new("n", "RO_3", "2021", 3), // repeats 2020
            new("n", "RO_1", "2022", 4), new("n", "RO_2", "2022", 4), new("n", "RO_3", "2022", 4)); // one value everywhere

        var issue = Assert.Single(issues.Issues);
        Assert.Equal(SpecChecks.RepeatedPeriodCode, issue.Code);
        Assert.Contains("2021 (repeats 2020 at all 3 places); 2022 (all 3 places 4)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_step_above_the_factor_either_way_is_reported_at_its_level_from_the_first_year()
    {
        // Real county deaths (ro-deaths-by-cause-county): Vâlcea 3,301 (2024) → 4,661 (2025), ×1.41; Iași's neoplasms
        // 1,881 → 275, ×6.84; Bistrița-Năsăud 4,637 (2021) → 3,519 (2022), ×1.32, the pandemic's largest, passes.
        var checks = Checks(steps: [new StepCheck(GeoLevels.Nuts3, 1.35, ["n", "r"], 2010, IssueSeverity.Warning)]);
        var issues = Run(checks,
            new("n", "ROA11", "2024", 3301), new("n", "ROA11", "2025", 4661),
            new("n", "ROA12", "2008", 47), new("n", "ROA12", "2009", 4700), // into a year before 2010: not checked
            new("n", "ROA12", "2021", 4637), new("n", "ROA12", "2022", 3519),
            new("r", "ROA12", "2024", 1881), new("r", "ROA12", "2025", 275),
            new("n", "RO_1", "2024", 1), new("n", "RO_1", "2025", 9), // another level
            new("r", "ROA11", "2024", 0), new("r", "ROA11", "2025", 9)); // from zero: no factor

        Assert.All(issues.Issues, i => Assert.Equal(SpecChecks.StepCode, i.Code));
        Assert.Equal(
            [
                "n: 1 nuts3 steps from one period to the next above ×1.35, which the source does not flag (a possible series break): County A ROA11 2024→2025 (3301 → 4661, ×1.41) (published as the source gives them).",
                "r: 1 nuts3 steps from one period to the next above ×1.35, which the source does not flag (a possible series break): County B ROA12 2024→2025 (1881 → 275, ×6.84) (published as the source gives them).",
            ],
            issues.Issues.Select(i => i.Message));
    }

    [Fact]
    public void A_step_check_is_read_from_a_spec_file()
    {
        var checks = Load(WithChecks("""{ "step": [{ "level": "nuts3", "maxFactor": 1.5, "indicators": ["dwellings_completed"], "fromYear": 2000 }] }""")).Checks["ro-test-tempo"];
        var step = Assert.Single(checks.Steps!);
        Assert.Equal((GeoLevels.Nuts3, 1.5, 2000, IssueSeverity.Warning), (step.Level, step.MaxFactor, step.FromYear, step.Severity));
        Assert.Equal(["dwellings_completed"], step.Indicators);
    }

    [Fact]
    public void Too_few_places_are_not_judged_repeated()
    {
        var checks = Checks(repeated: [new RepeatedPeriodCheck(GeoLevels.Nuts3, ["n"], 3, IssueSeverity.Warning)]);
        Assert.Empty(Run(checks, new("n", "ROA11", "2020", 1), new("n", "ROA12", "2020", 1), new("n", "ROA11", "2021", 1), new("n", "ROA12", "2021", 1)).Issues);
    }

    [Fact]
    public void The_runner_checks_only_datasets_with_declared_checks_and_never_changes_values()
    {
        var runner = new SpecChecks(new Dictionary<string, DatasetChecks>
        {
            ["ro-test"] = Checks(ranges: [new RangeCheck(["n"], 0, null, null, IssueSeverity.Info)]),
        });
        Observation[] observations = [new("n", "RO_1", "2020", -5)];
        var issues = new IssueLog();
        runner.Run("ro-other", observations, Geography(), issues);
        Assert.Empty(issues.Issues);
        runner.Run("ro-test", observations, Geography(), issues);
        Assert.Equal(IssueSeverity.Info, Assert.Single(issues.Issues).Severity);
        Assert.Equal(-5, observations[0].Value);
    }

    [Fact]
    public void A_named_range_is_one_issue_with_counts_per_period_the_farthest_value_and_the_places_by_name()
    {
        var checks = Checks(ranges: [new RangeCheck(["n", "r"], 0, 100, null, IssueSeverity.Warning, NamePlaces: 2)]);
        var issues = Run(checks,
            new Observation("n", "RO_1", "2020", 150), new Observation("n", "RO_2", "2020", 99), new Observation("n", "RO_3", "2020", 120),
            new Observation("n", "RO_1", "2021", 205.16), new Observation("r", "RO_2", "2021", 101), new Observation("r", "RO_3", "2021", 100));

        var issue = Assert.Single(issues.Issues);
        Assert.Equal(SpecChecks.RangeCode, issue.Code);
        Assert.Equal(IssueSeverity.Warning, issue.Severity);
        Assert.Contains("4 values outside 0–100", issue.Message, StringComparison.Ordinal);
        Assert.Contains("n 2020: 2, n 2021: 1, r 2021: 1", issue.Message, StringComparison.Ordinal);
        Assert.Contains("farthest out: 205.16", issue.Message, StringComparison.Ordinal);
        Assert.Contains("One 2021 (205.16); One 2020 (150)", issue.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("Three", issue.Message, StringComparison.Ordinal);
        Assert.Empty(Run(checks, new Observation("n", "RO_1", "2020", 100)).Issues);
    }

    [Fact]
    public void A_name_that_repeats_at_its_level_is_followed_by_the_parents_name()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Testland", null, RomanianCodes.Of(nuts: "RO")),
            new("ROA11", "RO", GeoLevels.Nuts3, "County A", "RO", RomanianCodes.Of(siruta: "10", nuts: "ROA11", countyCode: "1")),
            new("ROA12", "RO", GeoLevels.Nuts3, "County B", "RO", RomanianCodes.Of(siruta: "20", nuts: "ROA12", countyCode: "2")),
            new("RO_1", "RO", GeoLevels.Lau, "Bara", "ROA11", RomanianCodes.Of(siruta: "1", lau: "RO_1")),
            new("RO_2", "RO", GeoLevels.Lau, "Bara", "ROA12", RomanianCodes.Of(siruta: "2", lau: "RO_2")),
            new("RO_3", "RO", GeoLevels.Lau, "Unique", "ROA12", RomanianCodes.Of(siruta: "3", lau: "RO_3")),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var issues = new IssueLog();

        SpecChecks.Run(Checks(ranges: [new RangeCheck(["n"], 0, 100, null, IssueSeverity.Warning, NamePlaces: 3)]), [new("n", "RO_1", "2020", 150), new("n", "RO_2", "2020", 140), new("n", "RO_3", "2020", 130)], geography, issues);

        var message = Assert.Single(issues.Issues).Message;
        Assert.Contains("Bara (County A) 2020 (150)", message, StringComparison.Ordinal);
        Assert.Contains("Bara (County B) 2020 (140)", message, StringComparison.Ordinal);
        Assert.Contains("Unique 2020 (130)", message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_committed_check_names_indicators_of_its_file()
    {
        // Loading resolves every block; this pins that the committed blocks exist and cover these kinds.
        var declared = SpecChecks.Embedded.Declared;
        var files = DatasetSpecs.Embedded.Files.Where(f => declared.ContainsKey(f.DatasetId)).Select(f => f.Kind).Distinct().Order(StringComparer.Ordinal);
        Assert.Equal(
            [EurostatRegionalKind.Name, "gtfs-static", RatioKind.Name, TableKind.Name, TempoCountyKind.Name, TempoLocalityKind.Name, TempoNationalKind.Name],
            files);
    }

    [Fact]
    public void A_regions_rate_outside_its_counties_values_is_a_warning_on_any_dataset()
    {
        // TFT0522, 2025 and 2024: the Nord-Vest region and its six counties, shortened to two.
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO11", "RO", GeoLevels.Nuts2, "Nord-Vest", "RO", RomanianCodes.Of(nuts: "RO11")),
            new("RO111", "RO", GeoLevels.Nuts3, "Bihor", "RO", RomanianCodes.Of(nuts: "RO111")),
            new("RO112", "RO", GeoLevels.Nuts3, "Bistrița-Năsăud", "RO", RomanianCodes.Of(nuts: "RO112")),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        IndicatorDefinition[] indicators = [new("rate", "Rate", "", "", Aggregation.None, 1, []), new("victims", "Victims", "", "", Aggregation.Sum, 0, [])];
        var issues = new IssueLog();

        SpecChecks.RegionsBetweenCounties(indicators,
            [
                new("rate", "RO11", "2025", 41.1), new("rate", "RO111", "2025", 90.3), new("rate", "RO112", "2025", 218.9),
                new("rate", "RO11", "2024", 90.2), new("rate", "RO111", "2024", 90.3), new("rate", "RO112", "2024", 218.9), // the rounding
                new("rate", "RO11", "2023", 5), new("rate", "RO111", "2023", 90.3), // a county without a value: not compared
                new("victims", "RO11", "2025", 900), new("victims", "RO111", "2025", 400), new("victims", "RO112", "2025", 500),
            ], geography, issues);

        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, SpecChecks.BetweenCode), (issue.Severity, issue.Code));
        Assert.StartsWith("rate: 1 region values lie outside the values of their own counties: Nord-Vest RO11 2025 (41.1, its counties 90.3 to 218.9)", issue.Message, StringComparison.Ordinal);
    }
}
