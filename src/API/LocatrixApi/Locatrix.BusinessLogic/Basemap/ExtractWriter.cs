using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Tiles;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Basemap;

/// <summary>The finished archive: its size and SHA-256.</summary>
public sealed record WrittenArchive(string Path, long Bytes, string Sha256);

/// <summary>
/// Writes a planned extract. The archive is built as <c>&lt;name&gt;.part</c> next to a small state file; an
/// interrupted run resumes from the last complete request when the plan is the same (same source build, region and
/// zoom), and starts over otherwise. The finished file is read back and checked (header, every directory entry,
/// every tile decompresses to a vector tile) and its SHA-256 computed before it replaces the old archive, so a
/// half-written archive is never left under the final name.
/// </summary>
public sealed class ExtractWriter(IRemoteFiles remote, ILogger logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };

    public async Task<WrittenArchive> WriteAsync(ExtractPlan plan, string outputPath, int parallel, CancellationToken ct)
    {
        var part = outputPath + ".part";
        var statePath = part + ".json";
        var fingerprint = plan.Fingerprint();
        var head = plan.Head;
        var ranges = plan.Ranges;

        var start = ResumePoint(plan, part, statePath, fingerprint);
        await using (var file = new FileStream(part, start == 0 ? FileMode.Create : FileMode.Open, FileAccess.ReadWrite, FileShare.None, 1 << 20))
        {
            if (start == 0)
            {
                await File.WriteAllTextAsync(statePath, JsonSerializer.Serialize(new PartState(fingerprint, plan.Source.Url, plan.Source.ETag), Json), ct);
                await file.WriteAsync(head, ct);
            }
            else
            {
                var done = RangeEnd(plan, start - 1);
                file.SetLength(head.Length + (long)done);
                file.Position = file.Length;
                logger.LogInformation("Resuming {Part} at {Done:N0} of {Total:N0} tile bytes (request {Next} of {Count})",
                    part, done, plan.DataLength, start + 1, ranges.Count);
            }

            await CopyAsync(plan, file, start, parallel, ct);
            await file.FlushAsync(ct);
            file.Flush(flushToDisk: true);
        }

        var sha = await VerifyAsync(plan, part, ct);
        File.Move(part, outputPath, overwrite: true);
        File.Delete(statePath);
        return new WrittenArchive(outputPath, (long)plan.ArchiveLength, sha);
    }

    /// <summary>The first request still to do, or 0 to start over (deleting a partial file of another plan).</summary>
    private int ResumePoint(ExtractPlan plan, string part, string statePath, string fingerprint)
    {
        if (!File.Exists(part) || !File.Exists(statePath))
        {
            return 0;
        }

        var state = JsonSerializer.Deserialize<PartState>(File.ReadAllText(statePath), Json);
        var length = new FileInfo(part).Length;
        if (state?.Fingerprint != fingerprint || length < plan.Head.Length)
        {
            logger.LogWarning("{Part} belongs to another source build, region or zoom range: starting over", part);
            return 0;
        }

        var onDisk = new byte[plan.Head.Length];
        using (var file = File.OpenRead(part))
        {
            file.ReadExactly(onDisk);
        }

        if (!onDisk.AsSpan().SequenceEqual(plan.Head))
        {
            logger.LogWarning("{Part} has a different header or directories: starting over", part);
            return 0;
        }

        var done = (ulong)(length - plan.Head.Length);
        var count = 0;
        while (count < plan.Ranges.Count && RangeEnd(plan, count) <= done)
        {
            count++;
        }

        return count;
    }

    /// <summary>Where request <paramref name="index"/>'s last chunk ends in the extract's tile data.</summary>
    private static ulong RangeEnd(ExtractPlan plan, int index)
    {
        var r = plan.Ranges[index];
        var last = plan.Chunks[r.FirstChunk + r.ChunkCount - 1];
        return last.TargetOffset + last.Length;
    }

    /// <summary>Downloads requests in order, <paramref name="parallel"/> in flight, and appends their chunks.</summary>
    private async Task CopyAsync(ExtractPlan plan, FileStream file, int start, int parallel, CancellationToken ct)
    {
        var source = plan.Source;
        var dataOffset = (long)source.Header.DataOffset;
        using var cts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        var pending = new Queue<(FetchRange Range, Task<byte[]> Bytes)>();
        var next = start;
        var written = start == 0 ? 0UL : RangeEnd(plan, start - 1);
        var lastReport = written;
        var lastFlush = written;
        try
        {
            while (next < plan.Ranges.Count || pending.Count > 0)
            {
                while (pending.Count < parallel && next < plan.Ranges.Count)
                {
                    var r = plan.Ranges[next++];
                    pending.Enqueue((r, remote.ReadRangeAsync(source.Url, dataOffset + (long)r.SourceOffset, checked((int)r.Length), source.ETag, cts.Token)));
                }

                var (range, task) = pending.Dequeue();
                var bytes = await task;
                for (var c = range.FirstChunk; c < range.FirstChunk + range.ChunkCount; c++)
                {
                    var chunk = plan.Chunks[c];
                    if ((ulong)file.Position != (ulong)plan.Head.Length + chunk.TargetOffset)
                    {
                        throw new InvalidOperationException("Extract chunks are not contiguous; the plan is inconsistent.");
                    }

                    await file.WriteAsync(bytes.AsMemory((int)(chunk.SourceOffset - range.SourceOffset), (int)chunk.Length), ct);
                    written += chunk.Length;
                }

                if (written - lastFlush >= 64UL << 20)
                {
                    await file.FlushAsync(ct);
                    file.Flush(flushToDisk: true);
                    lastFlush = written;
                }

                if (written - lastReport >= plan.DataLength / 20 || written == plan.DataLength)
                {
                    logger.LogInformation("Tiles {Percent:P0}: {Written:N0} of {Total:N0} bytes", (double)written / plan.DataLength, written, plan.DataLength);
                    lastReport = written;
                }
            }
        }
        finally
        {
            await cts.CancelAsync();
            foreach (var (_, task) in pending)
            {
                try
                {
                    await task;
                }
                catch (Exception) when (cts.IsCancellationRequested)
                {
                    // Requests still in flight after a failure: their results are not needed.
                }
            }
        }
    }

    /// <summary>
    /// Reads the file back: header and directories must decode to the planned entries, and every stored tile must
    /// decompress to a vector tile. Returns the file's SHA-256.
    /// </summary>
    private async Task<string> VerifyAsync(ExtractPlan plan, string path, CancellationToken ct)
    {
        logger.LogInformation("Checking {Path}", path);
        var length = new FileInfo(path).Length;
        if ((ulong)length != plan.ArchiveLength)
        {
            throw new InvalidDataException($"{path} has {length:N0} bytes, {plan.ArchiveLength:N0} expected.");
        }

        await using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20);
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var head = new byte[plan.Head.Length];
        await file.ReadExactlyAsync(head, ct);
        sha.AppendData(head);
        var header = PmTilesReader.ReadHeader(head);
        if (header != plan.Header)
        {
            throw new InvalidDataException($"{path}: the header differs from the plan.");
        }

        var entries = ReadEntries(head, header);
        if (!entries.SequenceEqual(plan.Entries))
        {
            throw new InvalidDataException($"{path}: the directories differ from the plan.");
        }

        var buffer = new byte[plan.Chunks.Max(c => c.Length)];
        foreach (var chunk in plan.Chunks)
        {
            var bytes = buffer.AsMemory(0, (int)chunk.Length);
            await file.ReadExactlyAsync(bytes, ct);
            sha.AppendData(bytes.Span);
            CheckTile(bytes.ToArray(), header.TileCompression, chunk);
        }

        return Convert.ToHexStringLower(sha.GetHashAndReset());
    }

    /// <summary>Every tile entry, with leaf directories resolved.</summary>
    public static List<PmTilesEntry> ReadEntries(byte[] head, PmTilesHeader header)
    {
        byte[] Slice(ulong offset, ulong length) => head[(int)offset..(int)(offset + length)];
        var root = PmTilesReader.DecodeDirectory(PmTilesReader.Decompress(Slice(header.RootOffset, header.RootLength), header.InternalCompression));
        return root.SelectMany(e => e.RunLength > 0
            ? [e]
            : PmTilesReader.DecodeDirectory(PmTilesReader.Decompress(Slice(header.LeavesOffset + e.Offset, e.Length), header.InternalCompression))).ToList();
    }

    private static void CheckTile(byte[] stored, byte compression, CopyChunk chunk)
    {
        byte[] tile;
        try
        {
            tile = PmTilesReader.Decompress(stored, compression);
        }
        catch (InvalidDataException error)
        {
            throw new InvalidDataException($"The tile at {chunk.TargetOffset:N0} does not decompress: {error.Message}", error);
        }

        // An MVT tile is a list of layers: field 3, length-delimited (key 0x1A). Empty tiles are allowed.
        if (tile.Length > 0 && tile[0] != 0x1A)
        {
            throw new InvalidDataException($"The tile at {chunk.TargetOffset:N0} is not a vector tile.");
        }
    }

    private sealed record PartState(string Fingerprint, string SourceUrl, string? SourceETag);
}
