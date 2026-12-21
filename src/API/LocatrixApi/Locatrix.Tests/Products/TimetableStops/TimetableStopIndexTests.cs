using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.TimetableStops;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Products.TimetableStops;

/// <summary>Which places hold a timetable stop, per level (the stop index behind "Show departures").</summary>
public sealed class TimetableStopIndexTests
{
    // As in geo/RO/entities.json: a county's parent is the country; its region is in memberOf.
    private static readonly IReadOnlyList<GeoEntity> Entities =
    [
        new("RO", "RO", GeoLevels.Country, "Romania", null, [new GeoCode(GeoCodeSchemes.Nuts, "RO")]),
        new("RO11", "RO", GeoLevels.Nuts2, "Nord-Vest", "RO", [new GeoCode(GeoCodeSchemes.Nuts, "RO11")]),
        new("RO113", "RO", GeoLevels.Nuts3, "Cluj", "RO", [new GeoCode(GeoCodeSchemes.Nuts, "RO113")], MemberOf: ["RO11"]),
        new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", [new GeoCode(GeoCodeSchemes.Nuts, "RO121")]),
        new("RO_54975", "RO", GeoLevels.Lau, "Municipiul Cluj-Napoca", "RO113", [new GeoCode(GeoCodeSchemes.Nuts, "RO113")]),
        new("RO_57706", "RO", GeoLevels.Lau, "Comuna Aghireșu", "RO113", [new GeoCode(GeoCodeSchemes.Nuts, "RO113")]),
        new("RO_1017", "RO", GeoLevels.Lau, "Municipiul Alba Iulia", "RO121", [new GeoCode(GeoCodeSchemes.Nuts, "RO121")]),
    ];

    [Fact]
    public void A_stop_counts_in_its_place_and_once_in_every_place_above_it_lowest_level_first()
    {
        var issues = new IssueLog();

        var levels = TimetableStopIndex.Levels(
            rail: ["RO_54975", "RO_54975", "RO_57706", null],
            transit: ["RO_54975", "RO_54975", "RO_54975"],
            Entities, issues);

        Assert.Equal([GeoLevels.Lau, GeoLevels.Nuts3, GeoLevels.Nuts2, GeoLevels.Country], levels.Select(l => l.Level));
        Assert.Equal([("RO_54975", 2, 3), ("RO_57706", 1, 0)], levels[0].Places.Select(p => (p.Id, p.Rail, p.Transit)));
        Assert.Equal([("RO113", 3, 3)], levels[1].Places.Select(p => (p.Id, p.Rail, p.Transit)));
        Assert.Equal([("RO11", 3, 3)], levels[2].Places.Select(p => (p.Id, p.Rail, p.Transit)));
        // The country is reached through the county and through the region: each stop counts once.
        Assert.Equal([("RO", 3, 3)], levels[3].Places.Select(p => (p.Id, p.Rail, p.Transit)));
        // A county without a stop (Alba) and its places are not listed.
        Assert.DoesNotContain(levels.SelectMany(l => l.Places), p => p.Id is "RO121" or "RO_1017");
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void A_place_the_geography_does_not_know_is_reported_and_not_counted()
    {
        var issues = new IssueLog();

        var levels = TimetableStopIndex.Levels(["RO_99999", "RO_1017"], [], Entities, issues);

        Assert.Equal(["RO_1017"], levels[0].Places.Select(p => p.Id));
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, TimetableStopIndex.UnplacedCode), (issue.Severity, issue.Code));
        Assert.Contains("RO_99999", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_region_is_the_parent_of_a_county_in_its_member_of_and_a_place_only_by_its_parent_id()
    {
        var parentsOf = TimetableStopIndex.ParentsOf(Entities);
        var byId = Entities.ToDictionary(e => e.Id);

        Assert.Equal(["RO", "RO11"], parentsOf(byId["RO113"]));
        // A UAT carries its county's NUTS code: its parent is the county only.
        Assert.Equal(["RO113"], parentsOf(byId["RO_54975"]));
        Assert.Equal(["RO"], parentsOf(byId["RO11"]));
        Assert.Empty(parentsOf(byId["RO"]));
    }

    [Fact]
    public void No_stop_gives_no_level()
    {
        Assert.Empty(TimetableStopIndex.Levels([], [null], Entities, new IssueLog()));
    }

    [Theory]
    [InlineData(5, "\"patterns\":[{\"route\":0,\"stops\":[0,1]}],\"profiles\":[[60]],\"trips\":[[0,0,0,10]]", 2)]
    [InlineData(4, "\"trips\":[{\"route\":0,\"service\":0,\"stops\":[0,1],\"times\":[10,70]}]", 2)] // kept from the last build
    [InlineData(3, "\"trips\":[]", null)]
    [InlineData(6, "\"trips\":[]", null)]
    public void A_feeds_stops_are_read_in_this_contract_and_the_one_before_and_any_other_is_reported(int version, string trips, int? stops)
    {
        var dir = Path.Combine(Path.GetTempPath(), $"lx-stops-{Guid.NewGuid():N}");
        try
        {
            var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir });
            store.Write("transit/RO/f.json", Encoding.UTF8.GetBytes(
                $"{{\"schemaVersion\":{version},\"stops\":[{{\"name\":\"A\",\"longitude\":27.5,\"latitude\":47.1}},{{\"name\":\"B\",\"longitude\":27.6,\"latitude\":47.2}}],{trips}}}"));
            using var placing = new LowestLevelPlacing([]);
            var step = new TimetableStopsStep(store, [], placing, () => []);
            var issues = new IssueLog();

            Assert.Equal(stops, step.FeedStops("transit/RO/f.json", issues)?.Count);

            if (stops is null)
            {
                Assert.Contains($"schema version {version}", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
            }
            else
            {
                Assert.Empty(issues.Issues);
            }
        }
        finally
        {
            Directory.Delete(dir, recursive: true);
        }
    }
}
