using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>Which rule <c>build --changed</c> applies to a step whose sources cannot all be checked (ADR-0034).</summary>
public enum ChangedMode
{
    /// <summary>No change detection: the steps asked for run.</summary>
    Off,

    /// <summary><c>--changed</c>: a step runs when a source changed or cannot be checked ("unknown" is rebuilt).</summary>
    UnknownRuns,

    /// <summary><c>--changed=strict</c>: a step runs only when a source is known to have changed.</summary>
    Strict,
}

/// <summary>The outcome of checking every candidate step: which run, and the freshness to record for each.</summary>
public sealed record FreshnessPlan(IReadOnlyDictionary<string, StepFreshness> Steps)
{
    public IReadOnlySet<string> ToRun { get; init; } =
        Steps.Where(s => s.Value.Ran).Select(s => s.Key).ToHashSet(StringComparer.Ordinal);

    public StepFreshness? For(string stepId) => Steps.GetValueOrDefault(stepId);

    /// <summary>
    /// The plan with the steps whose code changed (<see cref="CodeChanges"/>) run too: a checked step that its sources
    /// would skip runs, its reason saying so; <see cref="ToRun"/> holds every code-changed id, checked or not (a derived
    /// dataset, the place files, a product).
    /// </summary>
    public FreshnessPlan WithCodeChanges(IReadOnlyDictionary<string, string> codeChanged)
    {
        ArgumentNullException.ThrowIfNull(codeChanged);
        if (codeChanged.Count == 0)
        {
            return this;
        }

        var steps = Steps.ToDictionary(
            s => s.Key,
            s => codeChanged.TryGetValue(s.Key, out var why) && !s.Value.Ran ? s.Value with { Ran = true, Reason = $"Runs for its code: {why}. Its sources: {s.Value.Reason}" } : s.Value,
            StringComparer.Ordinal);
        return new FreshnessPlan(steps) { ToRun = Steps.Where(s => s.Value.Ran).Select(s => s.Key).Concat(codeChanged.Keys).ToHashSet(StringComparer.Ordinal) };
    }
}

/// <summary>
/// <c>build --changed</c> (ADR-0034): asks each source of a step for its own "last modified" (the same small metadata
/// request the step made, or a HEAD request for a dated file) and compares it with what the step's last build recorded.
/// </summary>
public sealed class SourceFreshness(IRemoteFiles remote)
{
    private readonly Dictionary<(string Kind, string Url), (string? Live, string? Error)> _probed = [];

    /// <param name="rareIds">Steps marked <see cref="IRareStep"/>: decided by their probed sources alone.</param>
    public async Task<FreshnessPlan> CheckAsync(
        IEnumerable<string> candidateIds, BuildReport? previous, ChangedMode mode, DateTimeOffset checkedAt, CancellationToken ct,
        IReadOnlySet<string>? rareIds = null)
    {
        ArgumentNullException.ThrowIfNull(candidateIds);
        var steps = new Dictionary<string, StepFreshness>(StringComparer.Ordinal);
        foreach (var id in candidateIds)
        {
            var step = previous?.Steps.FirstOrDefault(s => s.Id == id);
            var checks = new List<SourceCheck>();
            foreach (var version in step?.Sources?.Versions ?? [])
            {
                var (live, error) = await ProbeAsync(version, ct);
                checks.Add(Compare(version, live, error));
            }

            steps[id] = Decide(step, checks, mode, checkedAt, rareIds?.Contains(id) == true);
        }

        return new FreshnessPlan(steps);
    }

