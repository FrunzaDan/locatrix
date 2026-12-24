using System.Text.Json;
using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Pipeline.Steps;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Sources.Tabular;

/// <summary>The <c>points</c> spec files (ADR-0061): what the loader accepts and what it refuses, naming the file.</summary>
public class PointsKindTests
{
    private const string Path = "Countries/AA/Specs/environment/aa-stations.json";

    [Fact]
    public void The_committed_points_files_load_as_overlays_of_their_country()
    {
        var spec = DatasetSpecs.Embedded.Of<PointsSpec>().Single(s => s.Id == "ro-wastewater-plants");
        Assert.Equal("RO", spec.CountryCode);
        Assert.Equal("anar-uwwtd", spec.Source);
        Assert.Equal(["capacity", "loadEntering", "wasteWaterTreated", "code", "agglomeration", "recordEnd", "register"], spec.Columns.Select(c => c.Property.Id));
        Assert.Equal(("population equivalent", 0), (spec.Columns[0].Property.Unit, spec.Columns[0].Property.Decimals));
        Assert.Equal("capacity", spec.Style.SizeBy);
        Assert.Contains(DatasetSpecs.Embedded.Translations, t => t.English == "Design capacity" && t.Translation == "Capacitate proiectată");
    }

    [Fact]
    public void A_valid_file_becomes_a_spec_with_its_style_tiles_and_time()
    {
        var spec = Load(Valid()).Of<PointsSpec>().Single();
        Assert.Equal(("AA", "aa-stations", "Stations"), (spec.CountryCode, spec.Id, spec.Title));
        Assert.Equal("kind", spec.Style.ColorBy);
        Assert.Equal([new OverlayCategory("a", "Kind A")], spec.Style.Categories);
        Assert.Equal((2, 6), (spec.Tiles!.MinZoom, spec.Tiles.MaxZoom));
        Assert.Equal("opened", spec.DateProperty);
        Assert.Null(spec.Period);
    }

