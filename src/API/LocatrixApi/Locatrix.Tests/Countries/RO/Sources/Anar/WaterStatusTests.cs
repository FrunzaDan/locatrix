using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Formats.Shapefile;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

/// <summary>ANAR's Water Framework Directive report and dykes, on rows and records of the real files (2026-12-29).</summary>
public class WaterStatusTests
{
    private static readonly GeometryFactory Wgs = new(new PrecisionModel(), 4326);

    private static string Fixture(string name) => Path.Combine(AppContext.BaseDirectory, "Fixtures", name);

    private static IReadOnlyList<string[]> Csv(string name) => CsvReader.Parse(File.ReadAllText(Fixture(name), Encoding.UTF8), ',');

    private static ShapeRecord Shape(int number, string code, string end) => new(number, Wgs.CreatePoint(new Coordinate(25, 45)),
        new Dictionary<string, string?> { ["thematicid"] = code, ["endlife"] = end, ["nametext"] = "Olt_izvor_ Sadu" });

    [Fact]
    public void Reads_the_status_codes_of_surface_waters_as_the_eu_guidance_defines_them()
    {
        var issues = new IssueLog();

        var bodies = WaterStatus.Surface(Csv("anar-surface-water-status-sample.csv"), issues);

        Assert.Equal(16, bodies.Count);
        Assert.Equal(new WaterBodyStatus("ROA1", WaterStatus.Good, "high", WaterStatus.GoodChemical, "artificial", "river"), bodies["ROA1"]);
        Assert.Equal(new WaterBodyStatus("RORW10-1_B7", WaterStatus.Moderate, "medium", WaterStatus.PoorChemical, "heavily modified", "river"), bodies["RORW10-1_B7"]);
        Assert.Equal(new WaterBodyStatus("ROLW10-1_B4A", WaterStatus.Moderate, "low", WaterStatus.GoodChemical, "heavily modified", "reservoir"), bodies["ROLW10-1_B4A"]);
        Assert.Equal((WaterStatus.Poor, "lake"), (bodies["ROLW13-1-15_N4-2"].Ecological, bodies["ROLW13-1-15_N4-2"].Water));
        Assert.Equal((WaterStatus.Bad, "coastal water"), (bodies["ROCT01_B1"].Ecological, bodies["ROCT01_B1"].Water));

        // The open sea has no ecological status ("Not applicable") and no confidence (0): both not stated, and said.
        Assert.Equal(new WaterBodyStatus("ROTEW01_B1", null, null, WaterStatus.GoodChemical, "natural", "open sea"), bodies["ROTEW01_B1"]);
        Assert.Single(issues.Issues, i => i.Code == "value.not_stated" && i.Message.Contains("ROTEW01_B1", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_the_chemical_status_of_groundwater()
    {
        var bodies = WaterStatus.Groundwater(Csv("anar-groundwater-status-sample.csv"), new IssueLog());

        Assert.Equal((WaterStatus.GoodChemical, WaterStatus.PoorChemical), (bodies["ROAG01"].Chemical, bodies["ROAG03"].Chemical));
    }

    [Fact]
    public void Refuses_a_report_with_a_column_missing_or_a_code_twice()
    {
        Assert.Throws<InvalidDataException>(() => WaterStatus.Groundwater([["euGroundWaterBodyCode"], ["ROAG01"]], new IssueLog()));
        Assert.Throws<InvalidDataException>(() => WaterStatus.Groundwater(
            [["euGroundWaterBodyCode", "gwChemicalStatusValue"], ["ROAG01", "2"], ["ROAG01", "3"]], new IssueLog()));
    }

    [Fact]
    public void Joins_current_shapes_only_and_reports_those_without_a_status()
    {
        var issues = new IssueLog();
        var layer = new AnarLayer("Rivers", [Shape(1, "ROA1", "9999-12-31"), Shape(2, "ROA2", "2022-03-15"), Shape(3, "RONEW", "9999-12-31")], "https://x", default, null);
        var table = new WaterStatusTable(WaterStatus.Surface(Csv("anar-surface-water-status-sample.csv"), new IssueLog()), "https://y", default, null);

        var joined = WaterStatus.Join(layer, table, issues);

        Assert.Equal("ROA1", Assert.Single(joined).Status.Code);
        Assert.Contains(issues.Issues, i => i.Severity == IssueSeverity.Warning && i.Message.Contains("RONEW", StringComparison.Ordinal));
        Assert.Equal("Olt izvor Sadu", WaterStatus.Name(layer.Records[0], "ROA1"));
    }

    [Fact]
    public void Rates_the_classes_best_first_and_drops_those_no_water_has()
    {
        Assert.Equal([2, 1, 0, -1, -2], WaterStatus.EcologicalClasses.Select(c => c.Rating!.Value));
        Assert.Equal([WaterStatus.Good, WaterStatus.Bad], WaterStatus.Used(WaterStatus.EcologicalClasses, [WaterStatus.Bad, null, WaterStatus.Good]).Select(c => c.Value));
    }

    [Fact]
    public void Measures_each_line_where_it_lies_and_says_what_is_outside()
    {
        // Two places side by side; one line crosses both and leaves the second, a multi-line has a part in each.
        var places = new Dictionary<string, Geometry>
        {
            ["RO_1017"] = Wgs.ToGeometry(new Envelope(23, 24, 46, 47)),
            ["RO_1213"] = Wgs.ToGeometry(new Envelope(24, 25, 46, 47)),
        };
        LineString Line(double from, double to, double lat) => Wgs.CreateLineString([new Coordinate(from, lat), new Coordinate(to, lat)]);
        double Km(double from, double to, double lat) => RoadLength.Metres(Line(from, to, lat)) / 1000;

        var measured = LinesInPlaces.Measure(
            [("a", "good", Line(23.5, 25.5, 46.5)), ("b", "bad", Wgs.CreateMultiLineString([Line(23.1, 23.2, 46.2), Line(24.1, 24.3, 46.2)]))], places, TestContext.Current.CancellationToken);

        Assert.Equal(Km(23.5, 24, 46.5), measured.Metres["RO_1017"]["good"] / 1000, 3);
        Assert.Equal(Km(24, 25, 46.5), measured.Metres["RO_1213"]["good"] / 1000, 3);
        Assert.Equal(Km(23.1, 23.2, 46.2), measured.Metres["RO_1017"]["bad"] / 1000, 3);
        Assert.Equal(Km(24.1, 24.3, 46.2), measured.Metres["RO_1213"]["bad"] / 1000, 3);
        Assert.Equal(("a", Km(25, 25.5, 46.5)), (Assert.Single(measured.OutsideMetres).Key, measured.OutsideMetres["a"] / 1000), new Close());

        var context = CountyFixtures.Context();
        var values = measured.Observations(new Dictionary<string, IReadOnlyList<string>> { ["all"] = ["good", "bad"], ["bad"] = ["bad"] }, context, "2020");
        var uats = context.Geography.AtLevel("lau").Count();
        Assert.Equal(uats, values.Count(v => v.IndicatorId == "all" && v.GeoId.StartsWith("RO_", StringComparison.Ordinal)));
        double Of(string id, string geo) => CountyFixtures.Value(values, id, geo, "2020")!.Value;
        Assert.Equal(Of("all", "RO_1017") + Of("all", "RO_1213"), Of("all", "RO"), 3);
        Assert.Equal(Km(23.1, 23.2, 46.2), Of("bad", "RO_1017"), 2);
        Assert.Contains(values, v => v.Value == 0); // a place no line crosses
    }

    [Fact]
    public void Reads_real_dykes_and_tells_repeated_ids_apart()
    {
        using var stream = File.OpenRead(Fixture("anar-dykes-sample.zip"));
        var records = ShapefileReader.ReadZip(stream, AnarDykes.ShapeName, new GeometryFactory(new PrecisionModel(), 3844)).ToList();
        var issues = new IssueLog();

        Assert.Equal(["ABAST_001", "ABAO_152", "ABAO_152-2"], AnarDykes.Ids(new AnarLayer("Diguri", records, "https://x", default, null), issues));
        Assert.Single(issues.Issues, i => i.Code == "source.duplicate-id");
        Assert.Equal("dig Crasna Bobota - Supuru de Sus ms", records[0].Attributes["den_dig"]);
        Assert.Equal(1982, AnarDykes.Year(AnarHydrography.Number(records[0].Attributes, "pif_recept")));
        Assert.Equal(4716.86, records[0].Geometry!.Length, 0.5);
    }

    [Theory]
    [InlineData("MS", "left bank")]
    [InlineData("md", "right bank")]
    [InlineData("mal drept", "right bank")]
    [InlineData("MD, MS", "both banks")]
    [InlineData("Transversal", null)]
    [InlineData(null, null)]
    public void Reads_the_bank(string? value, string? bank) => Assert.Equal(bank, AnarDykes.Bank(value));

    [Theory]
    [InlineData("ROAB09GW00010", "groundwater")]
    [InlineData("ROAB09RW00010", "river")]
    [InlineData("ROAB11LW00003_1", "lake")]
    [InlineData("RORW9-1_B1", null)]
    public void Reads_where_an_intake_takes_its_water_from_its_code(string code, string? from) => Assert.Equal(from, WaterIntakesOverlayBuilder.Origin(code));

    [Fact]
    public void Reads_a_group_of_wells_and_puts_the_intake_on_a_real_one()
    {
        // A MultiPoint record (type 8) of the shapefile format: box, number of points, points.
        double[][] wells = [[0, 0], [10, 0], [100, 0]];
        byte[] content = [.. BitConverter.GetBytes(8), .. new byte[32], .. BitConverter.GetBytes(3), .. wells.SelectMany(w => w.SelectMany(BitConverter.GetBytes))];

        var group = Assert.IsType<MultiPoint>(ShapefileReader.Shape(content, Wgs));

        Assert.Equal(3, group.NumGeometries);
        Assert.Equal(new Coordinate(10, 0), WaterIntakesOverlayBuilder.Middle(group).Coordinate); // the middle, 36.7, has no well
        Assert.Throws<InvalidDataException>(() => ShapefileReader.Shape(content.AsSpan(0, 60), Wgs));
    }

    /// <summary>Some names are of private persons: nothing the layer publishes may be one.</summary>
    [Fact]
    public void Declares_no_property_for_an_intakes_name() =>
        Assert.Equal(["from", "points", "code", "municipality", "uat"], new WaterIntakesOverlayBuilder(null!).DeclaredProperties.Select(p => p.Id));

    [Fact]
    public void A_year_of_zero_is_no_year() => Assert.Null(AnarDykes.Year(0));

    private sealed class Close : IEqualityComparer<(string, double)>
    {
        public bool Equals((string, double) x, (string, double) y) => x.Item1 == y.Item1 && Math.Abs(x.Item2 - y.Item2) < 0.001;

        public int GetHashCode((string, double) obj) => 0;
    }
}
