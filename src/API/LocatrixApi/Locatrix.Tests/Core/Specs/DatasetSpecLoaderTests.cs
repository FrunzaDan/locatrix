using System.Text.Json;
using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Specs;

/// <summary>The dataset spec files (ADR-0031): the committed ones load, and a bad one stops the build with a clear message.</summary>
public class DatasetSpecLoaderTests
{
    private const string RatioPath = "Countries/RO/Specs/housing/ro-test-ratio.json";
    private const string TempoPath = "Countries/RO/Specs/housing/ro-test-tempo.json";

    private static readonly string[] Languages = ["ro"];

    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private const string Ratio = """
        {
          "$schema": "../../../../Specs/dataset-spec.schema.json",
          "kind": "ratio",
          "id": "ro-test-ratio",
          "title": { "en": "Dwellings per 1,000 inhabitants", "ro": "Locuințe la 1.000 de locuitori" },
          "description": { "en": "A test ratio.", "ro": "Un raport de test." },
          "category": "housing",
          "tags": ["housing"],
          "temporalResolution": "annual",
          "updateFrequency": { "en": "Annual", "ro": "Anual" },
          "ratios": [
            {
              "id": "dwellings_per_1000",
              "name": { "en": "Dwellings per 1,000 inhabitants", "ro": "Locuințe la 1.000 de locuitori" },
              "description": { "en": "Dwellings per 1,000 inhabitants.", "ro": "Locuințe la 1.000 de locuitori." },
              "unit": { "en": "per 1,000 inhabitants", "ro": "la 1.000 de locuitori" },
              "decimals": 1,
              "formula": { "en": "dwellings ÷ population × 1,000", "ro": "locuințe ÷ populație × 1.000" },
              "numerator": { "dataset": "ro-dwelling-stock", "indicator": "dwellings_stock" },
              "denominator": { "dataset": "ro-population-uat", "indicator": "population_domicile" },
              "scale": 1000,
              "period": "next-year",
              "fromYear": 2000,
              "periodRule": { "en": "Stock of Y over the population of Y+1.", "ro": "Fondul din Y la populația din Y+1." },
              "excludePlaces": ["RO"]
            }
          ]
        }
        """;

    private const string Tempo = """
        {
          "kind": "tempo-locality",
          "id": "ro-test-tempo",
          "title": { "en": "Test dwellings", "ro": "Locuințe de test" },
          "description": { "en": "A test.", "ro": "Un test." },
          "category": "housing",
          "tags": ["housing"],
          "firstYear": 1990,
          "indicators": [
            {
              "matrix": "LOC104B", "option": "Total", "id": "dwellings_completed",
              "name": { "en": "Dwellings completed", "ro": "Locuințe terminate" },
              "description": { "en": "New dwellings.", "ro": "Locuințe noi." },
              "unit": { "en": "dwellings", "ro": "locuințe" },
              "aggregation": "sum", "decimals": 0
            }
          ],
          "notes": [{ "en": "A note.", "ro": "O notă." }]
        }
        """;

    private static DatasetSpecs Load(params (string Path, string Json)[] files) => DatasetSpecLoader.Load(files, Languages);

    private static string Problem(string path, string json) =>
        Assert.Throws<InvalidDataException>(() => Load((path, json))).Message;

    private static string Edit(string json, Action<JsonObject> edit)
    {
        var node = JsonNode.Parse(json)!.AsObject();
        edit(node);
        return node.ToJsonString();
    }

