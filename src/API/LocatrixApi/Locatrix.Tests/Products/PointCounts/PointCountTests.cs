using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Products.PointCounts;

/// <summary>Point counts per UAT and year from a published overlay (ADR-0045): spec loading, filters, zero rules, years, sums, the overlay reader.</summary>
public class PointCountTests
{
    private const string Path = "Countries/RO/Specs/environment/ro-test-fires.json";

    private static readonly string[] Languages = ["ro"];

    private static string Spec(string zero = "\"zero\": \"none-recorded\"", string date = "\"dateProperty\": \"date\"", string filters = """
        "filters": [{ "property": "instrument", "equals": "VIIRS" }]
        """, string extra = "") => $$"""
        {
          "$schema": "../../../../Specs/dataset-spec.schema.json",
          "kind": "point-count",
          "id": "ro-test-fires",
          "title": { "en": "Test fire detections", "ro": "Detecții de test" },
          "description": { "en": "Test detections per UAT.", "ro": "Detecții de test pe UAT." },
          "category": "environment",
          "tags": ["fire"],
          "overlay": "test-fires",
          {{date}},
          {{zero}},
          {{extra}}
          "indicators": [
            {
              "id": "viirs",
              "name": { "en": "Test VIIRS detections", "ro": "Detecții VIIRS de test" },
              "description": { "en": "Detections by VIIRS in the UAT.", "ro": "Detecțiile VIIRS din UAT." },
              "unit": { "en": "detections", "ro": "detecții" },
              "counted": { "one": "detection", "other": "detections" },
              {{filters}}
            },
            {
              "id": "all_detections",
              "name": { "en": "Test detections", "ro": "Detecții de test (toate)" },
              "description": { "en": "Every detection in the UAT.", "ro": "Toate detecțiile din UAT." },
              "unit": { "en": "detections", "ro": "detecții" },
              "counted": { "one": "detection", "other": "detections" }
            }
          ],
          "notes": []
        }
        """;

    private static PointCountSpec Load(string json) =>
        DatasetSpecLoader.Load([(Path, json)], Languages).Spec<PointCountSpec>("ro-test-fires");

