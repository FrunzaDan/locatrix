using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Products.Ratios;

/// <summary>
/// Signed sums in ratio specs (ADR-0012 wave 13 amendment): a numerator or denominator of 2–4 added or subtracted
/// inputs, a place lacking a term left out and counted, negative results only where the spec allows them. Sample values
/// are the published INS figures for Alba Iulia (RO_1017), Cluj-Napoca (RO_54975) and Aiud (RO_1213).
/// </summary>
public class SignedSumRatioTests
{
    private const string RatioPath = "Countries/RO/Specs/demographics/ro-test-change.json";

    private const string Ratio = """
        {
          "kind": "ratio",
          "id": "ro-test-change",
          "title": { "en": "Natural change", "ro": "Spor natural" },
          "description": { "en": "A test ratio.", "ro": "Un raport de test." },
          "category": "demographics",
          "tags": ["population"],
          "temporalResolution": "annual",
          "updateFrequency": { "en": "Annual", "ro": "Anual" },
          "notes": [{ "en": "Births and deaths of year Y, population on 1 January of Y.", "ro": "Nașteri și decese din anul A, populația la 1 ianuarie a anului A." }],
          "ratios": [
            {
              "id": "natural_change_per_1000",
              "name": { "en": "Natural change per 1,000 inhabitants", "ro": "Sporul natural la 1.000 de locuitori" },
              "description": { "en": "Births minus deaths per 1,000 inhabitants.", "ro": "Nașteri minus decese la 1.000 de locuitori." },
              "unit": { "en": "per 1,000 inhabitants", "ro": "la 1.000 de locuitori" },
              "decimals": 2,
              "formula": { "en": "(live births − deaths) ÷ population × 1,000", "ro": "(născuți vii − decedați) ÷ populație × 1.000" },
              "numerator": { "sum": [
                { "input": { "dataset": "ro-vital-events-uat", "indicator": "live_births" } },
                { "input": { "dataset": "ro-vital-events-uat", "indicator": "deaths" }, "sign": -1 }
              ] },
              "denominator": { "dataset": "ro-population-uat", "indicator": "population_domicile" },
              "scale": 1000,
              "period": "same-year",
              "periodRule": { "en": "Year Y over 1 January of Y.", "ro": "Anul A la 1 ianuarie a anului A." },
              "allowNegative": true
            }
          ]
        }
        """;

    private static readonly string[] ExtraLines = ["a", "b", "c"];

    private static readonly Dictionary<string, IReadOnlyCollection<string>> Buildable = new(StringComparer.Ordinal)
    {
        ["ro-vital-events-uat"] = ["live_births", "deaths"],
        ["ro-population-uat"] = ["population_domicile"],
        ["ro-test-change"] = ["natural_change_per_1000"],
    };

    private static DatasetSpecs Load(Action<JsonObject>? edit = null)
    {
        var node = JsonNode.Parse(Ratio)!.AsObject();
        edit?.Invoke(node);
        return DatasetSpecLoader.Load([(RatioPath, node.ToJsonString())], ["ro"]);
    }

    private static string Problem(Action<JsonObject> edit) => Assert.Throws<InvalidDataException>(() => Load(edit)).Message;

    private static JsonObject First(JsonObject spec) => spec["ratios"]![0]!.AsObject();

    private static PublishedDataset Dataset(string id, IReadOnlyList<string> indicators, IReadOnlyList<ObservationFlag>? flags, params Observation[] observations) => new(
        new DatasetInfo(id, id, "", Categories.Demographics, [], ["src-" + id], "RO", [], TemporalResolution.Annual, "", [],
            [.. indicators.Select(i => new IndicatorDefinition(i, i, "", "", Aggregation.Sum, 0, []))],
            0, observations.Length, DatasetStatus.Published, $"v-{id}", $"datasets/{id}/observations.json",
            new Provenance([$"https://example.org/{id}"], new DateTimeOffset(2026, 12, 1, 0, 0, 0, TimeSpan.Zero), "2026-11-01", "test", []),
            flags),
        observations);

    [Fact]
    public void Loads_a_signed_sum_with_its_terms_signs_and_the_allow_negative_flag()
    {
        var ratio = Load().Of<RatioDatasetSpec>().Single().Ratios.Single();

        Assert.Equal([("ro-vital-events-uat", "live_births", 1), ("ro-vital-events-uat", "deaths", -1)],
            ratio.Numerator.Terms.Select(t => (t.Input.DatasetId, t.Input.IndicatorId, t.Sign)));
        Assert.False(ratio.Numerator.IsSingle);
        Assert.True(ratio.Denominator.IsSingle);
        Assert.Equal("live_births − deaths", ratio.Numerator.Describe());
        Assert.True(ratio.AllowNegative);
        Assert.Equal(["Births and deaths of year Y, population on 1 January of Y."], Load().Of<RatioDatasetSpec>().Single().Notes);
        Assert.False(Load(o => First(o).Remove("allowNegative")).Of<RatioDatasetSpec>().Single().Ratios.Single().AllowNegative);
    }