    /// <summary>
    /// The rule for one step. Never built, failed or stale last time: it runs (a retry). No sources recorded: unknown.
    /// Otherwise "yes" if any source changed, "unknown" if any source or request cannot be dated, else "no". "Yes" runs,
    /// "no" does not, "unknown" runs unless the mode is strict. A <paramref name="rare"/> step (<see cref="IRareStep"/>) with
    /// at least one probed source ignores its requests without a date: its probed sources decide.
    /// </summary>
    public static StepFreshness Decide(
        BuildStepResult? previous, IReadOnlyList<SourceCheck> checks, ChangedMode mode, DateTimeOffset checkedAt, bool rare = false)
    {
        ArgumentNullException.ThrowIfNull(checks);
        var strict = mode == ChangedMode.Strict;
        if (previous is null)
        {
            return new StepFreshness(checkedAt, FreshnessStates.Unknown, true, "Never built: no previous build to compare with.", checks);
        }

        if (previous.Status is DatasetStatus.Failed or DatasetStatus.Stale)
        {
            return new StepFreshness(checkedAt, FreshnessStates.Unknown, true, $"Its last build was {previous.Status}: built again.", checks);
        }

        if (previous.Sources is not { } sources)
        {
            return new StepFreshness(checkedAt, FreshnessStates.Unknown, !strict,
                "Its last build recorded no sources (built before change detection, or it read none).", checks);
        }

        var changed = checks.Where(c => c.Changed == FreshnessStates.Yes).ToList();
        if (changed.Count > 0)
        {
            return new StepFreshness(checkedAt, FreshnessStates.Yes, true,
                "Changed: " + string.Join(", ", changed.Select(c => $"{c.Id} ({c.Built ?? "?"} → {c.Live})")), checks);
        }

        var unknown = checks.Where(c => c.Changed == FreshnessStates.Unknown).Select(c => c.Id).ToList();
        var rareProbed = rare && sources.Versions.Count > 0;
        if (sources.Unprobed > 0 && !rareProbed)
        {
            unknown.Add($"{sources.Unprobed} request(s) without a date, e.g. {string.Join(", ", sources.UnprobedExamples.Take(2))}");
        }

        if (unknown.Count > 0)
        {
            return new StepFreshness(checkedAt, FreshnessStates.Unknown, !strict,
                $"Cannot tell: {string.Join("; ", unknown)}" + (strict ? " (strict: not built)." : "."), checks);
        }

        return new StepFreshness(checkedAt, FreshnessStates.No, false,
            checks.Count == 0 ? "No source to check."
            : rareProbed && sources.Unprobed > 0
                ? $"No source changed since its last build (a rarely changing step: its {sources.Unprobed} request(s) without a date are checked by its fingerprint on a plain build)."
                : "No source changed since its last build.", checks);
    }

    public static SourceCheck Compare(SourceVersion version, string? live, string? error)
    {
        ArgumentNullException.ThrowIfNull(version);
        var changed = version.LastModified is null || live is null ? FreshnessStates.Unknown
            : string.Equals(version.LastModified, live, StringComparison.Ordinal) ? FreshnessStates.No
            : FreshnessStates.Yes;
        error ??= live is null ? "The source gave no date." : version.LastModified is null ? "The last build saw no date." : null;
        return new SourceCheck(version.Kind, version.Id, version.LastModified, live, changed, changed == FreshnessStates.Unknown ? error : null);
    }

    private async Task<(string? Live, string? Error)> ProbeAsync(SourceVersion version, CancellationToken ct)
    {
        var key = (version.Kind, version.Url);
        if (_probed.TryGetValue(key, out var known))
        {
            return known;
        }

        (string? Live, string? Error) result;
        try
        {
            result = version.Kind == SourceKinds.Http
                ? ((await remote.HeadAsync(version.Url, ct)).LastModified, null)
                : (SourceVersions.MarkerOf(version.Kind, await remote.GetAsync(version.Url, ct)), null);
        }
        catch (Exception ex) when (!ct.IsCancellationRequested && ex is SourceUnavailableException or HttpRequestException or IOException
                                       or InvalidDataException or TaskCanceledException)
        {
            result = (null, ex.Message);
        }

        _probed[key] = result;
        return result;
    }
}
