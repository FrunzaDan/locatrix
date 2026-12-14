using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Geography;

/// <summary>ADR-0035: the development regions (NUTS 2) from the counties' NUTS codes, and their polygons dissolved from the counties'.</summary>
public class DevelopmentRegionTests
{
    // The 42 NUTS 3 codes of SIRUTA 2026-S1 (= NUTS 2024, GISCO NUTS_AT_2024.csv, checked 2026-12-04).
    private static readonly string[] CountyCodes =
    [
        "RO111", "RO112", "RO113", "RO114", "RO115", "RO116", "RO121", "RO122", "RO123", "RO124", "RO125", "RO126",
        "RO211", "RO212", "RO213", "RO214", "RO215", "RO216", "RO221", "RO222", "RO223", "RO224", "RO225", "RO226",
        "RO311", "RO312", "RO313", "RO314", "RO315", "RO316", "RO317", "RO321", "RO322",
        "RO411", "RO412", "RO413", "RO414", "RO415", "RO421", "RO422", "RO423", "RO424",
    ];

    private static GeoEntity County(string code) => new(code, "RO", GeoLevels.Nuts3, code, "RO", RomanianCodes.Of(nuts: code));

    [Fact]
    public void The_42_counties_fall_in_the_8_regions_of_nuts_2024()
    {
        var issues = new IssueLog();

        var regions = DevelopmentRegions.Entities([.. CountyCodes.Select(County)], issues);

        Assert.Equal(["RO11", "RO12", "RO21", "RO22", "RO31", "RO32", "RO41", "RO42"], regions.Select(r => r.Id));
        Assert.All(regions, r => Assert.Equal((GeoLevels.Nuts2, "RO", r.Id), (r.Level, r.ParentId, r.Codes.Code(GeoCodeSchemes.Nuts))));
        Assert.Equal("București-Ilfov", regions.Single(r => r.Id == "RO32").Name);
        var info = Assert.Single(issues.Issues);
        Assert.Contains("RO11 6, RO12 6, RO21 6, RO22 6, RO31 7, RO32 2, RO41 5, RO42 4", info.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_county_lists_its_region_in_member_of_and_keeps_the_country_as_parent()
    {
        var counties = CountyCodes.Select(County).ToList();
        var regions = DevelopmentRegions.Entities(counties, new IssueLog());

        var linked = DevelopmentRegions.WithRegions(counties, regions);

        Assert.Equal(counties.Count, linked.Count);
        Assert.All(linked, c =>
        {
            Assert.Equal("RO", c.ParentId);
            Assert.Equal([c.Id[..4]], c.MemberOf);
        });
        Assert.Null(DevelopmentRegions.WithRegions(counties, [])[0].MemberOf);
    }

    [Fact]
    public void A_county_outside_the_regions_or_a_region_without_counties_stops_the_level()
    {
        var issues = new IssueLog();

        var regions = DevelopmentRegions.Entities([.. CountyCodes.Where(c => !c.StartsWith("RO42", StringComparison.Ordinal)).Select(County), County("RO511")], issues);

        Assert.Empty(regions);
        var error = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Error, IssueCodes.SourceSchemaChanged), (error.Severity, error.Code));
        Assert.Contains("RO511", error.Message, StringComparison.Ordinal);
        Assert.Contains("regions without counties: RO42", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_regions_polygon_is_the_union_of_its_counties_polygons()
    {
        var factory = new GeometryFactory();
        Polygon Square(double x, double y) => factory.CreatePolygon([new(x, y), new(x + 1, y), new(x + 1, y + 1), new(x, y + 1), new(x, y)]);
        var coverage = new CountyCoverage([County("RO121"), County("RO122"), County("RO321")], [Square(0, 0), Square(1, 0), Square(0, 1)], "test://hdx");
        GeoEntity[] regions = [new("RO12", "RO", GeoLevels.Nuts2, "Centru", "RO", RomanianCodes.Of(nuts: "RO12")),
            new("RO32", "RO", GeoLevels.Nuts2, "București-Ilfov", "RO", RomanianCodes.Of(nuts: "RO32")),
            new("RO42", "RO", GeoLevels.Nuts2, "Vest", "RO", RomanianCodes.Of(nuts: "RO42"))];
        var issues = new IssueLog();

        var dissolved = RegionBoundaryBuilder.Dissolve(regions, coverage, issues);

        Assert.Equal(["RO12", "RO32"], dissolved.Select(d => d.Region.Id));
        var centru = Assert.IsType<Polygon>(dissolved[0].Geometry);
        Assert.Equal((2d, 0), (centru.Area, centru.NumInteriorRings)); // one polygon: the shared edge is gone
        Assert.Equal(1d, dissolved[1].Geometry.Area);
        var error = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Error, IssueCodes.GeoUnmatched), (error.Severity, error.Code));
        Assert.Contains("RO42", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_county_whose_ring_touches_itself_is_joined_with_the_overlay_union_and_reported()
    {
        var factory = new GeometryFactory();
        // A 2 x 2 square whose shell touches itself at (1, 2), cutting out a triangle: an "inverted hole", as in some HDX rings.
        var inverted = factory.CreatePolygon([new(0, 0), new(2, 0), new(2, 2), new(1, 2), new(1.5, 1), new(0.5, 1), new(1, 2), new(0, 2), new(0, 0)]);
        Assert.False(inverted.IsValid);
        var coverage = new CountyCoverage([County("RO121")], [inverted], "test://hdx");
        var issues = new IssueLog();

        var dissolved = RegionBoundaryBuilder.Dissolve([new("RO12", "RO", GeoLevels.Nuts2, "Centru", "RO", RomanianCodes.Of(nuts: "RO12"))], coverage, issues);

        var centru = Assert.Single(dissolved).Geometry;
        Assert.True(centru.IsValid);
        Assert.Equal(3.5d, centru.Area, 9); // the triangle stays out: no edge moved
        var info = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Info, "geo.boundaries"), (info.Severity, info.Code));
        Assert.Contains("1 of its 1 source county polygons are not valid (RO121", info.Message, StringComparison.Ordinal);
    }
}