    [Fact]
    public void Rejects_sums_that_break_the_rules_naming_the_file()
    {
        Assert.Contains("numerator has a 'sum' and a 'dataset'",
            Problem(o => First(o)["numerator"]!["dataset"] = "ro-vital-events-uat"), StringComparison.Ordinal);
        Assert.Contains("numerator 'sum' needs 2–4 terms; it has 1.",
            Problem(o => First(o)["numerator"]!["sum"]!.AsArray().RemoveAt(1)), StringComparison.Ordinal);
        Assert.Contains("numerator 'sum' needs 2–4 terms; it has 5.", Problem(o =>
        {
            var sum = First(o)["numerator"]!["sum"]!.AsArray();
            foreach (var line in ExtraLines)
            {
                sum.Add(new JsonObject { ["input"] = new JsonObject { ["dataset"] = "ro-vital-events-uat", ["indicator"] = line } });
            }
        }), StringComparison.Ordinal);
        Assert.Contains("numerator term 2 has sign 2; a sign is 1 or -1.", Problem(o => First(o)["numerator"]!["sum"]![1]!["sign"] = 2), StringComparison.Ordinal);
        Assert.Contains("numerator term 1 is a sum; a term is one input.",
            Problem(o => First(o)["numerator"]!["sum"]![0]!["input"] = JsonNode.Parse(First(o)["numerator"]!.ToJsonString())), StringComparison.Ordinal);
        Assert.Contains("numerator term 2 needs a 'dataset' and an 'indicator'",
            Problem(o => First(o)["numerator"]!["sum"]![1]!["input"]!.AsObject().Remove("dataset")), StringComparison.Ordinal);
        Assert.Contains("numerator term of ratio natural_change_per_1000 'ro-vital-events-uat/live_births' is listed twice.",
            Problem(o => First(o)["numerator"]!["sum"]![1]!["input"]!["indicator"] = "live_births"), StringComparison.Ordinal);
        Assert.Contains("the formula must show every term, with '−' for the subtracted ones.",
            Problem(o => First(o)["formula"]!["en"] = "births and deaths ÷ population × 1,000"), StringComparison.Ordinal);
        Assert.Contains("'fromYear' 2020 is after 'toYear' 2019.", Problem(o =>
        {
            First(o)["fromYear"] = 2020;
            First(o)["toYear"] = 2019;
        }), StringComparison.Ordinal);
        Assert.StartsWith($"Dataset spec {RatioPath}:", Problem(o => First(o)["numerator"]!["sum"]![1]!["sign"] = 0), StringComparison.Ordinal);
    }

    [Fact]
    public void The_startup_check_names_a_bad_term_so_the_cli_stops_with_exit_2()
    {
        RatioInputCheck.Check(Load(), Buildable);

        // Program.cs turns an InvalidDataException at start-up into exit code 2.
        var problem = Assert.Throws<InvalidDataException>(() =>
            RatioInputCheck.Check(Load(o => First(o)["numerator"]!["sum"]![1]!["input"]!["indicator"] = "death"), Buildable)).Message;
        Assert.Equal(
            $"Dataset spec {RatioPath}: ratio natural_change_per_1000: numerator term 2 indicator 'death' not in dataset 'ro-vital-events-uat' (it has: deaths, live_births).",
            problem);

        var dataset = Assert.Throws<InvalidDataException>(() =>
            RatioInputCheck.Check(Load(o => First(o)["numerator"]!["sum"]![0]!["input"]!["dataset"] = "ro-vital-events"), Buildable)).Message;
        Assert.Contains("numerator term 1 dataset 'ro-vital-events' is not built by the pipeline", dataset, StringComparison.Ordinal);
    }

