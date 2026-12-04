using System.Diagnostics;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Localisation;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Places;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Pipeline;

/// <summary>
/// Runs a full build: geography reference → boundaries (both per country pack, ADR-0032) → dataset builders → derived
/// datasets → overlays → place files (ADR-0037) → publish. Each step is isolated; a failing dataset is reported and does not stop the others.
/// </summary>
/// <param name="countries">The country packs, in registration order; the first is the default country of builders.</param>
public sealed class PipelineRunner(
    IRawStore raw,
    ArtifactPublisher publisher,
    IEnumerable<ICountryPack> countries,
    IEnumerable<IDatasetBuilder> builders,
    IEnumerable<IDerivedDatasetBuilder> derivedBuilders,
    IEnumerable<IOverlayBuilder> overlayBuilders,
    IRemoteFiles remote,
    PlaceFilesBuilder placeFiles,
    ILogger<PipelineRunner> logger)
{
    /// <summary>
    /// Every dataset the pipeline can build (source and derived builders) with the indicator ids it can publish, known
    /// before any download: what ratio spec inputs are checked against at start-up (<c>Specs/RatioInputCheck</c>).
    /// </summary>
    public IReadOnlyDictionary<string, IReadOnlyCollection<string>> BuildableIndicators() =>
        builders.Select(b => (b.DatasetId, b.IndicatorIds))
            .Concat(derivedBuilders.Select(b => (b.DatasetId, b.IndicatorIds)))
            .ToDictionary(b => b.DatasetId, b => b.IndicatorIds, StringComparer.Ordinal);

    /// <returns>0 when every step succeeded, 1 when at least one step failed.</returns>
    public async Task<int> RunAsync(PipelineOptions options, CancellationToken ct)
    {
        var buildTime = DateTimeOffset.UtcNow;
        var steps = new List<BuildStepResult>();

        // An --only id that names nothing is a typo: fail before any work instead of publishing an empty run.
        if (options.OnlyIds is { } only)
        {
            var known = builders.Select(b => b.DatasetId).Concat(derivedBuilders.Select(b => b.DatasetId))
                .Concat(overlayBuilders.Select(b => b.OverlayId)).Concat(BoundaryStepIds()).Concat(PlaceStepIds())
                .ToHashSet(StringComparer.Ordinal);
            var unknown = only.Where(id => !known.Contains(id)).Order(StringComparer.Ordinal).ToList();
            if (only.Count == 0 || unknown.Count > 0)
            {
                logger.LogError("--only needs known dataset, overlay or boundary step ids; unknown: {Ids}", unknown.Count == 0 ? "(none given)" : string.Join(", ", unknown));
                return 2;
            }
        }

        var previous = publisher.ReadPreviousCatalog();
        var previousReport = publisher.ReadPreviousReport();

        // Which steps run (ADR-0034): --changed asks every candidate's sources first; dependents follow the inputs.
        FreshnessPlan? freshness = null;
        var requested = options.OnlyIds;
        if (options.Changed != ChangedMode.Off)
        {
            var candidates = builders.Select(b => b.DatasetId).Concat(overlayBuilders.Select(b => b.OverlayId)).Where(options.Includes);
            freshness = await new SourceFreshness(remote).CheckAsync(candidates, previousReport, options.Changed, buildTime, ct);
            requested = freshness.ToRun;
        }

        StepSelection selection;
        try
        {
            selection = StepSelection.Resolve(requested, options.WithDependents, derivedBuilders, PlaceSteps());
        }
        catch (InvalidDataException ex)
        {
            logger.LogError("{Error}", ex.Message);
            return 2;
        }

        LogSelection(options, selection, freshness);
        if (options.DryRun)
        {
            return 0;
        }

        var run = new BuildRun(
            options.Changed switch { ChangedMode.UnknownRuns => BuildModes.Changed, ChangedMode.Strict => BuildModes.ChangedStrict, _ => requested is null ? BuildModes.All : BuildModes.Only },
            requested?.Order(StringComparer.Ordinal).ToList(), selection.Dependents, selection.NotRebuilt.Count == 0 ? null : selection.NotRebuilt);
        if (freshness is not null && requested is { Count: 0 } && previousReport is not null)
        {
            // Nothing changed: the published files and the catalog stay as they are; only the report records the check.
            publisher.PublishReport(new BuildReport(buildTime, previousReport.Steps.Select(s => WithFreshness(s, freshness)).ToList()) { Run = run });
            logger.LogInformation("No source changed: nothing was built.");
            return 0;
        }

        // 1. Geography reference of each country: everything depends on it. One country failing stops the build.
        var packs = countries.ToList();
        if (packs.Count == 0)
        {
            logger.LogError("No country pack is registered.");
            return 2;
        }

        string StepId(ICountryPack pack, string id) => StepIdOf(packs.Count, pack, id);

        var geographies = new Dictionary<string, GeographyReference>(StringComparer.Ordinal);
        foreach (var pack in packs)
        {
            var geoIssues = new IssueLog();
            var geoTimer = Stopwatch.StartNew();
            try
            {
                var loaded = await pack.LoadGeographyAsync(raw, geoIssues, ct);
                if (loaded.CountryCode != pack.Code)
                {
                    throw new InvalidDataException($"The {pack.Name} pack loaded a geography for '{loaded.CountryCode}', not '{pack.Code}'.");
                }

                publisher.PublishGeography(loaded, geoIssues);
                geographies[pack.Code] = loaded;
                steps.Add(Step(StepId(pack, "geography"), "geography", geoIssues, buildTime, geoTimer, loaded.Entities.Count, loaded.Entities.Count));
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                geoIssues.Error(IssueCodes.BuildFailed, ex.Message);
                steps.Add(Step(StepId(pack, "geography"), "geography", geoIssues, buildTime, geoTimer, 0, 0));
                publisher.PublishReport(new BuildReport(buildTime, steps));
                logger.LogError(ex, "Geography reference of {Country} failed; build aborted.", pack.Code);
                return 1;
            }
        }

        // Builders run against the first pack's geography unless they name their country (ICountrySpecific).
        var geography = geographies[packs[0].Code];
        GeographyReference GeographyOf(object builder) =>
            builder is ICountrySpecific specific
                ? geographies.GetValueOrDefault(specific.CountryCode)
                  ?? throw new InvalidDataException($"No country pack is registered for '{specific.CountryCode}'.")
                : geography;

        // 2. Boundaries, one step per country and level. A level that fails keeps its previously published file.
        var countryBoundaries = new Dictionary<string, CountryBoundaries>(StringComparer.Ordinal);
        foreach (var pack in packs)
        {
            countryBoundaries[pack.Code] = await BuildBoundariesAsync(pack, geographies[pack.Code], previous, previousReport, options, buildTime, steps, StepId, ct);
        }

        // 3. Datasets.
        var datasets = new List<DatasetInfo>();
        var builtIds = new HashSet<string>(StringComparer.Ordinal);

        void Publish(string datasetId, DatasetBuildOutput? output, IssueLog issues, Stopwatch timer, int rowsRead, GeographyReference datasetGeography)
        {
            var entry = publisher.PublishDataset(new DatasetResult(datasetId, output, issues), datasetGeography, previous, buildTime);
            if (entry is not null)
            {
                datasets.Add(entry);
            }

            var status = entry?.Status ?? DatasetStatus.Failed;
            steps.Add(new BuildStepResult(datasetId, "dataset", status, buildTime, timer.ElapsedMilliseconds,
                rowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.ObservationCount : 0, issues.Issues));
        }

        foreach (var builder in builders.Where(b => selection.Includes(b.DatasetId)))
        {
            builtIds.Add(builder.DatasetId);
            var issues = new IssueLog();
            var context = new BuildContext(raw, GeographyOf(builder), issues);
            var timer = Stopwatch.StartNew();
            DatasetBuildOutput? output = null;
            logger.LogInformation("Building dataset {DatasetId}", builder.DatasetId);
            using var requests = RawRequestLog.Begin(refresh: freshness is not null);
            try
            {
                output = await builder.BuildAsync(context, ct);
                CheckDeclaredIndicators(builder.DatasetId, builder.IndicatorIds, output.Dataset);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                output = null;
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Dataset {DatasetId} failed.", builder.DatasetId);
            }

            Publish(builder.DatasetId, output, issues, timer, context.RowsRead, context.Geography);
            steps[^1] = WithSources(steps[^1], requests.Log, freshness);
        }

        // 4. Derived datasets, computed from what is published now (this build's version, else the previous one).
        DatasetInfo? Published(string id) =>
            datasets.FirstOrDefault(d => d.Id == id) ?? (builtIds.Contains(id) ? null : previous?.Datasets.FirstOrDefault(d => d.Id == id));

        foreach (var builder in StepSelection.InBuildOrder(derivedBuilders).Where(b => selection.Includes(b.DatasetId)))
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
                CheckDeclaredIndicators(builder.DatasetId, builder.IndicatorIds, output.Dataset);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                output = null;
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Derived dataset {DatasetId} failed.", builder.DatasetId);
            }

            Publish(builder.DatasetId, output, issues, timer, rowsRead, GeographyOf(builder));
        }

        // 5. Overlays (ADR-0013): map layers of stations, events and areas.
        var overlays = new List<OverlayInfo>();
        foreach (var builder in overlayBuilders.Where(b => selection.Includes(b.OverlayId)))
        {
            builtIds.Add(builder.OverlayId);
            using var requests = RawRequestLog.Begin(refresh: freshness is not null);
            var issues = new IssueLog();
            var overlayGeography = GeographyOf(builder);
            var context = new OverlayContext(raw, overlayGeography, issues, countryBoundaries[overlayGeography.CountryCode].Bbox, buildTime);
            var timer = Stopwatch.StartNew();
            OverlayInfo? entry = null;
            logger.LogInformation("Building overlay {OverlayId}", builder.OverlayId);
            try
            {
                var output = await builder.BuildAsync(context, ct);
                entry = publisher.PublishOverlay(builder.OverlayId, output, issues, overlayGeography, previous, buildTime);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Overlay {OverlayId} failed.", builder.OverlayId);
                entry = publisher.PublishOverlay(builder.OverlayId, null, issues, overlayGeography, previous, buildTime);
            }

            if (entry is not null)
            {
                overlays.Add(entry);
            }

            steps.Add(WithSources(new BuildStepResult(builder.OverlayId, "overlay", entry?.Status ?? DatasetStatus.Failed, buildTime, timer.ElapsedMilliseconds,
                context.RowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.FeatureCount : 0, issues.Issues), requests.Log, freshness));
        }

        // Datasets and overlays not rebuilt in this run (--only) keep their previous catalog entry and build-report step.
        if (previous is not null)
        {
            datasets.AddRange(previous.Datasets.Where(d => !builtIds.Contains(d.Id)));
            overlays.AddRange(previous.Overlays?.Where(o => !builtIds.Contains(o.Id)) ?? []);
            var keptIds = datasets.Select(d => d.Id).Concat(overlays.Select(o => o.Id))
                .Where(id => !builtIds.Contains(id)).ToHashSet(StringComparer.Ordinal);
            steps.AddRange(previousReport?.Steps.Where(s => keptIds.Contains(s.Id)).Select(s => WithFreshness(s, freshness)) ?? []);
        }

        // 6. Place files (ADR-0037): one per place, from every published dataset; a dependent of every dataset and boundary
        // level. When the step does not run or fails, the catalog keeps the previous files' entry and the report its step.
        var placeFilesOf = new Dictionary<string, Domain.Places.PlaceFiles?>(StringComparer.Ordinal);
        foreach (var pack in packs)
        {
            var stepId = StepId(pack, PlacesStep);
            var previousPlaces = previous?.Countries.FirstOrDefault(c => c.Code == pack.Code)?.Places;
            placeFilesOf[pack.Code] = previousPlaces;
            if (!selection.Includes(stepId))
            {
                if (previousReport?.Steps.FirstOrDefault(s => s.Id == stepId) is { } kept)
                {
                    steps.Add(WithFreshness(kept, freshness));
                }

                continue;
            }

            var issues = new IssueLog();
            var timer = Stopwatch.StartNew();
            logger.LogInformation("Writing place files of {Country}", pack.Code);
            PlaceFilesResult? result = null;
            try
            {
                result = placeFiles.Build(new PlaceFilesInput(
                    geographies[pack.Code], datasets, countryBoundaries[pack.Code].Files, pack.PopulationIndicators,
                    ArtifactPublisher.Sources, publisher.LevelNames(pack.Code), buildTime), issues, ct);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Place files of {Country} failed.", pack.Code);
            }

            if (result is not null && !issues.HasErrors)
            {
                placeFilesOf[pack.Code] = result.Files;
                var count = result.Written + result.Unchanged;
                issues.Info("places.files",
                    $"{count} place files: {result.Written} written, {result.Unchanged} unchanged, {result.Removed} removed; " +
                    $"{result.TotalBytes / (1024.0 * 1024.0):0.0} MB in all, the largest {result.Largest.Path} ({result.Largest.Bytes / 1024} KB).");
                if (result.TotalBytes > PlaceFilesBuilder.WarnBytes)
                {
                    issues.Warning("places.size",
                        $"The place files take {result.TotalBytes / (1024 * 1024)} MB, above {PlaceFilesBuilder.WarnBytes / (1024 * 1024)} MB (ADR-0037).");
                }
            }

            steps.Add(new BuildStepResult(stepId, PlacesStep,
                issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
                buildTime, timer.ElapsedMilliseconds, result?.ValuesRead ?? 0, issues.HasErrors ? 0 : (result?.Written ?? 0) + (result?.Unchanged ?? 0),
                issues.Issues));
        }

        // 7. Catalog texts (ADR-0029): the featured indicators, category names and every text in the other languages,
        // over the whole catalog (entries kept from the previous build included). Its own report step.
        var textIssues = new IssueLog();
        var textTimer = Stopwatch.StartNew();
        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, buildTime,
            packs.Select(pack => WithPlaces(pack.CountryInfo(geographies[pack.Code], countryBoundaries[pack.Code],
                CountryPacks.PublishedFeatured(pack.Featured, datasets, textIssues)), placeFilesOf[pack.Code])).ToList(),
            ArtifactPublisher.Sources,
            datasets.OrderBy(d => d.Category, StringComparer.Ordinal).ThenBy(d => d.Id, StringComparer.Ordinal).ToList(),
            overlays.Count == 0 ? null : overlays.OrderBy(o => o.Category, StringComparer.Ordinal).ThenBy(o => o.Id, StringComparer.Ordinal).ToList(),
            CountryPacks.Categories(packs));
        try
        {
            catalog = CatalogLocaliser.Localise(catalog, TextTranslations.Embedded, textIssues);
        }
        catch (Exception ex) when (ex is InvalidDataException or System.Text.Json.JsonException)
        {
            // A broken translation file fails this step only: the catalog is published in English.
            textIssues.Error(IssueCodes.BuildFailed, ex.Message);
            logger.LogError(ex, "Catalog translations could not be read.");
        }

        var textCount = CatalogLocaliser.Texts(catalog).Count();
        steps.Add(new BuildStepResult("catalog-texts", "texts",
            textIssues.HasErrors ? DatasetStatus.Failed : textIssues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
            buildTime, textTimer.ElapsedMilliseconds, textCount, textIssues.HasErrors ? 0 : textCount, textIssues.Issues));

        publisher.PublishCatalog(catalog);
        publisher.PublishReport(new BuildReport(buildTime, steps) { Run = run });

        var failed = steps.Where(s => s.Status is DatasetStatus.Failed or DatasetStatus.Stale || s.Issues.Any(i => i.Severity == IssueSeverity.Error)).ToList();
        foreach (var s in steps)
        {
            logger.LogInformation("{Id,-28} {Status,-10} rows read {Read,7}  published {Published,7}  issues {Issues}",
                s.Id, s.Status, s.RowsRead, s.RowsPublished, s.Issues.Count);
        }

        return failed.Count == 0 ? 0 : 1;
    }

    /// <summary>
    /// Builds and publishes a country's boundary levels, one report step each. A level that fails keeps its previously
    /// published file, source and tiles; the country's bbox is the framing level's, else the previous catalog's.
    /// </summary>
    private async Task<CountryBoundaries> BuildBoundariesAsync(
        ICountryPack pack, GeographyReference geography, PublishedCatalog? previous, BuildReport? previousReport, PipelineOptions options,
        DateTimeOffset buildTime, List<BuildStepResult> steps, Func<ICountryPack, string, string> stepIdOf, CancellationToken ct)
    {
        var boundaries = new Dictionary<string, string>(StringComparer.Ordinal);
        var boundarySources = new Dictionary<string, string>(StringComparer.Ordinal);
        var boundaryTiles = new Dictionary<string, BoundaryTiles>(StringComparer.Ordinal);
        var previousCountry = previous?.Countries.FirstOrDefault(c => c.Code == geography.CountryCode);
        var bbox = previousCountry?.Bbox;

        foreach (var source in pack.Boundaries)
        {
            var level = source.Level;
            var stepId = stepIdOf(pack, $"boundaries-{level}");
            var issues = new IssueLog();
            var timer = Stopwatch.StartNew();

            // Unchanged code, geography and source files: keep the published files (ADR-0034); the fallback below lists them.
            if (await BoundaryInputs.UnchangedAsync(previousReport?.Steps.FirstOrDefault(s => s.Id == stepId), options.OnlyIds?.Contains(stepId) == true,
                    geography, level, previousCountry, raw, publisher.Exists, buildTime, ct) is { } unchanged)
            {
                steps.Add(unchanged);
                logger.LogInformation("Boundaries {StepId} unchanged: published files kept", stepId);
            }
            else
            {
                try
                {
                    using var requests = RawRequestLog.Begin();
                    var artifact = await source.BuildAsync(geography, issues, ct);
                    var inputs = BoundaryInputs.Record(geography, requests.Log.Requests, buildTime);
                    if (!issues.HasErrors)
                    {
                        boundaries[level] = publisher.PublishBoundaries(geography.CountryCode, artifact, issues);
                        boundarySources[level] = artifact.SourceId;
                        if (artifact.Tiles is { } tiles)
                        {
                            boundaryTiles[level] = publisher.PublishBoundaryTiles(geography.CountryCode, level, tiles, issues);
                        }
                        if (source.FramesCountry)
                        {
                            bbox = artifact.Bbox;
                        }
                    }

                    var step = Step(stepId, "boundaries", issues, buildTime, timer, artifact.FeatureCount, issues.HasErrors ? 0 : artifact.FeatureCount);
                    steps.Add(issues.HasErrors ? step : step with { Inputs = inputs });
                }
                catch (Exception ex) when (!ct.IsCancellationRequested)
                {
                    issues.Error(IssueCodes.BuildFailed, ex.Message);
                    steps.Add(Step(stepId, "boundaries", issues, buildTime, timer, 0, 0));
                    logger.LogError(ex, "Boundary build {StepId} failed.", stepId);
                }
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

        return new CountryBoundaries(boundaries, boundarySources, bbox, boundaryTiles);
    }

    /// <summary>Boundary step ids <c>--only</c> accepts, to force a rebuild of that level (ADR-0034), named as the runner names them.</summary>
    private IEnumerable<string> BoundaryStepIds()
    {
        var packs = countries.ToList();
        return packs.SelectMany(pack => pack.Boundaries.Select(source => StepIdOf(packs.Count, pack, $"boundaries-{source.Level}")));
    }

    private static CountryInfo WithPlaces(CountryInfo country, Domain.Places.PlaceFiles? places) => country with { Places = places };

    /// <summary>The place-file step's id and kind (ADR-0037).</summary>
    public const string PlacesStep = "places";

    /// <summary>Place-file step ids <c>--only</c> accepts, one per country.</summary>
    private IEnumerable<string> PlaceStepIds()
    {
        var packs = countries.ToList();
        return packs.Select(pack => StepIdOf(packs.Count, pack, PlacesStep));
    }

    /// <summary>
    /// Each country's place-file step as a dependent of every dataset and boundary level (ADR-0034, ADR-0037): building
    /// any of them rebuilds the place files, unless <c>--no-dependents</c>.
    /// </summary>
    private IEnumerable<DependentStep> PlaceSteps()
    {
        var inputs = builders.Select(b => b.DatasetId).Concat(derivedBuilders.Select(b => b.DatasetId)).Concat(BoundaryStepIds())
            .ToHashSet(StringComparer.Ordinal);
        return PlaceStepIds().Select(id => new DependentStep(id, inputs));
    }

    /// <summary>A builder publishes only the indicators it declares, so the start-up check of ratio inputs stays true.</summary>
    public static void CheckDeclaredIndicators(string datasetId, IReadOnlyCollection<string> declared, DatasetDraft draft)
    {
        var undeclared = draft.Indicators.Select(i => i.Id).Where(id => !declared.Contains(id, StringComparer.Ordinal)).ToList();
        if (undeclared.Count > 0)
        {
            throw new InvalidDataException(
                $"{datasetId}: the draft has indicators its builder does not declare in IndicatorIds: {string.Join(", ", undeclared)}.");
        }
    }

    /// <summary>One pack keeps the plain step ids ("geography", "boundaries-lau"); with several, each is prefixed with its code.</summary>
    private static string StepIdOf(int packCount, ICountryPack pack, string id) => packCount == 1 ? id : $"{pack.Code.ToLowerInvariant()}-{id}";

    /// <summary>A built step with the sources its requests read and, under <c>--changed</c>, its check.</summary>
    private static BuildStepResult WithSources(BuildStepResult step, RawRequestLog requests, FreshnessPlan? freshness) =>
        step with { Sources = SourceVersions.From(requests.Requests), Freshness = freshness?.For(step.Id) ?? step.Freshness };

    /// <summary>A step kept from the previous report, with this run's check when there was one.</summary>
    private static BuildStepResult WithFreshness(BuildStepResult step, FreshnessPlan? freshness) =>
        freshness?.For(step.Id) is { } checkedNow ? step with { Freshness = checkedNow } : step;

    private void LogSelection(PipelineOptions options, StepSelection selection, FreshnessPlan? freshness)
    {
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
            logger.LogInformation("Also rebuilding {Count} dependent step(s) (derived datasets, place files; --no-dependents skips them): {Ids}",
                selection.Dependents.Count, string.Join(", ", selection.Dependents));
        }

        if (selection.NotRebuilt.Count > 0)
        {
            logger.LogWarning("--no-dependents: {Count} step(s) that read a rebuilt dataset keep their published files: {Ids}",
                selection.NotRebuilt.Count, string.Join(", ", selection.NotRebuilt));
        }
    }

    private static BuildStepResult Step(string id, string kind, IssueLog issues, DateTimeOffset start, Stopwatch timer, int read, int published) =>
        new(id, kind, issues.HasErrors ? DatasetStatus.Failed : DatasetStatus.Published, start, timer.ElapsedMilliseconds, read, published, issues.Issues);
}
