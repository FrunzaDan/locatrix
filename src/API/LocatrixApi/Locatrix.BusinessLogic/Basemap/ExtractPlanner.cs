using System.Security.Cryptography;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Tiles;
namespace Locatrix.BusinessLogic.Basemap;

/// <summary>A remote PMTiles archive: where it is, its header and its metadata.</summary>
public sealed record SourceArchive(string Url, string? ETag, long Length, PmTilesHeader Header, string MetadataJson);

/// <summary>One stored tile to copy: its bytes in the source's tile data and where they go in the extract's.</summary>
public readonly record struct CopyChunk(ulong SourceOffset, uint Length, ulong TargetOffset);

/// <summary>
/// One Range request: <see cref="Length"/> bytes of the source's tile data from <see cref="SourceOffset"/>, holding
/// the chunks <see cref="FirstChunk"/> … + <see cref="ChunkCount"/> (and the small gaps between them).
/// </summary>
public readonly record struct FetchRange(ulong SourceOffset, ulong Length, int FirstChunk, int ChunkCount);

/// <summary>Everything needed to write an extract, decided before any tile is downloaded.</summary>
public sealed record ExtractPlan(
    SourceArchive Source,
    PmTilesHeader Header,
    byte[] Head,
    IReadOnlyList<PmTilesEntry> Entries,
    IReadOnlyList<CopyChunk> Chunks,
    IReadOnlyList<FetchRange> Ranges,
    int RequestedTiles,
    IReadOnlyDictionary<int, ZoomStats> PerZoom)
{
    public ulong DataLength => Header.DataLength;

    public ulong ArchiveLength => (ulong)Head.Length + Header.DataLength;

    public ulong FetchedBytes => Ranges.Aggregate(0UL, (sum, r) => sum + r.Length);

    /// <summary>Identifies the plan (source, head and every chunk): a partial file is resumed only with the same one.</summary>
    public string Fingerprint()
    {
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        hash.AppendData(System.Text.Encoding.UTF8.GetBytes($"{Source.Url}\n{Source.ETag}\n{Source.Length}\n"));
        hash.AppendData(Head);
        Span<byte> buffer = stackalloc byte[20];
        foreach (var c in Chunks)
        {
            BitConverter.TryWriteBytes(buffer, c.SourceOffset);
            BitConverter.TryWriteBytes(buffer[8..], c.Length);
            BitConverter.TryWriteBytes(buffer[12..], c.TargetOffset);
            hash.AppendData(buffer);
        }

        return Convert.ToHexStringLower(hash.GetHashAndReset());
    }
}

/// <summary>Tiles and bytes kept at one zoom (bytes of the contents first stored at that zoom).</summary>
public sealed record ZoomStats(int Tiles, ulong Bytes);

/// <summary>
/// Plans a region extract of a remote PMTiles v3 archive, as <c>pmtiles extract</c> does: reads the header and only the
/// directories that hold the wanted tiles (HTTP Range requests), then lays the extract out (deduplicated contents in
/// the order tiles first use them, so the result is clustered) and groups the copies into a few large requests.
/// </summary>
public static class ExtractPlanner
{
    /// <summary>Header plus root directory: the spec keeps both in the first 16 KiB.</summary>
    private const int FirstRead = 16_384;

    /// <summary>Opens the archive: header, root position, metadata. Fails unless it is a clustered MVT archive.</summary>
    public static async Task<SourceArchive> OpenAsync(IRemoteFiles remote, string url, CancellationToken ct)
    {
        var info = await remote.HeadAsync(url, ct);
        var first = await remote.ReadRangeAsync(url, 0, (int)Math.Min(FirstRead, info.Length), info.ETag, ct);
        var header = PmTilesReader.ReadHeader(first);
        if (header.TileType != PmTilesReader.TileTypeMvt || !header.Clustered)
        {
            throw new InvalidDataException($"{url} is not a clustered vector-tile archive (tile type {header.TileType}).");
        }

        var metadata = await remote.ReadRangeAsync(url, (long)header.MetadataOffset, checked((int)header.MetadataLength), info.ETag, ct);
        return new SourceArchive(url, info.ETag, info.Length, header, PmTilesReader.Metadata(metadata, header.InternalCompression));
    }

    /// <summary>
    /// Where each wanted tile is stored in the source's tile data, read from the directories (leaves fetched only
    /// when they hold a wanted tile, up to <paramref name="parallel"/> at a time). Tiles the source does not have (empty
    /// in PMTiles terms) come back with length 0.
    /// </summary>
    public static async Task<(ulong Offset, uint Length)[]> ResolveAsync(
        IRemoteFiles remote, SourceArchive source, IReadOnlyList<TileRef> tiles, int parallel, CancellationToken ct)
    {
        var ids = tiles.Select(t => t.Id).ToArray();
        var found = new (ulong Offset, uint Length)[ids.Length];
        using var gate = new SemaphoreSlim(parallel);
        var h = source.Header;

        async Task Directory(ulong offset, ulong length, ulong high, int depth)
        {
            if (depth > 4)
            {
                throw new InvalidDataException("PMTiles directories nested deeper than the spec allows.");
            }

            byte[] bytes;
            await gate.WaitAsync(ct);
            try
            {
                bytes = await remote.ReadRangeAsync(source.Url, checked((long)offset), checked((int)length), source.ETag, ct);
            }
            finally
            {
                gate.Release();
            }

            var entries = PmTilesReader.DecodeDirectory(PmTilesReader.Decompress(bytes, h.InternalCompression));
            var leaves = new List<Task>();
            for (var i = 0; i < entries.Count; i++)
            {
                var e = entries[i];
                var next = i + 1 < entries.Count ? entries[i + 1].TileId : high;
                var from = LowerBound(ids, e.TileId);
                if (from >= ids.Length || ids[from] >= next)
                {
                    continue;
                }

                if (e.RunLength == 0)
                {
                    leaves.Add(Directory(h.LeavesOffset + e.Offset, e.Length, next, depth + 1));
                    continue;
                }

                for (var k = from; k < ids.Length && ids[k] < e.TileId + e.RunLength; k++)
                {
                    found[k] = (e.Offset, e.Length);
                }
            }

            await Task.WhenAll(leaves);
        }

        await Directory(h.RootOffset, h.RootLength, ulong.MaxValue, 0);
        return found;
    }

