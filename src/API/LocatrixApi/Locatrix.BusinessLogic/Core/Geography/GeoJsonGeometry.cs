using System.Globalization;
using System.Text.Json;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>Writes NTS geometries as RFC 7946 GeoJSON geometry objects with a fixed number of decimals.</summary>
public static class GeoJsonGeometry
{
    /// <summary>Writes a <c>"geometry"</c> property. Supports points, lines and multilines (ADR-0045), polygons and multipolygons.</summary>
    public static void Write(Utf8JsonWriter w, Geometry geometry, int decimals)
    {
        w.WriteStartObject("geometry");
        switch (geometry)
        {
            case Point point:
                w.WriteString("type", "Point");
                w.WritePropertyName("coordinates");
                WritePosition(w, point.Coordinate, decimals);
                break;
            case LineString line:
                w.WriteString("type", "LineString");
                w.WritePropertyName("coordinates");
                WriteLine(w, line, decimals);
                break;
            case MultiLineString lines:
                w.WriteString("type", "MultiLineString");
                w.WritePropertyName("coordinates");
                w.WriteStartArray();
                foreach (var l in lines.Geometries.Cast<LineString>())
                {
                    WriteLine(w, l, decimals);
                }

                w.WriteEndArray();
                break;
            case Polygon polygon:
                w.WriteString("type", "Polygon");
                w.WritePropertyName("coordinates");
                WritePolygon(w, polygon, decimals);
                break;
            case MultiPolygon multi:
                w.WriteString("type", "MultiPolygon");
                w.WritePropertyName("coordinates");
                w.WriteStartArray();
                foreach (var p in multi.Geometries.Cast<Polygon>())
                {
                    WritePolygon(w, p, decimals);
                }

                w.WriteEndArray();
                break;
            default:
                throw new InvalidDataException($"Unsupported geometry type {geometry.GeometryType}.");
        }

        w.WriteEndObject();
    }

    private static void WritePolygon(Utf8JsonWriter w, Polygon polygon, int decimals)
    {
        // RFC 7946: exterior rings counter-clockwise, holes clockwise.
        var shell = polygon.Shell.IsCCW ? polygon.Shell : (LinearRing)polygon.Shell.Reverse();
        w.WriteStartArray();
        WriteRing(w, shell, decimals);
        foreach (var hole in polygon.Holes)
        {
            WriteRing(w, hole.IsCCW ? (LinearRing)hole.Reverse() : hole, decimals);
        }

        w.WriteEndArray();
    }

    private static void WriteLine(Utf8JsonWriter w, LineString line, int decimals)
    {
        w.WriteStartArray();
        foreach (var c in line.Coordinates)
        {
            WritePosition(w, c, decimals);
        }

        w.WriteEndArray();
    }

    private static void WriteRing(Utf8JsonWriter w, LinearRing ring, int decimals)
    {
        w.WriteStartArray();
        foreach (var c in ring.Coordinates)
        {
            WritePosition(w, c, decimals);
        }

        w.WriteEndArray();
    }

    private static void WritePosition(Utf8JsonWriter w, Coordinate c, int decimals)
    {
        var format = "0." + new string('#', decimals);
        w.WriteStartArray();
        w.WriteRawValue(Math.Round(c.X, decimals, MidpointRounding.AwayFromZero).ToString(format, CultureInfo.InvariantCulture));
        w.WriteRawValue(Math.Round(c.Y, decimals, MidpointRounding.AwayFromZero).ToString(format, CultureInfo.InvariantCulture));
        w.WriteEndArray();
    }
}
