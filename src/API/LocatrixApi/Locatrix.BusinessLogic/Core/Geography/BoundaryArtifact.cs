using System.Text.Json;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>One boundary level as built by a country pack's <see cref="IBoundarySource"/>.</summary>
/// <param name="Tiles">Vector tiles of the level, for levels too large to draw from one GeoJSON file (ADR-0016 amendment).</param>
public sealed record BoundaryArtifact(
    string Level, byte[] GeoJson, double[] Bbox, int FeatureCount, string SourceUrl, string SourceId, BoundaryTileArchive? Tiles = null);

/// <summary>Writes boundary levels as compact RFC 7946 GeoJSON (EPSG:4326).</summary>
public static class BoundaryGeoJson
{
    /// <summary>Compact RFC 7946 FeatureCollection with <c>id</c> and <c>name</c> properties.</summary>
    public static byte[] Write(IEnumerable<(GeoEntity Entity, Geometry Geometry)> features, int decimals = 5)
    {
        ArgumentNullException.ThrowIfNull(features);
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteString("type", "FeatureCollection");
            w.WriteStartArray("features");
            foreach (var (entity, geometry) in features)
            {
                w.WriteStartObject();
                w.WriteString("type", "Feature");
                w.WriteString("id", entity.Id);
                w.WriteStartObject("properties");
                w.WriteString("id", entity.Id);
                w.WriteString("name", entity.Name);
                w.WriteEndObject();
                GeoJsonGeometry.Write(w, geometry, decimals);
                w.WriteEndObject();
            }

            w.WriteEndArray();
            w.WriteEndObject();
        }

        return buffer.ToArray();
    }

    /// <summary>A bounding box rounded to 5 decimals (about 1 m): [west, south, east, north].</summary>
    public static double[] Bbox(Envelope envelope)
    {
        ArgumentNullException.ThrowIfNull(envelope);
        static double Round(double v) => Math.Round(v, 5, MidpointRounding.AwayFromZero);
        return [Round(envelope.MinX), Round(envelope.MinY), Round(envelope.MaxX), Round(envelope.MaxY)];
    }
}
