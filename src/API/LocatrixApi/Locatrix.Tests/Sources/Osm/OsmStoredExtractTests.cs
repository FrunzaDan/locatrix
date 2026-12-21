using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using NetTopologySuite.IO;
using static Locatrix.Tests.Sources.Osm.OsmPbfSample;

namespace Locatrix.Tests.Sources.Osm;

/// <summary>
/// ADR-0071: what an OSM extract yields, kept on disk: a pinned result, a key that holds every filter, and reuse that
/// gives the same elements and reports the ones that could not be placed again.
/// </summary>
public sealed class OsmStoredExtractTests : IDisposable
{
    /// <summary>The result's hash for each version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "47fe67cbed0f90d5aebf968d46a41cdb0da4a380b19b305ed7ad74caf827aa61",
    };

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-osm-cache-").FullName;
    private readonly LoggingRawStore _raw = new();

    public void Dispose()
    {
        _raw.Dispose();
        Directory.Delete(_dir, recursive: true);
    }

    /// <summary>The real sample's elements, a relation over its building, a pharmacy way with a missing node, a school and a museum.</summary>
    private static byte[] Extract() => OsmPbfSample.File(true, [TramStop],
        [HelpNet, .. DonaCorners, new Node(20, 44.44, 26.09, ("amenity", "school"), ("name", "Școala \"1\"")), new Node(21, 44.45, 26.08, ("tourism", "museum"))],
        [Dona, new Way(99, [353487800, 12345], ("amenity", "pharmacy"))],
        [new Relation(7, [new Member(1, Dona.Id, "outer")], ("type", "multipolygon"), ("amenity", "pharmacy"))]);

    [Fact]
    public void The_extraction_of_the_sample_is_the_one_pinned_for_its_version_and_reads_back_exactly()
    {
        var bytes = Extract();
        var result = OsmPoiExtract.Extract(() => new MemoryStream(bytes), t => OsmPharmacies.Matches(t) || OsmTransportStops.Matches(t));
        var hash = Hash(result);

        Assert.True(Pinned.GetValueOrDefault(OsmStoredExtract.AnalysisVersion) == hash,
            $"The extraction of the sample is {hash}, not the one pinned for AnalysisVersion {OsmStoredExtract.AnalysisVersion}: " +
            "bump it and pin the new hash under the new version, in the same change (ADR-0071).");

        var key = OsmStoredExtract.CacheKey("sha", []);
        ReducedCache.GetOrCompute(Cache(), "area", key, () => OsmStoredExtract.Of(result), new IssueLog());
        var stored = ReducedCache.GetOrCompute<OsmStoredExtract>(Cache(), "area", key, () => throw new InvalidOperationException("not reused"), new IssueLog()).ToResult();
        Assert.Equal(hash, Hash(stored));
        Assert.All(result.Pois.Zip(stored.Pois), p => Assert.Equal((p.First.Location.SRID, p.First.Area?.SRID), (p.Second.Location.SRID, p.Second.Area?.SRID)));
    }

    [Fact]
    public void The_key_changes_with_the_extract_and_with_any_part_of_any_filter()
    {
        OsmTagFilter[] filters = [Filter("amenity", "school"), Filter("amenity", "fuel")];
        var key = OsmStoredExtract.CacheKey("sha", filters);
        Assert.Equal(key, OsmStoredExtract.CacheKey("sha", [Filter("amenity", "school"), Filter("amenity", "fuel")]));

        string[] others =
        [
            OsmStoredExtract.CacheKey("sha2", filters),
            OsmStoredExtract.CacheKey("sha", [filters[0]]),
            OsmStoredExtract.CacheKey("sha", [.. filters, Filter("tourism", "museum")]),
            OsmStoredExtract.CacheKey("sha", [Filter("amenity", "school", "college"), filters[1]]),
            OsmStoredExtract.CacheKey("sha", [Filter("building", "school"), filters[1]]),
            OsmStoredExtract.CacheKey("sha", [new OsmTagFilter(filters[0].Match, filters[1].Match), filters[1]]),
        ];
        Assert.Equal(others.Length + 1, others.Append(key).Distinct().Count());
    }

    [Fact]
    public async Task A_stored_extract_gives_the_same_layer_and_reports_unplaced_elements_again()
    {
        AddUats();
        _raw.Bodies["osm.pbf"] = Extract();
        var plain = await Pharmacies(null);
        var first = await Pharmacies(Cache());
        var second = await Pharmacies(Cache());

        Assert.Contains("written to the disk cache", CacheIssue(first.Issues), StringComparison.Ordinal);
        Assert.Contains("read from the disk cache", CacheIssue(second.Issues), StringComparison.Ordinal);
        Assert.All([first, second], built =>
        {
            Assert.Equal(plain.Features, built.Features);
            Assert.Equal(plain.Issues.Select(i => (i.Code, i.Message)), built.Issues.Where(i => i.Code != IssueCodes.CacheReused).Select(i => (i.Code, i.Message)));
            Assert.Contains(built.Issues, i => i.Code == "osm.unplaced" && i.Message.Contains("way/99", StringComparison.Ordinal));
        });

        // A hit's step still records every file the elements and their municipalities come from (ADR-0038).
        Assert.Equal(plain.Urls, second.Urls);
    }

    [Fact]
    public async Task A_new_or_changed_filter_reads_the_same_extract_again()
    {
        AddUats();
        _raw.Bodies["osm.pbf"] = Extract();
        var ct = TestContext.Current.CancellationToken;
        async Task<(IReadOnlyList<string> Keys, string Cache)> Load(params OsmTagFilter[] filters)
        {
            using var source = new OsmPoiSource([Pack()], Cache()) { Filters = filters };
            var issues = new IssueLog();
            var snapshot = await source.LoadAsync(_raw, TestGeography.Create(), issues, ct);
            return ([.. snapshot.Pois.Select(p => p.Poi.Key)], CacheIssue(issues.Issues));
        }

        var schools = await Load(Filter("amenity", "school"));
        var both = await Load(Filter("amenity", "school"), Filter("tourism", "museum"));
        var changed = await Load(Filter("amenity", "school"), Filter("tourism", "hotel"));
        var again = await Load(Filter("amenity", "school"), Filter("tourism", "hotel"));

        Assert.Contains("node/20", schools.Keys);
        Assert.DoesNotContain("node/21", schools.Keys);
        Assert.Contains("node/21", both.Keys);
        Assert.DoesNotContain("node/21", changed.Keys);
        Assert.All([schools, both, changed], l => Assert.Contains("written to the disk cache", l.Cache, StringComparison.Ordinal));
        Assert.Contains("read from the disk cache", again.Cache, StringComparison.Ordinal);
        Assert.Equal(changed.Keys, again.Keys);
    }

    private static OsmTagFilter Filter(string key, params string[] values) => new([new Dictionary<string, IReadOnlyList<string>> { [key] = values }]);

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private RomaniaPack Pack()
    {
        var counties = new CountyBoundaryBuilder(_raw);
        return new RomaniaPack(counties, new RegionBoundaryBuilder(counties), new UatBoundaryBuilder(_raw));
    }

    private async Task<(IReadOnlyList<string> Features, IReadOnlyList<BuildIssue> Issues, IReadOnlyList<string> Urls)> Pharmacies(IComputeCache? cache)
    {
        using var source = new OsmPoiSource([Pack()], cache);
        using var requests = RawRequestLog.Begin();
        var issues = new IssueLog();
        var context = new BusinessLogic.Core.Overlays.OverlayContext(_raw, TestGeography.Create(), issues, null, DateTimeOffset.UnixEpoch, Pack());
        var output = await new OsmPharmacies(source, "RO").BuildAsync(context, TestContext.Current.CancellationToken);
        return ([.. output.Features.Select(f => string.Create(CultureInfo.InvariantCulture, $"{f.Id} {f.Name} {f.Geometry.Coordinate.X:R} {f.Geometry.Coordinate.Y:R} {string.Join(';', f.Properties)}"))],
            issues.Issues, [.. requests.Log.Requests.Select(r => r.Url)]);
    }

    private static string CacheIssue(IReadOnlyList<BuildIssue> issues) => Assert.Single(issues, i => i.Code == IssueCodes.CacheReused).Message;

    /// <summary>Square UAT polygons: Bucharest around the real Bucharest points, the two Alba towns elsewhere.</summary>
    private void AddUats()
    {
        static string Square(string code, double x, double y, double size)
        {
            string P(double a, double b) => string.Create(CultureInfo.InvariantCulture, $"[{a},{b}]");
            var ring = string.Join(",", P(x, y), P(x + size, y), P(x + size, y + size), P(x, y + size), P(x, y));
            return "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[" + ring + "]]},\"properties\":{\"nationalCode\":\"" + code + "\"}}";
        }

        _raw.Bodies["returnCountOnly=true"] = """{"count":3}"""u8.ToArray();
        _raw.Bodies["f=geojson"] = Encoding.UTF8.GetBytes(
            $$"""{"type":"FeatureCollection","features":[{{Square("179132", 25.9, 44.3, 0.4)}},{{Square("1017", 23.5, 46.0, 0.1)}},{{Square("1213", 23.6, 46.2, 0.1)}}]}""");
    }

    /// <summary>SHA-256 of everything in the result, in its order.</summary>
    private static string Hash(OsmPoiResult result)
    {
        var text = new StringBuilder();
        static string D(double v) => v.ToString("R", CultureInfo.InvariantCulture);
        static string Tags(IReadOnlyDictionary<string, string> tags) => string.Join('|', tags.Select(t => $"{t.Key}={t.Value}"));
        var wkb = new WKBWriter();
        text.Append(CultureInfo.InvariantCulture, $"{result.Header.ReplicationTimestamp:O} {result.Header.ReplicationSequence} {result.Header.Source} {result.Header.WritingProgram} {result.NodesRead} {result.WaysRead} {result.RelationsRead}\n");
        foreach (var p in result.Pois)
        {
            text.Append(CultureInfo.InvariantCulture, $"{p.Key} {D(p.Location.X)} {D(p.Location.Y)} {p.Shape} {Tags(p.Tags)} {(p.Area is null ? "-" : Convert.ToHexStringLower(wkb.Write(p.Area)))}\n");
        }

        foreach (var u in result.Unplaced)
        {
            text.Append(CultureInfo.InvariantCulture, $"{u.Type} {u.Id} {u.Reason} {Tags(u.Tags)}\n");
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
