using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Catalog;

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
    [InlineData("style/colorBy", "\"opened\"", "must be a declared text property")]
    [InlineData("style/sizeBy", "\"kind\"", "must be a declared number property")]
    [InlineData("format/type", "\"xlsx\"", "format 'type' 'xlsx' is unknown")]
    [InlineData("format/latitude", "\"lon\"", "two different columns")]
    [InlineData("tiles/maxZoom", "15", "0 ≤ minZoom ≤ maxZoom")]
    [InlineData("source", "\"no-such-source\"", "is no *.source.json id")]
    [InlineData("input/url", "\"https://example.org/x.csv\"", "exactly one of 'url' and 'ckan'")]
    [InlineData("dateProperty", "\"kind\"", "of type 'date'")]
    [InlineData("properties/2/name", "{\"en\": \"Opened\"}", "needs its 'ro' text")]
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
    public void A_geojson_file_takes_no_coordinate_columns()
    {
        var json = Valid();
        json["format"] = JsonNode.Parse("""{"type": "geojson", "latitude": "lat"}""");
        Assert.Contains("a geojson format takes no", Assert.Throws<InvalidDataException>(() => Load(json)).Message, StringComparison.Ordinal);
        json["format"] = JsonNode.Parse("""{"type": "geojson"}""");
        Assert.Equal(PointsKind.GeoJson, Load(json).Of<PointsSpec>().Single().Format.Type);
    }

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
