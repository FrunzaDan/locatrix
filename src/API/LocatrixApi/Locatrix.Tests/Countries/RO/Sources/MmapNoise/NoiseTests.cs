using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.MmapNoise;

/// <summary>The strategic noise maps: the real file of Henri Coandă airport (2026-12-29) and the merging of bands.</summary>
public class NoiseTests
{
    private static readonly GeometryFactory Laea = new(new PrecisionModel(), 3035);

    private static string Airport => Path.Combine(AppContext.BaseDirectory, "Fixtures", "mmap-noise-airport.gpkg");

    private static NoisePiece Square(string origin, int from, double x, double size) =>
        new(origin, from, Laea.ToGeometry(new Envelope(5_500_000 + x, 5_500_000 + x + size, 2_600_000, 2_600_000 + size)));

    [Theory]
    [InlineData("Lden5559", 55)]
    [InlineData("LdenGreaterThan75", 75)]
    [InlineData("Lnight5054", null)]
    [InlineData("LdenEqualHigher55", null)]
    [InlineData(null, null)]
    public void Reads_the_lower_bound_of_a_band(string? band, int? from) => Assert.Equal(from, NoiseSource.LowerBound(band, NoiseMetric.WholeDay));

    [Fact]
    public void Reads_the_airports_bands_with_the_areas_of_their_shapes()
    {
        var pieces = new List<NoisePiece>();
        var issues = new IssueLog();

        var rows = NoiseSource.Read(Airport, NoiseSource.Air, NoiseMetric.WholeDay, pieces, issues, "https://x", TestContext.Current.CancellationToken);

        Assert.Equal(15, rows);
        Assert.Single(issues.Issues, i => i.Code == "source.excluded"); // the band 50-54, below what the directive asks for
        double Km2(int from) => pieces.Where(p => p.From == from).Sum(p => p.Area.Area) / 1_000_000;

        // The areas of the shapes before simplifying. The file's table ExposureValue says 38.46, 17.07, 5.43, 1.55 and 1.04 km²: the
        // ministry's own figures differ from its map by up to 5 %.
        Assert.Equal(38.531, Km2(55), 0.02);
        Assert.Equal(17.121, Km2(60), 0.02);
        Assert.Equal(5.298, Km2(65), 0.02);
        Assert.Equal(1.627, Km2(70), 0.02);
        Assert.Equal(1.023, Km2(75), 0.02);
    }

    [Fact]
    public void Reads_the_night_from_its_own_table()
    {
        var pieces = new List<NoisePiece>();
        NoiseSource.Read(Airport, NoiseSource.Air, NoiseMetric.Night, pieces, new IssueLog(), "https://x", TestContext.Current.CancellationToken);

        Assert.Equal([50, 55, 60, 65, 70], pieces.Select(p => p.From).Distinct().Order());
    }

    [Fact]
    public void Draws_overlapping_sections_once_in_the_louder_class()
    {
        // Two sections of one road: the second's 65 dB square lies on the first's 55 dB square. A railway keeps its own.
        var features = NoiseMapCut.Draw(
            [Square("road", 55, 0, 1000), Square("road", 60, 0, 400), Square("road", 65, 500, 1000), Square("railway", 55, 0, 1000)], NoiseMetric.WholeDay, 0, TestContext.Current.CancellationToken);

        (string, string, double)[] expected = [("railway", "from-55", 1), ("road", "from-55", 0.5), ("road", "from-65", 1)];
        Assert.Equal(expected, features.Select(f => ((string)f.Properties["origin"]!, (string)f.Properties["level"]!, (double)f.Properties["areaKm2"]!)).Order());
        Assert.Equal("from-65", features[^1].Properties["level"]); // the loudest is drawn last
        Assert.Equal("65–74 dB", features[^1].Name);
        Assert.InRange(features[0].Geometry.Centroid.X, 20, 30); // longitude, not metres
    }

    [Fact]
    public void Cuts_every_louder_class_out_of_a_quieter_one()
    {
        // 75 dB inside 65 dB inside 55 dB, and a 75 dB square of its own on the 55 dB one: all louder ground is cut out once.
        var features = NoiseMapCut.Draw(
            [Square("road", 55, 0, 2000), Square("road", 65, 0, 1000), Square("road", 75, 0, 500), Square("road", 75, 1500, 500)], NoiseMetric.WholeDay, 0, TestContext.Current.CancellationToken);

        (string, double)[] expected = [("from-55", 2.75), ("from-65", 0.75), ("from-75", 0.25), ("from-75", 0.25)];
        Assert.Equal(expected, features.Select(f => ((string)f.Properties["level"]!, (double)f.Properties["areaKm2"]!)));
    }

    [Fact]
    public void Ranks_the_classes_by_severity() =>
        Assert.Equal([("55–64 dB", 1), ("65–74 dB", 2), ("75 dB and over", 3)], NoiseMetric.WholeDay.Categories.Select(c => (c.Label, c.Severity!.Value)));
}
