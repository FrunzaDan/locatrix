using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>When a <see cref="RunMemo{T}"/> lets its result go.</summary>
public static class RunMemo
{
    private static readonly Lock Gate = new();
    private static readonly List<WeakReference<IRunMemo>> Live = [];

    /// <summary>
    /// Lets every memo's result go once the run is past the last phase that reads it (the runner calls it after the
    /// derived datasets): each is then held only weakly, so it goes at the next collection unless a step still uses it,
    /// and a later reader (the timetable stops) loads it again with the same files and issues. Returns how many results
    /// were held.
    /// </summary>
    public static int LetGoAll()
    {
        List<IRunMemo> memos;
        lock (Gate)
        {
            Live.RemoveAll(w => !w.TryGetTarget(out _));
            memos = [.. Live.Select(w => w.TryGetTarget(out var m) ? m : null).OfType<IRunMemo>()];
        }

        return memos.Count(m => m.LetGo());
    }

    internal static void Register(IRunMemo memo)
    {
        lock (Gate)
        {
            Live.Add(new WeakReference<IRunMemo>(memo));
        }
    }

    /// <summary>Whether the last collection left memory short: the heap above half of what the process may use, or the load high.</summary>
    public static bool UnderPressure(long heapBytes, long availableBytes, long memoryLoadBytes, long highLoadBytes) =>
        heapBytes > availableBytes / 2 || memoryLoadBytes >= highLoadBytes;
}

/// <summary>
/// A result several steps of a run read (the full-resolution UAT polygons, the protected areas): loaded once per key and
/// reused, with the issues of its load given again to every caller. The caller makes its source requests itself before
/// asking, and builds the key from the files they returned, so every step still records the requests (ADR-0038) and a
/// changed file is loaded again. Callers must not change the result.
/// <para>
/// Memory: the result is held strongly while memory is plentiful. After a garbage collection that leaves the managed heap
/// above half of what the process may use, or the memory load high, it is held only weakly, so it goes as soon as no step
/// uses it (the next caller then loads it again).
/// </para>
/// </summary>
public sealed class RunMemo<T> : IRunMemo, IDisposable
    where T : class
{
    private readonly SemaphoreSlim _gate = new(1, 1);
    private string? _key;
    private T? _strong;
    private WeakReference<T>? _weak;
    private IReadOnlyList<BuildIssue> _issues = [];
    private bool _watching;

    /// <summary>How many times the result was loaded (not reused).</summary>
    public int Loads { get; private set; }

    /// <summary>
    /// The result for <paramref name="key"/>: reused when it is the last key and the result is still in memory, else loaded
    /// (replacing the previous one). The load's issues go to <paramref name="issues"/>, also when it throws.
    /// </summary>
    public async Task<T> GetAsync(string key, IssueLog issues, Func<IssueLog, CancellationToken, Task<T>> load, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(load);
        await _gate.WaitAsync(ct);
        try
        {
            if (_key == key && (Volatile.Read(ref _strong) ?? (_weak is { } weak && weak.TryGetTarget(out var alive) ? alive : null)) is { } hit)
            {
                Replay(_issues, issues);
                return hit;
            }

            // The previous result goes before the new one is loaded.
            (_key, _strong, _weak, _issues) = (null, null, null, []);
            var log = new IssueLog();
            T value;
            try
            {
                value = await load(log, ct);
            }
            finally
            {
                Replay(log.Issues, issues);
            }

            Loads++;
            (_key, _weak, _issues) = (key, new WeakReference<T>(value), [.. log.Issues]);
            Volatile.Write(ref _strong, value);
            if (!_watching)
            {
                _watching = true;
                _ = new PressureWatch(new WeakReference<RunMemo<T>>(this));
                RunMemo.Register(this);
            }

            return value;
        }
        finally
        {
            _gate.Release();
        }
    }

    /// <summary>
    /// Keeps the result only while some caller still uses it (what a collection under memory pressure does, and the run
    /// past its last reader, <see cref="RunMemo.LetGoAll"/>). Returns whether a result was held.
    /// </summary>
    public bool LetGo() => Interlocked.Exchange(ref _strong, null) is not null;

    public void Dispose() => _gate.Dispose();

    private static void Replay(IReadOnlyList<BuildIssue> from, IssueLog to)
    {
        foreach (var issue in from)
        {
            switch (issue.Severity)
            {
                case IssueSeverity.Error:
                    to.Error(issue.Code, issue.Message, issue.Context);
                    break;
                case IssueSeverity.Warning:
                    to.Warning(issue.Code, issue.Message, issue.Context);
                    break;
                default:
                    to.Info(issue.Code, issue.Message, issue.Context);
                    break;
            }
        }
    }

    /// <summary>
    /// Runs after garbage collections (the runtime's own pattern for trimming pools): an unreachable object whose finalizer
    /// checks the memory and registers itself again, until its memo is gone.
    /// </summary>
    private sealed class PressureWatch(WeakReference<RunMemo<T>> memo)
    {
        ~PressureWatch()
        {
            if (!memo.TryGetTarget(out var owner))
            {
                return;
            }

            var info = GC.GetGCMemoryInfo();
            if (RunMemo.UnderPressure(info.HeapSizeBytes, info.TotalAvailableMemoryBytes, info.MemoryLoadBytes, info.HighMemoryLoadThresholdBytes))
            {
                owner.LetGo();
            }

            if (!Environment.HasShutdownStarted)
            {
                GC.ReRegisterForFinalize(this);
            }
        }
    }
}

/// <summary>A <see cref="RunMemo{T}"/> as <see cref="RunMemo.LetGoAll"/> sees it.</summary>
internal interface IRunMemo
{
    bool LetGo();
}
