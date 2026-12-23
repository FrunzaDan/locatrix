using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Sources.OsmRail;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Osm;
using static Locatrix.Tests.Sources.Osm.OsmPbfSample;

namespace Locatrix.Tests.Sources.OsmRail;

/// <summary>The railways read from an extract and kept on disk (ADR-0110, ADR-0071).</summary>
public sealed class OsmRailNetworkTests : IDisposable
{
    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-osm-rail-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    private static OsmRailNetwork Extract() => OsmRailNetwork.Extract(() => new MemoryStream(OsmPbfSample.File(true, [],
        [new Node(1, 45, 25), new Node(2, 45.01, 25), new Node(3, 45.02, 25), new Node(4, 45.02, 25.01), new Node(5, 44, 24, ("amenity", "fuel")),
         new Node(6, 45.01, 25.001, ("railway", "halt"), ("name", "Podu")), new Node(7, 45.02, 25.001, ("railway", "halt")), new Node(8, 45, 25.001, ("railway", "signal"), ("name", "X1"))],
        [
            new Way(20, [2, 3, 99], ("railway", "rail"), ("service", "siding")),
            new Way(10, [1, 2], ("railway", "rail"), ("usage", "main")),
            new Way(30, [3, 4], ("railway", "disused")),
            new Way(40, [4, 5], ("highway", "primary")),
        ], [])));

    [Fact]
    public void Tracks_in_use_are_read_with_their_nodes_and_the_missing_ones_counted()
    {
        var network = Extract();

        Assert.Equal([(10, null), (20, "siding")], network.Ways.Select(w => (w.Id, w.Service)));
        Assert.Equal([1, 2, 3], network.NodeIds);
        Assert.Equal((25, 45.02), (network.Longitudes[2], network.Latitudes[2]));
        Assert.Equal(1, network.MissingNodes);
        Assert.Equal([new OsmRailStation("Podu", 25.001, 45.01)], network.Stations);
        // The way that leaves the extract ends where the extract does: two pieces of track, each in both directions.
        Assert.Equal(4, OsmRailSource.MainGraph(network).EdgeCount);
    }

    [Fact]
    public void The_network_kept_on_disk_reads_back_as_it_was()
    {
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        var key = OsmRailNetwork.CacheKey("sha");
        var issues = new IssueLog();
        var first = ReducedCache.GetOrCompute(cache, OsmRailNetwork.CacheArea("RO"), key, Extract, issues);
        var stored = ReducedCache.GetOrCompute<OsmRailNetwork>(
            cache, OsmRailNetwork.CacheArea("RO"), key, () => throw new InvalidOperationException("not reused"), issues);

        Assert.Equal(first.NodeIds, stored.NodeIds);
        Assert.Equal(first.Longitudes, stored.Longitudes);
        Assert.Equal(first.Stations, stored.Stations);
        Assert.Equal(first.Ways.Select(w => (w.Id, w.Service, string.Join(' ', w.Nodes))), stored.Ways.Select(w => (w.Id, w.Service, string.Join(' ', w.Nodes))));
        Assert.Equal(OsmPbfSample.Timestamp, stored.Header.ReplicationTimestamp);
        Assert.NotEqual(key, OsmRailNetwork.CacheKey("sha2"));
    }

    [Theory]
    [InlineData("rail", null, 1.0)]
    [InlineData("rail", "crossover", 1.0)]
    [InlineData("rail", "siding", OsmRailSource.SidingCost)]
    [InlineData("rail", "yard", OsmRailSource.YardCost)]
    [InlineData("rail", "disused", null)]
    [InlineData("narrow_gauge", null, null)]
    public void Tracks_trains_avoid_cost_more_and_unusable_ones_are_left_out(string railway, string? service, double? cost) =>
        Assert.Equal(cost, OsmRailSource.CostOf(new OsmRailWay(1, railway, service, [1, 2])));
}
