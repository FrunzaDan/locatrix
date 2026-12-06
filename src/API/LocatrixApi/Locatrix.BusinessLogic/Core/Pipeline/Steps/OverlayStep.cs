using System.Diagnostics;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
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
        var (kept, reason) = await context.Executor.KeepAsync(Id, parts,
            previousEntry is null ? [] : [previousEntry.Path, .. previousEntry.Tiles is { } t ? new[] { t.Path } : []], ct);
        if (kept)
        {
            context.Overlays.Add(previousEntry!);
            return;
        }

        using var requests = RawRequestLog.Begin(refresh: context.Freshness is not null);
        var issues = new IssueLog();
        var overlayContext = new OverlayContext(context.Raw, geography, issues, bbox, context.BuildTime, context.PackOf(builder));
        var timer = Stopwatch.StartNew();
        OverlayInfo? entry = null;
        context.Logger.LogInformation("Building overlay {OverlayId} ({Reason})", Id, reason);
        var published = await StepExecutor.TryAsync(issues, async () =>
        {
            var output = await builder.BuildAsync(overlayContext, ct);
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

        var step = new BuildStepResult(Id, "overlay", entry?.Status ?? DatasetStatus.Failed, context.BuildTime, timer.ElapsedMilliseconds,
            overlayContext.RowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.FeatureCount : 0, issues.Issues);
        context.Steps.Add(StepExecutor.WithInputs(StepExecutor.WithSources(step, requests.Log, context.Freshness), parts, requests.Log, context.BuildTime));
    }
}
