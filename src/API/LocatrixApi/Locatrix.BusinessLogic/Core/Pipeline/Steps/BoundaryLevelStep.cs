using System.Diagnostics;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Build;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline.Steps;

/// <summary>
/// One boundary level of a country (ADR-0034): always considered, kept when its code, geography and source files are
/// unchanged and its published files have the bytes recorded (<see cref="BoundaryInputs"/>, ADR-0038 2026-12-14
/// amendment), else built and published, its files recorded with their SHA-256. A level that fails keeps its previously published
/// file, source and tiles; the framing level sets the country's bbox.
/// </summary>
public sealed class BoundaryLevelStep(ICountryPack pack, IBoundarySource source, string id) : IPipelineStep
{
    public string Id => id;

    public PipelinePhase Phase => PipelinePhase.Boundaries;

    public bool Active => true;


    /// <summary>The code hash its fingerprint records: kept by its own check (BoundaryInputs).</summary>

    public string? CodeHash => null;

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var geography = context.Geographies[pack.Code];
        var previousCountry = context.Previous?.Countries.FirstOrDefault(c => c.Code == geography.CountryCode);
        var levels = context.BoundariesOf(pack.Code);

        var level = source.Level;
        var issues = new IssueLog();
        var timer = Stopwatch.StartNew();
        var publisher = context.Publisher;

        // Unchanged code, geography, source files and published bytes: keep the published files (ADR-0034, ADR-0038
        // 2026-12-14 amendment); the fallback below lists them.
        var decision = await BoundaryInputs.UnchangedAsync(context.PreviousReport?.Steps.FirstOrDefault(s => s.Id == Id),
            context.Options.Force || context.Options.OnlyIds?.Contains(Id) == true,
            geography, level, previousCountry, context.Raw, publisher.Exists, context.BuildTime, ct,
            keepByRequest: context.Options.KeepsByRequest(Id), hasher: context.PartHasher);
        if (decision.Kept is { } unchanged)
        {
            context.Steps.Add(unchanged);
            context.Logger.LogInformation("Boundaries {StepId} unchanged: published files kept", Id);
        }
        else
        {
            // A file cut short or edited is deleted first: a failed rebuild then leaves no damaged file published.
            foreach (var damaged in decision.Damaged)
            {
                context.Logger.LogWarning("{StepId}: deleting {File}, changed since it was published, so the step writes it again", Id, damaged);
                publisher.DeleteArtifact(damaged);
            }

            if (decision.RunIssue is { } runIssue)
            {
                issues.Info(runIssue.Code, runIssue.Message);
            }

            context.Logger.LogInformation("Building boundaries {StepId} ({Reason})", Id, decision.Reason);
            try
            {
                using var requests = RawRequestLog.Begin();
                var artifact = await source.BuildAsync(geography, issues, ct);
                var inputs = BoundaryInputs.Record(geography, requests.Log.Requests, context.BuildTime);
                if (!issues.HasErrors)
                {
                    levels.Files[level] = publisher.PublishBoundaries(geography.CountryCode, artifact, issues);
                    levels.Sources[level] = artifact.SourceId;
                    if (artifact.Tiles is { } tiles)
                    {
                        levels.Tiles[level] = publisher.PublishBoundaryTiles(geography.CountryCode, level, tiles, issues);
                    }

                    if (source.FramesCountry)
                    {
                        levels.Bbox = artifact.Bbox;
                    }

                    // Every file the level published, with its SHA-256: the next build re-hashes them, and the place files
                    // and clusters follow these bytes (BoundaryInputs.PublishedVersion).
                    string[] published = levels.Tiles.GetValueOrDefault(level) is { } written
                        ? [levels.Files[level], written.Path, written.BoundsPath]
                        : [levels.Files[level]];
                    inputs = inputs with { Outputs = context.PartHasher.Hash(published, ct) };
                }

                var step = StepExecutor.Step(Id, "boundaries", issues, context.BuildTime, timer, artifact.FeatureCount, issues.HasErrors ? 0 : artifact.FeatureCount);
                context.Steps.Add(issues.HasErrors ? step : step with { Inputs = inputs });
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                context.Steps.Add(StepExecutor.Step(Id, "boundaries", issues, context.BuildTime, timer, 0, 0));
                context.Logger.LogError(ex, "Boundary build {StepId} failed.", Id);
            }
        }

        KeepPublished(levels, level, geography.CountryCode, previousCountry, publisher.Exists);
    }

    /// <summary>A level not published in this run keeps its previous file, source and tiles when they are still there.</summary>
    private static void KeepPublished(
        BoundaryLevels levels, string level, string countryCode, Domain.Catalog.CountryInfo? previousCountry, Func<string, bool> exists)
    {
        var file = $"geo/{countryCode}/boundaries-{level}.geojson";
        if (levels.Files.ContainsKey(level) || !exists(file))
        {
            return;
        }

        levels.Files[level] = file;
        // Catalogs written before BoundarySources existed deserialize it as null.
        if (previousCountry?.BoundarySources is { } previousSources && previousSources.TryGetValue(level, out var previousSource))
        {
            levels.Sources[level] = previousSource;
        }

        // Its tiles too, when the previous build published them (ADR-0016 amendment).
        if (previousCountry?.BoundaryTiles?.GetValueOrDefault(level) is { } previousTiles
            && exists(previousTiles.Path) && exists(previousTiles.BoundsPath))
        {
            levels.Tiles[level] = previousTiles;
        }
    }
}
