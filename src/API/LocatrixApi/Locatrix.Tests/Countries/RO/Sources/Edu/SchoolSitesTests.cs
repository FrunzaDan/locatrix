using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

public class SchoolSitesTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static SchoolUnit Unit(string id, string siruta, string name, string? street = null, string status = "PJ", string ownership = "Publică") =>
        new("2025-2026", id, siruta, "Unitate de învățământ", status, ownership, name, Street: street, Locality: "LOC", Number: "1");

    private static SchoolPosition At(double lon, double lat, int year = 2025) => new(lon, lat, year);

    /// <summary>Alba Iulia lies west of 23.6° here, Aiud east of it.</summary>
    private static SchoolPlacing Choose(IReadOnlyList<SchoolUnit> units, Dictionary<string, SchoolPosition> eurostat, Dictionary<string, SchoolPosition>? ministry = null)
    {
        var geography = TestGeography.Create();
        return SchoolPositions.Choose(units, eurostat, ministry ?? [], p => p.Longitude < 23.6 ? "RO_1017" : "RO_1213", u => geography.MunicipalityOf(u.Siruta)?.Id);
    }

    [Fact]
    public void Eurostat_file_gives_code_position_and_levels_and_reports_unusable_rows()
    {
        const string Csv = "\uFEFFid,name,lat,lon,levels,tel,ref_date\n" +
            "RO_161100001,\"ȘCOALA, NR. 1\",46.07,23.57,0-1-2,0258,28/04/2025\n" +
            "RO_161100002,X,,23.57,1,0258,28/04/2025\n" +
            "RO_161100001,AGAIN,46.08,23.58,1,0258,28/04/2025\n" +
            "RO_1061207383,COLEGIUL,46.07,23.57,,0258,28/04/2025\n";
        var issues = new IssueLog();

        var (units, date) = EducationServicesSource.Read(new StringReader(Csv), "RO", issues);

        Assert.Equal(["161100001", "1061207383"], units.Select(u => u.Code));
        Assert.Equal([0, 1, 2], units[0].Levels);
        Assert.Empty(units[1].Levels);
        Assert.Equal(new DateOnly(2025, 4, 28), date);
        Assert.Contains(issues.Issues, i => i.Code == "schools.gisco-row" && i.Message.StartsWith("1 rows", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.DuplicateObservation);
    }

    [Fact]
    public void Ministry_rows_without_a_position_are_left_out_and_codes_get_their_leading_zero()
    {
        var positions = SchoolPositions.ReadMinistry([["Cod_SIIIR", "LAT", "LONG"], ["161100001", "46.07", "23.57"], ["0161100002", "", ""]]);

        Assert.Equal(new SchoolPosition(23.57, 46.07, 2017), Assert.Single(positions, p => p.Key == "0161100001").Value);
        Assert.Single(positions);
    }

    [Fact]
    public void A_position_outside_the_units_own_municipality_gives_way_to_the_ministrys()
    {
        var units = new[] { Unit("0161100001", "1026", "A", "X"), Unit("0161100002", "1026", "B", "Y"), Unit("0161100003", "1026", "C", "Z") };

        var placed = Choose(units,
            new() { ["0161100001"] = At(23.7, 46.1), ["0161100002"] = At(23.7, 46.2) },
            new() { ["0161100001"] = At(23.5, 46.1, 2017) });

        Assert.Equal(2017, Assert.Single(placed.Positions).Value.Year);
        Assert.Equal(SchoolOffMap.Outside, placed.OffMap["0161100002"]);
        Assert.Equal(SchoolOffMap.None, placed.OffMap["0161100003"]);
    }

    [Fact]
    public void A_point_shared_by_two_villages_or_three_streets_is_not_used()
    {
        // 1026 and 1035 are two localities of Alba Iulia.
        var units = new[]
        {
            Unit("0161100001", "1026", "A", "X"), Unit("0161100002", "1035", "B", "X"),
            Unit("0161100003", "1026", "C", "STR. UNU"), Unit("0161100004", "1026", "D", "DOI"), Unit("0161100005", "1026", "E", "TREI"),
            Unit("0161100006", "1026", "F", "UNIRII"), Unit("0161100007", "1026", "G", "Str. Unirii"), Unit("0161100008", "1026", "H", "PRINCIPALA"),
        };

        var placed = Choose(units, new()
        {
            ["0161100001"] = At(23.5, 46.1),
            ["0161100002"] = At(23.5, 46.1),
            ["0161100003"] = At(23.5, 46.2),
            ["0161100004"] = At(23.5, 46.2),
            ["0161100005"] = At(23.5, 46.2),
            ["0161100006"] = At(23.5, 46.3),
            ["0161100007"] = At(23.5, 46.3),
            ["0161100008"] = At(23.5, 46.3),
        });

        Assert.Equal(["0161100006", "0161100007", "0161100008"], placed.Positions.Keys.Order());
        Assert.All(placed.OffMap.Values, why => Assert.Equal(SchoolOffMap.Shared, why));
    }

    [Fact]
    public void Units_at_one_position_are_one_point_named_after_the_legal_entity()
    {
        var units = new[]
        {
            Unit("0161100002", "1026", "GRĂDINIȚA A", status: "AR", ownership: "Privată"),
            Unit("0161100001", "1026", "ȘCOALA B"),
            Unit("0161100003", "1026", "GRĂDINIȚA C"),
        };
        var positions = units.Take(2).ToDictionary(u => u.UnitId, _ => At(23.5, 46.1));
        var levels = new Dictionary<string, IReadOnlyList<int>> { ["0161100002"] = [0], ["0161100001"] = [0, 1, 2] };

        var feature = Assert.Single(SchoolSitesOverlayBuilder.Features(SchoolSitesOverlayBuilder.Layers[0], units, positions, levels, TestGeography.Create(), Factory));

        Assert.Equal(("0161100001", "ȘCOALA B"), (feature.Id, feature.Name));
        Assert.Equal("lower-secondary", feature.Properties["highest"]);
        Assert.Equal("P–IV, V–VIII", feature.Properties["classes"]);
        Assert.Equal(2, feature.Properties["units"]);
        Assert.Equal("GRĂDINIȚA A", feature.Properties["others"]);
        Assert.Equal(1, feature.Properties["private"]);
        Assert.Equal("RO_1017", feature.Properties["uat"]);
        Assert.Equal("2025", feature.Properties["positionYear"]);
    }

    [Theory]
    [InlineData("GRĂDINIȚA NR. 1", 0)]
    [InlineData("ȘCOALA GIMNAZIALĂ NR. 1", 1)]
    [InlineData("COLEGIUL NAȚIONAL", 2)]
    public void A_unit_without_a_stated_level_is_in_one_layer_by_its_name(string name, int layer)
    {
        var shown = SchoolSitesOverlayBuilder.Layers.Select(l => SchoolSitesOverlayBuilder.InLayer(l, Unit("1", "1026", name), [])).ToList();

        Assert.Equal(layer, shown.IndexOf(true));
        Assert.Single(shown, s => s);
    }

    [Fact]
    public void A_unit_is_in_the_layer_of_every_level_it_offers()
    {
        Assert.All(SchoolSitesOverlayBuilder.Layers, l => Assert.True(SchoolSitesOverlayBuilder.InLayer(l, Unit("1", "1026", "LICEUL"), [0, 1, 2, 3])));
    }

    [Fact]
    public void A_point_has_the_same_colour_and_units_in_every_layer_that_shows_it()
    {
        var units = new[] { Unit("0161100001", "1026", "LICEUL A"), Unit("0161100002", "1026", "GRĂDINIȚA B", status: "AR") };
        var positions = units.ToDictionary(u => u.UnitId, _ => At(23.5, 46.1));
        var levels = new Dictionary<string, IReadOnlyList<int>> { ["0161100001"] = [3, 4], ["0161100002"] = [0] };

        var perLayer = SchoolSitesOverlayBuilder.Layers
            .Select(l => SchoolSitesOverlayBuilder.Features(l, units, positions, levels, TestGeography.Create(), Factory)).ToList();

        Assert.Equal(("GRĂDINIȚA B", "LICEUL A"), (Assert.Single(perLayer[0]).Name, perLayer[0][0].Properties["others"]));
        Assert.Empty(perLayer[1]);
        Assert.Equal("LICEUL A", Assert.Single(perLayer[2]).Name);
        Assert.All(perLayer.SelectMany(f => f), f => Assert.Equal(("high-school", (object)2), (f.Properties["highest"], f.Properties["units"]!)));
    }

    [Fact]
    public void A_school_without_a_stated_level_beside_a_kindergarten_is_not_called_a_kindergarten()
    {
        var units = new[] { Unit("0161100001", "1026", "ȘCOALA A"), Unit("0161100002", "1026", "GRĂDINIȚA B") };
        var levels = new Dictionary<string, IReadOnlyList<int>> { ["0161100002"] = [0] };

        var point = Assert.Single(SchoolSitesOverlayBuilder.Features(
            SchoolSitesOverlayBuilder.Layers[1], units, units.ToDictionary(u => u.UnitId, _ => At(23.5, 46.1)), levels, TestGeography.Create(), Factory));

        Assert.Equal(("ȘCOALA A", SchoolSitesOverlayBuilder.NotStated), (point.Name, point.Properties["highest"]));
    }

    [Theory]
    [InlineData("kindergarten", 0)]
    [InlineData("primary", 0, 1)]
    [InlineData("lower-secondary", 0, 1, 2)]
    [InlineData("high-school", 2, 3, 4)]
    [InlineData("post-secondary", 4)]
    [InlineData("not-stated")]
    public void The_highest_level_is_a_declared_category(string expected, params int[] levels)
    {
        Assert.Equal(expected, SchoolSitesOverlayBuilder.HighestOf(levels.ToHashSet()));
        Assert.Contains(expected, SchoolSitesOverlayBuilder.Highest.Select(c => c.Value));
    }
}
