using Locatrix.Domain.Build;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>The runner's summary lines: what a run selects before it builds, and its steps and timings after.</summary>
public static class PipelineLog
{
    /// <summary>How many steps the timing table lists.</summary>
    private const int SlowestSteps = 15;

    /// <summary>The <c>--changed</c> check of each source, the requested steps, and the dependents added or left out.</summary>
    public static void Selection(ILogger logger, PipelineOptions options, StepSelection selection, FreshnessPlan? freshness)
    {
        ArgumentNullException.ThrowIfNull(logger);
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(selection);
        foreach (var (id, f) in freshness?.Steps ?? new Dictionary<string, StepFreshness>())
        {
            logger.LogInformation("{Id,-34} changed {Changed,-7} {Run,-4} {Reason}", id, f.Changed, f.Ran ? "run" : "skip", f.Reason);
            foreach (var c in f.Sources)
            {
                logger.LogInformation("    {Kind,-11} {Source,-40} built {Built}  live {Live}  {Changed}{Error}",
                    c.Kind, c.Id.Length > 40 ? c.Id[..37] + "..." : c.Id, c.Built ?? "-", c.Live ?? "-", c.Changed, c.Error is null ? "" : $" ({c.Error})");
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
