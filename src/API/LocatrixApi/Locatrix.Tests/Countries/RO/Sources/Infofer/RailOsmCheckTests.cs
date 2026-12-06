using Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;
namespace Locatrix.Tests.Countries.RO.Sources.Infofer;

/// <summary>
/// The OSM check of the rail stations whose positions disagree with the railway length (wave 15 K). Positions are the
/// GTFS exporter's (stops.geojson at the pinned commit) and OpenStreetMap's (railway=station/halt nodes of the Geofabrik
/// extract of 2026-12), as the build read them; the railway km are the timetables' (build report of 2026-12-04).
/// </summary>
public sealed class RailOsmCheckTests
{
    private static readonly RailStopPoint Bocicoel = new("43624", "Bocicoel h.", "normal", 24.334837, 47.731869);
    private static readonly RailStopPoint ViseuDeJos = new("43612", "Vişeu de Jos", "normal", 24.374476, 47.661581);
    private static readonly RailStopPoint Voslabeni = new("40531", "Voşlăbeni Hm.", "normal", 25.641762, 46.627138);
    private static readonly RailStopPoint Gheorgheni = new("40579", "Gheorgheni", "normal", 25.573648, 46.718807);

    private static readonly (string Name, double Longitude, double Latitude)[] Osm =
    [
        ("Bocicoel", 24.33504, 47.73159), // node/259406480
        ("Vișeu de Jos", 24.36723, 47.7207), // node/11761562381
        ("Voșlăbeni", 25.61779, 46.64584), // node/3122850007
        ("Gheorgheni", 25.57371, 46.71931), // node/4290854886
        ("Gheorgheni", 26.5, 46.0), // a far station of the same name is not taken
    ];

    [Fact]
    public void Finds_the_misplaced_end_when_osm_agrees_with_the_railway_km()
    {
        var check = Assert.Single(RailStationsOverlayBuilder.CheckWithOsm([(Bocicoel, ViseuDeJos, 2.7, 8.4)], Osm));

        Assert.Equal(0.0, check.From.OsmKm!.Value, 1);
        Assert.Equal(6.6, check.To.OsmKm!.Value, 1);
        Assert.Equal(2.7, check.OsmStraightKm!.Value, 1);
        Assert.True(check.OsmAgreesWithKm);
        Assert.Same(ViseuDeJos, check.Misplaced!.Stop);
        Assert.Contains("so the exporter's position of Vișeu de Jos is the one off", RailStationsOverlayBuilder.Describe(check), StringComparison.Ordinal);
    }

    [Fact]
    public void Matches_names_without_the_words_for_the_kind_of_stop()
    {
        Assert.Equal("AZOMURES", RailStationsOverlayBuilder.OsmBaseName("Halta Azomureș"));
        Assert.Equal("AZOMURES", RailStationsOverlayBuilder.OsmBaseName("Azomureş h."));
        Assert.Equal("VOSLABENI", RailStationsOverlayBuilder.OsmBaseName("Voşlăbeni Hm."));
        Assert.Equal("GARA", RailStationsOverlayBuilder.OsmBaseName("Gara"));

        var check = Assert.Single(RailStationsOverlayBuilder.CheckWithOsm([(Voslabeni, Gheorgheni, 9.0, 11.4)], Osm));
        Assert.Equal(2.8, check.From.OsmKm!.Value, 1);
        Assert.Equal(0.1, check.To.OsmKm!.Value, 1);
        Assert.True(check.OsmAgreesWithKm); // 8.8 km straight between OSM's two stations
    }

    [Fact]
    public void Leaves_a_stretch_undecided_when_an_end_has_no_osm_station_of_its_name()
    {
        var check = Assert.Single(RailStationsOverlayBuilder.CheckWithOsm([(Bocicoel, ViseuDeJos with { Name = "Nowhere h." }, 2.7, 8.4)], Osm));

        Assert.Null(check.To.OsmKm);
        Assert.Null(check.OsmStraightKm);
        Assert.False(check.OsmAgreesWithKm);
        Assert.Null(check.Misplaced);
        Assert.EndsWith("not decided", RailStationsOverlayBuilder.Describe(check), StringComparison.Ordinal);
    }
}
