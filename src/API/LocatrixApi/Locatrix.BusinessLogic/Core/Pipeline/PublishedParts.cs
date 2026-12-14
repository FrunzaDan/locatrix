using System.Diagnostics;
using System.Security.Cryptography;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Every file a step publishes, for the keep check (ADR-0038, 2026-12-14 amendment): the paths as they are now (what a
/// step records after it ran, or the first time it is kept since the amendment) and the hasher that reads them.
/// </summary>
/// <param name="Paths">The step's published files now: a dataset's observations, yearly and records files; an overlay's
/// files; every place file of a country; a product's files.</param>
public sealed record PublishedParts(Func<IReadOnlyList<string>> Paths, PartHasher Hasher);

/// <summary>
/// Hashes published files (ADR-0038, 2026-12-14 amendment): a step that ran records each file it published with its
/// SHA-256 (<see cref="StepInputs.Outputs"/>); a step kept by its fingerprint re-hashes every recorded file and runs when
/// one is missing or differs (a yearly file cut short, a records file deleted). Files are hashed in parallel; the totals
/// (<see cref="Files"/>, <see cref="Bytes"/>, <see cref="Elapsed"/>) say what the check cost in a run.
/// </summary>
/// <param name="read">A published file's bytes, or null when it does not exist.</param>
public sealed class PartHasher(Func<string, byte[]?> read)
{
    /// <summary>The info issue of a step that ran because a published file of it was missing or had changed.</summary>
    public const string ChangedCode = "build.part-changed";

    private long _files;
    private long _bytes;
    private long _ticks;

    /// <summary>Files hashed so far in this run.</summary>
    public long Files => Interlocked.Read(ref _files);

    /// <summary>Bytes hashed so far in this run.</summary>
    public long Bytes => Interlocked.Read(ref _bytes);

    /// <summary>Wall time spent hashing so far in this run.</summary>
    public TimeSpan Elapsed => TimeSpan.FromTicks(Interlocked.Read(ref _ticks));

    /// <summary>Each file that exists with its SHA-256, by path (a missing one is left out: the step did not publish it).</summary>
    public IReadOnlyList<OutputFile> Hash(IEnumerable<string> paths, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(paths);
        var unique = paths.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray();
        var hashes = HashAll(unique, ct);
        return [.. unique.Select((p, i) => (Path: p, Sha256: hashes[i])).Where(f => f.Sha256 is not null).Select(f => new OutputFile(f.Path, f.Sha256!))];
    }

    /// <summary>
    /// Why the recorded files cannot be kept, or null when every one is there with its recorded SHA-256: the first missing
    /// file, else the first changed one (in recorded order), with how many more are missing or changed; and the changed
    /// files, which the step's run deletes first (<see cref="PartProblem"/>).
    /// </summary>
    public PartProblem? Problem(IReadOnlyList<OutputFile> recorded, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(recorded);
        var hashes = HashAll([.. recorded.Select(f => f.Path)], ct);
        var missing = recorded.Where((_, i) => hashes[i] is null).Select(f => f.Path).ToList();
        var changed = recorded.Where((f, i) => hashes[i] is { } now && now != f.Sha256).Select(f => f.Path).ToList();
        return missing.Count > 0
                ? new PartProblem($"published part missing: {missing[0]}{More(missing.Count, recorded.Count)}" +
                    (changed.Count > 0 ? $"; {changed.Count} changed" : ""), changed)
            : changed.Count > 0
                ? new PartProblem($"published part changed since it was published (cut short or edited): {changed[0]}{More(changed.Count, recorded.Count)}", changed)
            : null;
    }

    private static string More(int count, int of) => count == 1 ? $" (1 of {of} parts)" : $" and {count - 1} more (of {of} parts)";

    private string?[] HashAll(string[] paths, CancellationToken ct)
    {
        var timer = Stopwatch.StartNew();
        var hashes = new string?[paths.Length];
        long bytes = 0;
        Parallel.For(0, paths.Length, new ParallelOptions { CancellationToken = ct }, i =>
        {
            if (read(paths[i]) is { } content)
            {
                hashes[i] = Convert.ToHexStringLower(SHA256.HashData(content));
                Interlocked.Add(ref bytes, content.LongLength);
            }
        });
        Interlocked.Add(ref _files, paths.Length);
        Interlocked.Add(ref _bytes, bytes);
        Interlocked.Add(ref _ticks, timer.Elapsed.Ticks);
        return hashes;
    }
}

/// <summary>
/// Why a kept step's published files cannot stay (<see cref="PartHasher.Problem"/>): the reason in words and the files
/// whose bytes changed. The step's run deletes those first, so a writer that skips a file whose version it already has
/// (the place files read the version from the file's start) writes it whole again.
/// </summary>
public sealed record PartProblem(string Reason, IReadOnlyList<string> Changed);
