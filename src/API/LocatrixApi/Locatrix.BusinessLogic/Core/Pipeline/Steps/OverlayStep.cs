using System.Diagnostics;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// A map overlay (ADR-0013): stations, events or areas, built within its country's frame and published with the sources
/// it read. Kept when its code, geography, frame, build year and source files are unchanged (ADR-0038).
/// </summary>
public sealed class OverlayStep(IOverlayBuilder builder) : IPipelineStep
{
    public string Id => builder.OverlayId;

    public PipelinePhase Phase => PipelinePhase.Overlays;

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
        var bbox = context.BoundariesOf(geography.CountryCode).Bbox;
        var parts = new FingerprintParts(StepCode.HashOf(builder.GetType()), context.GeographyHashes[geography.CountryCode])
        {
            // A spec-file overlay (kind points, ADR-0061) is rebuilt when its file changes; null for a bespoke builder.
            Spec = StepFingerprint.SpecHash(Id),
            // What an overlay reads besides its sources: the country's frame and the build's year (weather stations).
            Other = new Dictionary<string, string>(StringComparer.Ordinal)
            {
                ["bbox"] = bbox is null ? "-" : string.Join(",", bbox.Select(v => v.ToString("R", CultureInfo.InvariantCulture))),
                ["year"] = context.BuildTime.Year.ToString(CultureInfo.InvariantCulture),
            },
        };
        var previousEntry = context.PreviousOverlay(Id);
        var (kept, reason, runIssue) = await context.Executor.KeepAsync(Id, parts, FilesOf(previousEntry), ct,
            owned: new PublishedParts(() => FilesOf(previousEntry), context.PartHasher));
        if (kept)
        {
            context.Overlays.Add(previousEntry!);
            return;
        }

        using var requests = RawRequestLog.Begin(refresh: context.Freshness?.Refreshes(Id) == true);
        var issues = new IssueLog();
        if (runIssue is not null)
        {
            issues.Info(runIssue.Code, runIssue.Message);
        }

        var overlayContext = new OverlayContext(context.Raw, geography, issues, bbox, context.BuildTime, context.PackOf(builder));
        var timer = Stopwatch.StartNew();
        OverlayInfo? entry = null;
        context.Logger.LogInformation("Building overlay {OverlayId} ({Reason})", Id, reason);
        var skipped = false;
        var published = await StepExecutor.TryAsync(issues, async () =>
        {
            OverlayBuildOutput output;
            try
            {
                output = await builder.BuildAsync(overlayContext, ct);
            }
            catch (OverlaySkippedException skip)
            {
                issues.Info(skip.Code, skip.Message);
                skipped = true;
                return;
            }

            // A points file's declared range checks (ADR-0055 amendment): each number property of each feature is one value.
            if (builder is IDeclaresChecks { Checks: { } declared })
            {
                SpecChecks.Run(declared, FeatureValues(output.Features), geography, issues);
            }

            entry = context.Publisher.PublishOverlay(Id, output, issues, geography, context.Previous, context.BuildTime);
        }, ex => context.Logger.LogError(ex, "Overlay {OverlayId} failed.", Id), ct);
        if (!published)
        {
            entry = context.Publisher.PublishOverlay(Id, null, issues, geography, context.Previous, context.BuildTime);
        }

        if (entry is not null)
        {
            context.Overlays.Add(entry);
        }

        var step = new BuildStepResult(Id, "overlay", entry?.Status ?? (skipped ? DatasetStatus.Published : DatasetStatus.Failed), context.BuildTime, timer.ElapsedMilliseconds,
            overlayContext.RowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.FeatureCount : 0, issues.Issues);
        context.Steps.Add(StepExecutor.WithInputs(StepExecutor.WithSources(step, requests.Log, context.Freshness), parts, requests.Log, context.BuildTime,
            () => context.PartHasher.Hash(FilesOf(entry), ct)));
    }

    /// <summary>An overlay's published files: its features and, when it has them, its tiles.</summary>
    private static IReadOnlyList<string> FilesOf(OverlayInfo? entry) =>
        entry is null ? [] : [entry.Path, .. entry.Tiles is { } t ? new[] { t.Path } : []];

    /// <summary>The number properties of the features as observations (indicator = property id, place = feature id, no period).</summary>
    public static IReadOnlyList<Observation> FeatureValues(IReadOnlyList<OverlayFeature> features)
    {
        ArgumentNullException.ThrowIfNull(features);
        return
        [
            .. features.SelectMany(f => f.Properties
                .Where(p => p.Value is double or int or long or decimal or float)
                .Select(p => new Observation(p.Key, f.Id, "", Convert.ToDouble(p.Value, CultureInfo.InvariantCulture)))),
        ];
    }
}