    [Fact]
    public void Every_committed_spec_loads()
    {
        var specs = DatasetSpecs.Embedded;
        // Counted from the files on disk, so adding a spec never means editing this test.
        var root = Path.Combine(RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic");
        var kinds = Directory.GetFiles(Path.Combine(root, "Countries"), "*.json", SearchOption.AllDirectories)
            .Where(f => f.Replace('\\', '/').Contains("/Specs/", StringComparison.Ordinal))
            .Select(f => JsonNode.Parse(File.ReadAllText(f))!["kind"]!.GetValue<string>())
            .ToList();
        Assert.Equal(kinds.Count(k => k == "tempo-locality"), specs.Of<TempoLocalitySpec>().Count);
        Assert.Equal(kinds.Count(k => k == "eurostat-regional"), specs.Of<EurostatDatasetSpec>().Count);
        Assert.Equal(kinds.Count(k => k == "ratio"), specs.Of<RatioDatasetSpec>().Count);
        Assert.Equal(kinds.Count(k => k == "osm-count"), specs.Of<OsmCountSpec>().Count);
        Assert.Equal(kinds.Count, specs.Files.Count);
        Assert.True(specs.Of<TempoLocalitySpec>().Count >= 10 && specs.Of<EurostatDatasetSpec>().Count >= 2 && specs.Of<RatioDatasetSpec>().Count >= 25);
        Assert.All(specs.Files, f => Assert.Equal("RO", f.CountryCode));
        Assert.Equal(specs.Files.Count, specs.Files.Select(f => f.DatasetId).Distinct(StringComparer.Ordinal).Count());
        Assert.NotEmpty(specs.Translations);
        Assert.All(specs.Translations, t => Assert.Equal("ro", t.Language));
    }

    [Fact]
    public void Every_spec_file_in_the_source_tree_is_built_in()
    {
        var root = Path.Combine(RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic");
        var onDisk = Directory.GetFiles(Path.Combine(root, "Countries"), "*.json", SearchOption.AllDirectories)
            .Select(f => Path.GetRelativePath(root, f).Replace('\\', '/'))
            .Where(f => f.Contains("/Specs/", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal);
        Assert.Equal(onDisk, DatasetSpecs.Embedded.Files.Select(f => f.Path));
    }

    [Fact]
    public void Every_ratio_input_is_a_published_indicator()
    {
        var catalog = JsonSerializer.Deserialize<PublishedCatalog>(
            File.ReadAllBytes(Path.Combine(RepoRoot(), "src", "UI", "public", "data", "catalog.json")), Web)!;
        var indicators = catalog.Datasets.ToDictionary(d => d.Id, d => d.Indicators.Select(i => i.Id).ToHashSet(StringComparer.Ordinal), StringComparer.Ordinal);
        foreach (var input in DatasetSpecs.Embedded.Of<RatioDatasetSpec>().SelectMany(s => s.Ratios).SelectMany(r => r.Numerator.Terms.Concat(r.Denominator.Terms)).Select(t => t.Input))
        {
            Assert.True(indicators.ContainsKey(input.DatasetId), $"{input.DatasetId} is not published");
            Assert.All(input.Parts, p => Assert.Contains(p, indicators[input.DatasetId]));
        }
    }

    [Fact]
    public void A_valid_spec_becomes_the_builders_spec_with_its_romanian_beside_it()
    {
        var specs = Load((RatioPath, Ratio), (TempoPath, Tempo));

        var ratio = Assert.Single(specs.Of<RatioDatasetSpec>()).Ratios.Single();
        Assert.Equal("Dwellings per 1,000 inhabitants", ratio.Indicator.Name);
        Assert.Equal(Aggregation.None, ratio.Indicator.Aggregation);
        Assert.Equal("2021", ratio.DenominatorPeriod("2020"));
        Assert.Null(ratio.DenominatorPeriod("1999")); // fromYear
        Assert.False(ratio.Places!("RO"));
        Assert.True(ratio.Places!("RO_1017"));
        Assert.Equal(1990, Assert.Single(specs.Of<TempoLocalitySpec>()).FirstYear);
        Assert.Contains(specs.Translations, t => t.English == "dwellings" && t.Translation == "locuințe" && t.Where.StartsWith(TempoPath, StringComparison.Ordinal));
        // The same English in two files with the same Romanian is listed once.
        Assert.Single(specs.Translations, t => t.English == "Dwellings per 1,000 inhabitants");
    }

    [Fact]
    public void Reads_a_tempo_year_option_and_rejects_one_that_is_not_a_word()
    {
        Assert.Null(Assert.Single(Load((TempoPath, Tempo)).Of<TempoLocalitySpec>()).YearOption);
        Assert.Equal("Anul", Assert.Single(Load((TempoPath, Edit(Tempo, o => o["yearOption"] = "Anul"))).Of<TempoLocalitySpec>()).YearOption);
        Assert.Contains("'yearOption' 'Anul 2015' must be one word", Problem(TempoPath, Edit(Tempo, o => o["yearOption"] = "Anul 2015")), StringComparison.Ordinal);
        Assert.Contains("'yearOption' 'anul' must be one word", Problem(TempoPath, Edit(Tempo, o => o["yearOption"] = "anul")), StringComparison.Ordinal);
    }

    [Fact]
    public void Rejects_a_file_that_is_not_json_or_has_no_known_kind()
    {
        Assert.Contains("not valid JSON", Problem(RatioPath, "{ \"kind\": "), StringComparison.Ordinal);
        Assert.Contains("'kind' is missing", Problem(RatioPath, Edit(Ratio, o => o.Remove("kind"))), StringComparison.Ordinal);
        var unknown = Problem(RatioPath, Edit(Ratio, o => o["kind"] = "csv-table"));
        Assert.StartsWith($"Dataset spec {RatioPath}: unknown kind 'csv-table'", unknown, StringComparison.Ordinal);
        Assert.EndsWith($"known kinds: {string.Join(", ", SpecKindRegistry.Names)}.", unknown, StringComparison.Ordinal);
        Assert.Contains("ratio", SpecKindRegistry.Names);
    }

    [Fact]
    public void Rejects_unknown_and_missing_members()
    {
        Assert.Contains("'titel'", Problem(RatioPath, Edit(Ratio, o => o["titel"] = "x")), StringComparison.Ordinal);
        Assert.Contains("scales", Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["scales"] = 1)), StringComparison.Ordinal);
        Assert.Contains("missing required properties", Problem(RatioPath, Edit(Ratio, o => o.Remove("tags"))), StringComparison.Ordinal);
        Assert.Contains(RatioPath, Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!.AsObject().Remove("periodRule"))), StringComparison.Ordinal);
        Assert.Contains(TempoPath, Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["matrix"] = null)), StringComparison.Ordinal);
    }

    [Fact]
    public void Rejects_a_text_without_romanian_or_in_a_language_the_catalog_does_not_have()
    {
        var missing = Problem(RatioPath, Edit(Ratio, o => o["title"] = "Only English"));
        Assert.Equal($"Dataset spec {RatioPath}: title needs its 'ro' text next to the English (\"Only English\").", missing);
        Assert.Contains("'de' is not a catalog language",
            Problem(RatioPath, Edit(Ratio, o => o["title"]!["de"] = "Wohnungen")), StringComparison.Ordinal);
        Assert.Contains("has no English", Problem(RatioPath, Edit(Ratio, o => o["title"] = new JsonObject { ["ro"] = "Doar română" })), StringComparison.Ordinal);

        // No letters, or a unit the web app words itself: no translation needed.
        Load((RatioPath, Edit(Ratio, o => o["ratios"]![0]!["unit"] = "%")));
        Load((TempoPath, Edit(Tempo, o => o["indicators"]![0]!["unit"] = "persons")));
    }

    [Fact]
    public void Rejects_a_file_in_the_wrong_place_or_with_a_wrong_id_or_category()
    {
        Assert.Contains("Countries/<CC>/Specs/<category>/<dataset-id>.json", Problem("Specs/housing/ro-test-ratio.json", Ratio), StringComparison.Ordinal);
        Assert.Contains("must be the file name", Problem("Countries/RO/Specs/housing/ro-other.json", Ratio), StringComparison.Ordinal);
        Assert.Contains("must be the name of its folder", Problem("Countries/RO/Specs/health/ro-test-ratio.json", Ratio), StringComparison.Ordinal);
        Assert.Contains("unknown category 'housin'",
            Problem("Countries/RO/Specs/housin/ro-test-ratio.json", Edit(Ratio, o => o["category"] = "housin")), StringComparison.Ordinal);
        Assert.Contains("must start with the country code", Problem("Countries/HU/Specs/housing/ro-test-ratio.json", Ratio), StringComparison.Ordinal);
    }

    [Fact]
    public void Rejects_bad_values_in_a_ratio()
    {
        Assert.Contains("unknown period rule 'same-day'; known: same-year, next-year",
            Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["period"] = "same-day")), StringComparison.Ordinal);
        Assert.Contains("'scale' must be a positive number", Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["scale"] = 0)), StringComparison.Ordinal);
        Assert.Contains("unknown direction 'up'", Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["direction"] = "up")), StringComparison.Ordinal);
        Assert.Contains("unknown temporalResolution", Problem(RatioPath, Edit(Ratio, o => o["temporalResolution"] = "daily")), StringComparison.Ordinal);
        Assert.Contains("ratio id 'dwellings_per_1000' is listed twice",
            Problem(RatioPath, Edit(Ratio, o => o["ratios"]!.AsArray().Add(o["ratios"]![0]!.DeepClone()))), StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_an_indicators_kind_and_scenario_and_refuses_a_modelled_one_without_a_scenario()
    {
        // Absent and "observed" both publish no kind (ADR-0041); a modelled indicator carries its scenario.
        Assert.Null(Load((RatioPath, Ratio)).Of<RatioDatasetSpec>().Single().Ratios.Single().Indicator.Kind);
        var observed = Load((TempoPath, Edit(Tempo, o => o["indicators"]![0]!["kind"] = "observed"))).Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Null(observed.Kind);
        Assert.Null(observed.Scenario);
        var modelled = Load((RatioPath, Edit(Ratio, o =>
        {
            o["ratios"]![0]!["kind"] = "modelled";
            o["ratios"]![0]!["scenario"] = "RCP4.5";
        }))).Of<RatioDatasetSpec>().Single().Ratios.Single().Indicator;
        Assert.Equal(IndicatorKind.Modelled, modelled.Kind);
        Assert.Equal("RCP4.5", modelled.Scenario);
        var tempo = Load((TempoPath, Edit(Tempo, o =>
        {
            o["indicators"]![0]!["kind"] = "modelled";
            o["indicators"]![0]!["scenario"] = "RCP8.5";
        }))).Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Equal((IndicatorKind.Modelled, "RCP8.5"), (tempo.Kind, tempo.Scenario));

        Assert.Equal(
            $"Dataset spec {RatioPath}: indicator dwellings_per_1000: a modelled indicator needs its 'scenario' (such as \"RCP4.5\").",
            Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["kind"] = "modelled")));
        Assert.Contains("needs its 'scenario'", Problem(TempoPath, Edit(Tempo, o =>
        {
            o["indicators"]![0]!["kind"] = "modelled";
            o["indicators"]![0]!["scenario"] = " ";
        })), StringComparison.Ordinal);
        Assert.Equal(
            $"Dataset spec {TempoPath}: indicator dwellings_completed: 'scenario' is only for a modelled indicator (kind \"modelled\").",
            Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["scenario"] = "RCP4.5")));
        Assert.Contains("'scenario' is only for a modelled indicator", Problem(TempoPath, Edit(Tempo, o =>
        {
            o["indicators"]![0]!["kind"] = "observed";
            o["indicators"]![0]!["scenario"] = "RCP4.5";
        })), StringComparison.Ordinal);
        Assert.Contains("unknown kind 'projected'; known: modelled, observed",
            Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["kind"] = "projected")), StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_sensitivity_and_money_basis_and_checks_the_direction_beside_it()
    {
        // ADR-0048 and ADR-0046: absent publishes nothing; identity and civic data have no better side, justice has one (ADR-0098).
        var plain = Load((TempoPath, Tempo)).Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Equal((null, null), (plain.Sensitivity, plain.MoneyBasis));
        var tempo = Load((TempoPath, Edit(Tempo, o =>
        {
            o["indicators"]![0]!["sensitivity"] = "justice";
            o["indicators"]![0]!["direction"] = "lower-is-better";
            o["indicators"]![0]!["moneyBasis"] = "paid";
        }))).Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Equal((IndicatorSensitivity.Justice, IndicatorMoneyBasis.Paid), (tempo.Sensitivity, tempo.MoneyBasis));
        var ratio = Load((RatioPath, Edit(Ratio, o => o["ratios"]![0]!["sensitivity"] = "civic"))).Of<RatioDatasetSpec>().Single().Ratios.Single().Indicator;
        Assert.Equal(IndicatorSensitivity.Civic, ratio.Sensitivity);

        Assert.Equal(
            $"Dataset spec {TempoPath}: indicator dwellings_completed: identity and civic data have no 'direction' (ADR-0048).",
            Problem(TempoPath, Edit(Tempo, o =>
            {
                o["indicators"]![0]!["sensitivity"] = "identity";
                o["indicators"]![0]!["direction"] = "higher-is-better";
            })));
        Assert.Contains("a justice indicator needs its 'direction' (ADR-0098)",
            Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["sensitivity"] = "justice")), StringComparison.Ordinal);
        Assert.Contains("unknown sensitivity 'secret'; known: civic, identity, justice",
            Problem(RatioPath, Edit(Ratio, o => o["ratios"]![0]!["sensitivity"] = "secret")), StringComparison.Ordinal);
        Assert.Contains("unknown moneyBasis 'spent'; known: allocated, contracted, executed, paid",
            Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["moneyBasis"] = "spent")), StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_a_listing_and_gives_every_tempo_indicator_its_matrix_as_source_table()
    {
        // ADR-0084: absent publishes no listing; {} says the source gives only totals; related names another list.
        var plain = Load((TempoPath, Tempo)).Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Null(plain.Listing);
        Assert.Equal(new SourceTable("LOC104B", "http://statistici.insse.ro/tempoins/index.jsp?page=tempo3&lang=ro&ind=LOC104B"), plain.Table);
        var totals = Load((TempoPath, Edit(Tempo, o => o["indicators"]![0]!["listing"] = new JsonObject())))
            .Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Equal(new IndicatorListing(), totals.Listing);
        var related = Load((TempoPath, Edit(Tempo, o => o["indicators"]![0]!["listing"] = JsonNode.Parse("""{ "related": { "dataset": "ro-register", "indicator": "dwellings" } }"""))))
            .Of<TempoLocalitySpec>().Single().Indicators.Single().Definition;
        Assert.Equal(new RelatedItems("ro-register", "dwellings"), related.Listing?.Related);

        Assert.Contains("'listing' is for counts of things (aggregation sum), not for 'none'",
            Problem(TempoPath, Edit(Tempo, o =>
            {
                o["indicators"]![0]!["aggregation"] = "none";
                o["indicators"]![0]!["listing"] = new JsonObject();
            })), StringComparison.Ordinal);
        Assert.Contains("'listing' is for counts of things, not money",
            Problem(TempoPath, Edit(Tempo, o =>
            {
                o["indicators"]![0]!["moneyBasis"] = "paid";
                o["indicators"]![0]!["listing"] = new JsonObject();
            })), StringComparison.Ordinal);
        Assert.Contains("'listing.related.dataset' 'Register' is not a dataset id",
            Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["listing"] = JsonNode.Parse("""{ "related": { "dataset": "Register", "indicator": "dwellings" } }"""))),
            StringComparison.Ordinal);
        Assert.Contains(TempoPath, Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["listing"] = JsonNode.Parse("""{ "related": { "dataset": "ro-register" } }"""))), StringComparison.Ordinal);
        Assert.Contains(TempoPath, Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["listing"] = JsonNode.Parse("""{ "list": true }"""))), StringComparison.Ordinal);
    }

    [Fact]
    public void Every_committed_tempo_and_eurostat_indicator_names_its_source_table()
    {
        var specs = DatasetSpecs.Embedded;
        foreach (var indicator in specs.Of<TempoLocalitySpec>().SelectMany(s => s.Indicators).Concat(specs.Of<TempoCountySpec>().SelectMany(s => s.Indicators)))
        {
            Assert.Equal(TempoClient.Table(indicator.Matrix), indicator.Definition.Table);
        }

        foreach (var spec in specs.Of<EurostatDatasetSpec>())
        {
            Assert.All(spec.Indicators, i => Assert.Equal(
                new SourceTable(spec.EurostatCode, $"https://ec.europa.eu/eurostat/databrowser/view/{spec.EurostatCode}/default/table"), i.Definition.Table));
        }

        // Counts of things whose source gives only totals carry a listing (ADR-0084); the accommodation counts name SITUR's register.
        var accommodation = specs.Of<TempoLocalitySpec>().Single(s => s.DatasetId == "ro-accommodation-uat").Indicators.Select(i => i.Definition).ToList();
        Assert.All(accommodation, i => Assert.Equal("ro-situr-accommodation", i.Listing?.Related?.Dataset));
    }

    [Fact]
    public void Rejects_a_tempo_matrix_mixing_indicators_with_and_without_a_category()
    {
        var problem = Problem(TempoPath, Edit(Tempo, o =>
        {
            var second = o["indicators"]![0]!.DeepClone().AsObject();
            second["id"] = "other";
            second.Remove("option");
            o["indicators"]!.AsArray().Add(second);
        }));
        Assert.Contains("matrix LOC104B: either every indicator names its 'option'", problem, StringComparison.Ordinal);
        Assert.Contains("not a TEMPO matrix code", Problem(TempoPath, Edit(Tempo, o => o["indicators"]![0]!["matrix"] = "loc104b")), StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_several_series_breaks_and_rejects_bad_ones()
    {
        static JsonObject Break(int year, string code, string en) =>
            new() { ["year"] = year, ["code"] = code, ["label"] = new JsonObject { ["en"] = en, ["ro"] = "serie întreruptă: " + en } };

        var two = Load((TempoPath, Edit(Tempo, o => o["seriesBreaks"] = new JsonArray(Break(2011, "census_rebased", "census"), Break(2021, "census_rebased", "census")))));
        var breaks = Assert.Single(two.Of<TempoLocalitySpec>()).SeriesBreaks!;
        Assert.Equal([2011, 2021], breaks.Select(b => b.Year));
        Assert.All(breaks, b => Assert.Equal("census", b.Label));
        Assert.Single(two.Translations, t => t.English == "census");

        Assert.Contains("'seriesBreaks' is empty", Problem(TempoPath, Edit(Tempo, o => o["seriesBreaks"] = new JsonArray())), StringComparison.Ordinal);
        Assert.Contains("'seriesBreaks' year '2011' is listed twice",
            Problem(TempoPath, Edit(Tempo, o => o["seriesBreaks"] = new JsonArray(Break(2011, "a", "x"), Break(2011, "b", "y")))), StringComparison.Ordinal);
        Assert.Contains("code 'census_rebased' has two labels",
            Problem(TempoPath, Edit(Tempo, o => o["seriesBreaks"] = new JsonArray(Break(2011, "census_rebased", "x"), Break(2021, "census_rebased", "y")))), StringComparison.Ordinal);
        Assert.Contains("year 1990 must fall after the first year published",
            Problem(TempoPath, Edit(Tempo, o => o["seriesBreaks"] = new JsonArray(Break(1990, "a", "x")))), StringComparison.Ordinal);
        Assert.Contains("code 'Census' must be lower_snake_case",
            Problem(TempoPath, Edit(Tempo, o => o["seriesBreaks"] = new JsonArray(Break(2011, "Census", "x")))), StringComparison.Ordinal);
        Assert.Contains("seriesBreak", Problem(TempoPath, Edit(Tempo, o => o["seriesBreak"] = Break(2011, "a", "x"))), StringComparison.Ordinal);

        // A break of one indicator stands with it: the same rules, and one a year with the file's own.
        var single = Load((TempoPath, Edit(Tempo, o => o["indicators"]![0]!["seriesBreaks"] = new JsonArray(Break(2011, "public_added", "public too")))));
        var spec = Assert.Single(single.Of<TempoLocalitySpec>());
        Assert.Null(spec.SeriesBreaks);
        Assert.Equal(new SeriesBreak(2011, "public_added", "public too"), Assert.Single(spec.Indicators[0].SeriesBreaks!));
        Assert.Contains("'seriesBreaks' year '2011' is listed twice", Problem(TempoPath, Edit(Tempo, o =>
        {
            o["seriesBreaks"] = new JsonArray(Break(2011, "a", "x"));
            o["indicators"]![0]!["seriesBreaks"] = new JsonArray(Break(2011, "b", "y"));
        })), StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_the_flags_of_single_places_and_rejects_bad_ones()
    {
        static JsonObject Flag(string code, int from, int to, params string[] places) => new()
        {
            ["places"] = new JsonArray([.. places.Select(p => (JsonNode)p)]),
            ["years"] = new JsonArray(new JsonObject { ["from"] = from, ["to"] = to }),
            ["code"] = code,
            ["label"] = new JsonObject { ["en"] = "includes B", ["ro"] = "cuprinde B" },
        };
        string Bad(params JsonNode[] flags) => Problem(TempoPath, Edit(Tempo, o => o["placeFlags"] = new JsonArray(flags)));

        var spec = Assert.Single(Load((TempoPath, Edit(Tempo, o => o["placeFlags"] = new JsonArray(Flag("includes_b", 2000, 2016, "AA_1"))))).Of<TempoLocalitySpec>());
        var flag = Assert.Single(spec.PlaceFlags!);
        Assert.Equal(("includes_b", "includes B", "AA_1", new YearSpan(2000, 2016)), (flag.Code, flag.Label, Assert.Single(flag.Places), Assert.Single(flag.Years)));

        Assert.Contains("'placeFlags' is empty", Bad(), StringComparison.Ordinal);
        Assert.Contains("'years' needs spans", Bad(Flag("includes_b", 2016, 2000, "AA_1")), StringComparison.Ordinal);
        Assert.Contains("'places' needs place ids", Bad(Flag("includes_b", 2000, 2016)), StringComparison.Ordinal);
        Assert.Contains("must be lower_snake_case", Bad(Flag("Includes", 2000, 2016, "AA_1")), StringComparison.Ordinal);
        var ofUnknown = Flag("includes_b", 2000, 2016, "AA_1");
        ofUnknown["indicators"] = new JsonArray("not_there");
        Assert.Contains("'not_there' is not an indicator of the file", Bad(ofUnknown), StringComparison.Ordinal);
        Assert.Contains("is also the code of a series break", Problem(TempoPath, Edit(Tempo, o =>
        {
            o["seriesBreaks"] = new JsonArray(new JsonObject { ["year"] = 2011, ["code"] = "both", ["label"] = new JsonObject { ["en"] = "x", ["ro"] = "y" } });
            o["placeFlags"] = new JsonArray(Flag("both", 2000, 2016, "AA_1"));
        })), StringComparison.Ordinal);
    }

    [Fact]
    public void Rejects_one_dataset_id_in_two_files_and_one_english_text_translated_two_ways()
    {
        var twice = Assert.Throws<InvalidDataException>(() => Load(
            (RatioPath, Ratio), ("Countries/RO/Specs/housing/ro-test-ratio.json", Ratio))).Message;
        Assert.Contains("is also used by", twice, StringComparison.Ordinal);

        var other = Edit(Tempo, o => o["indicators"]![0]!["unit"] = new JsonObject { ["en"] = "per 1,000 inhabitants", ["ro"] = "la mia de locuitori" });
        var differently = Assert.Throws<InvalidDataException>(() => Load((RatioPath, Ratio), (TempoPath, other))).Message;
        Assert.StartsWith($"Dataset spec {TempoPath}:", differently, StringComparison.Ordinal);
        Assert.Contains($"has another 'ro' text in {RatioPath}", differently, StringComparison.Ordinal);
    }

    [Fact]
    public void Inline_texts_join_the_translation_table_and_must_agree_with_the_localisation_files()
    {
        const string file = """{ "language": "ro", "origin": "source", "from": "INS", "texts": { "Annual": "Anual" } }""";
        var inline = Load((RatioPath, Ratio)).Translations;

        var ro = TextTranslations.Load("ro", [("ro.test.json", file)], inline);
        Assert.Equal("Locuințe la 1.000 de locuitori", ro.Translate("Dwellings per 1,000 inhabitants"));
        Assert.Equal(TextOrigin.Locatrix, ro.OriginOf("Dwellings per 1,000 inhabitants"));
        Assert.Equal(TextOrigin.Source, ro.OriginOf("Annual")); // the file's entry and origin are kept

        var conflict = Assert.Throws<InvalidDataException>(() =>
            TextTranslations.Load("ro", [("ro.test.json", file.Replace("\"Anual\"", "\"Anual (INS)\"", StringComparison.Ordinal))], inline));
        Assert.Contains("is translated differently in Localisation/ro", conflict.Message, StringComparison.Ordinal);
        Assert.StartsWith(RatioPath, conflict.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("same-year", null, "2024", "2024")]
    [InlineData("same-year", 1992, "1991", null)]
    [InlineData("same-year", 2011, "2011", "2011")]
    [InlineData("next-year", null, "2024", "2025")]
    [InlineData("previous-year", null, "2024", "2023")]
    [InlineData("previous-year", 2015, "2014", null)]
    [InlineData("year-of-quarter", null, "2026-Q2", "2026")]
    [InlineData("year-of-quarter", 2027, "2026-Q2", null)]
    [InlineData("school-year-ending-in", null, "2024", "2023")]
    [InlineData("school-year-population", null, "2025-2026", "2026")]
    public void Named_period_rules_map_numerator_to_denominator_periods(string rule, int? fromYear, string period, string? expected) =>
        Assert.Equal(expected, RatioPeriods.Resolve(rule, fromYear)(period));

    internal static string RepoRoot()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "src", "UI", "public", "data", "catalog.json")))
        {
            directory = directory.Parent;
        }

        Assert.NotNull(directory);
        return directory.FullName;
    }
}
