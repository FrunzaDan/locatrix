using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>The vector tiles of a boundary level and the bounding box of each place (ADR-0016, 2026-12-02 amendment).</summary>
/// <param name="Bounds">The bounds file: <c>{"schemaVersion":4,"level":…,"bounds":{"&lt;id&gt;":[west, south, east, north]}}</c>.</param>
/// <param name="Zooms">Per zoom: tiles and their gzip-compressed bytes (what a reader downloads).</param>
public sealed record BoundaryTileArchive(
    byte[] Archive, string Layer, int MinZoom, int MaxZoom, byte[] Bounds, IReadOnlyList<TileZoomSize> Zooms);

public sealed record TileZoomSize(int Zoom, int Tiles, long GzipBytes, int LargestGzipBytes);

/// <summary>
/// Publishes a boundary level as a PMTiles archive of one MVT layer named after the level. The polygons form a
/// coverage, so every zoom is simplified as a whole (<see cref="VectorTiler.TileCoverage"/>): neighbours keep one
/// shared border. Features carry <c>id</c> and <c>name</c>.
/// </summary>
public static class BoundaryTiling
{
    /// <summary>Bounds are rounded outwards to 4 decimals (about 10 m), enough to frame a place.</summary>
    private const int BoundsDecimals = 4;

    /// <param name="attribution">
    /// The required attribution of the polygons' source, written as the archive metadata's <c>attribution</c> (the key map
    /// libraries show; ADR-0025 amendment), as the level's GeoJSON credits word it.
    /// </param>
    public static BoundaryTileArchive Build(
        string level, string title, IReadOnlyList<(GeoEntity Entity, Geometry Geometry)> places,
        int minZoom, int maxZoom, double toleranceUnits, string attribution)
    {
        if (places.Count == 0)
        {
            throw new ArgumentException("No places to tile.", nameof(places));
        }

        var features = places
            .Select(p => new VectorFeature(p.Geometry, [new("id", p.Entity.Id), new("name", p.Entity.Name)]))
            .ToList();
        var tiles = VectorTiler.TileCoverage(features, level, minZoom, maxZoom, toleranceUnits);

        var envelope = new Envelope();
        foreach (var (_, geometry) in places)
        {
            envelope.ExpandToInclude(geometry.EnvelopeInternal);
        }

        var metadata = JsonSerializer.Serialize(new Dictionary<string, object>
        {
            ["name"] = title,
            ["attribution"] = attribution,
            ["type"] = "overlay",
            ["vector_layers"] = new[]
            {
                new Dictionary<string, object>
                {
                    ["id"] = level,
                    ["fields"] = new Dictionary<string, string> { ["id"] = "String", ["name"] = "String" },
                    ["minzoom"] = minZoom,
                    ["maxzoom"] = maxZoom,
                },
            },
        });
        var archive = PmTilesWriter.Write(tiles, new PmTilesInfo(
            minZoom, maxZoom, [envelope.MinX, envelope.MinY, envelope.MaxX, envelope.MaxY], metadata));

        var zooms = tiles
            .GroupBy(t => t.Key.Z)
            .OrderBy(g => g.Key)
            .Select(g =>
            {
                var sizes = g.Select(t => PmTilesWriter.Gzip(t.Value).Length).ToList();
                return new TileZoomSize(g.Key, sizes.Count, sizes.Sum(s => (long)s), sizes.Max());
            })
            .ToList();

        return new BoundaryTileArchive(archive, level, minZoom, maxZoom, WriteBounds(level, places), zooms);
    }

    /// <summary>Compact JSON of each place's bounding box, rounded outwards so the box still holds the place.</summary>
    public static byte[] WriteBounds(string level, IEnumerable<(GeoEntity Entity, Geometry Geometry)> places)
    {
        var factor = Math.Pow(10, BoundsDecimals);
        double Down(double v) => Math.Floor(Math.Round(v * factor, 6)) / factor;
        double Up(double v) => Math.Ceiling(Math.Round(v * factor, 6)) / factor;

        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteNumber("schemaVersion", ContractVersion.Current);
            w.WriteString("level", level);
            w.WriteStartObject("bounds");
            foreach (var (entity, geometry) in places)
            {
                var e = geometry.EnvelopeInternal;
                w.WriteStartArray(entity.Id);
                foreach (var v in new[] { Down(e.MinX), Down(e.MinY), Up(e.MaxX), Up(e.MaxY) })
                {
                    w.WriteRawValue(v.ToString("0.####", CultureInfo.InvariantCulture));
                }

                w.WriteEndArray();
            }

            w.WriteEndObject();
            w.WriteEndObject();
        }

        return buffer.ToArray();
    }

    /// <summary>"zoom 4: 6 tiles, 120 KB (largest 30 KB); …" for the build report.</summary>
    public static string Describe(BoundaryTileArchive tiles) =>
        $"Vector tiles, zoom {tiles.MinZoom}–{tiles.MaxZoom}: {tiles.Archive.Length / 1024} KB. Per zoom (gzip): " +
        string.Join("; ", tiles.Zooms.Select(z =>
            $"{z.Zoom}: {z.Tiles} tiles, {z.GzipBytes / 1024} KB (largest {z.LargestGzipBytes / 1024} KB)")) + ".";
}
