using Locatrix.BusinessLogic.Sources.Osm;
using NetTopologySuite.Geometries;
using static Locatrix.Tests.Sources.Osm.OsmPbfSample;

namespace Locatrix.Tests.Sources.Osm;

public class OsmPbfReaderTests
{
    private sealed class Collect : OsmHandler
    {
        public List<(long Id, double Lat, double Lon, IReadOnlyDictionary<string, string> Tags)> Nodes { get; } = [];

        public List<(long Id, long[] Refs, IReadOnlyDictionary<string, string> Tags)> Ways { get; } = [];

        public List<(long Id, OsmMember[] Members, IReadOnlyDictionary<string, string> Tags)> Relations { get; } = [];

        public override void Node(long id, double latitude, double longitude, OsmTags tags) => Nodes.Add((id, latitude, longitude, tags.ToDictionary()));

        public override void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags) => Ways.Add((id, [.. nodeIds], tags.ToDictionary()));

        public override void Relation(long id, IReadOnlyList<OsmMember> members, OsmTags tags) => Relations.Add((id, [.. members], tags.ToDictionary()));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void Reads_the_header_dense_and_plain_nodes_and_ways_of_raw_and_zlib_blobs(bool zlib)
    {
        var handler = new Collect();
        var summary = OsmPbfReader.Read(new MemoryStream(Real(zlib)), handler);

        Assert.Equal(Timestamp, summary.Header.ReplicationTimestamp);
        Assert.Equal(4985, summary.Header.ReplicationSequence);
        Assert.Equal("osmium/1.16.0", summary.Header.WritingProgram);
        Assert.Equal([20.24181, 43.612466, 30.27896, 48.269483], summary.Header.Bbox!);
        Assert.Equal((6, 1, 0, 1), ((int)summary.Nodes, (int)summary.Ways, (int)summary.Relations, summary.Blocks));

        var tram = handler.Nodes.Single(n => n.Id == TramStop.Id);
        Assert.Equal(44.4516929, tram.Lat, 9);
        Assert.Equal(26.1197408, tram.Lon, 9);
        Assert.Equal("Șoseaua Ștefan cel Mare", tram.Tags["name"]);

        var helpNet = handler.Nodes.Single(n => n.Id == HelpNet.Id);
        Assert.Equal((44.4227211, 26.034874), (Math.Round(helpNet.Lat, 7), Math.Round(helpNet.Lon, 7)));
        Assert.Equal("24/7", helpNet.Tags["opening_hours"]);
        Assert.Empty(handler.Nodes.Single(n => n.Id == 353487800).Tags);

        var dona = Assert.Single(handler.Ways);
        Assert.Equal(Dona.Refs, dona.Refs);
        Assert.Equal("Farmacia Dona", dona.Tags["name"]);
    }

    [Fact]
    public void Reads_relations_with_member_types_and_roles()
    {
        var relation = new Relation(17, [new Member(1, 31602290, "outer"), new Member(0, 583423, "stop")], ("type", "multipolygon"));
        var handler = new Collect();
        OsmPbfReader.Read(new MemoryStream(File(true, [], [], [], [relation])), handler);

        var read = Assert.Single(handler.Relations);
        Assert.Equal(17, read.Id);
        Assert.Equal([new OsmMember(OsmElementType.Way, 31602290, "outer"), new OsmMember(OsmElementType.Node, 583423, "stop")], read.Members);
    }

    [Fact]
    public void Skips_the_kinds_a_handler_does_not_want()
    {
        var handler = new NodesOnly();
        OsmPbfReader.Read(new MemoryStream(Real()), handler);
        Assert.Equal(6, handler.Nodes);
        Assert.Equal(0, handler.Ways);
    }

    private sealed class NodesOnly : OsmHandler
    {
        public int Nodes { get; private set; }

        public int Ways { get; private set; }

        public override bool WantsWays => false;

        public override void Node(long id, double latitude, double longitude, OsmTags tags) => Nodes++;

        public override void Way(long id, IReadOnlyList<long> nodeIds, OsmTags tags) => Ways++;
    }

    [Fact]
    public void Rejects_files_needing_features_or_compressions_it_does_not_implement()
    {
        var history = Assert.Throws<InvalidDataException>(() =>
            OsmPbfReader.ReadHeader(new MemoryStream(File(true, [], [], [], [], ["OsmSchema-V0.6", "HistoricalInformation"]))));
        Assert.Contains("HistoricalInformation", history.Message, StringComparison.Ordinal);

        var lzma = Assert.Throws<InvalidDataException>(() => OsmPbfReader.Read(new MemoryStream(WithBlob(4)), new Collect()));
        Assert.Contains("lzma", lzma.Message, StringComparison.Ordinal);

        var truncated = Real()[..^5];
        Assert.ThrowsAny<Exception>(() => OsmPbfReader.Read(new MemoryStream(truncated), new Collect()));
    }

    [Fact]
    public void Reduces_nodes_buildings_and_multipolygons_to_points_and_reports_what_it_cannot_place()
    {
        Way broken = new(99, [353491040, 1], ("amenity", "pharmacy"));
        Relation area = new(7, [new Member(1, Dona.Id, "outer")], ("type", "multipolygon"), ("amenity", "pharmacy"));
        Relation stopArea = new(8, [new Member(0, TramStop.Id, "stop")], ("type", "public_transport"), ("amenity", "pharmacy"));
        var bytes = File(true, [TramStop], [HelpNet, .. DonaCorners], [Dona, broken], [area, stopArea]);

        var result = OsmPoiExtract.Extract(() => new MemoryStream(bytes), t => t.Is("amenity", "pharmacy"));

        Assert.Equal(["node/286688343", "way/31602290", "relation/7"], result.Pois.Select(p => p.Key));
        var building = result.Pois.Single(p => p.Type == OsmElementType.Way);
        Assert.Equal(OsmShape.Area, building.Shape);
        var corners = new GeometryFactory().CreateMultiPointFromCoords(DonaCorners.Select(c => new Coordinate(c.Lon, c.Lat)).ToArray());
        Assert.True(corners.Envelope.Covers(building.Location));
        Assert.Equal("https://www.openstreetmap.org/way/31602290", building.Url);
        Assert.Equal(building.Location.Coordinate, result.Pois.Single(p => p.Type == OsmElementType.Relation).Location.Coordinate);

        Assert.Equal([(OsmElementType.Way, 99L), (OsmElementType.Relation, 8L)], result.Unplaced.Select(u => (u.Type, u.Id)).Order());
        Assert.Contains("missing", result.Unplaced.Single(u => u.Id == 99).Reason, StringComparison.Ordinal);
        Assert.Contains("public_transport", result.Unplaced.Single(u => u.Id == 8).Reason, StringComparison.Ordinal);
    }

    [Fact]
    public void An_open_way_is_a_line_and_a_closed_one_an_area()
    {
        var positions = new Dictionary<long, Coordinate> { [1] = new(0, 0), [2] = new(1, 0), [3] = new(1, 1) };
        Assert.IsType<LineString>(OsmPoiExtract.WayGeometry([1, 2, 3], positions));
        Assert.IsType<Polygon>(OsmPoiExtract.WayGeometry([1, 2, 3, 1], positions));
        Assert.Null(OsmPoiExtract.WayGeometry([1, 4], positions));
    }
}