    /// <summary>
    /// Lays the extract out. Contents are deduplicated by source offset and stored in the order tiles first use them;
    /// consecutive tiles with the same content share one run-length entry.
    /// </summary>
    public static ExtractPlan Plan(
        SourceArchive source,
        IReadOnlyList<TileRef> tiles,
        IReadOnlyList<(ulong Offset, uint Length)> located,
        GeoBox bounds,
        int maxZoom,
        ulong maxGap = 256 * 1024,
        ulong maxRange = 16 * 1024 * 1024)
    {
        var entries = new List<PmTilesEntry>();
        var chunks = new List<CopyChunk>();
        var targetOf = new Dictionary<ulong, ulong>();
        var perZoom = new SortedDictionary<int, ZoomStats>();
        ulong data = 0, addressed = 0;
        for (var i = 0; i < tiles.Count; i++)
        {
            var (offset, length) = located[i];
            if (length == 0)
            {
                continue;
            }

            if (offset + length > source.Header.DataLength)
            {
                throw new InvalidDataException($"Tile {tiles[i].Z}/{tiles[i].X}/{tiles[i].Y} points past the source's tile data.");
            }

            var tile = tiles[i];
            addressed++;
            var added = 0UL;
            if (!targetOf.TryGetValue(offset, out var target))
            {
                target = data;
                targetOf[offset] = target;
                chunks.Add(new CopyChunk(offset, length, target));
                data += length;
                added = length;
            }

            var stats = perZoom.GetValueOrDefault(tile.Z, new ZoomStats(0, 0));
            perZoom[tile.Z] = new ZoomStats(stats.Tiles + 1, stats.Bytes + added);
            if (entries.Count > 0 && entries[^1] is var last
                && last.Offset == target && last.TileId + last.RunLength == tile.Id)
            {
                entries[^1] = last with { RunLength = last.RunLength + 1 };
            }
            else
            {
                entries.Add(new PmTilesEntry(tile.Id, target, length, 1));
            }
        }

        if (entries.Count == 0)
        {
            throw new InvalidDataException("The source has no tile in the region.");
        }

        var s = source.Header;
        var facts = s with
        {
            DataLength = data,
            AddressedTiles = addressed,
            TileContents = (ulong)chunks.Count,
            MinZoom = tiles.Min(t => t.Z),
            MaxZoom = maxZoom,
            MinLongitude = bounds.West,
            MinLatitude = bounds.South,
            MaxLongitude = bounds.East,
            MaxLatitude = bounds.North,
            CenterZoom = Math.Clamp((int)Math.Floor(Math.Log2(360 / (bounds.East - bounds.West))), 0, maxZoom),
            CenterLongitude = (bounds.West + bounds.East) / 2,
            CenterLatitude = (bounds.South + bounds.North) / 2,
        };
        var head = PmTilesWriter.WriteHead(entries, source.MetadataJson, facts);
        var header = PmTilesReader.ReadHeader(head);
        return new ExtractPlan(source, header, head, entries, chunks, GroupRanges(chunks, maxGap, maxRange), tiles.Count, perZoom);
    }

    /// <summary>
    /// Groups consecutive chunks into one request while the next starts at most <paramref name="maxGap"/> bytes after
    /// the previous ends (the gap is downloaded and skipped) and the request stays within <paramref name="maxRange"/>.
    /// A chunk that comes before the previous one in the source (a content reused from earlier) starts a new request.
    /// </summary>
    public static List<FetchRange> GroupRanges(IReadOnlyList<CopyChunk> chunks, ulong maxGap, ulong maxRange)
    {
        var ranges = new List<FetchRange>();
        var i = 0;
        while (i < chunks.Count)
        {
            var start = chunks[i].SourceOffset;
            var end = start + chunks[i].Length;
            var k = i + 1;
            while (k < chunks.Count
                   && chunks[k].SourceOffset >= end
                   && chunks[k].SourceOffset - end <= maxGap
                   && chunks[k].SourceOffset + chunks[k].Length - start <= maxRange)
            {
                end = chunks[k].SourceOffset + chunks[k].Length;
                k++;
            }

            ranges.Add(new FetchRange(start, end - start, i, k - i));
            i = k;
        }

        return ranges;
    }

    private static int LowerBound(ulong[] sorted, ulong value)
    {
        int lo = 0, hi = sorted.Length;
        while (lo < hi)
        {
            var mid = (lo + hi) >>> 1;
            if (sorted[mid] < value)
            {
                lo = mid + 1;
            }
            else
            {
                hi = mid;
            }
        }

        return lo;
    }
}
