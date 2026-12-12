using Locatrix.BusinessLogic.Core.Formats.Shapefile;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

/// <summary>ANAR's hydrography: the shapefile reader on real records, the Stereo70 conversion and the builders' rules.</summary>
public class AnarHydrographyTests
{
    private static readonly GeometryFactory Stereo = new(new PrecisionModel(), 3844);

    private static string Fixture(string name) => Path.Combine(AppContext.BaseDirectory, "Fixtures", name);

    private static List<ShapeRecord> Read(string zip, string shape)
    {
        using var stream = File.OpenRead(Fixture(zip));
        return [.. ShapefileReader.ReadZip(stream, shape, Stereo)];
    }

    // IOGP Guidance Note 7-2, Oblique Stereographic example (Amersfoort / RD New, Bessel 1841).
    [Fact]
    public void Projects_the_iogp_oblique_stereographic_example_both_ways()
    {
        var rd = new ObliqueStereographic(6377397.155, 299.15281, 52 + (9 / 60.0) + (22.178 / 3600), 5 + (23 / 60.0) + (15.5 / 3600), 0.9999079, 155000, 463000);

        var (e, n) = rd.Forward(53, 6);
        Assert.Equal(196105.283, e, 0.01);
        Assert.Equal(557057.739, n, 0.01);

        var (lat, lon) = rd.Inverse(196105.283, 557057.739);
        Assert.Equal(53, lat, 1e-7);
        Assert.Equal(6, lon, 1e-7);
    }

    [Fact]
    public void Puts_the_stereo70_origin_at_46_north_25_east_before_the_datum_shift()
    {
        var (lat, lon) = Stereo70.Projection.Inverse(500000, 500000);
        Assert.Equal(46, lat, 1e-9);
        Assert.Equal(25, lon, 1e-9);

        // The datum shift (EPSG:15995) moves points by tens of metres to a few hundred, never by kilometres.
        var (wgsLon, wgsLat) = Stereo70.ToWgs84(500000, 500000);
        var dx = (wgsLon - 25) * 111_320 * Math.Cos(46 * Math.PI / 180);
        var dy = (wgsLat - 46) * 111_320;
        var shift = Math.Sqrt((dx * dx) + (dy * dy));
        Assert.InRange(shift, 10, 300);
    }

    [Fact]
    public void Reads_real_dam_points_with_their_attributes()
    {
        var dams = Read("anar-dams-sample.zip", "Baraje");

        Assert.Equal(3, dams.Count);
        Assert.Equal([1, 2, 3], dams.Select(d => d.Number));
        var deagu = Assert.IsType<Point>(dams[0].Geometry);
        Assert.Equal((501615.494, 340075.583), (Math.Round(deagu.X, 3), Math.Round(deagu.Y, 3)));
        Assert.Equal("Deagu", dams[0].Attributes["denumire"]);
        Assert.Equal("Cârceni", dams[1].Attributes["denumire"]); // UTF-8 (.cpg)
        Assert.Equal("CD_0304", dams[2].Attributes["rebar_id"]);
        Assert.Equal("C", dams[2].Attributes["categ_imp"]);
    }

    [Fact]
    public void Reads_real_river_lines_and_lake_polygons()
    {
        var rivers = Read("anar-rivers-sample.zip", "CursuriApaRauri");
        Assert.Equal(2, rivers.Count);
        var canal = Assert.IsType<LineString>(rivers[1].Geometry);
        Assert.Equal(5, canal.NumPoints);
        Assert.Equal((375861.927, 584211.100), (Math.Round(canal.StartPoint.X, 3), Math.Round(canal.StartPoint.Y, 3)));
        Assert.Equal("Canal Gilau-Floresti", rivers[1].Attributes["denumire"]);
        Assert.Equal("RO2-1-31_B3a", rivers[1].Attributes["codcadas_1"]);
        Assert.Equal("canal", AnarRiversOverlayBuilder.Kind(rivers[1].Attributes));
        Assert.Equal("DERIVATIA ARGES/SABAR", rivers[0].Attributes["denumire"]);

        var lakes = Read("anar-lakes-sample.zip", "LacuriNaturale");
        var botosana = Assert.IsType<Polygon>(lakes[0].Geometry);
        Assert.Equal(6, botosana.NumPoints);
        Assert.Equal(4222.169, Math.Round(botosana.Area, 3));
        // Rotbav: two clockwise rings, so two shells (a multipolygon), not a shell and a hole.
        var rotbav = Assert.IsType<MultiPolygon>(lakes[1].Geometry);
        Assert.Equal(2, rotbav.NumGeometries);
        Assert.Equal("Rotbav", lakes[1].Attributes["denumire"]);
        Assert.Equal("peren", lakes[1].Attributes["regim"]);
    }

