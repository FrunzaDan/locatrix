using System.Text;
using Locatrix.BusinessLogic.Basemap;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.Tests.Core.Tiles;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Basemap;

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
