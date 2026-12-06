using Locatrix.BusinessLogic.Basemap;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.BusinessLogic.Countries.RO;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Basemap;

public class TileSelectionTests
{
    private static readonly GeoBox Romania = BasemapRegions.Find(Packs, "RO").Box;

    private static ICountryPack[] Packs => [new RomaniaPack(null!, null!, null!)];

    [Fact]
    public void Covers_the_box_with_the_tiles_of_each_zoom()
    {
        Assert.Equal((0, 0, 0, 0), TileSelection.Range(0, Romania));
        // Zoom 15: 20.2° E is column 18,222, 29.8° E column 19,096; 48.3° N row 11,349, 43.6° N row 11,965.
        Assert.Equal((18222, 11349, 19096, 11965), TileSelection.Range(15, Romania));
    }

    [Fact]
    public void Selects_every_tile_of_the_box_sorted_by_tile_id()
    {
        var tiles = TileSelection.InBox(Romania, 0, 15);

        // The same count as the independent Python estimate of Documentation/Research/05-gods-eye.md §9.2.
        Assert.Equal(720_943, tiles.Count);
        Assert.Equal(539_875, tiles.Count(t => t.Z == 15));
        Assert.True(tiles.Zip(tiles.Skip(1)).All(p => p.First.Id < p.Second.Id));
        Assert.All(tiles.Take(1000), t => Assert.Equal(TileMath.TileId(t.Z, t.X, t.Y), t.Id));
    }

    [Fact]
    public void Keeps_high_zoom_tiles_only_near_the_outline()
    {
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var square = factory.CreatePolygon([new(24, 45), new(26, 45), new(26, 47), new(24, 47), new(24, 45)]);
        var mask = new RegionMask(square, marginKm: 25, fromZoom: 10);

        int X(double lon, int z) => (int)Math.Floor(TileMath.WorldX(lon) * (1 << z));
        int Y(double lat, int z) => (int)Math.Floor(TileMath.WorldY(lat) * (1 << z));

        Assert.True(mask.Keeps(9, X(29, 9), Y(44, 9)));                // below the clip zoom: everything
        Assert.True(mask.Keeps(12, X(25, 12), Y(46, 12)));              // inside
        Assert.True(mask.Keeps(12, X(26.2, 12), Y(46, 12)));            // ~15 km east of the edge
        Assert.False(mask.Keeps(12, X(26.5, 12), Y(46, 12)));           // ~39 km east: dropped
        Assert.False(mask.Keeps(15, X(29, 15), Y(44, 15)));

        var clipped = TileSelection.InBox(new GeoBox(23, 44, 27, 48), 0, 12, mask);
        var full = TileSelection.InBox(new GeoBox(23, 44, 27, 48), 0, 12);
        Assert.Equal(full.Count(t => t.Z < 10), clipped.Count(t => t.Z < 10));
        Assert.InRange(clipped.Count(t => t.Z == 12), 1, full.Count(t => t.Z == 12) - 1);
    }

    [Fact]
    public void Parses_and_checks_a_box()
    {
        Assert.Equal(new GeoBox(20.2, 43.6, 29.8, 48.3), GeoBox.Parse("20.2, 43.6,29.8,48.3"));
        Assert.Throws<FormatException>(() => GeoBox.Parse("20,43,29"));
        Assert.Throws<ArgumentException>(() => GeoBox.Parse("29,43,20,48"));
        Assert.Throws<ArgumentException>(() => BasemapRegions.Find(Packs, "XX"));
    }
}
