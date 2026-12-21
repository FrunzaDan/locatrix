using Locatrix.Domain.Build;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>The runner's summary lines: what a run selects before it builds, and its steps and timings after.</summary>
public static class PipelineLog
{
    /// <summary>How many steps the timing table lists.</summary>
    private const int SlowestSteps = 15;

    /// <summary>
    /// The <c>--changed</c> check of each source, the steps not checked with the reason and the command that refreshes them, the steps it selects for their code (<paramref name="codeChanged"/>, with the
    /// reason), the requested steps, and the dependents added or left out.
    /// </summary>
    public static void Selection(
        ILogger logger, PipelineOptions options, StepSelection selection, FreshnessPlan? freshness, IReadOnlyDictionary<string, string>? codeChanged = null)
    {
        ArgumentNullException.ThrowIfNull(logger);
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(selection);
        foreach (var (id, f) in freshness?.Steps ?? new Dictionary<string, StepFreshness>())
        {
            if (freshness!.NotChecked.Contains(id))
            {
                logger.LogInformation("{Id,-34} not checked     {Run,-4} {Reason}", id, f.Ran ? "run" : "skip", f.Reason);
                continue;
            }

            logger.LogInformation("{Id,-34} changed {Changed,-7} {Run,-4} {Reason}", id, f.Changed, f.Ran ? "run" : "skip", f.Reason);
            foreach (var c in f.Sources)
            {
                logger.LogInformation("    {Kind,-11} {Source,-40} built {Built}  live {Live}  {Changed}{Error}",
                    c.Kind, c.Id.Length > 40 ? c.Id[..37] + "..." : c.Id, c.Built ?? "-", c.Live ?? "-", c.Changed, c.Error is null ? "" : $" ({c.Error})");
            }
        }

        if (codeChanged is { Count: > 0 })
        {
            logger.LogInformation("Code changed: {Count} step(s) run for their code, as a plain build would run them:", codeChanged.Count);
            foreach (var (id, why) in codeChanged.OrderBy(c => c.Key, StringComparer.Ordinal))
            {
                logger.LogInformation("{Id,-34} run  {Reason}", id, why);
            }
        }

        if (selection.Requested is { } requested)
        {
            logger.LogInformation("Building {Count} requested step(s){DryRun}: {Ids}", requested.Count, options.DryRun ? " (dry run: nothing is built)" : "",
                requested.Count == 0 ? "(none)" : string.Join(", ", requested.Order(StringComparer.Ordinal)));
        }

        if (selection.Dependents.Count > 0)
        {
            logger.LogInformation("Also rebuilding {Count} dependent step(s) (derived datasets, place files, checks, links; --no-dependents skips them): {Ids}",
                selection.Dependents.Count, string.Join(", ", selection.Dependents));
        }

        if (selection.NotRebuilt.Count > 0)
        {
            logger.LogWarning("--no-dependents: {Count} step(s) that read a rebuilt dataset keep their published files: {Ids}",
                selection.NotRebuilt.Count, string.Join(", ", selection.NotRebuilt));
        }
    }

    /// <summary>
    /// The dry run's code check (ADR-0071): of the previous report's steps with a recorded code hash, how many have code
    /// that is no longer any current module's (so a plain build runs them) and how many have the same code (kept if their
    /// spec, geography, inputs and source files are unchanged too); the boundary levels follow the shared code. Steps named
    /// in <c>--keep</c> are counted apart. Returns the ids whose code changed.
    /// </summary>
    public static IReadOnlyList<string> CodeCheck(ILogger logger, BuildReport? previous, IReadOnlySet<string> currentHashes, IReadOnlySet<string>? keep)
    {
        ArgumentNullException.ThrowIfNull(logger);
        ArgumentNullException.ThrowIfNull(currentHashes);
        if (previous is null)
        {
            logger.LogInformation("Code check: no previous build report, every step runs.");
            return [];
        }

        var recorded = previous.Steps.Where(s => s.Inputs?.Code is not null).ToList();
        var changed = recorded.Where(s => !currentHashes.Contains(s.Inputs!.Code!)).Select(s => s.Id).ToList();
        var kept = changed.Where(id => keep?.Contains(id) == true).ToList();
        var runs = changed.Except(kept, StringComparer.Ordinal).ToList();
        logger.LogInformation(
            "Code check: {Changed} of {Recorded} step(s) have changed code and run in a plain build{Sample}{Kept}; {Same} have the same code (kept if nothing else changed)",
            runs.Count, recorded.Count, runs.Count == 0 ? "" : " (" + string.Join(", ", runs.Take(12)) + (runs.Count > 12 ? $" and {runs.Count - 12} more" : "") + ")",
            kept.Count == 0 ? "" : $"; {kept.Count} more kept by --keep", recorded.Count - changed.Count);
        return changed;
    }

    /// <summary>
    /// What the keep check's re-hash of the published files cost in this run (ADR-0038, 2026-12-14 amendment): files,
    /// megabytes and wall time (files are hashed in parallel within a step).
    /// </summary>
    public static void PartCheck(ILogger logger, PartHasher hasher)
    {
        ArgumentNullException.ThrowIfNull(logger);
        ArgumentNullException.ThrowIfNull(hasher);
        logger.LogInformation("Published files hashed (keep check and new records): {Files} file(s), {Megabytes:F0} MB in {Seconds:F2} s",
            hasher.Files, hasher.Bytes / (1024.0 * 1024.0), hasher.Elapsed.TotalSeconds);
    }

    /// <summary>
    /// The CLI's last lines: each step's status and counts, how many steps ran, were kept by their fingerprint and were not
    /// selected (<c>--only</c>), the wall time, and the slowest steps with their status (from the report's steps).
    /// </summary>
    public static void Summary(ILogger logger, IReadOnlyList<BuildStepResult> steps, DateTimeOffset buildTime, TimeSpan wall)
    {
        ArgumentNullException.ThrowIfNull(logger);
        ArgumentNullException.ThrowIfNull(steps);
        foreach (var s in steps)
        {
            logger.LogInformation("{Id,-28} {Status,-10} rows read {Read,7}  published {Published,7}  issues {Issues}",
                s.Id, s.KeptSince is null ? s.Status : "kept", s.RowsRead, s.RowsPublished, s.Issues.Count);
        }

        var thisRun = steps.Where(s => s.StartedAt == buildTime).ToList();
        var kept = thisRun.Count(s => s.KeptSince is not null);
        logger.LogInformation("{Ran} step(s) ran, {Kept} kept unchanged (ADR-0038), {NotSelected} not selected; {Seconds:F1} s in all. Slowest steps:",
            thisRun.Count - kept, kept, steps.Count - thisRun.Count, wall.TotalSeconds);
        foreach (var s in steps.OrderByDescending(s => s.DurationMs).ThenBy(s => s.Id, StringComparer.Ordinal).Take(SlowestSteps))
        {
            logger.LogInformation("  {Id,-36} {Status,-10} {Seconds,8:F1} s", s.Id, s.KeptSince is null ? s.Status : "kept", s.DurationMs / 1000.0);
        }
    }
}
