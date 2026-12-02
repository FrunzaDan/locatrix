using System.Diagnostics;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Ingestion.Geography;
using Locatrix.Ingestion.Publishing;
using Locatrix.Ingestion.Raw;
using Microsoft.Extensions.Logging;

namespace Locatrix.Ingestion.Pipeline;

public sealed record PipelineOptions(string OutputDirectory, string? OnlyDatasetId);

/// <summary>
/// Runs a full build: geography reference → boundaries → dataset builders → publish. Each step is isolated; a
/// failing dataset is reported and does not stop the others.
/// </summary>
public sealed class PipelineRunner(
    RawStore raw,
    BoundaryBuilder boundaryBuilder,
    IEnumerable<IDatasetBuilder> builders,
    ILogger<PipelineRunner> logger)
{
    /// <returns>0 when every step succeeded, 1 when at least one step failed.</returns>
    public async Task<int> RunAsync(PipelineOptions options, CancellationToken ct)
    {
        var buildTime = DateTimeOffset.UtcNow;
        var steps = new List<BuildStepResult>();
        var publisher = new ArtifactPublisher(options.OutputDirectory);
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
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            geoIssues.Error(IssueCodes.BuildFailed, ex.Message);
            steps.Add(Step("geography", "geography", geoIssues, buildTime, geoTimer, 0, 0));
            publisher.PublishReport(new BuildReport(buildTime, steps));
            logger.LogError(ex, "Geography reference failed; build aborted.");
            return 1;
        }

        // 2. Boundaries.
        var boundaryIssues = new IssueLog();
        var boundaryTimer = Stopwatch.StartNew();
        var boundaries = new Dictionary<string, string>(StringComparer.Ordinal);
        var bbox = previous?.Countries.FirstOrDefault(c => c.Code == geography.CountryCode)?.Bbox;
        try
        {
            var counties = await boundaryBuilder.BuildCountiesAsync(geography, boundaryIssues, ct);
            if (!boundaryIssues.HasErrors)
            {
                boundaries[counties.Level] = publisher.PublishBoundaries(geography.CountryCode, counties);
                bbox = counties.Bbox;
            }

            steps.Add(Step("boundaries-nuts3", "boundaries", boundaryIssues, buildTime, boundaryTimer, counties.FeatureCount, boundaryIssues.HasErrors ? 0 : counties.FeatureCount));
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            boundaryIssues.Error(IssueCodes.BuildFailed, ex.Message);
            steps.Add(Step("boundaries-nuts3", "boundaries", boundaryIssues, buildTime, boundaryTimer, 0, 0));
            logger.LogError(ex, "Boundary build failed.");
        }

        if (!boundaries.ContainsKey(GeoLevels.Nuts3) && File.Exists(Path.Combine(options.OutputDirectory, "geo", geography.CountryCode, "boundaries-nuts3.geojson")))
        {
            boundaries[GeoLevels.Nuts3] = $"geo/{geography.CountryCode}/boundaries-nuts3.geojson";
        }

        // 3. Datasets.
        var datasets = new List<DatasetInfo>();
        var builtIds = new HashSet<string>(StringComparer.Ordinal);
        foreach (var builder in builders.Where(b => options.OnlyDatasetId is null || b.DatasetId == options.OnlyDatasetId))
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
            catch (Exception ex) when (ex is not OperationCanceledException)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Dataset {DatasetId} failed.", builder.DatasetId);
            }

            var entry = publisher.PublishDataset(new DatasetResult(builder.DatasetId, output, issues), geography, previous, buildTime);
            if (entry is not null)
            {
                datasets.Add(entry);
            }

            var status = entry?.Status ?? DatasetStatus.Failed;
            steps.Add(new BuildStepResult(builder.DatasetId, "dataset", status, buildTime, timer.ElapsedMilliseconds,
                context.RowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.ObservationCount : 0, issues.Issues));
        }

        // Datasets not rebuilt in this run (--only) keep their previous catalog entry and build-report step.
        if (previous is not null)
        {
            datasets.AddRange(previous.Datasets.Where(d => !builtIds.Contains(d.Id)));
            var keptIds = datasets.Select(d => d.Id).Where(id => !builtIds.Contains(id)).ToHashSet(StringComparer.Ordinal);
            steps.AddRange(publisher.ReadPreviousReport()?.Steps.Where(s => keptIds.Contains(s.Id)) ?? []);
        }

        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, buildTime,
            [ArtifactPublisher.RomaniaCountryInfo(geography, boundaries, bbox)],
            ArtifactPublisher.Sources,
            datasets.OrderBy(d => d.Category, StringComparer.Ordinal).ThenBy(d => d.Id, StringComparer.Ordinal).ToList());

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