    [Theory]
    [InlineData("period", "\"2024\"", "either 'period'")]
    [InlineData("properties/0/id", "\"uat\"", "is reserved")]
    [InlineData("properties/0/unit", "\"km\"", "for numbers only")]
    [InlineData("properties/2/values", "{\"1\": \"yes\"}", "'values' is for text only")]
    [InlineData("properties/0/values", "{\"1\": \"\"}", "needs a word for each code")]
    [InlineData("style/colorBy", "\"opened\"", "must be a declared text property")]
    [InlineData("style/sizeBy", "\"kind\"", "must be a declared number property")]
    [InlineData("format/type", "\"xlsx\"", "format 'type' 'xlsx' is unknown")]
    [InlineData("format/latitude", "\"lon\"", "two different columns")]
    [InlineData("style/icon", "\"Local-Cafe\"", "'Local-Cafe' is no Material Symbols name")]
    [InlineData("style/categories/0/icon", "\"\"", "is no Material Symbols name")]
    [InlineData("tiles/maxZoom", "15", "0 ≤ minZoom ≤ maxZoom")]
    [InlineData("source", "\"no-such-source\"", "is no *.source.json id")]
    [InlineData("input/url", "\"https://example.org/x.csv\"", "exactly one of 'url' and 'ckan'")]
    [InlineData("dateProperty", "\"kind\"", "of type 'date'")]
    [InlineData("properties/2/name", "{\"en\": \"Opened\"}", "needs its 'ro' text")]
    [InlineData("format/decimalSeparator", "\";\"", "'decimalSeparator' ';' is unknown")]
    [InlineData("format/thousandsSeparator", "\"_\"", "'thousandsSeparator' '_' is unknown")]
    [InlineData("format/thousandsSeparator", "\".\"", "must differ from the decimal separator")]
    public void A_file_breaking_a_rule_stops_the_build_naming_it(string member, string value, string problem)
    {
        var json = Valid();
        var parts = member.Split('/');
        var parent = parts[..^1].Aggregate((JsonNode)json, (node, part) => int.TryParse(part, out var i) ? node[i]! : node[part]!);
        parent[parts[^1]] = JsonNode.Parse(value);
        var ex = Assert.Throws<InvalidDataException>(() => Load(json));
        Assert.StartsWith($"Dataset spec {Path}:", ex.Message, StringComparison.Ordinal);
        Assert.Contains(problem, ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_file_may_name_the_icon_of_the_layer_and_of_a_category()
    {
        var json = Valid();
        json["style"]!["icon"] = "local_parking";
        json["style"]!["categories"]![0]!["icon"] = "ev_station";
        var style = Load(json).Of<PointsSpec>().Single().Style;
        Assert.Equal(("local_parking", "ev_station"), (style.Icon, Assert.Single(style.Categories!).Icon));

        var none = Load(Valid()).Of<PointsSpec>().Single().Style;
        Assert.Null(none.Icon);
        Assert.DoesNotContain("icon", JsonSerializer.Serialize(none, JsonSerializerOptions.Web), StringComparison.Ordinal);
    }

    [Fact]
    public void A_geojson_file_takes_no_coordinate_columns()
    {
        var json = Valid();
        json["format"] = JsonNode.Parse("""{"type": "geojson", "latitude": "lat"}""");
        Assert.Contains("a geojson format takes no", Assert.Throws<InvalidDataException>(() => Load(json)).Message, StringComparison.Ordinal);
        json["format"] = JsonNode.Parse("""{"type": "geojson", "thousandsSeparator": ","}""");
        Assert.Contains("takes no 'decimalSeparator' or 'thousandsSeparator'", Assert.Throws<InvalidDataException>(() => Load(json)).Message, StringComparison.Ordinal);
        json["format"] = JsonNode.Parse("""{"type": "geojson"}""");
        Assert.Equal(PointsKind.GeoJson, Load(json).Of<PointsSpec>().Single().Format.Type);
    }

    [Fact]
    public void A_csv_file_declares_its_decimal_comma_and_thousands_separator()
    {
        var json = Valid();
        json["format"]!["decimalSeparator"] = ",";
        json["format"]!["thousandsSeparator"] = ".";
        var format = Load(json).Of<PointsSpec>().Single().Format;
        Assert.Equal((",", "."), (format.DecimalSeparator, format.ThousandsSeparator));

        // ANAR's agglomerations file writes the generated load as "20,599": read as a number since wave F.
        var anar = DatasetSpecs.Embedded.Of<PointsSpec>().Single(s => s.Id == "ro-wastewater-agglomerations");
        Assert.Equal((null, ","), (anar.Format.DecimalSeparator, anar.Format.ThousandsSeparator));
        Assert.Equal(OverlayPropertyKind.Number, anar.Columns.Single(c => c.Property.Id == "generatedLoad").Property.Kind);
    }

    [Fact]
    public void A_range_check_is_read_over_the_number_properties_and_runs_on_the_features()
    {
        var json = Valid();
        json["checks"] = JsonNode.Parse("""{"range": [{"indicators": ["size"], "min": 0, "max": 10}]}""");
        var spec = Load(json).Of<PointsSpec>().Single();
        var checks = Assert.IsType<DatasetChecks>(spec.Checks);
        Assert.Equal("aa-stations", checks.DatasetId);
        var range = Assert.Single(checks.Ranges);
        Assert.Equal(["size"], range.Indicators);
        Assert.Equal((0d, 10d), (range.Min, range.Max));
        Assert.Equal(IssueSeverity.Warning, range.Severity);
        var features = new[]
        {
            new OverlayFeature("a", "A", new Point(1, 1), new Dictionary<string, object?> { ["size"] = 4.5, ["kind"] = "a" }),
            new OverlayFeature("b", "B", new Point(2, 2), new Dictionary<string, object?> { ["size"] = 12.0 }),
        };
        var issues = new IssueLog();
        SpecChecks.Run(checks, OverlayStep.FeatureValues(features), DatasetSpecsTestGeography(), issues);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal(SpecChecks.RangeCode, issue.Code);
        Assert.Contains("b  (12)", issue.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{"sumsTo": [{"from": "lau", "to": "nuts3"}]}""", "'range' only")]
    [InlineData("""{"range": [{"min": 0, "levels": ["lau"]}]}""", "does not apply to an overlay")]
    [InlineData("""{"range": [{"indicators": ["kind"], "min": 0}]}""", "not an indicator of the file")]
    public void A_points_checks_block_takes_range_over_number_properties_only(string checks, string problem)
    {
        var json = Valid();
        json["checks"] = JsonNode.Parse(checks);
        Assert.Contains(problem, Assert.Throws<InvalidDataException>(() => Load(json)).Message, StringComparison.Ordinal);
    }

    private static GeographyReference DatasetSpecsTestGeography() =>
        new("AA", "TEST", "test://geo", [], new Dictionary<string, string>());

    private static DatasetSpecs Load(JsonObject json) => DatasetSpecLoader.Load([(Path, json.ToJsonString())], ["ro"]);

    /// <summary>A small valid file; its source id is a committed one.</summary>
    private static JsonObject Valid() => JsonNode.Parse("""
        {
          "kind": "points",
          "id": "aa-stations",
          "title": {"en": "Stations", "ro": "Stații"},
          "description": {"en": "Test stations.", "ro": "Stații de test."},
          "category": "environment",
          "source": "anar-uwwtd",
          "input": {"ckan": {"portal": "https://data.example.org", "package": "stations", "resource": "^Stations$", "licence": "CC-BY-4.0"}},
          "format": {"type": "csv", "latitude": "lat", "longitude": "lon", "delimiter": ";"},
          "idColumn": "code",
          "nameColumn": "label",
          "properties": [
            {"column": "type", "id": "kind", "name": {"en": "Kind", "ro": "Tip"}, "type": "text"},
            {"column": "size", "id": "size", "name": {"en": "Size of the test station", "ro": "Mărimea stației de test"}, "type": "number", "decimals": 1},
            {"column": "date", "id": "opened", "name": {"en": "Opened on", "ro": "Deschisă la"}, "type": "date"}
          ],
          "notes": [{"en": "A test note.", "ro": "O notă de test."}],
          "coordinateDecimals": 4,
          "dateProperty": "opened",
          "style": {"colorBy": "kind", "categories": [{"value": "a", "label": {"en": "Kind A", "ro": "Tipul A"}}], "sizeBy": "size", "sizeDomain": [0, 10]},
          "tiles": {"minZoom": 2, "maxZoom": 6}
        }
        """)!.AsObject();
}