    [Fact]
    public void Converts_a_real_dam_to_wgs84_inside_romania()
    {
        var dams = Read("anar-dams-sample.zip", "Baraje");
        var point = (Point)Stereo70.ToWgs84(dams[2].Geometry!);
        // Daia (amonte), Alba county, south-east of Sebeș: about 45.9° N, 23.6° E.
        Assert.InRange(point.Y, 45.8, 46.0);
        Assert.InRange(point.X, 23.5, 23.8);
    }

    [Fact]
    public void Leaves_out_a_dam_whose_position_lies_far_outside_the_country()
    {
        // Romania's bounding box in the published catalog, and the positions of the two dams in no UAT polygon.
        double[] bbox = [20.2631, 43.6195, 29.7153, 48.2654];
        var wgs = new GeometryFactory(new PrecisionModel(), 4326);

        // CD_1185 "Pozitie lipsa în REBAR" (position missing in REBAR): a placeholder in the Southern Ocean.
        var reason = AnarDamsOverlayBuilder.OutsideCountry(wgs.CreatePoint(new Coordinate(24.99836, -46.23571)), bbox);
        Assert.NotNull(reason);
        Assert.Contains("(24.99836, -46.23571)", reason, StringComparison.Ordinal);

        // AB_0118 Iron Gates II on the Danube, on the border: in no UAT polygon, but in the country's box; it stays.
        Assert.Null(AnarDamsOverlayBuilder.OutsideCountry(wgs.CreatePoint(new Coordinate(22.56578, 44.30493)), bbox));
        // Just outside the box, within the margin; and with no box known, nothing is left out.
        Assert.Null(AnarDamsOverlayBuilder.OutsideCountry(wgs.CreatePoint(new Coordinate(20.0, 44.0)), bbox));
        Assert.NotNull(AnarDamsOverlayBuilder.OutsideCountry(wgs.CreatePoint(new Coordinate(25.0, 42.5)), bbox));
        Assert.Null(AnarDamsOverlayBuilder.OutsideCountry(wgs.CreatePoint(new Coordinate(24.99836, -46.23571)), null));
    }

    [Fact]
    public void Turns_a_polygon_ring_counted_counter_clockwise_into_a_hole_of_the_shell_holding_it()
    {
        // A shapefile polygon record: a clockwise 10×10 shell and a counter-clockwise 2×2 hole.
        double[][] shell = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];
        double[][] hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
        var content = new List<byte>();
        content.AddRange(BitConverter.GetBytes(5));
        content.AddRange(new byte[32]); // box
        content.AddRange(BitConverter.GetBytes(2));
        content.AddRange(BitConverter.GetBytes(10));
        content.AddRange(BitConverter.GetBytes(0));
        content.AddRange(BitConverter.GetBytes(5));
        foreach (var p in shell.Concat(hole))
        {
            content.AddRange(BitConverter.GetBytes(p[0]));
            content.AddRange(BitConverter.GetBytes(p[1]));
        }

        var polygon = Assert.IsType<Polygon>(ShapefileReader.Shape(content.ToArray(), Stereo));
        Assert.Equal(1, polygon.NumInteriorRings);
        Assert.Equal(96, polygon.Area);
    }

    [Theory]
    [InlineData("I", "I")]
    [InlineData("4", "IV")]
    [InlineData("Iv", "IV")]
    [InlineData("V", "V")]
    [InlineData("II+III", null)]
    [InlineData("LL", null)]
    [InlineData(null, null)]
    public void Reads_the_importance_class_of_a_dam_as_a_roman_numeral(string? value, string? expected) =>
        Assert.Equal(expected, AnarDamsOverlayBuilder.ImportanceClass(value));

    [Theory]
    [InlineData("Permanentă", "Permanent")]
    [InlineData("P", "Permanent")]
    [InlineData("N", "Non-permanent")]
    [InlineData("Polder", "Polder")]
    [InlineData("", null)]
    public void Names_the_reservoir_behind_a_dam(string value, string? expected) =>
        Assert.Equal(expected, AnarDamsOverlayBuilder.Reservoir(value));

    [Fact]
    public void Tells_rivers_canals_and_diversions_apart_by_the_source_flags()
    {
        Assert.Equal("river", AnarRiversOverlayBuilder.Kind(new Dictionary<string, string?> { ["canal"] = "0", ["derivatie"] = "0" }));
        Assert.Equal("canal", AnarRiversOverlayBuilder.Kind(new Dictionary<string, string?> { ["canal"] = "1", ["derivatie"] = "0" }));
        Assert.Equal("derivation", AnarRiversOverlayBuilder.Kind(new Dictionary<string, string?> { ["canal"] = "0", ["derivatie"] = "1" }));
        Assert.Equal("Ephemeral", AnarLakesOverlayBuilder.Regime("efemer"));
    }
}
