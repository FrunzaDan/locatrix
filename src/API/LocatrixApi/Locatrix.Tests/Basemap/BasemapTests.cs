using System.Text;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Basemap;
using Locatrix.BusinessLogic.Tiles;
using Locatrix.Tests.Tiles;
using Microsoft.Extensions.Logging.Abstractions;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Basemap;

public class TileSelectionTests
{
    private static readonly GeoBox Romania = BasemapRegions.Romania.Box;

    [Fact]
    public void Covers_the_box_with_the_tiles_of_each_zoom()
    {
        Assert.Equal((0, 0, 0, 0), TileSelection.Range(0, Romania));
        // Zoom 15: 20.2° E is column 18,222, 29.8° E column 19,096; 48.3° N row 11,349, 43.6° N row 11,965.
        Assert.Equal((18222, 11349, 19096, 11965), TileSelection.Range(15, Romania));
    }

    [Fact]
    public void Selects_every_tile_of_the_box_sorted_by_tile_id()
    {
        var tiles = TileSelection.InBox(Romania, 0, 15);

        // The same count as the independent Python estimate of Documentation/Research/05-gods-eye.md §9.2.
        Assert.Equal(720_943, tiles.Count);
        Assert.Equal(539_875, tiles.Count(t => t.Z == 15));
        Assert.True(tiles.Zip(tiles.Skip(1)).All(p => p.First.Id < p.Second.Id));
        Assert.All(tiles.Take(1000), t => Assert.Equal(TileMath.TileId(t.Z, t.X, t.Y), t.Id));
    }

    [Fact]
    public void Keeps_high_zoom_tiles_only_near_the_outline()
    {
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var square = factory.CreatePolygon([new(24, 45), new(26, 45), new(26, 47), new(24, 47), new(24, 45)]);
        var mask = new RegionMask(square, marginKm: 25, fromZoom: 10);

        int X(double lon, int z) => (int)Math.Floor(TileMath.WorldX(lon) * (1 << z));
        int Y(double lat, int z) => (int)Math.Floor(TileMath.WorldY(lat) * (1 << z));

        Assert.True(mask.Keeps(9, X(29, 9), Y(44, 9)));                // below the clip zoom: everything
        Assert.True(mask.Keeps(12, X(25, 12), Y(46, 12)));              // inside
        Assert.True(mask.Keeps(12, X(26.2, 12), Y(46, 12)));            // ~15 km east of the edge
        Assert.False(mask.Keeps(12, X(26.5, 12), Y(46, 12)));           // ~39 km east: dropped
        Assert.False(mask.Keeps(15, X(29, 15), Y(44, 15)));

        var clipped = TileSelection.InBox(new GeoBox(23, 44, 27, 48), 0, 12, mask);
        var full = TileSelection.InBox(new GeoBox(23, 44, 27, 48), 0, 12);
        Assert.Equal(full.Count(t => t.Z < 10), clipped.Count(t => t.Z < 10));
        Assert.InRange(clipped.Count(t => t.Z == 12), 1, full.Count(t => t.Z == 12) - 1);
    }

    [Fact]
    public void Parses_and_checks_a_box()
    {
        Assert.Equal(new GeoBox(20.2, 43.6, 29.8, 48.3), GeoBox.Parse("20.2, 43.6,29.8,48.3"));
        Assert.Throws<FormatException>(() => GeoBox.Parse("20,43,29"));
        Assert.Throws<ArgumentException>(() => GeoBox.Parse("29,43,20,48"));
        Assert.Throws<ArgumentException>(() => BasemapRegions.Find("XX"));
    }
}

public class PmTilesReadWriteTests
{
    [Fact]
    public void Reads_back_the_header_and_directories_it_writes()
    {
        var header = new PmTilesHeader(127, 10, 137, 20, 157, 0, 157, 1000, 7, 3, 2, true, 2, 2, 1, 0, 15, 20.2, 43.6, 29.8, 48.3, 5, 25, 45.95);
        Assert.Equal(header, PmTilesReader.ReadHeader(PmTilesWriter.EncodeHeader(header)));

        PmTilesEntry[] entries = [new(0, 0, 10, 1), new(5, 10, 20, 3), new(9, 0, 10, 1), new(40, 30, 5, 0)];
        Assert.Equal(entries, PmTilesReader.DecodeDirectory(PmTilesWriter.EncodeDirectory(entries)));
        Assert.Throws<InvalidDataException>(() => PmTilesReader.ReadHeader(new byte[127]));
    }

