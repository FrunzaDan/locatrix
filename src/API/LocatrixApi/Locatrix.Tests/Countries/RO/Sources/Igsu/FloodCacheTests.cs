using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using Locatrix.Tests.Core.Formats.FileGdb;
using Microsoft.Extensions.Logging.Abstractions;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Igsu;

/// <summary>ADR-0038: the flood analysis's disk cache: its key, its file format, reuse, and <c>--refresh</c>.</summary>
public sealed class FloodCacheTests : IDisposable
{
    private const string ZipUrl = "https://data.gov.ro/dataset/zone-de-risc-natural/nz.gdb.zip";
    private const string UatUrl = "https://services-eu1.arcgis.com/example/query?page=0";
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);
    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-flood-cache-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void The_key_changes_with_the_zip_the_code_the_spec_and_the_geography()
    {
        var spec = FloodZoneAnalysis.DefaultSpec;
        var key = FloodZoneAnalysis.CacheKey("code", spec, "zip", "geo");

        Assert.Equal(64, key.Length);
        Assert.Equal(key, FloodZoneAnalysis.CacheKey("code", spec, "zip", "geo"));
        Assert.NotEqual(key, FloodZoneAnalysis.CacheKey("code2", spec, "zip", "geo"));
        Assert.NotEqual(key, FloodZoneAnalysis.CacheKey("code", spec with { MaxZoom = 10 }, "zip", "geo"));
        Assert.NotEqual(key, FloodZoneAnalysis.CacheKey("code", spec, "zip2", "geo"));
        Assert.NotEqual(key, FloodZoneAnalysis.CacheKey("code", spec, "zip", "geo2"));

        // ADR-0071: the analysis code is its own files, not the overlay's notes, the share dataset, Core/ at large or the
        // code that reads its inputs (the UAT polygons are keyed by their own hash, the zip by its SHA-256).
        var covered = StepCode.Covered(FloodZoneAnalysis.CodePaths).Select(f => f.Path).ToList();
        Assert.Contains("Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodShare.cs", covered);
        Assert.Contains("Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodTileProperties.cs", covered);
        Assert.Contains("Locatrix.BusinessLogic/Core/Formats/FileGdb/FileGdbArchive.cs", covered);
        Assert.Contains("Locatrix.BusinessLogic/Core/Tiles/MvtEncoder.cs", covered);
        Assert.DoesNotContain("Locatrix.BusinessLogic/Countries/RO/Geography/UatBoundaryBuilder.cs", covered);
        Assert.DoesNotContain("Locatrix.BusinessLogic/Core/Geography/LevelSums.cs", covered);
        Assert.DoesNotContain("Directory.Packages.props", covered);
        Assert.DoesNotContain("Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodZonesOverlayBuilder.cs", covered);
        Assert.DoesNotContain("Locatrix.BusinessLogic/Countries/RO/Sources/Igsu/FloodZoneShareBuilder.cs", covered);
        Assert.DoesNotContain("Locatrix.BusinessLogic/Core/Pipeline/PipelineRunner.cs", covered);
        Assert.Equal(["NetTopologySuite"], FloodZoneAnalysis.Packages);
    }

    [Fact]
    public void A_stored_analysis_reads_back_exactly()
    {
        var result = Analyse();
        var inputs = new[] { new InputFile("ancpi", UatUrl, "uat-sha"), new InputFile("ancpi", UatUrl, "uat-sha", "{\"p\":1}") };
        var computedAt = DateTimeOffset.Parse("2026-12-04T10:00:00Z", System.Globalization.CultureInfo.InvariantCulture);

        var bytes = Write(result, computedAt, inputs);
        var stored = FloodResultFile.Read(new MemoryStream(bytes));

        // Writing what was read gives the same bytes: every member, every double's bits and every dictionary's order.
        Assert.Equal(bytes, Write(stored.Result, stored.ComputedAt, stored.Inputs));
        Assert.Equal(computedAt, stored.ComputedAt);
        Assert.Equal(inputs, stored.Inputs);
        Assert.Equal(result.Tiles.Keys, stored.Result.Tiles.Keys);
        Assert.All(result.Tiles, t => Assert.Equal(t.Value, stored.Result.Tiles[t.Key]));
        Assert.Equal(result.Outlines.Keys, stored.Result.Outlines.Keys);
        Assert.All(result.Outlines, o => Assert.True(o.Value.EqualsExact(stored.Result.Outlines[o.Key])));
        Assert.Equal(result.Uats["RO_TEST"].Measure.ByDepth, stored.Result.Uats["RO_TEST"].Measure.ByDepth);
        Assert.Equal(result.Stats.ValidTo, stored.Result.Stats.ValidTo);
        Assert.Equal(result.Catalog.DepthByRid, stored.Result.Catalog.DepthByRid);

        Assert.Throws<InvalidDataException>(() => FloodResultFile.Read(new MemoryStream(bytes[..^20])));
        Assert.Throws<InvalidDataException>(() => FloodResultFile.Read(new MemoryStream("not a cache file"u8.ToArray())));
    }

    [Fact]
    public async Task A_stored_analysis_of_the_same_inputs_is_reused_and_said_so()
    {
        var ct = TestContext.Current.CancellationToken;
        var raw = new FloodRawStore(_dir);
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        var geography = TestGeography.Create();
        using var analysis = new FloodZoneAnalysis(new UatBoundaryBuilder(raw), NullLogger<FloodZoneAnalysis>.Instance, cache);
        var result = Analyse();
        var key = analysis.CacheKeyOf(FloodRawStore.ZipSha, geography);
        cache.Write(FloodZoneAnalysis.CacheArea, key,
            s => FloodResultFile.Write(s, result, DateTimeOffset.UnixEpoch, [new InputFile("ancpi", UatUrl, FloodRawStore.UatSha)]));
        WritePolygonsHash(cache, key, FloodRawStore.PolygonsHash(geography));
        var issues = new IssueLog();

        using var requests = RawRequestLog.Begin();
        var (file, reused) = await analysis.GetAsync(raw, geography, issues, ct);

        Assert.Equal(FloodRawStore.ZipSha, file.Sha256);
        Assert.Equal(result.Tiles.Keys, reused.Tiles.Keys);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.CacheReused && i.Message.Contains("read from the disk cache", StringComparison.Ordinal));
        // The step's fingerprint gets the UAT file the stored analysis was computed from.
        Assert.Equal([UatUrl], requests.Log.Shared.Select(r => r.Url));

        // The same run's second artifact gets it from memory, with the same shared requests.
        using var second = RawRequestLog.Begin();
        await analysis.GetAsync(raw, geography, new IssueLog(), ct);
        Assert.Equal([UatUrl], second.Log.Shared.Select(r => r.Url));
    }

    [Fact]
    public async Task A_changed_UAT_file_or_refresh_computes_it_again()
    {
        var ct = TestContext.Current.CancellationToken;
        var raw = new FloodRawStore(_dir);
        var geography = TestGeography.Create();
        var result = Analyse();
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        using var analysis = new FloodZoneAnalysis(new UatBoundaryBuilder(raw), NullLogger<FloodZoneAnalysis>.Instance, cache);
        var key = analysis.CacheKeyOf(FloodRawStore.ZipSha, geography);
        cache.Write(FloodZoneAnalysis.CacheArea, key, s => FloodResultFile.Write(s, result, DateTimeOffset.UnixEpoch, [new InputFile("ancpi", UatUrl, "an older page")]));

        // The UAT polygon files it was computed from are no longer the cached ones: computed again.
        WritePolygonsHash(cache, key, FloodRawStore.PolygonsHash(geography));
        var issues = new IssueLog();
        await analysis.GetAsync(raw, geography, issues, ct);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.CacheReused && i.Message.Contains("written to the disk cache", StringComparison.Ordinal));

        // --refresh: the area is cleared on first use, so nothing stored is read.
        cache.Write(FloodZoneAnalysis.CacheArea, key, s => FloodResultFile.Write(s, result, DateTimeOffset.UnixEpoch, []));
        var refreshing = new DiskComputeCache(new RawStoreOptions { Directory = _dir, Refresh = true });
        Assert.Null(refreshing.OpenRead(FloodZoneAnalysis.CacheArea, key));
        Assert.False(Directory.EnumerateFiles(Path.Combine(_dir, DiskComputeCache.Folder, FloodZoneAnalysis.CacheArea)).Any());
    }

    [Fact]
    public async Task Other_UAT_polygons_from_the_same_files_compute_it_again()
    {
        // ADR-0071: the key does not hash the code that reads the UAT polygons; the polygons' own hash, stored beside the
        // analysis, stands for them. Same files, other polygons (that code changed): computed again, and the hash replaced.
        var ct = TestContext.Current.CancellationToken;
        var raw = new FloodRawStore(_dir);
        var geography = TestGeography.Create();
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        using var analysis = new FloodZoneAnalysis(new UatBoundaryBuilder(raw), NullLogger<FloodZoneAnalysis>.Instance, cache);
        var key = analysis.CacheKeyOf(FloodRawStore.ZipSha, geography);
        cache.Write(FloodZoneAnalysis.CacheArea, key, s => FloodResultFile.Write(s, Analyse(), DateTimeOffset.UnixEpoch, [new InputFile("ancpi", UatUrl, FloodRawStore.UatSha)]));
        WritePolygonsHash(cache, key, "polygons read by older code");

        var issues = new IssueLog();
        await analysis.GetAsync(raw, geography, issues, ct);

        Assert.Contains(issues.Issues, i => i.Message.Contains("written to the disk cache", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Message.Contains("read from the disk cache", StringComparison.Ordinal));
        using var stored = cache.OpenRead(FloodZoneAnalysis.PolygonsArea, key)!;
        Assert.Equal(FloodRawStore.PolygonsHash(geography), new StreamReader(stored).ReadToEnd());
    }

    [Fact]
    public void The_disk_cache_keeps_one_entry_per_area_and_never_half_of_one()
    {
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        cache.Write("area", "one", s => s.WriteByte(1));
        cache.Write("area", "two", s => s.WriteByte(2));

        Assert.Null(cache.OpenRead("area", "one"));
        using (var two = cache.OpenRead("area", "two")!)
        {
            Assert.Equal(2, two.ReadByte());
        }

        Assert.Throws<IOException>(() => cache.Write("area", "three", _ => throw new IOException("disk full")));
        Assert.Null(cache.OpenRead("area", "three"));
        Assert.NotNull(cache.OpenRead("area", "two"));
        Assert.Single(Directory.EnumerateFiles(Path.Combine(_dir, DiskComputeCache.Folder, "area")));
        Assert.Throws<ArgumentException>(() => cache.OpenRead("../x", "key"));
    }

    private static FloodZoneResult Analyse() =>
        FloodZoneAnalysis.Run(FileGdbTests.Sample, new Dictionary<string, Geometry> { ["RO_TEST"] = Box(24.6, 43.69, 24.8, 43.73) },
            new FloodTileSpec(PartitionZoom: 8, MaxZoom: 10, BandPoints: 100), TestContext.Current.CancellationToken);

    private static Polygon Box(double x0, double y0, double x1, double y1) =>
        Factory.CreatePolygon([new(x0, y0), new(x1, y0), new(x1, y1), new(x0, y1), new(x0, y0)]);

    private static void WritePolygonsHash(DiskComputeCache cache, string key, string hash) =>
        cache.Write(FloodZoneAnalysis.PolygonsArea, key, s => s.Write(System.Text.Encoding.UTF8.GetBytes(hash)));

    private static byte[] Write(FloodZoneResult result, DateTimeOffset computedAt, IReadOnlyList<InputFile> inputs)
    {
        using var stream = new MemoryStream();
        FloodResultFile.Write(stream, result, computedAt, inputs);
        return stream.ToArray();
    }

    /// <summary>
    /// The CKAN package and the zip (the real sample); the UAT service's count and one page with a box for each test UAT
    /// (the polygons a stored analysis is checked against); its cached files for the stored inputs' check.
    /// </summary>
    private sealed class FloodRawStore(string dir) : IRawStore
    {
        public const string ZipSha = "zip-sha";
        public const string UatSha = "uat-sha";

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            RawFile file;
            if (url.Contains("package_show", StringComparison.Ordinal))
            {
                var path = Path.Combine(dir, "package.json");
                File.WriteAllText(path, $$$"""
                    {"success":true,"result":{"name":"zone-de-risc-natural","title":"Zone de risc","license_id":"CC-BY-4.0",
                     "metadata_modified":"2026-11-27T10:35:17","resources":[{"name":"nz","format":"zip","url":"{{{ZipUrl}}}","last_modified":"2026-11-27T10:35:17"}]}}
                    """);
                file = new RawFile(url, path, "package-sha", DateTimeOffset.UnixEpoch, true);
            }
            else if (url == ZipUrl)
            {
                file = new RawFile(url, FileGdbTests.Sample, ZipSha, DateTimeOffset.UnixEpoch, true);
            }
            else if (url.StartsWith(UatBoundaryBuilder.ServiceUrl, StringComparison.Ordinal))
            {
                var count = url.Contains("returnCountOnly", StringComparison.Ordinal);
                var path = Path.Combine(dir, count ? "uat-count.json" : "uat-page.json");
                File.WriteAllText(path, count ? "{\"count\":3}" : UatPage);
                file = new RawFile(url, path, count ? "count-sha" : "page-sha", DateTimeOffset.UnixEpoch, true);
            }
            else
            {
                throw new InvalidOperationException($"No downloads in this test: {url}");
            }

            RawRequestLog.Current?.Add(new RawRequest(sourceId, url, null, file));
            return Task.FromResult(file);
        }

        /// <summary>The hash of the polygons the page gives for <paramref name="geography"/> (the test UATs).</summary>
        public static string PolygonsHash(Locatrix.BusinessLogic.Core.Geography.GeographyReference geography)
        {
            var features = UatBoundaryBuilder.ParsePage(System.Text.Encoding.UTF8.GetBytes(UatPage)).ToList();
            return FloodZoneAnalysis.PolygonsHash(UatBoundaryBuilder.MatchAndMerge(features, geography, new IssueLog()));
        }

        private const string UatPage = """
            {"type":"FeatureCollection","features":[
             {"type":"Feature","properties":{"nationalCode":"1017"},"geometry":{"type":"Polygon","coordinates":[[[24.6,43.69],[24.8,43.69],[24.8,43.73],[24.6,43.73],[24.6,43.69]]]}},
             {"type":"Feature","properties":{"nationalCode":"1213"},"geometry":{"type":"Polygon","coordinates":[[[23.6,46.3],[23.8,46.3],[23.8,46.4],[23.6,46.4],[23.6,46.3]]]}},
             {"type":"Feature","properties":{"nationalCode":"179132"},"geometry":{"type":"Polygon","coordinates":[[[26.0,44.4],[26.2,44.4],[26.2,44.5],[26.0,44.5],[26.0,44.4]]]}}]}
            """;

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            Task.FromResult(url == UatUrl ? new RawFile(url, Path.Combine(dir, "uat.json"), UatSha, DateTimeOffset.UnixEpoch, true) : null);
    }
}
