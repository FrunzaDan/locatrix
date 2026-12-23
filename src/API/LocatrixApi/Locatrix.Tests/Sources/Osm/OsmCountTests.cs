using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Sources.Osm;

/// <summary>The <c>osm-count</c> spec kind, its tag filters, nested elements and the distance to the nearest facility (ADR-0036).</summary>
public class OsmCountTests
{
    private const string Path = "Countries/RO/Specs/health/ro-test-osm.json";

    private const string Spec = """
        {
          "kind": "osm-count",
          "id": "ro-test-osm",
          "title": { "en": "Test count", "ro": "Numărătoare de test" },
          "description": { "en": "A test count.", "ro": "O numărătoare de test." },
          "category": "health",
          "tags": ["health"],
          "mergeNested": true,
          "indicators": [
            {
              "id": "clinics",
              "name": { "en": "Test clinics", "ro": "Clinici de test" },
              "description": { "en": "Elements tagged amenity=clinic, not amenity=hospital.", "ro": "Elemente etichetate amenity=clinic, nu amenity=hospital." },
              "unit": { "en": "clinics", "ro": "clinici" },
              "counted": { "one": "clinic", "other": "clinics" },
              "match": [{ "amenity": ["clinic"] }, { "healthcare": ["clinic"] }],
              "except": [{ "amenity": ["hospital"] }]
            }
          ],
          "notes": [{ "en": "Also healthcare=clinic.", "ro": "Și healthcare=clinic." }]
        }
        """;

    private static Dictionary<string, string> Tags(params string[] pairs) =>
        pairs.Select(p => p.Split('=')).ToDictionary(p => p[0], p => p[1], StringComparer.Ordinal);

    [Fact]
    public void A_spec_file_becomes_a_count_with_its_filter_and_derived_levels()
    {
        var spec = DatasetSpecLoader.Load([(Path, Spec)], ["ro"]).Spec<OsmCountSpec>("ro-test-osm");

        var clinics = spec.Indicator("clinics");
        Assert.True(spec.MergeNested);
        Assert.Equal(("sum", 0, OsmCountBuilder.DerivedLevels), (clinics.Definition.Aggregation, clinics.Definition.Decimals, clinics.Definition.DerivedLevels));
        Assert.Equal(("clinic", "clinics"), (clinics.One, clinics.Other));
        Assert.True(clinics.Filter.Matches(Tags("amenity=clinic")));
        Assert.True(clinics.Filter.Matches(Tags("healthcare=clinic", "name=X")));
        Assert.False(clinics.Filter.Matches(Tags("amenity=hospital", "healthcare=clinic")));
        Assert.False(clinics.Filter.Matches(Tags("amenity=doctors")));
        Assert.False(clinics.Filter.Matches(new Dictionary<string, string>()));
    }