    [Fact]
    public void Picks_the_latest_build_of_the_supported_tiles_version()
    {
        ProtomapsBuild Build(string key, string version, int day) => new(key, version, 1, new DateTimeOffset(2026, 12, day, 9, 0, 0, TimeSpan.Zero), null);
        List<ProtomapsBuild> builds = [Build("20261130.pmtiles", "4.15.2", 1), Build("20261202.pmtiles", "4.15.2", 2), Build("20261203.pmtiles", "5.0.0", 3)];

        Assert.Equal("20261202.pmtiles", ProtomapsBuilds.Pick(builds, null).Key);
        Assert.Equal("https://build.protomaps.com/20261130.pmtiles", ProtomapsBuilds.Pick(builds, "20261130").Url);
        Assert.Throws<ArgumentException>(() => ProtomapsBuilds.Pick(builds, "20261203"));
        Assert.Throws<ArgumentException>(() => ProtomapsBuilds.Pick(builds, "20200101"));
    }

    [Fact]
    public void Groups_copies_into_ranges_with_small_gaps()
    {
        CopyChunk[] chunks = [new(0, 10, 0), new(10, 10, 10), new(25, 5, 20), new(100, 10, 25), new(5, 5, 35), new(110, 50, 40)];
        var ranges = ExtractPlanner.GroupRanges(chunks, maxGap: 8, maxRange: 64);

        // 0–30 (gap of 5 downloaded), 100–110 (gap of 70 too big), 5–10 (a reused content before the previous), 110–160.
        Assert.Equal([new(0, 30, 0, 3), new(100, 10, 3, 1), new(5, 5, 4, 1), new(110, 50, 5, 1)], ranges);
        Assert.Equal([new(0, 20, 0, 2), new(25, 5, 2, 1), new(100, 10, 3, 1), new(5, 5, 4, 1), new(110, 50, 5, 1)],
            ExtractPlanner.GroupRanges(chunks, maxGap: 8, maxRange: 25));
    }
}

/// <summary>Extracts from a synthetic world archive (zoom 0–7, leaf directories, deduplicated sea tiles) served from memory.</summary>
public sealed class ExtractTests : IDisposable
{
    private static readonly GeoBox Box = new(20, 43, 30, 49);
    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-basemap-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    /// <summary>
    /// Every tile of zoom 0–7 but one; tiles of a "sea" row (zoom 7, y = 47, crossing the box) share one content. Other
    /// tiles vary in length so the directory does not compress into the root and leaf directories are written.
    /// </summary>
    private static byte[] World(out Dictionary<(int Z, int X, int Y), byte[]> tiles)
    {
        tiles = [];
        var random = new Random(42);
        for (var z = 0; z <= 7; z++)
        {
            for (var x = 0; x < 1 << z; x++)
            {
                for (var y = 0; y < 1 << z; y++)
                {
                    if (z == 7 && x == 72 && y == 45)
                    {
                        continue; // an empty tile inside the box
                    }

                    // Incompressible padding of a varying length (a fixed-seed generator, so the archive is the same every run).
                    var padding = new byte[random.Next(256)];
                    random.NextBytes(padding);
                    tiles[(z, x, y)] = z == 7 && y == 47 ? [0x1A, 0, 0xEE] : [0x1A, .. Encoding.ASCII.GetBytes($"{z}/{x}/{y}"), .. padding];
                }
            }
        }

        return PmTilesWriter.Write(tiles, new PmTilesInfo(0, 7, [-180, -85, 180, 85], """{"name":"world","vector_layers":[]}"""));
    }

    [Fact]
    public async Task Copies_the_tiles_of_the_box_into_a_valid_archive()
    {
        var world = World(out var tiles);
        Assert.True(TileTestReader.U64(world, 48) > 0, "The synthetic source should have leaf directories.");
        var remote = new MemoryRemote(world);

        var source = await ExtractPlanner.OpenAsync(remote, MemoryRemote.Url, TestContext.Current.CancellationToken);
        var wanted = TileSelection.InBox(Box, 0, 7);
        var located = await ExtractPlanner.ResolveAsync(remote, source, wanted, 4, TestContext.Current.CancellationToken);
        var plan = ExtractPlanner.Plan(source, wanted, located, Box, 7, maxGap: 64, maxRange: 2048);
        var path = Path.Combine(_dir, "basemap.pmtiles");
        var written = await new ExtractWriter(remote, NullLogger.Instance).WriteAsync(plan, path, 3, TestContext.Current.CancellationToken);

        var archive = await File.ReadAllBytesAsync(path, TestContext.Current.CancellationToken);
        Assert.Equal(archive.Length, written.Bytes);
        Assert.Equal(Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(archive)), written.Sha256);
        Assert.False(File.Exists(path + ".part"));
        Assert.Equal(wanted.Count - 1, (int)plan.Header.AddressedTiles);

        var header = PmTilesReader.ReadHeader(archive);
        Assert.Equal((0, 7, 20.0, 49.0), (header.MinZoom, header.MaxZoom, header.MinLongitude, header.MaxLatitude));
        Assert.True(header.Clustered);
        Assert.Contains("\"name\":\"world\"", PmTilesReader.Metadata(archive[(int)header.MetadataOffset..(int)(header.MetadataOffset + header.MetadataLength)], header.InternalCompression), StringComparison.Ordinal);