    [Fact]
    public void Adds_and_subtracts_terms_per_place_and_reports_a_place_or_period_a_term_lacks()
    {
        var operand = new RatioOperand([
            new RatioTerm(new InputIndicator("ro-population-uat", "population_domicile")),
            new RatioTerm(new InputIndicator("ro-census-2021-uat", "resident_population"), -1),
        ]);
        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Combine(operand,
        [
            [
                new("population_domicile", "RO_1017", "2020", 74_000),
                new("population_domicile", "RO_1017", "2021", 74_704),
                new("population_domicile", "RO_54975", "2021", 328_108),
                new("population_domicile", "RO_1213", "2021", 25_148),
                new("population_domicile", "RO_1017", "2022", 74_500),
            ],
            [
                new("resident_population", "RO_1017", "2021", 64_227),
                new("resident_population", "RO_54975", "2021", 286_598),
            ],
        ], null, "Absent population share", issues);

        Assert.Equal([("RO_1017", "2021", 10_477.0), ("RO_54975", "2021", 41_510.0)], result.Select(o => (o.GeoId, o.Period, o.Value)));
        Assert.All(result, o => Assert.Equal("population_domicile − resident_population", o.IndicatorId));
        var missing = Assert.Single(issues.Issues, i => i.Code == "derived.missing-term");
        Assert.Equal(IssueSeverity.Warning, missing.Severity);
        Assert.Contains("1 places lack a term", missing.Message, StringComparison.Ordinal);
        Assert.Contains("RO_1213 (2021: no resident_population)", missing.Message, StringComparison.Ordinal);
        var noPeriod = Assert.Single(issues.Issues, i => i.Code == "derived.term-no-period");
        Assert.Contains("resident_population (ro-census-2021-uat) has no values for 2020, 2022", noPeriod.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_place_lacking_a_term_in_a_period_the_rule_does_not_divide_is_not_reported()
    {
        var operand = new RatioOperand([
            new RatioTerm(new InputIndicator("ro-domicile-migration-uat", "domicile_arrivals")),
            new RatioTerm(new InputIndicator("ro-domicile-migration-uat", "domicile_departures"), -1),
        ]);
        List<IReadOnlyList<Observation>> terms =
        [
            [new("domicile_arrivals", "RO_1017", "1990", 900), new("domicile_arrivals", "RO_1017", "1992", 1_000)],
            [new("domicile_departures", "RO_1017", "1990", 800), new("domicile_departures", "RO_1213", "1990", 50),
             new("domicile_departures", "RO_1017", "1992", 1_100), new("domicile_departures", "RO_1213", "1992", 60)],
        ];

        var issues = new IssueLog();
        var result = RatioDatasetBuilder.Combine(operand, terms, null, "Net migration", issues, period => string.CompareOrdinal(period, "1992") >= 0);

        Assert.Equal([("RO_1017", "1990", 100.0), ("RO_1017", "1992", -100.0)], result.Select(o => (o.GeoId, o.Period, o.Value)));
        var missing = Assert.Single(issues.Issues, i => i.Code == "derived.missing-term").Message;
        Assert.Contains("1 places lack a term", missing, StringComparison.Ordinal);
        Assert.Contains("RO_1213 (1992: no domicile_arrivals)", missing, StringComparison.Ordinal);
        Assert.DoesNotContain("1990", missing, StringComparison.Ordinal);
    }

    [Fact]
    public void A_sum_carries_the_first_carried_flag_of_its_terms()
    {
        var operand = new RatioOperand([
            new RatioTerm(new InputIndicator("ro-residence-migration-uat", "residence_arrivals")),
            new RatioTerm(new InputIndicator("ro-residence-migration-uat", "residence_departures"), -1),
        ]);
        var result = RatioDatasetBuilder.Combine(operand,
        [
            [new("residence_arrivals", "RO_1017", "2001", 1_420, "reference_date_changed"), new("residence_arrivals", "RO_1017", "2002", 1_500, "other")],
            [new("residence_departures", "RO_1017", "2001", 1_568, "reference_date_changed"), new("residence_departures", "RO_1017", "2002", 1_400)],
        ], ["reference_date_changed"], "Net residence migration", new IssueLog());

        Assert.Equal([("2001", -148.0, "reference_date_changed"), ("2002", 100.0, null)], result.Select(o => (o.Period, o.Value, o.Flag)));
    }

    [Fact]
    public void Leaves_out_a_negative_result_unless_the_spec_allows_it()
    {
        var allowed = Load().Of<RatioDatasetSpec>().Single().Ratios.Single();
        var numerator = new List<Observation> { new("n", "RO_1017", "2024", 467 - 657), new("n", "RO_1213", "2024", 13) };
        var denominator = new List<Observation> { new("population_domicile", "RO_1017", "2024", 74_449), new("population_domicile", "RO_1213", "2024", 28_538) };

        var issues = new IssueLog();
        Assert.Equal([("RO_1017", -2.5521), ("RO_1213", 0.4555)], RatioDatasetBuilder.Compute(allowed, numerator, denominator, issues).Select(o => (o.GeoId, o.Value)));
        Assert.Contains(issues.Issues, i => i.Code == "derived.negative-kept" && i.Message.Contains("1 values are below zero", StringComparison.Ordinal));

        issues = new IssueLog();
        var kept = RatioDatasetBuilder.Compute(allowed with { AllowNegative = false }, numerator, denominator, issues);
        Assert.Equal(["RO_1213"], kept.Select(o => o.GeoId));
        var negative = Assert.Single(issues.Issues, i => i.Code == "derived.negative");
        Assert.Equal(IssueSeverity.Warning, negative.Severity);
        Assert.Contains("RO_1017 (2024: -2.5521)", negative.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Natural_change_and_the_absent_share_from_real_shaped_inputs()
    {
        var inputs = new Dictionary<string, PublishedDataset>
        {
            ["ro-vital-events-uat"] = Dataset("ro-vital-events-uat", ["live_births", "deaths"], null,
                new Observation("live_births", "RO_1017", "2024", 467), new Observation("deaths", "RO_1017", "2024", 657),
                new Observation("live_births", "RO_54975", "2024", 2_459), new Observation("deaths", "RO_54975", "2024", 2_932)),
            ["ro-population-uat"] = Dataset("ro-population-uat", ["population_domicile"], null,
                new Observation("population_domicile", "RO_1017", "2021", 74_704), new Observation("population_domicile", "RO_54975", "2021", 328_108),
                new Observation("population_domicile", "RO_1017", "2024", 74_449), new Observation("population_domicile", "RO_54975", "2024", 327_075)),
            ["ro-census-2021-uat"] = Dataset("ro-census-2021-uat", ["resident_population"], null,
                new Observation("resident_population", "RO_1017", "2021", 64_227), new Observation("resident_population", "RO_54975", "2021", 286_598)),
            ["ro-domicile-migration-uat"] = Dataset("ro-domicile-migration-uat", ["domicile_arrivals", "domicile_departures"], null),
            ["ro-residence-migration-uat"] = Dataset("ro-residence-migration-uat", ["residence_arrivals", "residence_departures"], null),
        };

        var change = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-population-change-rates")).Build(inputs, new IssueLog());
        Assert.Equal([("RO_1017", -2.5521), ("RO_54975", -1.4462)],
            change.Observations.Where(o => o.IndicatorId == "natural_change_per_1000").Select(o => (o.GeoId, o.Value)));

        var absentBuilder = new RatioDatasetBuilder(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-absent-population-share"));
        Assert.Equal(["ro-population-uat", "ro-census-2021-uat"], absentBuilder.InputDatasetIds);
        var absent = absentBuilder.Build(inputs, new IssueLog());
        Assert.Equal([("RO_1017", "2021", 14.0247), ("RO_54975", "2021", 12.6513)], absent.Observations.Select(o => (o.GeoId, o.Period, o.Value)));
        Assert.Contains(absent.Dataset.Notes, n => n.Contains("1 January 2021", StringComparison.Ordinal) && n.Contains("1 December 2021", StringComparison.Ordinal));
        Assert.Contains(absent.Dataset.Notes, n => n.Contains("population by domicile on 1 January 2021 − census resident population", StringComparison.Ordinal));
    }

    [Fact]
    public void The_wave_13_derived_specs_have_a_formula_and_both_periods_in_their_notes()
    {
        string[] ids =
        [
            "ro-absent-population-share", "ro-population-change-rates", "ro-ageing-index", "ro-pupils-per-school-age-child",
            "ro-beds-per-hospital", "ro-jobs-per-employed-resident", "ro-agriculture-shares-nuts3", "ro-land-use-shares",
        ];
        foreach (var spec in ids.Select(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>))
        {
            // Owner question 4: no directions; since ADR-0097 people away from home count as bad in themselves.
            Assert.All(spec.Ratios, r => Assert.Equal(r.Indicator.Id == "absent_population_share" ? IndicatorDirection.LowerIsBetter : null, r.Indicator.Direction));
            Assert.All(spec.Ratios, r => Assert.False(string.IsNullOrWhiteSpace(r.Indicator.Formula)));
            Assert.NotEmpty(spec.Notes!);
        }

        // Balances may be negative; the other ratios may not.
        Assert.All(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-population-change-rates").Ratios, r => Assert.True(r.AllowNegative));
        Assert.True(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-absent-population-share").Ratios.Single().AllowNegative);
        Assert.False(DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-beds-per-hospital").Ratios.Single().AllowNegative);

        // Jobs per employed resident: only the census year.
        var jobs = DatasetSpecs.Embedded.Spec<RatioDatasetSpec>("ro-jobs-per-employed-resident").Ratios.Single();
        Assert.Equal("2021", jobs.DenominatorPeriod("2021"));
        Assert.Null(jobs.DenominatorPeriod("2020"));
        Assert.Null(jobs.DenominatorPeriod("2022"));
    }
}