    [Theory]
    [InlineData("\"amenity\": [\"clinic\"] }, { \"healthcare\": [\"clinic\"]", "\"amenity\": [\"clinic\"] }, { \"healthcare\": [\"centre\"]", "the tag healthcare=centre must be named")]
    [InlineData("\"match\": [{ \"amenity\": [\"clinic\"] }", "\"match\": [{ \"Amenity\": [\"clinic\"] }", "'Amenity' is not an OSM tag key")]
    [InlineData("\"except\": [{ \"amenity\": [\"hospital\"] }]", "\"except\": []", "'except' needs at least one condition")]
    [InlineData("\"counted\": { \"one\": \"clinic\"", "\"counted\": { \"one\": \" \"", "'counted' needs the English words")]
    [InlineData("\"mergeNested\": true,", "\"mergeNested\": true, \"extra\": 1,", "extra")]
    public void A_bad_count_spec_stops_the_build_naming_the_problem(string from, string to, string message)
    {
        Assert.Contains(from, Spec, StringComparison.Ordinal);
        var problem = Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([(Path, Spec.Replace(from, to, StringComparison.Ordinal))], ["ro"])).Message;
        Assert.StartsWith($"Dataset spec {Path}:", problem, StringComparison.Ordinal);
        Assert.Contains(message, problem, StringComparison.Ordinal);
    }

    [Fact]
    public void The_pharmacy_count_is_a_spec_file_with_the_tags_it_always_had()
    {
        var pharmacies = DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-pharmacies");
        Assert.False(pharmacies.MergeNested);
        var indicator = Assert.Single(pharmacies.Indicators);
        Assert.Equal(("pharmacies", "pharmacies"), (indicator.Definition.Id, indicator.Definition.Unit));
        Assert.Equal(["amenity=pharmacy"], indicator.Filter.Pairs);
        Assert.Equal(OsmPharmacies.Matches(Tags("amenity=pharmacy")), indicator.Filter.Matches(Tags("amenity=pharmacy")));

        // Every count reads only elements the shared extract keeps.
        var filters = DatasetSpecs.Embedded.Of<OsmCountSpec>().SelectMany(s => s.Indicators).ToList();
        Assert.Equal(9, filters.Count);
        var hospitals = DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-health-facilities").Indicator("hospitals").Filter;
        var doctors = DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-health-facilities").Indicator("doctors").Filter;
        var charging = DatasetSpecs.Embedded.Spec<OsmCountSpec>("ro-osm-fuel-charging").Indicator("ev_charging_stations").Filter;
        Assert.True(hospitals.Matches(Tags("healthcare=hospital")));
        Assert.False(doctors.Matches(Tags("amenity=doctors", "healthcare=clinic")));
        Assert.True(charging.Matches(Tags("amenity=charging_station", "access=yes")));
        Assert.False(charging.Matches(Tags("amenity=charging_station", "access=private")));
        Assert.False(charging.Matches(Tags("amenity=charging_station", "motorcar=no", "bicycle=yes")));
    }

    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static LocatedPoi Poi(OsmElementType type, long id, double x, double y, double? size = null)
    {
        Geometry? area = size is { } s
            ? Factory.CreatePolygon([new(x - s, y - s), new(x + s, y - s), new(x + s, y + s), new(x - s, y + s), new(x - s, y - s)])
            : null;
        return new LocatedPoi(new OsmPoi(type, id, Factory.CreatePoint(new Coordinate(x, y)), area is null ? OsmShape.Point : OsmShape.Area,
            new Dictionary<string, string>(), area), null);
    }

    [Fact]
    public void Nested_elements_are_counted_once_as_the_largest_area()
    {
        var grounds = Poi(OsmElementType.Way, 1, 26.10, 44.45, 0.002);
        var building = Poi(OsmElementType.Way, 2, 26.1005, 44.4505, 0.0003);
        var node = Poi(OsmElementType.Node, 3, 26.1005, 44.4505);
        var elsewhere = Poi(OsmElementType.Node, 4, 26.20, 44.45);
        var twinA = Poi(OsmElementType.Way, 6, 26.30, 44.45, 0.001);
        var twinB = Poi(OsmElementType.Way, 5, 26.30, 44.45, 0.001);

        var (kept, merged) = OsmLayers.MergeNested([building, node, grounds, elsewhere, twinA, twinB]);

        // The building and the node lie in the grounds; of two identical areas the lower key ("way/5") stays.
        Assert.Equal(["way/1", "node/4", "way/5"], kept.Select(k => k.Poi.Key));
        Assert.Equal(3, merged);
        Assert.Equal(2, OsmLayers.MergeNested([node, elsewhere]).Kept.Count);
    }

    [Fact]
    public void The_distance_is_the_straight_line_from_the_cell_centre_to_the_nearest_facility()
    {
        // Two hospitals; a cell whose centre is 3 km east of the first and 4 km north of it is 5 km away (3-4-5).
        var (e, n) = Laea(26.10, 44.45);
        var tree = OsmHealthDistanceBuilder.Index([Factory.CreatePoint(new Coordinate(26.10, 44.45)), Factory.CreatePoint(new Coordinate(27.5, 45.5))]);
        var cell = new GridCell((long)Math.Round(e) + 3000 - 500, (long)Math.Round(n) + 4000 - 500, 120);
        var expected = Math.Sqrt(Math.Pow(cell.Easting + 500 - e, 2) + Math.Pow(cell.Northing + 500 - n, 2)) / 1000;
        Assert.Equal(expected, OsmHealthDistanceBuilder.NearestKm(tree, cell), 9);
        Assert.Equal(5, OsmHealthDistanceBuilder.NearestKm(tree, cell), 0);
    }

    private static (double E, double N) Laea(double lon, double lat) => Locatrix.BusinessLogic.Core.Geography.Laea3035.Forward(lon, lat);

    [Fact]
    public void Uat_county_and_country_values_are_weighted_by_residents()
    {
        var geography = TestGeography.Create();
        var facilities = OsmHealthDistanceBuilder.Facilities.Count;
        OsmHealthDistanceBuilder.Sums S(params (double Residents, double Hospital, double Least)[] cells)
        {
            var s = new OsmHealthDistanceBuilder.Sums(facilities);
            foreach (var c in cells)
            {
                s.Add(c.Residents, [c.Hospital], [c.Least]);
            }

            return s;
        }

        var sums = new Dictionary<string, OsmHealthDistanceBuilder.Sums>(StringComparer.Ordinal)
        {
            ["RO_1017"] = S((100, 2, 2), (300, 12, 12)),
            ["RO_1213"] = S((200, 25, 25)),
            ["RO_179132"] = S(),
        };
        var issues = new IssueLog();
        var values = OsmHealthDistanceBuilder.Observations(sums, geography, "2026", issues)
            .ToDictionary(o => (o.IndicatorId, o.GeoId), o => o.Value);

        Assert.Equal((100 * 2 + 300 * 12) / 400.0, values[("hospital_distance_km", "RO_1017")], 3);
        Assert.Equal(75, values[("hospital_beyond_10km_share", "RO_1017")]);
        Assert.Equal(0, values[("hospital_beyond_20km_share", "RO_1017")]);
        // Alba: the residents of both UATs together, not the mean of the two UAT means.
        Assert.Equal((200 + 3600 + 5000) / 600.0, values[("hospital_distance_km", "RO121")], 3);
        Assert.Equal((300 + 200) * 100 / 600.0, values[("hospital_beyond_10km_share", "RO121")], 3);
        // Bucharest has no residents here; Caraș-Severin has no UAT in the fixture: no county value there, so no country.
        Assert.False(values.ContainsKey(("hospital_distance_km", "RO_179132")));
        Assert.False(values.ContainsKey(("hospital_distance_km", "RO")));
        Assert.Contains(issues.Issues, i => i.Message.Contains("RO_179132", StringComparison.Ordinal));
        Assert.Equal(4, OsmHealthDistanceBuilder.Indicators.Count);
        // Lower is better: the owner's decision of 2026-12-04 (ADR-0036, ADR-0015 amendment).
        Assert.All(OsmHealthDistanceBuilder.Indicators, i => Assert.Equal(IndicatorDirection.LowerIsBetter, i.Direction));
        Assert.Contains(OsmHealthDistanceBuilder.Indicators, i => i.Id == "hospital_beyond_20km_share" && i.Unit == "% of residents");
        Assert.Equal(GeoLevels.Nuts3, OsmCountBuilder.DerivedLevels[0]);

        // One place's mean could be 2.5 km too long because of a hospital the map lacks: no value there, and reported.
        sums["RO_1213"] = S((150, 25, 25), (50, 25, 15));
        var checkedIssues = new IssueLog();
        var kept = OsmHealthDistanceBuilder.Observations(sums, geography, "2026", checkedIssues).Select(o => o.GeoId).ToHashSet();
        Assert.DoesNotContain("RO_1213", kept);
        Assert.Contains("RO_1017", kept);
        Assert.Contains("RO121", kept); // 0.8 km over the county's 600 residents
        Assert.Contains("RO_1213", Assert.Single(checkedIssues.Issues, i => i.Code == "osm.distance_withheld").Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_least_distance_is_to_the_nearest_edge_of_a_place_with_an_unmapped_hospital()
    {
        // A place 3 to 5 km east of the cell's centre (its hospital may be anywhere inside it).
        var cell = new GridCell(5_000_000, 2_500_000, 10);
        var place = Factory.ToGeometry(new Envelope(5_003_500, 5_005_500, 2_500_000, 2_501_000));

        Assert.Equal(3, OsmHealthDistanceBuilder.LeastKm([place], cell, 8), 9);
        Assert.Equal(2.9, OsmHealthDistanceBuilder.LeastKm([place], cell, 2.9), 9);
        Assert.Equal(50, OsmHealthDistanceBuilder.LeastKm([], cell, 50), 9);
    }
}
