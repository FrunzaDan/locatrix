using System.Text.Json;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.Tests.Core.Tiles;

/// <summary>Municipality boundaries as vector tiles (ADR-0016, 2026-12-02 amendment).</summary>
public class BoundaryTileTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    /// <summary>
    /// Two neighbours around Alba Iulia whose shared border zigzags every ~100 m: independent simplification would
    /// move that border differently in each polygon.
    /// </summary>
    private static (Polygon West, Polygon East) Neighbours()
    {
        var border = Enumerable.Range(0, 201)
            .Select(i => new Coordinate(23.55 + ((i % 2) * 0.0007) + (Math.Sin(i / 7.0) * 0.01), 46.0 + (i * 0.001)))
            .ToList();
        Coordinate[] west = [new(23.4, 46.0), .. border, new(23.4, 46.2), new(23.4, 46.0)];
        Coordinate[] east = [.. border, new(23.7, 46.2), new(23.7, 46.0), border[0]];
        return (Factory.CreatePolygon(west), Factory.CreatePolygon(east));
    }

    private static List<(GeoEntity Entity, Geometry Geometry)> Places()
    {
        var geography = TestGeography.Create();
        var (west, east) = Neighbours();
        return [(geography.Matcher.ById("RO_1017")!, west), (geography.Matcher.ById("RO_1213")!, east)];
    }

    /// <summary>The decoded (multi)polygons of a tile in tile units, by feature id: a ring with positive area starts a polygon.</summary>
    private static Dictionary<string, Geometry> Decode(byte[] tile)
    {
        var factory = new GeometryFactory();
        return TileTestReader.DecodeLayer(tile).Features.ToDictionary(
            f => (string)f.Properties["id"],
            f =>
            {
                var polygons = new List<(LinearRing Shell, List<LinearRing> Holes)>();
                foreach (var r in f.Parts())
                {
                    var ring = factory.CreateLinearRing([.. r.Select(p => new Coordinate(p.X, p.Y)), new Coordinate(r[0].X, r[0].Y)]);
                    var area = r.Select((p, i) => (p.X * (double)r[(i + 1) % r.Count].Y) - (r[(i + 1) % r.Count].X * (double)p.Y)).Sum();
                    if (area > 0)
                    {
                        polygons.Add((ring, []));
                    }
                    else
                    {
                        polygons[^1].Holes.Add(ring);
                    }
                }

                return (Geometry)factory.CreateMultiPolygon([.. polygons.Select(p => factory.CreatePolygon(p.Shell, [.. p.Holes]))]);
            });
    }

    /// <summary>Overlap area (tile units², rounded) and the number of holes between the two neighbours of a tile.</summary>
    private static (double Overlap, int Holes) Seam(Dictionary<string, Geometry> polygons)
    {
        var (west, east) = (polygons["RO_1017"], polygons["RO_1213"]);
        var union = OverlayNGRobust.Overlay(west, east, SpatialFunction.Union);
        var holes = Enumerable.Range(0, union.NumGeometries).Select(union.GetGeometryN).OfType<Polygon>().Sum(p => p.NumInteriorRings);
        return (Math.Round(west.Area + east.Area - union.Area, 6), holes);
    }

    [Fact]
    public void Tiles_a_coverage_so_neighbours_keep_one_shared_border_at_every_zoom()
    {
        var places = Places();
        var features = places.Select(p => new VectorFeature(p.Geometry, [new("id", p.Entity.Id)])).ToList();

        var tiles = VectorTiler.TileCoverage(features, "lau", 6, 12, toleranceUnits: 2);

        Assert.Equal(Enumerable.Range(6, 7), tiles.Keys.Select(k => k.Z).Distinct().Order());
        foreach (var (key, tile) in tiles)
        {
            var (name, _, decoded) = TileTestReader.DecodeLayer(tile);
            Assert.Equal("lau", name);
            var polygons = Decode(tile);
            if (polygons.Count < 2)
            {
                continue;
            }

            // No overlap and no gap between the two: their areas add up to the area of their union, which has no hole.
            Assert.Equal((0.0, 0), Seam(polygons));
            Assert.Equal(["RO_1017", "RO_1213"], decoded.Select(f => (string)f.Properties["id"]));
        }

        // The same features simplified one by one (the overlay tiler) do leave slivers along the zigzag.
        var independent = VectorTiler.Tile(features, "lau", 5, 8);
        Assert.Contains(independent.Values.Select(Decode).Where(p => p.Count == 2), p => Seam(p) != (0.0, 0));
    }

    [Fact]
    public void Writes_a_polygon_under_a_pixel_across_as_a_point_and_keeps_larger_ones_as_polygons()
    {
        // About 200 m square: under 8 tile units at zoom 0-5 (a unit is 9.8 km at zoom 0, 306 m at zoom 5), over it at zoom 8 (38 m).
        var tiny = Factory.CreatePolygon(
            [new(23.5, 46.1), new(23.5, 46.102), new(23.5028, 46.102), new(23.5028, 46.1), new(23.5, 46.1)]);
        var (west, _) = Neighbours();
        var features = new List<VectorFeature>
        {
            new(west, [new("id", "big")]),
            new(tiny, [new("id", "tiny")]),
        };

        var tiles = VectorTiler.TileCoverage(features, "lau", 0, 8, toleranceUnits: 2);

        DecodedFeature Tiny(int z) => tiles
            .Where(t => t.Key.Z == z)
            .SelectMany(t => TileTestReader.DecodeLayer(t.Value).Features)
            .Single(f => (string)f.Properties["id"] == "tiny");
        foreach (var z in new[] { 0, 3, 5 })
        {
            Assert.Equal(1, Tiny(z).Type); // MVT point
        }

        Assert.Equal(3, Tiny(8).Type); // MVT polygon
        // The 0.3 x 0.2 degree neighbour is 3 units across at zoom 0 (a dot there) and a polygon at zoom 8.
        Assert.All(
            tiles.Where(t => t.Key.Z == 8).SelectMany(t => TileTestReader.DecodeLayer(t.Value).Features).Where(f => (string)f.Properties["id"] == "big"),
            f => Assert.Equal(3, f.Type));
    }

    [Fact]
    public void Refuses_points_in_a_coverage()
    {
        var point = new VectorFeature(Factory.CreatePoint(new Coordinate(23.5, 46.1)), [new("id", "x")]);
        Assert.Throws<ArgumentException>(() => VectorTiler.TileCoverage([point], "lau", 0, 1));
    }

    [Fact]
    public void Builds_an_archive_named_after_the_level_with_ids_names_zooms_and_bounds()
    {
        var places = Places();

        var tiles = BoundaryTiling.Build(GeoLevels.Lau, "Municipalities", places, 0, 9, 2, "Source: test survey");

        Assert.Equal(("lau", 0, 9), (tiles.Layer, tiles.MinZoom, tiles.MaxZoom));
        Assert.Equal(Enumerable.Range(0, 10), tiles.Zooms.Select(z => z.Zoom));
        Assert.Equal([0, 9], tiles.Archive[100..102]); // header: min and max zoom

        // Every feature carries its canonical id (MapLibre promoteId → feature-state) and its name, at every zoom.
        var entries = TileTestReader.Entries(tiles.Archive);
        Assert.Equal(tiles.Zooms.Sum(z => z.Tiles), entries.Sum(e => (int)e.RunLength));
        foreach (var z in Enumerable.Range(0, 10))
        {
            var scale = 1 << z;
            var tile = TileTestReader.Tile(tiles.Archive, TileMath.TileId(z, (int)(TileMath.WorldX(23.55) * scale), (int)(TileMath.WorldY(46.1) * scale)))!;
            var (name, _, features) = TileTestReader.DecodeLayer(tile);
            Assert.Equal("lau", name);
            Assert.Equal(
                [
                    new Dictionary<string, object> { ["id"] = "RO_1017", ["name"] = "Municipiul Alba Iulia" },
                    new Dictionary<string, object> { ["id"] = "RO_1213", ["name"] = "Municipiul Aiud" },
                ],
                features.Select(f => f.Properties));
        }

        // Bounds rounded outwards to 4 decimals, so the box still holds the polygon.
        using var bounds = JsonDocument.Parse(tiles.Bounds);
        Assert.Equal("lau", bounds.RootElement.GetProperty("level").GetString());
        var west = bounds.RootElement.GetProperty("bounds").GetProperty("RO_1017").EnumerateArray().Select(v => v.GetDouble()).ToArray();
        var envelope = places[0].Geometry.EnvelopeInternal;
        Assert.Equal([23.4, 46.0], west[..2]);
        Assert.True(west[2] >= envelope.MaxX && west[2] - envelope.MaxX < 1e-4);
        Assert.Equal(46.2, west[3]);
    }

    [Fact]
    public void Publishes_the_tiles_and_bounds_next_to_the_geojson_and_lists_them_in_the_catalog()
    {
        var dir = Path.Combine(Path.GetTempPath(), $"lx-boundary-tiles-{Guid.NewGuid():N}");
        try
        {
            var publisher = new ArtifactPublisher(new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir }));
            var tiles = BoundaryTiling.Build(GeoLevels.Lau, "Municipalities", Places(), 0, 4, 2, "Source: test survey");
            var issues = new IssueLog();

            var entry = publisher.PublishBoundaryTiles("RO", GeoLevels.Lau, tiles, issues);

            Assert.Equal(new BoundaryTiles("geo/RO/boundaries-lau.pmtiles", "lau", 0, 4, "geo/RO/bounds-lau.json"), entry);
            Assert.Equal(tiles.Archive, File.ReadAllBytes(Path.Combine(dir, entry.Path)));
            Assert.Equal(tiles.Bounds, File.ReadAllBytes(Path.Combine(dir, entry.BoundsPath)));
            Assert.False(issues.HasWarnings);

            var geography = TestGeography.Create();
            var boundaries = new Dictionary<string, string> { [GeoLevels.Lau] = "geo/RO/boundaries-lau.geojson" };
            var sources = new Dictionary<string, string> { [GeoLevels.Lau] = "ancpi-uat" };
            var pack = new RomaniaPack(new CountyBoundaryBuilder(null!), new RegionBoundaryBuilder(new CountyBoundaryBuilder(null!)), new UatBoundaryBuilder(null!));
            var country = pack.CountryInfo(geography, new CountryBoundaries(boundaries, sources, null,
                new Dictionary<string, BoundaryTiles> { [GeoLevels.Lau] = entry }));
            Assert.Equal(entry, country.BoundaryTiles![GeoLevels.Lau]);

            // Optional and additive: without tiles the field is left out, and older catalogs read as null.
            var plain = pack.CountryInfo(geography, new CountryBoundaries(boundaries, sources, null, new Dictionary<string, BoundaryTiles>()));
            Assert.Null(plain.BoundaryTiles);
            var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            Assert.DoesNotContain("boundaryTiles", JsonSerializer.Serialize(plain, web), StringComparison.Ordinal);
            var json = JsonSerializer.Serialize(country, web);
            Assert.Contains("\"boundaryTiles\":{\"lau\":{\"path\":\"geo/RO/boundaries-lau.pmtiles\",\"layer\":\"lau\",\"minZoom\":0,\"maxZoom\":4,\"boundsPath\":\"geo/RO/bounds-lau.json\"}}", json, StringComparison.Ordinal);
            Assert.Null(JsonSerializer.Deserialize<CountryInfo>(JsonSerializer.Serialize(plain, web), web)!.BoundaryTiles);
        }
        finally
        {
            if (Directory.Exists(dir))
            {
                Directory.Delete(dir, recursive: true);
            }
        }
    }
}
