using System.Diagnostics;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// What every step shares (ADR-0059): keep or run by its fingerprint (ADR-0038), a throw failing that step only
/// (<c>build.failed</c>, the run goes on to its report and catalog), publishing a dataset with its report entry, the
/// fingerprint and sources recorded on a step that ran, and the "valid until" check of sources that state one.
/// </summary>
public sealed class StepExecutor(StepContext run)
{
    /// <summary>
    /// Whether a selected step whose inputs are unchanged keeps its published files and report entry (then added to the
    /// report), unless <c>--force</c> or it was asked for by name; a step named in <c>--keep</c> keeps them whatever changed
    /// (<see cref="StepFingerprint.KeepByRequest"/>, ADR-0071). The reason is what the log says either way; the issue, when
    /// there is one, goes into the report entry of the step that runs (a published file found missing or changed).
    /// </summary>
    /// <param name="owned">Every file the step publishes, re-hashed by the keep check (ADR-0038, 2026-12-14 amendment).</param>
    public async Task<(bool Kept, string Reason, BuildIssue? RunIssue)> KeepAsync(
        string id, FingerprintParts parts, IReadOnlyList<string> publishedFiles, CancellationToken ct, Func<string?>? publishedProblem = null,
        PublishedParts? owned = null)
    {
        if (run.Options.KeepsByRequest(id))
        {
            var byRequest = StepFingerprint.KeepByRequest(
                run.PreviousReport?.Steps.FirstOrDefault(s => s.Id == id), publishedFiles, run.Publisher.Exists, run.BuildTime, publishedProblem);
            if (byRequest.Kept is { } keptByRequest)
            {
                run.Steps.Add(WithFreshness(keptByRequest, run.Freshness));
                run.Logger.LogWarning("{Id} {Reason}", id, byRequest.Reason);
                return (true, byRequest.Reason, null);
            }

            run.Logger.LogWarning("{Id}: {Reason}; it runs as usual.", id, byRequest.Reason);
        }

        if (!run.Options.MayKeep(run.Selection, id))
        {
            return (false, run.Options.Force ? "--force" : "asked for", null);
        }

        var decision = await StepFingerprint.DecideAsync(
            run.PreviousReport?.Steps.FirstOrDefault(s => s.Id == id), parts, run.Raw, publishedFiles, run.Publisher.Exists, run.BuildTime, ct, publishedProblem,
            owned);
        if (decision.Kept is not { } kept)
        {
            // A published file cut short or edited is deleted first: a writer that skips a file whose version it already
            // has (the place files) then writes it whole again.
            foreach (var damaged in decision.Damaged)
            {
                run.Logger.LogWarning("{Id}: deleting {File}, changed since it was published, so the step writes it again", id, damaged);
                run.Publisher.DeleteArtifact(damaged);
            }

            return (false, decision.Reason, decision.RunIssue);
        }

        run.Steps.Add(WithFreshness(kept, run.Freshness));
        run.Logger.LogInformation("{Id} {Reason}", id, decision.Reason);
        return (true, decision.Reason, null);
    }

    /// <summary>Whether the step is selected; when it is not, its previous report entry is carried into this report.</summary>
    public bool SelectOrCarry(string id)
    {
        if (run.Selection.Includes(id))
        {
            return true;
        }

        run.Steps.AddRange(run.PreviousReport?.Steps.Where(s => s.Id == id).Select(s => WithFreshness(s, run.Freshness)) ?? []);
        return false;
    }

    /// <summary>
    /// Runs a step's work; a throw (not a cancellation) becomes a <c>build.failed</c> error in its issues and is logged.
    /// </summary>
    /// <returns>False when the work threw.</returns>
    public static async Task<bool> TryAsync(IssueLog issues, Func<Task> work, Action<Exception> logFailure, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(work);
        ArgumentNullException.ThrowIfNull(logFailure);
        try
        {
            await work();
            return true;
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            issues.Error(IssueCodes.BuildFailed, ex.Message);
            logFailure(ex);
            return false;
        }
    }

