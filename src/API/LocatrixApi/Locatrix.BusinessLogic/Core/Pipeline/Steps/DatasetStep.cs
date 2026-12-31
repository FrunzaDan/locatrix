using System.Diagnostics;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Specs;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// A source dataset: its builder run against its country's geography, the checks its spec file declares (ADR-0055), and
/// the result published with the sources it read. Kept when its code, spec, geography and source files are unchanged
/// (ADR-0038). Publishing is part of the step: what it throws fails this dataset only.
/// </summary>
public sealed class DatasetStep(IDatasetBuilder builder, SpecChecks specChecks) : IPipelineStep
{
    public string Id => builder.DatasetId;

    public PipelinePhase Phase => PipelinePhase.Datasets;

    public bool Active => true;

    public bool ChecksSources => true;


    /// <summary>The code hash its fingerprint records: its builder's module.</summary>

    public string? CodeHash => StepCode.HashOf(builder.GetType());

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Selection.Includes(Id))
        {
            return;
        }

        context.BuiltIds.Add(Id);
        var geography = context.GeographyOf(builder);
        var parts = new FingerprintParts(StepCode.HashOf(builder.GetType()), context.GeographyHashes[geography.CountryCode])
        {
            Spec = StepFingerprint.SpecHash(Id),
        };
        var previousEntry = context.PreviousDataset(Id);
        var (kept, reason, runIssue) = await context.Executor.KeepAsync(Id, parts, previousEntry is null ? [] : [previousEntry.ObservationsPath], ct,
            () => context.PublishedProblem(previousEntry!), context.DatasetParts(() => previousEntry));
        if (kept)
        {
            context.Datasets.Add(previousEntry!);
            return;
        }

        context.RanIds.Add(Id);
        var issues = new IssueLog();
        if (runIssue is not null)
        {
            issues.Info(runIssue.Code, runIssue.Message);
        }

        var buildContext = new BuildContext(context.Raw, geography, issues, context.PackOf(builder));
        var timer = Stopwatch.StartNew();
        context.Logger.LogInformation("Building dataset {DatasetId} ({Reason})", Id, reason);
        using var requests = RawRequestLog.Begin(refresh: context.Freshness?.Refreshes(Id) == true);
        var published = await StepExecutor.TryAsync(issues, async () =>
        {
            var output = await builder.BuildAsync(buildContext, ct);
            CheckDeclaredIndicators(Id, builder.IndicatorIds, output.Dataset);
            // The checks its spec file declares (ADR-0055): issues only, the values are published as built.
            specChecks.Run(Id, output.Observations, buildContext.Geography, issues);
            SpecChecks.RegionsBetweenCounties(output.Dataset.Indicators, output.Observations, buildContext.Geography, issues);
            // A code builder declares the same checks through IDeclaresChecks, run by the same code (ADR-0055 amendment).
            if (builder is IDeclaresChecks { Checks: { } declared })
            {
                SpecChecks.Run(declared, output.Observations, buildContext.Geography, issues);
            }
            context.Executor.PublishDataset(Id, output, issues, timer, buildContext.RowsRead, buildContext.Geography);
        }, ex => context.Logger.LogError(ex, "Dataset {DatasetId} failed.", Id), ct);
        if (!published)
        {
            context.Executor.PublishDataset(Id, null, issues, timer, buildContext.RowsRead, buildContext.Geography);
        }

        var publishedParts = context.DatasetParts(() => context.CurrentDataset(Id));
        context.Steps[^1] = StepExecutor.WithInputs(
            StepExecutor.WithSources(context.Steps[^1], requests.Log, context.Freshness), parts, requests.Log, context.BuildTime,
            () => publishedParts.Hasher.Hash(publishedParts.Paths(), ct));
    }

    /// <summary>A builder publishes only the indicators it declares, so the start-up check of ratio inputs stays true.</summary>
    public static void CheckDeclaredIndicators(string datasetId, IReadOnlyCollection<string> declared, DatasetDraft draft)
    {
        ArgumentNullException.ThrowIfNull(declared);
        ArgumentNullException.ThrowIfNull(draft);
        var undeclared = draft.Indicators.Select(i => i.Id).Where(id => !declared.Contains(id, StringComparer.Ordinal)).ToList();
        if (undeclared.Count > 0)
        {
            throw new InvalidDataException(
                $"{datasetId}: the draft has indicators its builder does not declare in IndicatorIds: {string.Join(", ", undeclared)}.");
        }
    }
}
