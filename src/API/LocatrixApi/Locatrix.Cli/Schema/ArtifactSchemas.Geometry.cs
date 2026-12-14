using System.Text.Json.Nodes;

namespace Locatrix.Cli.Schema;

/// <summary>The GeoJSON geometries of the overlay and boundary files, written by hand like their publishers write them.</summary>
public static partial class ArtifactSchemas
{
    private static JsonObject Position(SchemaBuilder b) => b.Ref(nameof(Position), () => new JsonObject
    {
        ["description"] = "[longitude, latitude] in degrees (EPSG:4326).",
        ["type"] = "array",
        ["items"] = new JsonObject { ["type"] = "number" },
        ["minItems"] = 2,
        ["maxItems"] = 2,
    });

    private static JsonObject Rings(SchemaBuilder b) => new()
    {
        ["description"] = "The exterior ring (counter-clockwise), then the holes (clockwise); each closed, with at least four positions.",
        ["type"] = "array",
        ["items"] = new JsonObject { ["type"] = "array", ["items"] = Position(b), ["minItems"] = 4 },
    };

    private static JsonObject PointGeometry(SchemaBuilder b) => b.Ref(nameof(PointGeometry), () => Closed(
        "A GeoJSON Point.",
        ("type", new JsonObject { ["const"] = "Point" }, true),
        ("coordinates", Position(b), true)));

    private static JsonObject Line(SchemaBuilder b) => new()
    {
        ["description"] = "A line's positions in drawing order, at least two.",
        ["type"] = "array",
        ["items"] = Position(b),
        ["minItems"] = 2,
    };

    private static JsonObject LineStringGeometry(SchemaBuilder b) => b.Ref(nameof(LineStringGeometry), () => Closed(
        "A GeoJSON LineString (a line overlay, ADR-0045).",
        ("type", new JsonObject { ["const"] = "LineString" }, true),
        ("coordinates", Line(b), true)));

    private static JsonObject MultiLineStringGeometry(SchemaBuilder b) => b.Ref(nameof(MultiLineStringGeometry), () => Closed(
        "A GeoJSON MultiLineString (a line overlay, ADR-0045).",
        ("type", new JsonObject { ["const"] = "MultiLineString" }, true),
        ("coordinates", new JsonObject { ["type"] = "array", ["items"] = Line(b), ["minItems"] = 1 }, true)));

    private static JsonObject PolygonGeometry(SchemaBuilder b) => b.Ref(nameof(PolygonGeometry), () => Closed(
        "A GeoJSON Polygon.",
        ("type", new JsonObject { ["const"] = "Polygon" }, true),
        ("coordinates", Rings(b), true)));

    private static JsonObject MultiPolygonGeometry(SchemaBuilder b) => b.Ref(nameof(MultiPolygonGeometry), () => Closed(
        "A GeoJSON MultiPolygon.",
        ("type", new JsonObject { ["const"] = "MultiPolygon" }, true),
        ("coordinates", new JsonObject { ["type"] = "array", ["items"] = Rings(b) }, true)));
}