    /// <summary>
    /// The usual flow of a step with its own files (places, checks, links, representation, timetables): kept when its
    /// fingerprint is unchanged; otherwise run, a throw failing it, and its report entry recorded with its fingerprint
    /// and its sources. Under <c>--changed</c> only a step whose sources were checked, and not all found unchanged, asks for
    /// them again: a dependent, or a step that runs for its code alone, reads the cache as in a plain build
    /// (<see cref="FreshnessPlan.Refreshes"/>).
    /// </summary>
    public async Task KeepOrRunAsync(StepWork work, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(work);
        var owned = new PublishedParts(work.AllFiles ?? (() => work.Files), run.PartHasher);
        var (kept, reason, runIssue) = await KeepAsync(work.Id, work.Parts, work.Files, ct, owned: owned);
        if (kept)
        {
            return;
        }

        work.LogRunning(reason);
        using var requests = work.ReadsSources ? RawRequestLog.Begin(refresh: run.Freshness?.Refreshes(work.Id) == true) : null;
        var issues = new IssueLog();
        if (runIssue is not null)
        {
            issues.Info(runIssue.Code, runIssue.Message);
        }

        var timer = Stopwatch.StartNew();
        BuildStepResult? result = null;
        if (!await TryAsync(issues, async () => result = await work.Run(issues, ct), work.LogFailure, ct))
        {
            result = Step(work.Id, work.Kind, issues, run.BuildTime, timer, 0, 0);
        }

        // The step's own issues as given (a step that builds its entry from the log it was given carries them already).
        if (runIssue is not null && !result!.Issues.Any(i => i.Code == runIssue.Code))
        {
            result = result with { Issues = [.. result.Issues, runIssue] };
        }

        if (requests is not null)
        {
            result = WithSources(result!, requests.Log, run.Freshness);
        }

        run.Steps.Add(WithInputs(result!, work.Parts, requests?.Log, run.BuildTime, () => owned.Hasher.Hash(owned.Paths(), ct)));
    }

    /// <summary>
    /// Publishes a dataset (<paramref name="output"/> null when its build failed: the publisher then keeps the previous
    /// files as stale) and adds its catalog entry and report step.
    /// </summary>
    public void PublishDataset(string datasetId, DatasetBuildOutput? output, IssueLog issues, Stopwatch timer, int rowsRead, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(timer);
        var entry = run.Publisher.PublishDataset(new DatasetResult(datasetId, output, issues), geography, run.Previous, run.BuildTime);
        if (entry is not null)
        {
            run.Datasets.Add(entry);
        }

        var status = entry?.Status ?? DatasetStatus.Failed;
        run.Steps.Add(new BuildStepResult(datasetId, "dataset", status, run.BuildTime, timer.ElapsedMilliseconds,
            rowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.ObservationCount : 0, issues.Issues));
    }

    /// <summary>
    /// Replaces the validity issues of every report step whose builder knows its source's "valid until" date (kept, carried
    /// over or run: one rule), from the date in the cached package and the run's clock. The step keeps its status and files.
    /// </summary>
    /// <param name="checkedSteps">Each step id with its builder, in registration order (datasets, then overlays).</param>
    public static async Task CheckValidityAsync(
        List<BuildStepResult> steps, IEnumerable<(string Id, IValidityChecked Builder)> checkedSteps, IRawStore raw, ILogger logger,
        DateTimeOffset buildTime, Func<object, Task<GeographyReference>> geographyOf, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(steps);
        ArgumentNullException.ThrowIfNull(checkedSteps);
        ArgumentNullException.ThrowIfNull(geographyOf);
        var today = DateOnly.FromDateTime(buildTime.UtcDateTime);
        foreach (var checkedBuilder in checkedSteps)
        {
            var index = steps.FindIndex(s => s.Id == checkedBuilder.Id);
            if (index < 0)
            {
                continue;
            }

            SourceValidity? validity;
            try
            {
                validity = await checkedBuilder.Builder.ValidUntilAsync(raw, await geographyOf(checkedBuilder.Builder), ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning(ex, "The validity of {Id} could not be checked.", checkedBuilder.Id);
                // Only a step with published files has a validity to report; a step never published stays as it is.
                if (steps[index].Status is DatasetStatus.Published or DatasetStatus.Partial or DatasetStatus.Stale)
                {
                    steps[index] = ValidityCheck.ApplyUnknown(steps[index], ex.Message);
                }

                continue;
            }

            if (validity is not null)
            {
                logger.LogInformation("{Id}: {What} valid until {Until:yyyy-MM-dd} ({Days} days from {Today:yyyy-MM-dd}).",
                    checkedBuilder.Id, validity.What, validity.Until, validity.Until.DayNumber - today.DayNumber, today);
            }

            steps[index] = ValidityCheck.Apply(steps[index], validity, today);
        }
    }

    /// <summary>The steps that fail the run (exit code 1): failed, stale, or with an error.</summary>
    public static List<BuildStepResult> Failed(IEnumerable<BuildStepResult> steps) =>
        steps.Where(s => s.Status is DatasetStatus.Failed or DatasetStatus.Stale || s.Issues.Any(i => i.Severity == IssueSeverity.Error)).ToList();

    /// <summary>A step's report entry: failed when it has an error, else published.</summary>
    public static BuildStepResult Step(string id, string kind, IssueLog issues, DateTimeOffset start, Stopwatch timer, int read, int published)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(timer);
        return new(id, kind, issues.HasErrors ? DatasetStatus.Failed : DatasetStatus.Published, start, timer.ElapsedMilliseconds, read, published, issues.Issues);
    }