    private static string LoadProblem(string json) =>
        Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([(Path, json)], Languages)).Message;

    [Fact]
    public void A_point_count_spec_loads_with_its_filters_zero_rule_and_sum_levels()
    {
        var spec = Load(Spec());
        Assert.Equal("test-fires", spec.OverlayId);
        Assert.Equal("date", spec.DateProperty);
        Assert.Equal(PointCountZero.NoneRecorded, spec.Zero);
        Assert.Equal("instrument = VIIRS", spec.Indicator("viirs").Filters.Single().Describe());
        Assert.Empty(spec.Indicator("all_detections").Filters);
        Assert.Equal(PointCountBuilder.DerivedLevels, spec.Indicator("viirs").Definition.DerivedLevels);
        Assert.Equal(Aggregation.Sum, spec.Indicator("viirs").Definition.Aggregation);
        Assert.Null(spec.Indicator("viirs").Definition.Direction);
    }

    [Theory]
    [InlineData("\"zero\": \"sometimes\"", "\"dateProperty\": \"date\"", "unknown zero rule 'sometimes'")]
    [InlineData("\"zero\": \"coverage-gap\"", "\"dateProperty\": \"date\"", "'zeroLabel' (the flag's label) is required")]
    [InlineData("\"zero\": \"none-recorded\", \"zeroLabel\": { \"en\": \"x\", \"ro\": \"y\" }", "\"dateProperty\": \"date\"", "'zeroLabel' (the flag's label) is required")]
    [InlineData("\"zero\": \"none-recorded\"", "\"dateProperty\": \"date\", \"snapshotPeriod\": \"2024\"", "either 'dateProperty'")]
    [InlineData("\"zero\": \"none-recorded\"", "\"snapshotPeriod\": \"May 2024\"", "is not a year")]
    [InlineData("\"zero\": \"none-recorded\"", "\"dateProperty\": \"date\", \"fromYear\": 2020, \"toYear\": 2010", "'fromYear' 2020 is after 'toYear' 2010")]
    public void A_bad_file_rule_stops_the_load_naming_the_file(string zero, string date, string expected)
    {
        var message = LoadProblem(Spec(zero, date));
        Assert.StartsWith($"Dataset spec {Path}:", message, StringComparison.Ordinal);
        Assert.Contains(expected, message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""
        "filters": [{ "property": "instrument", "equals": "VIIRS", "atLeast": 4 }]
        """, "exactly one of 'equals', 'in', 'atLeast', 'atMost'")]
    [InlineData("""
        "filters": [{ "property": "instrument", "equals": "MODIS" }]
        """, "the filter value 'MODIS' must be named")]
    [InlineData("""
        "filters": []
        """, "'filters' is empty")]
    [InlineData("""
        "filters": [{ "property": "instrument", "in": [] }]
        """, "'in' on 'instrument' needs values")]
    [InlineData("""
        "filters": [{ "property": "instrument", "equals": "VIIRS", "unknown": 1 }]
        """, "unknown")]
    public void A_bad_filter_stops_the_load(string filters, string expected)
    {
        Assert.Contains(expected, LoadProblem(Spec(filters: filters)), StringComparison.Ordinal);
    }

    [Fact]
    public void A_coverage_gap_zero_takes_its_label_with_a_translation()
    {
        var spec = Load(Spec("\"zero\": \"coverage-gap\", \"zeroLabel\": { \"en\": \"none recorded on the test list\", \"ro\": \"niciunul pe lista de test\" }"));
        Assert.Equal("none recorded on the test list", spec.ZeroLabel);
        Assert.Contains("needs its 'ro' text", LoadProblem(Spec("\"zero\": \"coverage-gap\", \"zeroLabel\": { \"en\": \"none recorded on the test list\" }")), StringComparison.Ordinal);
    }

    [Fact]
    public void Filters_test_text_and_numbers_and_fail_without_the_property()
    {
        var equals = new PointCountFilter("instrument", "VIIRS", null, null, null);
        var oneOf = new PointCountFilter("instrument", null, ["VIIRS", "MODIS"], null, null);
        var atLeast = new PointCountFilter("magnitude", null, null, 4, null);
        var atMost = new PointCountFilter("magnitude", null, null, null, 4.5);
        Assert.True(equals.Matches(Props(("instrument", "VIIRS"))));
        Assert.False(equals.Matches(Props(("instrument", "MODIS"))));
        Assert.False(equals.Matches(Props(("instrument", null))));
        Assert.False(equals.Matches(Props()));
        Assert.True(oneOf.Matches(Props(("instrument", "MODIS"))));
        Assert.True(atLeast.Matches(Props(("magnitude", 4.0))));
        Assert.False(atLeast.Matches(Props(("magnitude", 3.9))));
        Assert.False(atLeast.Matches(Props(("magnitude", "4.2"))));
        Assert.True(atMost.Matches(Props(("magnitude", 4.5))));
        Assert.False(atMost.Matches(Props(("magnitude", 4.6))));
        Assert.Equal("magnitude ≥ 4", atLeast.Describe());
    }

    [Fact]
    public void The_start_up_check_needs_the_overlay_its_uat_and_every_property_named()
    {
        var spec = Load(Spec());
        PointCountBuilder.Check(spec, [new FakeOverlay("test-fires", Declared)]);
        Assert.Contains("overlay 'test-fires' is not built", Problem(spec, new FakeOverlay("other", Declared)), StringComparison.Ordinal);
        Assert.Contains("'instrument' is not a property", Problem(spec, new FakeOverlay("test-fires", [.. Declared.Where(p => p.Id != "instrument")])), StringComparison.Ordinal);
        Assert.Contains("no 'uat' property", Problem(spec, new FakeOverlay("test-fires", [.. Declared.Where(p => p.Id != "uat")])), StringComparison.Ordinal);
        Assert.Contains("is not a date property", Problem(spec,
            new FakeOverlay("test-fires", [.. Declared.Where(p => p.Id != "date"), new OverlayProperty("date", "Date", OverlayPropertyKind.Text)])), StringComparison.Ordinal);
        var number = Load(Spec(filters: """
            "filters": [{ "property": "instrument", "atLeast": 4 }]
            """).Replace("Detections by VIIRS in the UAT.", "Detections with 4 or more.", StringComparison.Ordinal));
        Assert.Contains("atLeast/atMost need a number property", Problem(number, new FakeOverlay("test-fires", Declared)), StringComparison.Ordinal);
        Assert.Contains("does not declare its properties", Assert.Throws<InvalidDataException>(() =>
            PointCountBuilder.Check(spec, [new UndeclaredOverlay()])).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_uat_gets_every_year_with_the_counts_the_zeros_and_county_region_country_sums()
    {
        var spec = Load(Spec());
        var features = new[]
        {
            Point("RO_1", "2023-07-01", "VIIRS"),
            Point("RO_1", "2023-08-01", "VIIRS"),
            Point("RO_1", "2023-08-02", "MODIS"),
            Point("RO_2", "2024-01-05", "VIIRS"),
            Point("RO_3", "2024-02-05", "VIIRS"),
            Point(null, "2024-02-05", "VIIRS"), // at sea
            Point("RO_1", "2025-03-01", "VIIRS"), // the year still in progress when read
        };
        var issues = new IssueLog();
        var output = new PointCountBuilder(spec).Build(Overlay(features), Geography(), issues);
        var values = output.Observations.Where(o => o.IndicatorId == "viirs").ToDictionary(o => (o.GeoId, o.Period), o => o.Value);

        // UAT rows: three UATs × 2023–2024 (2025 had not ended when the source was read).
        Assert.Equal(2, values[("RO_1", "2023")]);
        Assert.Equal(0, values[("RO_2", "2023")]);
        Assert.Equal(0, values[("RO_1", "2024")]);
        Assert.Equal(1, values[("RO_2", "2024")]);
        Assert.False(values.ContainsKey(("RO_1", "2025")));
        // Sums: county A holds RO_1 and RO_2, county B holds RO_3; region R1 holds both counties.
        Assert.Equal(2, values[("ROA11", "2023")]);
        Assert.Equal(1, values[("ROA11", "2024")]);
        Assert.Equal(1, values[("ROA12", "2024")]);
        Assert.Equal(2, values[("ROA1", "2024")]);
        Assert.Equal(2, values[("RO", "2024")]);
        Assert.Equal(3 * 2 + 2 * 2 + 1 * 2 + 1 * 2, values.Count);
        Assert.All(output.Observations, o => Assert.Null(o.Flag));
        Assert.Equal(3, output.Observations.Single(o => o.IndicatorId == "all_detections" && o.GeoId == "RO_1" && o.Period == "2023").Value);

        Assert.Contains(issues.Issues, i => i.Code == "geo.outside" && i.Message.StartsWith("1 of 7 points", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "count.years" && i.Message.Contains("1 detections after 2024 are not counted", StringComparison.Ordinal));
        Assert.Equal(["src"], output.Dataset.SourceIds);
        Assert.Equal(TemporalResolution.Annual, output.Dataset.TemporalResolution);
        Assert.Contains(output.Dataset.Notes, n => n.Contains("map layer test-fires (version v1)", StringComparison.Ordinal));
    }

    [Fact]
    public void A_coverage_gap_zero_carries_its_flag_at_every_level_and_the_years_follow_the_spec()
    {
        var spec = Load(Spec(
            "\"zero\": \"coverage-gap\", \"zeroLabel\": { \"en\": \"none recorded on the test list\", \"ro\": \"niciunul pe lista de test\" }",
            "\"dateProperty\": \"date\", \"fromYear\": 2022"));
        var output = new PointCountBuilder(spec).Build(Overlay([Point("RO_1", "2023-07-01", "VIIRS")]), Geography(), new IssueLog());
        var viirs = output.Observations.Where(o => o.IndicatorId == "viirs").ToList();
        Assert.Equal(["2022", "2023", "2024"], viirs.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal));
        Assert.All(viirs.Where(o => o.Value == 0), o => Assert.Equal(PointCountBuilder.CoverageGapFlag, o.Flag));
        Assert.All(viirs.Where(o => o.Value > 0), o => Assert.Null(o.Flag));
        Assert.Equal(PointCountBuilder.CoverageGapFlag, viirs.Single(o => o.GeoId == "RO" && o.Period == "2022").Flag);
        Assert.Equal([PointCountBuilder.CoverageGapFlag], output.Dataset.CoverageGapFlags);
        Assert.Equal("none recorded on the test list", output.Dataset.FlagLabels![PointCountBuilder.CoverageGapFlag]);
    }

    [Fact]
    public void A_point_in_a_uat_the_geography_lacks_or_without_a_date_is_reported_not_counted()
    {
        var issues = new IssueLog();
        var output = new PointCountBuilder(Load(Spec())).Build(
            Overlay([Point("RO_9", "2023-01-01", "VIIRS"), Point("RO_1", null, "VIIRS"), Point("RO_1", "2023-01-01", "VIIRS")]), Geography(), issues);
        Assert.Equal(1, output.Observations.Single(o => o.IndicatorId == "viirs" && o.GeoId == "RO" && o.Period == "2023").Value);
        Assert.Contains(issues.Issues, i => i.Severity == Domain.Build.IssueSeverity.Warning && i.Message.StartsWith("1 points of test-fires name a UAT", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Severity == Domain.Build.IssueSeverity.Warning && i.Message.Contains("no readable 'date'", StringComparison.Ordinal));
    }

    [Fact]
    public void A_snapshot_count_has_its_one_period()
    {
        var spec = Load(Spec(date: "\"snapshotPeriod\": \"2024\""));
        var output = new PointCountBuilder(spec).Build(Overlay([Point("RO_1", null, "VIIRS"), Point("RO_3", null, "MODIS")]), Geography(), new IssueLog());
        Assert.Equal(["2024"], output.Observations.Select(o => o.Period).Distinct());
        Assert.Equal(1, output.Observations.Single(o => o.IndicatorId == "viirs" && o.GeoId == "RO").Value);
        Assert.Equal(2, output.Observations.Single(o => o.IndicatorId == "all_detections" && o.GeoId == "RO").Value);
        Assert.Equal(TemporalResolution.Snapshot, output.Dataset.TemporalResolution);
    }

    [Fact]
    public void The_reader_takes_the_features_from_the_deepest_tiles_of_a_tiled_overlay()
    {
        var points = new[] { (25.1, 45.2, "a1", "2023-07-01"), (25.1001, 45.2001, "a2", "2024-01-01"), (21.0, 47.0, "a3", "2024-02-01") };
        var features = points.Select(p => new VectorFeature(
            new Point(p.Item1, p.Item2) { SRID = 4326 },
            [new("id", p.Item3), new("name", "VIIRS fire detection"), new("date", p.Item4), new("frp", 3.5), new("uat", "RO_1")])).ToList();
        var tiles = VectorTiler.Tile(features, "fires", 4, 8);
        var archive = PmTilesWriter.Write(tiles, new PmTilesInfo(4, 8, [21, 45, 26, 48], "{}"));
        var read = PointCountOverlayReader.FromTiles(archive, "fires", 8);
        Assert.Equal(["a1", "a2", "a3"], read.Select(f => (string)f["id"]!).Order(StringComparer.Ordinal));
        Assert.Equal(3.5, read[0]["frp"]);
        Assert.Equal("RO_1", read[0]["uat"]);
        Assert.Empty(PointCountOverlayReader.FromTiles(archive, "other-layer", 8));
    }

    [Fact]
    public void The_reader_takes_the_properties_of_a_geojson_overlay()
    {
        var json = """
            {"type":"FeatureCollection","schemaVersion":5,"features":[
              {"type":"Feature","id":"q1","properties":{"id":"q1","name":"M 4.1","magnitude":4.1,"time":"2023-02-06T10:00:00Z","uat":"RO_1"},"geometry":{"type":"Point","coordinates":[25,45]}},
              {"type":"Feature","id":"q2","properties":{"id":"q2","name":"M 2.6","magnitude":2.6,"time":"2023-02-07T10:00:00Z","uat":null},"geometry":{"type":"Point","coordinates":[30,44]}}]}
            """u8.ToArray();
        var read = PointCountOverlayReader.FromGeoJson(json);
        Assert.Equal(4.1, read[0]["magnitude"]);
        Assert.Null(read[1]["uat"]);

        // Core's derived step reads through the builder (IOverlayCountBuilder.ReadFeatures): the same features, from the
        // published file the overlay's catalog entry names.
        var builder = new PointCountBuilder(Load(Spec()));
        var overlay = Overlay([]).Info;
        var viaBuilder = builder.ReadFeatures(overlay, path => path == overlay.Path ? json : null);
        Assert.Equal(read.Select(f => f["id"]), viaBuilder.Select(f => f["id"]));
        Assert.Equal(4.1, viaBuilder[0]["magnitude"]);
    }

    private const string QuakesPath = "Countries/RO/Specs/hazards/ro-test-quakes.json";

    private const string QuakesSpec = """
        {
          "kind": "point-count",
          "id": "ro-test-quakes",
          "title": { "en": "Test earthquakes", "ro": "Cutremure de test" },
          "description": { "en": "Test earthquakes per UAT.", "ro": "Cutremure de test pe UAT." },
          "category": "hazards",
          "tags": ["earthquakes"],
          "overlay": "ro-earthquakes",
          "dateProperty": "time",
          "zero": "none-recorded",
          "items": { "url": "url", "fields": { "date": "time", "magnitude": "magnitude", "depthKm": "depthKm" } },
          "indicators": [
            {
              "id": "earthquakes",
              "name": { "en": "Test earthquakes", "ro": "Cutremure de test" },
              "description": { "en": "Earthquakes in the UAT.", "ro": "Cutremure în UAT." },
              "unit": { "en": "earthquakes", "ro": "cutremure" },
              "counted": { "one": "earthquake", "other": "earthquakes" }
            },
            {
              "id": "earthquakes_m6",
              "name": { "en": "Test earthquakes of magnitude 6 and above", "ro": "Cutremure de test de magnitudine 6 sau mai mare" },
              "description": { "en": "Earthquakes of magnitude 6 and above in the UAT.", "ro": "Cutremure de magnitudine 6 sau mai mare în UAT." },
              "unit": { "en": "earthquakes", "ro": "cutremure" },
              "counted": { "one": "earthquake", "other": "earthquakes" },
              "filters": [{ "property": "magnitude", "atLeast": 6 }]
            }
          ],
          "notes": []
        }
        """;

    /// <summary>Events of USGS's catalogue as the published layer ro-earthquakes has them (read 2026-12-11), placed in the test UATs.</summary>
    private static Dictionary<string, object?> Quake(string id, string name, double magnitude, string time, double depth, string? uat) =>
        Props(("id", id), ("name", name), ("magnitude", magnitude), ("magnitudeType", "mww"), ("time", time), ("depthKm", depth),
            ("place", name[(name.IndexOf(" - ", StringComparison.Ordinal) + 3)..]), ("url", $"https://earthquake.usgs.gov/earthquakes/eventpage/{id}"), ("uat", uat));

    [Fact]
    public void Earthquakes_and_monuments_list_their_points_and_fire_detections_do_not()
    {
        var specs = DatasetSpecs.Embedded.Of<PointCountSpec>().ToDictionary(s => s.DatasetId, StringComparer.Ordinal);
        Assert.Null(specs["ro-fire-detections-uat"].Items); // the owner, 2026-12-11: fire detections keep only their count
        var quakes = specs["ro-earthquakes-uat"].Items!;
        Assert.Equal((false, "url"), (quakes.Name, quakes.Url));
        Assert.Equal(new Dictionary<string, string> { ["date"] = "time", ["magnitude"] = "magnitude", ["depthKm"] = "depthKm" }, quakes.Fields);
        var monuments = specs["ro-wikidata-monuments-count"].Items!;
        Assert.Equal((true, "wikidata"), (monuments.Name, monuments.Url));
        Assert.Empty(monuments.Fields);

        // The start-up check finds every property in the layers' declarations.
        PointCountBuilder.Check(specs["ro-earthquakes-uat"], [new FakeOverlay("ro-earthquakes", Locatrix.BusinessLogic.Sources.Usgs.EarthquakesOverlayBuilder.Properties)]);
        PointCountBuilder.Check(specs["ro-wikidata-monuments-count"],
            [new FakeOverlay("ro-wikidata-monuments", Locatrix.BusinessLogic.Sources.Wikidata.WikidataMonumentsOverlayBuilder.PropertiesOf(null))]);
    }

    [Fact]
    public void Each_counted_earthquake_is_listed_in_its_uat_and_year_with_date_magnitude_depth_and_usgs_page()
    {
        var spec = DatasetSpecLoader.Load([(QuakesPath, QuakesSpec)], Languages).Spec<PointCountSpec>("ro-test-quakes");
        var features = new[]
        {
            Quake("usp0000mtc", "M 7.5 - 2 km N of Spulber, Romania", 7.5, "1977-03-04T19:21:54Z", 94, "RO_1"),
            Quake("us6000jnqz", "M 5.6 - 0 km ESE of Lele?ti, Romania", 5.6, "2023-02-14T13:16:50Z", 10, "RO_1"),
            Quake("usp0004u1p", "M 5.6 - 2 km S of Livezile, Romania", 5.6, "1991-07-12T10:42:21Z", 10.7, "RO_3"),
            Quake("usp000hny4", "M 5.5 - 5 km NE of Kraljevo, Serbia", 5.5, "2010-11-03T00:56:55Z", 0.9, null), // abroad: not counted
        };
        var issues = new IssueLog();

        var output = new PointCountBuilder(spec).Build(Overlay(features), Geography(), issues);

        var items = output.Items!;
        Assert.Equal(
            ["earthquakes RO_1 1977", "earthquakes RO_1 2023", "earthquakes RO_3 1991", "earthquakes_m6 RO_1 1977"],
            items.Select(e => $"{e.Indicator} {e.Place} {e.Period}").Order(StringComparer.Ordinal));
        var big = items.Single(e => e.Indicator == "earthquakes_m6").Items.Single();
        Assert.Null(big.Name); // an earthquake has no name; USGS's title is a description
        Assert.Equal(("usp0000mtc", "https://earthquake.usgs.gov/earthquakes/eventpage/usp0000mtc"), (big.Ref, big.Url));
        Assert.Equal(
            new Dictionary<string, string> { ["date"] = "1977-03-04T19:21:54Z", ["magnitude"] = "7.5", ["depthKm"] = "94" },
            big.Fields);
        Assert.Equal("10.7", items.Single(e => e.Place == "RO_3").Items.Single().Fields!["depthKm"]);
        Assert.Contains(output.Dataset.Notes, n => n == PointCountBuilder.ItemsNote);
        Assert.Contains(issues.Issues, i => i.Code == "count.items" && i.Message.StartsWith("4 points listed behind the counts of 2 UATs", StringComparison.Ordinal));

        // The writer publishes them: every UAT-year value equals its records (the many 0 years have none).
        var check = new IssueLog();
        var published = ItemsWriter.Check(output.Dataset, output.Observations, output.Items, Geography(), check);
        Assert.Equal(4, published!.Count);
        Assert.Equal(["earthquakes", "earthquakes_m6"], published.Indicators);
        Assert.Empty(check.Issues);
    }

    [Fact]
    public void A_monument_is_listed_by_its_wikidata_label_and_item()
    {
        var items = new PointCountItems(true, "wikidata", new Dictionary<string, string>());
        var item = PointCountBuilder.Item(items, Props(
            ("id", "Q18539023"), ("name", "Biserica fortificată din Cisnădie"), ("lmi", "SB-II-a-A-12355; SB-II-m-A-12355.01"),
            ("wikidata", "https://www.wikidata.org/wiki/Q18539023"), ("municipality", "Oraș Cisnădie, Sibiu"), ("uat", "RO_143735")));
        Assert.Equal(new CountedItem("Biserica fortificată din Cisnădie", null, "https://www.wikidata.org/wiki/Q18539023", "Q18539023"), item);

        // A link that is not http(s) is not given.
        Assert.Null(PointCountBuilder.Item(items, Props(("id", "Q1"), ("wikidata", "javascript:alert(1)"))).Url);
    }

    [Fact]
    public void A_count_without_items_lists_nothing_and_bad_items_stop_the_build()
    {
        var output = new PointCountBuilder(Load(Spec())).Build(Overlay([Point("RO_1", "2023-07-01", "VIIRS")]), Geography(), new IssueLog());
        Assert.Null(output.Items);
        Assert.DoesNotContain(output.Dataset.Notes, n => n == PointCountBuilder.ItemsNote);

        Assert.Contains("items: 'colour' is not a record field",
            LoadProblem(Spec(extra: "\"items\": { \"fields\": { \"colour\": \"instrument\" } },")), StringComparison.Ordinal);
        var badUrl = Load(Spec(extra: "\"items\": { \"url\": \"instrument\" },"));
        Assert.Contains("items: url 'instrument' is not a url property", Problem(badUrl, new FakeOverlay("test-fires", Declared)), StringComparison.Ordinal);
        var badField = Load(Spec(extra: "\"items\": { \"fields\": { \"kind\": \"colour\" } },"));
        Assert.Contains("items: the field 'kind' shows 'colour'", Problem(badField, new FakeOverlay("test-fires", Declared)), StringComparison.Ordinal);
    }

    private static readonly IReadOnlyList<OverlayProperty> Declared =
    [
        new("date", "Date", OverlayPropertyKind.Date),
        new("instrument", "Instrument", OverlayPropertyKind.Text),
        OsmLayers.MunicipalityProperty,
        OsmLayers.UatProperty,
    ];

    private static string Problem(PointCountSpec spec, IOverlayBuilder overlay) =>
        Assert.Throws<InvalidDataException>(() => PointCountBuilder.Check(spec, [overlay])).Message;

    private static Dictionary<string, object?> Props(params (string Key, object? Value)[] values) =>
        values.ToDictionary(v => v.Key, v => v.Value, StringComparer.Ordinal);

    private static Dictionary<string, object?> Point(string? uat, string? date, string instrument) =>
        Props(("id", Guid.NewGuid().ToString()), ("date", date), ("instrument", instrument), ("uat", uat));

    private static PublishedOverlay Overlay(Dictionary<string, object?>[] features) => new(
        new OverlayInfo("test-fires", "Test fires", "Test.", Categories.Environment, "RO", OverlayGeometry.Point, ["src"], "2023–2025",
            features.Length, DatasetStatus.Published, "v1", "overlays/test-fires/features.geojson", Declared, new OverlayStyle(),
            new Provenance(["https://example.org/fires.csv"], new DateTimeOffset(2025, 6, 1, 0, 0, 0, TimeSpan.Zero), null, "TEST", [])),
        [.. features]);

    /// <summary>Three UATs in two counties of one development region, and a region with no county here.</summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Testland", null, RomanianCodes.Of(nuts: "RO")),
            new("ROA1", "RO", GeoLevels.Nuts2, "Region A1", "RO", RomanianCodes.Of(nuts: "ROA1")),
            new("ROA11", "RO", GeoLevels.Nuts3, "County A", "RO", RomanianCodes.Of(siruta: "10", nuts: "ROA11", countyCode: "1")),
            new("ROA12", "RO", GeoLevels.Nuts3, "County B", "RO", RomanianCodes.Of(siruta: "20", nuts: "ROA12", countyCode: "2")),
            new("RO_1", "RO", GeoLevels.Lau, "One", "ROA11", RomanianCodes.Of(siruta: "1", lau: "RO_1")),
            new("RO_2", "RO", GeoLevels.Lau, "Two", "ROA11", RomanianCodes.Of(siruta: "2", lau: "RO_2")),
            new("RO_3", "RO", GeoLevels.Lau, "Three", "ROA12", RomanianCodes.Of(siruta: "3", lau: "RO_3")),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private sealed class FakeOverlay(string id, IReadOnlyList<OverlayProperty> properties) : IOverlayBuilder, IDeclaredOverlayProperties
    {
        public string OverlayId => id;

        public IReadOnlyList<OverlayProperty> DeclaredProperties => properties;

        public Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct) => throw new NotSupportedException();
    }

    private sealed class UndeclaredOverlay : IOverlayBuilder
    {
        public string OverlayId => "test-fires";

        public Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct) => throw new NotSupportedException();
    }
}