        foreach (var t in wanted)
        {
            var tile = TileTestReader.Tile(archive, t.Id);
            Assert.Equal(tiles.GetValueOrDefault((t.Z, t.X, t.Y)), tile);
        }

        Assert.Null(TileTestReader.Tile(archive, TileMath.TileId(7, 0, 0))); // outside the box
        // Sea tiles share one stored content, and consecutive ones one run-length entry.
        var sea = wanted.Where(t => t.Z == 7 && t.Y == 47).ToList();
        Assert.True(sea.Count > 1);
        Assert.Equal(wanted.Count - 1 - sea.Count + 1, plan.Chunks.Count);
        Assert.True(plan.Entries.Count < (int)plan.Header.AddressedTiles);
    }

    [Fact]
    public async Task Resumes_an_interrupted_extract_and_starts_over_for_another_plan()
    {
        var world = World(out _);
        var remote = new MemoryRemote(world);
        var source = await ExtractPlanner.OpenAsync(remote, MemoryRemote.Url, TestContext.Current.CancellationToken);
        var wanted = TileSelection.InBox(Box, 0, 7);
        var located = await ExtractPlanner.ResolveAsync(remote, source, wanted, 4, TestContext.Current.CancellationToken);
        var plan = ExtractPlanner.Plan(source, wanted, located, Box, 7, maxGap: 0, maxRange: 256);
        Assert.True(plan.Ranges.Count > 10);

        var reference = Path.Combine(_dir, "reference.pmtiles");
        var expected = await new ExtractWriter(remote, NullLogger.Instance).WriteAsync(plan, reference, 1, TestContext.Current.CancellationToken);

        var path = Path.Combine(_dir, "basemap.pmtiles");
        var failing = new MemoryRemote(world) { FailAfter = plan.Ranges.Count / 2 };
        await Assert.ThrowsAsync<IOException>(() => new ExtractWriter(failing, NullLogger.Instance).WriteAsync(plan, path, 1, TestContext.Current.CancellationToken));
        Assert.False(File.Exists(path));
        Assert.True(File.Exists(path + ".part"));
        Assert.True(File.Exists(path + ".part.json"));

        var resumed = new MemoryRemote(world);
        var written = await new ExtractWriter(resumed, NullLogger.Instance).WriteAsync(plan, path, 1, TestContext.Current.CancellationToken);
        Assert.Equal(expected.Sha256, written.Sha256);
        Assert.Equal(plan.Ranges.Count - (plan.Ranges.Count / 2), resumed.RangeReads);
        Assert.False(File.Exists(path + ".part.json"));

        // A partial file of another plan (another zoom range) is not reused.
        var low = wanted.Select((t, i) => (Tile: t, Index: i)).Where(p => p.Tile.Z <= 6).ToList();
        var other = ExtractPlanner.Plan(source, [.. low.Select(p => p.Tile)], [.. low.Select(p => located[p.Index])], Box, 6);
        await Assert.ThrowsAsync<IOException>(() => new ExtractWriter(new MemoryRemote(world) { FailAfter = 1 }, NullLogger.Instance).WriteAsync(plan, path, 1, TestContext.Current.CancellationToken));
        var fresh = new MemoryRemote(world);
        await new ExtractWriter(fresh, NullLogger.Instance).WriteAsync(other, path, 1, TestContext.Current.CancellationToken);
        Assert.Equal(other.Ranges.Count, fresh.RangeReads);
    }

    [Fact]
    public async Task Refuses_a_server_that_ignores_range_requests()
    {
        var remote = new MemoryRemote(World(out _)) { IgnoreRanges = true };
        await Assert.ThrowsAsync<InvalidDataException>(() => ExtractPlanner.OpenAsync(remote, MemoryRemote.Url, TestContext.Current.CancellationToken));
    }

    /// <summary>An archive in memory, answering Range requests as a static host does; can fail after some reads.</summary>
    private sealed class MemoryRemote(byte[] file) : IRemoteFiles
    {
        public const string Url = "https://example.org/world.pmtiles";
        private int _reads;

        public int? FailAfter { get; init; }

        public bool IgnoreRanges { get; init; }

        public int RangeReads => _reads;

        public Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct) => Task.FromResult(new RemoteFileInfo(file.Length, "\"v1\"", !IgnoreRanges));

        public Task<byte[]> GetAsync(string url, CancellationToken ct) => Task.FromResult(file);

        public Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct)
        {
            if (IgnoreRanges)
            {
                throw new InvalidDataException($"{url} answered 200 to a Range request (206 expected).");
            }

            if (Interlocked.Increment(ref _reads) > FailAfter)
            {
                throw new IOException("connection reset");
            }

            return Task.FromResult(file[(int)offset..(int)(offset + length)]);
        }
    }
}