    /// <summary>A built step with the sources its requests read and, under <c>--changed</c>, its check.</summary>
    public static BuildStepResult WithSources(BuildStepResult step, RawRequestLog requests, FreshnessPlan? freshness)
    {
        ArgumentNullException.ThrowIfNull(step);
        ArgumentNullException.ThrowIfNull(requests);
        return step with { Sources = SourceVersions.From(requests.Requests), Freshness = freshness?.For(step.Id) ?? step.Freshness };
    }

    /// <summary>A step kept from the previous report, with this run's check when there was one.</summary>
    public static BuildStepResult WithFreshness(BuildStepResult step, FreshnessPlan? freshness) =>
        freshness?.For(step.Id) is { } checkedNow ? step with { Freshness = checkedNow } : step;

    /// <summary>
    /// A step that ran, with its fingerprint (ADR-0038) when it published: the requests are its own and those of a shared
    /// computation it reused. A failed or stale step records none, so the next build runs it again; nor does a step that
    /// went on without a file a request failed to get (<see cref="RawRequestLog.Unresolved"/>). With the files it published
    /// and their SHA-256 (<paramref name="outputs"/>, asked only when the fingerprint is recorded; ADR-0038 2026-12-14
    /// amendment), which the keep check of the next build re-hashes.
    /// </summary>
    public static BuildStepResult WithInputs(
        BuildStepResult step, FingerprintParts parts, RawRequestLog? requests, DateTimeOffset buildTime, Func<IReadOnlyList<OutputFile>>? outputs = null)
    {
        ArgumentNullException.ThrowIfNull(step);
        return step.Status is DatasetStatus.Published or DatasetStatus.Partial && (requests?.Unresolved.Count ?? 0) == 0
            ? step with
            {
                Inputs = StepFingerprint.Record(parts, [.. requests?.Requests ?? [], .. requests?.Shared ?? []], buildTime) with { Outputs = outputs?.Invoke() },
                KeptSince = null,
            }
            : step;
    }
}

/// <summary>A step's work for <see cref="StepExecutor.KeepOrRunAsync"/>.</summary>
/// <param name="Kind">The report step's kind (used for its failed entry).</param>
/// <param name="Files">The files the step publishes: a kept step must still find them.</param>
/// <param name="ReadsSources">Whether the step requests source files (its own request log records them for the fingerprint).</param>
/// <param name="LogRunning">The log line saying the step runs, with the reason.</param>
/// <param name="LogFailure">The log line of a throw.</param>
/// <param name="Run">The work: its report entry, with the issues it was given or its own.</param>
/// <remarks>
/// <see cref="AllFiles"/>: every file the step publishes, when <paramref name="Files"/> names only its main ones (the
/// place files: one country file listed, thousands written); the keep check re-hashes them (ADR-0038, 2026-12-14
/// amendment). Asked after the step ran and, the first time it is kept since the amendment, before.
/// </remarks>
public sealed record StepWork(
    string Id,
    string Kind,
    FingerprintParts Parts,
    IReadOnlyList<string> Files,
    bool ReadsSources,
    Action<string> LogRunning,
    Action<Exception> LogFailure,
    Func<IssueLog, CancellationToken, Task<BuildStepResult>> Run)
{
    public Func<IReadOnlyList<string>>? AllFiles { get; init; }
}
