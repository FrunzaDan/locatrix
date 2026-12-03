using System.Diagnostics;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Pipeline;

/// <param name="OnlyIds">
/// Build only these datasets and overlays (and the derived datasets that use any of them); null builds everything. Building
/// several ids in one run shares per-process caches, such as the flood analysis behind both flood artifacts (ADR-0017).
/// </param>
public sealed record PipelineOptions(IReadOnlySet<string>? OnlyIds)
{
    /// <summary>Whether a dataset or overlay id is part of this run.</summary>
    public bool Includes(string id) => OnlyIds is null || OnlyIds.Contains(id);

    /// <summary>Reads <c>--only a,b --only c</c> from the command line: {a, b, c}; without <c>--only</c>, everything.</summary>
    public static PipelineOptions FromArgs(IReadOnlyList<string> args)
    {
        ArgumentNullException.ThrowIfNull(args);
        HashSet<string>? ids = null;
        for (var i = 0; i < args.Count; i++)
        {
            if (args[i] == "--only")
            {
                ids ??= new HashSet<string>(StringComparer.Ordinal);
                if (i + 1 < args.Count)
                {
                    ids.UnionWith(args[i + 1].Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries));
                }
            }
        }

        return new PipelineOptions(ids);
    }
}

/// <summary>
/// Runs a full build: geography reference → boundaries → dataset builders → derived datasets → overlays → publish. Each step
/// is isolated; a failing dataset is reported and does not stop the others.
/// </summary>
public sealed class PipelineRunner(
    IRawStore raw,
    ArtifactPublisher publisher,
    BoundaryBuilder boundaryBuilder,
    UatBoundaryBuilder uatBoundaryBuilder,
    IEnumerable<IDatasetBuilder> builders,
    IEnumerable<IDerivedDatasetBuilder> derivedBuilders,
    IEnumerable<IOverlayBuilder> overlayBuilders,
    ILogger<PipelineRunner> logger)
{
    /// <returns>0 when every step succeeded, 1 when at least one step failed.</returns>
    public async Task<int> RunAsync(PipelineOptions options, CancellationToken ct)
    {
        var buildTime = DateTimeOffset.UtcNow;
        var steps = new List<BuildStepResult>();

        // An --only id that names nothing is a typo: fail before any work instead of publishing an empty run.
        if (options.OnlyIds is { } only)
        {
            var known = builders.Select(b => b.DatasetId).Concat(derivedBuilders.Select(b => b.DatasetId))
                .Concat(overlayBuilders.Select(b => b.OverlayId)).ToHashSet(StringComparer.Ordinal);
            var unknown = only.Where(id => !known.Contains(id)).Order(StringComparer.Ordinal).ToList();
            if (only.Count == 0 || unknown.Count > 0)
            {
                logger.LogError("--only needs known dataset or overlay ids; unknown: {Ids}", unknown.Count == 0 ? "(none given)" : string.Join(", ", unknown));
                return 2;
            }
        }

        var previous = publisher.ReadPreviousCatalog();

        // 1. Geography reference: everything depends on it.
        var geoIssues = new IssueLog();
        var geoTimer = Stopwatch.StartNew();
        GeographyReference geography;
        try
        {
            geography = await RomanianGeographyLoader.LoadAsync(raw, geoIssues, ct);
            publisher.PublishGeography(geography);
            steps.Add(Step("geography", "geography", geoIssues, buildTime, geoTimer, geography.Entities.Count, geography.Entities.Count));
        }
        catch (Exception ex) when (!ct.IsCancellationRequested)
        {
            geoIssues.Error(IssueCodes.BuildFailed, ex.Message);
            steps.Add(Step("geography", "geography", geoIssues, buildTime, geoTimer, 0, 0));
            publisher.PublishReport(new BuildReport(buildTime, steps));
            logger.LogError(ex, "Geography reference failed; build aborted.");
            return 1;
        }

        // 2. Boundaries, one step per level. A level that fails keeps its previously published file.
        var boundaries = new Dictionary<string, string>(StringComparer.Ordinal);
        var boundarySources = new Dictionary<string, string>(StringComparer.Ordinal);
        var boundaryTiles = new Dictionary<string, BoundaryTiles>(StringComparer.Ordinal);
        var previousCountry = previous?.Countries.FirstOrDefault(c => c.Code == geography.CountryCode);
        var bbox = previousCountry?.Bbox;

        async Task BuildBoundaries(string level, Func<IssueLog, Task<BoundaryArtifact>> build)
        {
            var stepId = $"boundaries-{level}";
            var issues = new IssueLog();
            var timer = Stopwatch.StartNew();
            try
            {
                var artifact = await build(issues);
                if (!issues.HasErrors)
                {
                    boundaries[level] = publisher.PublishBoundaries(geography.CountryCode, artifact);
                    boundarySources[level] = artifact.SourceId;
                    if (artifact.Tiles is { } tiles)
                    {
                        boundaryTiles[level] = publisher.PublishBoundaryTiles(geography.CountryCode, level, tiles, issues);
                    }
                    if (level == GeoLevels.Nuts3)
                    {
                        bbox = artifact.Bbox;
                    }
                }

                steps.Add(Step(stepId, "boundaries", issues, buildTime, timer, artifact.FeatureCount, issues.HasErrors ? 0 : artifact.FeatureCount));
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                steps.Add(Step(stepId, "boundaries", issues, buildTime, timer, 0, 0));
                logger.LogError(ex, "Boundary build {StepId} failed.", stepId);
            }

            var file = $"geo/{geography.CountryCode}/boundaries-{level}.geojson";
            if (!boundaries.ContainsKey(level) && publisher.Exists(file))
            {
                boundaries[level] = file;
                // Catalogs written before BoundarySources existed deserialize it as null.
                if (previousCountry?.BoundarySources is { } previousSources && previousSources.TryGetValue(level, out var previousSource))
                {
                    boundarySources[level] = previousSource;
                }

                // Its tiles too, when the previous build published them (ADR-0016 amendment).
                if (previousCountry?.BoundaryTiles?.GetValueOrDefault(level) is { } previousTiles
                    && publisher.Exists(previousTiles.Path) && publisher.Exists(previousTiles.BoundsPath))
                {
                    boundaryTiles[level] = previousTiles;
                }
            }
        }

        await BuildBoundaries(GeoLevels.Nuts3, issues => boundaryBuilder.BuildCountiesAsync(geography, issues, ct));
        await BuildBoundaries(GeoLevels.Lau, issues => uatBoundaryBuilder.BuildAsync(geography, issues, ct));

        // 3. Datasets.
        var datasets = new List<DatasetInfo>();
        var builtIds = new HashSet<string>(StringComparer.Ordinal);

        void Publish(string datasetId, DatasetBuildOutput? output, IssueLog issues, Stopwatch timer, int rowsRead)
        {
            var entry = publisher.PublishDataset(new DatasetResult(datasetId, output, issues), geography, previous, buildTime);
            if (entry is not null)
            {
                datasets.Add(entry);
            }

            var status = entry?.Status ?? DatasetStatus.Failed;
            steps.Add(new BuildStepResult(datasetId, "dataset", status, buildTime, timer.ElapsedMilliseconds,
                rowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.ObservationCount : 0, issues.Issues));
        }

        foreach (var builder in builders.Where(b => options.Includes(b.DatasetId)))
        {
            builtIds.Add(builder.DatasetId);
            var issues = new IssueLog();
            var context = new BuildContext(raw, geography, issues);
            var timer = Stopwatch.StartNew();
            DatasetBuildOutput? output = null;
            logger.LogInformation("Building dataset {DatasetId}", builder.DatasetId);
            try
            {
                output = await builder.BuildAsync(context, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Dataset {DatasetId} failed.", builder.DatasetId);
            }

            Publish(builder.DatasetId, output, issues, timer, context.RowsRead);
        }

        // 4. Derived datasets, computed from what is published now (this build's version, else the previous one).
        DatasetInfo? Published(string id) =>
            datasets.FirstOrDefault(d => d.Id == id) ?? (builtIds.Contains(id) ? null : previous?.Datasets.FirstOrDefault(d => d.Id == id));

        foreach (var builder in derivedBuilders.Where(b =>
                     options.Includes(b.DatasetId) || b.InputDatasetIds.Any(options.Includes)))
        {
            builtIds.Add(builder.DatasetId);
            var issues = new IssueLog();
            var timer = Stopwatch.StartNew();
            DatasetBuildOutput? output = null;
            var rowsRead = 0;
            logger.LogInformation("Building derived dataset {DatasetId}", builder.DatasetId);
            try
            {
                var inputs = new Dictionary<string, PublishedDataset>(StringComparer.Ordinal);
                foreach (var id in builder.InputDatasetIds)
                {
                    if (Published(id) is { } info)
                    {
                        var observations = publisher.ReadObservations(info);
                        rowsRead += observations.Count;
                        inputs[id] = new PublishedDataset(info, observations);
                    }
                }

                output = builder.Build(inputs, issues);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Derived dataset {DatasetId} failed.", builder.DatasetId);
            }

            Publish(builder.DatasetId, output, issues, timer, rowsRead);
        }

        // 5. Overlays (ADR-0013): map layers of stations, events and areas.
        var overlays = new List<OverlayInfo>();
        foreach (var builder in overlayBuilders.Where(b => options.Includes(b.OverlayId)))
        {
            builtIds.Add(builder.OverlayId);
            var issues = new IssueLog();
            var context = new OverlayContext(raw, geography, issues, bbox, buildTime);
            var timer = Stopwatch.StartNew();
            OverlayInfo? entry = null;
            logger.LogInformation("Building overlay {OverlayId}", builder.OverlayId);
            try
            {
                var output = await builder.BuildAsync(context, ct);
                entry = publisher.PublishOverlay(builder.OverlayId, output, issues, geography, previous, buildTime);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Overlay {OverlayId} failed.", builder.OverlayId);
                entry = publisher.PublishOverlay(builder.OverlayId, null, issues, geography, previous, buildTime);
            }

            if (entry is not null)
            {
                overlays.Add(entry);
            }

            steps.Add(new BuildStepResult(builder.OverlayId, "overlay", entry?.Status ?? DatasetStatus.Failed, buildTime, timer.ElapsedMilliseconds,
                context.RowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.FeatureCount : 0, issues.Issues));
        }

        // Datasets and overlays not rebuilt in this run (--only) keep their previous catalog entry and build-report step.
        if (previous is not null)
        {
            datasets.AddRange(previous.Datasets.Where(d => !builtIds.Contains(d.Id)));
            overlays.AddRange(previous.Overlays?.Where(o => !builtIds.Contains(o.Id)) ?? []);
            var keptIds = datasets.Select(d => d.Id).Concat(overlays.Select(o => o.Id))
                .Where(id => !builtIds.Contains(id)).ToHashSet(StringComparer.Ordinal);
            steps.AddRange(publisher.ReadPreviousReport()?.Steps.Where(s => keptIds.Contains(s.Id)) ?? []);
        }

        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, buildTime,
            [ArtifactPublisher.RomaniaCountryInfo(geography, boundaries, boundarySources, bbox, boundaryTiles)],
            ArtifactPublisher.Sources,
            datasets.OrderBy(d => d.Category, StringComparer.Ordinal).ThenBy(d => d.Id, StringComparer.Ordinal).ToList(),
            overlays.Count == 0 ? null : overlays.OrderBy(o => o.Category, StringComparer.Ordinal).ThenBy(o => o.Id, StringComparer.Ordinal).ToList());

        publisher.PublishCatalog(catalog);
        publisher.PublishReport(new BuildReport(buildTime, steps));

        var failed = steps.Where(s => s.Status is DatasetStatus.Failed or DatasetStatus.Stale || s.Issues.Any(i => i.Severity == IssueSeverity.Error)).ToList();
        foreach (var s in steps)
        {
            logger.LogInformation("{Id,-28} {Status,-10} rows read {Read,7}  published {Published,7}  issues {Issues}",
                s.Id, s.Status, s.RowsRead, s.RowsPublished, s.Issues.Count);
        }

        return failed.Count == 0 ? 0 : 1;
    }

    private static BuildStepResult Step(string id, string kind, IssueLog issues, DateTimeOffset start, Stopwatch timer, int read, int published) =>
        new(id, kind, issues.HasErrors ? DatasetStatus.Failed : DatasetStatus.Published, start, timer.ElapsedMilliseconds, read, published, issues.Issues);
}
