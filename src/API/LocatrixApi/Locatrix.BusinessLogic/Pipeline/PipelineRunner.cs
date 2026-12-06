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
/// Runs a full build: geography reference → boundaries (both per country pack, ADR-0032) → dataset builders → overlays →
/// derived datasets (ratios, point counts) → place files (ADR-0037) → publish. Each step is isolated; a failing dataset is reported and does not stop the others.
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
    ILogger<PipelineRunner> logger,
    TimeProvider? clock = null,
    ChecksStep? checks = null,
    Representation.RepresentationStep? representation = null,
    Timetables.TimetablesStep? timetables = null,
    Specs.SpecChecks? specChecks = null,
    LinksStep? links = null) // wave 19 L: the links step (ADR-0058)
{
    private readonly TimeProvider _clock = clock ?? TimeProvider.System;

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
        ArgumentNullException.ThrowIfNull(options);
        var buildTime = _clock.GetUtcNow();
        var wallClock = Stopwatch.StartNew();
        var steps = new List<BuildStepResult>();

        // An --only id that names nothing is a typo: fail before any work instead of publishing an empty run.
        if (options.OnlyIds is { } only)
        {
            var known = builders.Select(b => b.DatasetId).Concat(derivedBuilders.Select(b => b.DatasetId))
                .Concat(overlayBuilders.Select(b => b.OverlayId)).Concat(BoundaryStepIds()).Concat(PlaceStepIds())
                .Concat(checks?.Dependents.Select(d => d.Id) ?? [])
                .Concat(representation is { Any: true } ? [Representation.RepresentationStep.StepId] : [])
                .Concat(timetables is { Any: true } ? [Timetables.TimetablesStep.StepId] : [])
                .Concat(links is { Any: true } ? [LinksStep.StepId] : []) // wave 19 L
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
            var rare = builders.Where(b => b is IRareStep).Select(b => b.DatasetId)
                .Concat(overlayBuilders.Where(b => b is IRareStep).Select(b => b.OverlayId)).ToHashSet(StringComparer.Ordinal);
            freshness = await new SourceFreshness(remote).CheckAsync(candidates, previousReport, options.Changed, buildTime, ct, rare);
            requested = freshness.ToRun;
        }

        StepSelection selection;
        try
        {
            selection = StepSelection.Resolve(requested, options.WithDependents, derivedBuilders, [.. PlaceSteps(), .. checks?.Dependents ?? [], .. LinksSteps()]);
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
            // Nothing changed: the published files and the catalog stay as they are; only the report records the check,
            // and the "valid until" dates, which pass with the clock and not with the sources.
            var unchanged = previousReport.Steps.Select(s => WithFreshness(s, freshness)).ToList();
            await CheckValidityAsync(unchanged, buildTime, CachedGeographies(ct), ct);
            publisher.PublishReport(new BuildReport(buildTime, unchanged) { Run = run });
            logger.LogInformation("No source changed: nothing was built.");
            return Failed(unchanged).Count == 0 ? 0 : 1;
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
        var geographyHashes = geographies.ToDictionary(g => g.Key, g => StepFingerprint.GeographyHash(g.Value), StringComparer.Ordinal);

        // Step fingerprints (ADR-0038): a selected step whose inputs are unchanged keeps its published files and report
        // entry, unless --force or it was asked for by name. Returns the reason it runs otherwise.
        async Task<(bool Kept, string Reason)> KeepAsync(
            string id, FingerprintParts parts, IReadOnlyList<string> publishedFiles, Func<string?>? publishedProblem = null)
        {
            if (!options.MayKeep(selection, id))
            {
                return (false, options.Force ? "--force" : "asked for");
            }

            var decision = await StepFingerprint.DecideAsync(
                previousReport?.Steps.FirstOrDefault(s => s.Id == id), parts, raw, publishedFiles, publisher.Exists, buildTime, ct, publishedProblem);
            if (decision.Kept is not { } kept)
            {
                return (false, decision.Reason);
            }

            steps.Add(WithFreshness(kept, freshness));
            logger.LogInformation("{Id} {Reason}", id, decision.Reason);
            return (true, decision.Reason);
        }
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
        // The datasets whose builder ran in this run (not kept): the place files recompute only these (ADR-0037 amendment).
        var ranIds = new HashSet<string>(StringComparer.Ordinal);
        // The keep check's look at each published observations file (whole JSON, the catalog's version, its yearly files
        // there), for every dataset that may be kept, up front and in parallel: one at a time it takes ~0.6 s for ~170 MB.
        var publishedProblems = new System.Collections.Concurrent.ConcurrentDictionary<string, string?>(StringComparer.Ordinal);
        var keepable = builders.Select(b => b.DatasetId).Concat(derivedBuilders.Select(b => b.DatasetId))
            .Where(id => selection.Includes(id) && options.MayKeep(selection, id))
            .Select(id => previous?.Datasets.FirstOrDefault(d => d.Id == id)).OfType<DatasetInfo>().ToList();
        Parallel.ForEach(keepable, new ParallelOptions { CancellationToken = ct }, d => publishedProblems[d.Id] = publisher.PublishedProblem(d));
        string? PublishedProblem(DatasetInfo entry) =>
            publishedProblems.TryGetValue(entry.Id, out var problem) ? problem : publisher.PublishedProblem(entry);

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
            var parts = new FingerprintParts(StepCode.DatasetHash, geographyHashes[GeographyOf(builder).CountryCode])
            {
                Spec = StepFingerprint.SpecHash(builder.DatasetId),
            };
            var previousEntry = previous?.Datasets.FirstOrDefault(d => d.Id == builder.DatasetId);
            var (kept, reason) = await KeepAsync(builder.DatasetId, parts, previousEntry is null ? [] : [previousEntry.ObservationsPath],
                () => PublishedProblem(previousEntry!));
            if (kept)
            {
                datasets.Add(previousEntry!);
                continue;
            }

            ranIds.Add(builder.DatasetId);
            var issues = new IssueLog();
            var context = new BuildContext(raw, GeographyOf(builder), issues);
            var timer = Stopwatch.StartNew();
            logger.LogInformation("Building dataset {DatasetId} ({Reason})", builder.DatasetId, reason);
            using var requests = RawRequestLog.Begin(refresh: freshness is not null);
            // Publishing is part of the step: what it throws (a value JSON cannot hold, a bad direction, a write error)
            // fails this dataset only, like an overlay, and the run goes on to its report and catalog.
            try
            {
                var output = await builder.BuildAsync(context, ct);
                CheckDeclaredIndicators(builder.DatasetId, builder.IndicatorIds, output.Dataset);
                // The checks its spec file declares (ADR-0055): issues only, the values are published as built.
                specChecks?.Run(builder.DatasetId, output.Observations, context.Geography, issues);
                Publish(builder.DatasetId, output, issues, timer, context.RowsRead, context.Geography);
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Dataset {DatasetId} failed.", builder.DatasetId);
                Publish(builder.DatasetId, null, issues, timer, context.RowsRead, context.Geography);
            }

            steps[^1] = WithInputs(WithSources(steps[^1], requests.Log, freshness), parts, requests.Log, buildTime);
        }

        // 4. Overlays (ADR-0013): map layers of stations, events and areas. Before the derived datasets, which may count their
        // points (ADR-0045).
        var overlays = new List<OverlayInfo>();
        foreach (var builder in overlayBuilders.Where(b => selection.Includes(b.OverlayId)))
        {
            builtIds.Add(builder.OverlayId);
            var overlayGeography = GeographyOf(builder);
            var bbox = countryBoundaries[overlayGeography.CountryCode].Bbox;
            var parts = new FingerprintParts(StepCode.OverlayHash, geographyHashes[overlayGeography.CountryCode])
            {
                // What an overlay reads besides its sources: the country's frame and the build's year (weather stations).
                Other = new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    ["bbox"] = bbox is null ? "-" : string.Join(",", bbox.Select(v => v.ToString("R", System.Globalization.CultureInfo.InvariantCulture))),
                    ["year"] = buildTime.Year.ToString(System.Globalization.CultureInfo.InvariantCulture),
                },
            };
            var previousEntry = previous?.Overlays?.FirstOrDefault(o => o.Id == builder.OverlayId);
            var (kept, reason) = await KeepAsync(builder.OverlayId, parts,
                previousEntry is null ? [] : [previousEntry.Path, .. previousEntry.Tiles is { } t ? new[] { t.Path } : []]);
            if (kept)
            {
                overlays.Add(previousEntry!);
                continue;
            }

            using var requests = RawRequestLog.Begin(refresh: freshness is not null);
            var issues = new IssueLog();
            var context = new OverlayContext(raw, overlayGeography, issues, bbox, buildTime);
            var timer = Stopwatch.StartNew();
            OverlayInfo? entry = null;
            logger.LogInformation("Building overlay {OverlayId} ({Reason})", builder.OverlayId, reason);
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

            steps.Add(WithInputs(WithSources(new BuildStepResult(builder.OverlayId, "overlay", entry?.Status ?? DatasetStatus.Failed, buildTime, timer.ElapsedMilliseconds,
                context.RowsRead, entry?.Status is DatasetStatus.Published or DatasetStatus.Partial ? entry.FeatureCount : 0, issues.Issues), requests.Log, freshness),
                parts, requests.Log, buildTime));
        }

        // 5. Derived datasets, computed from what is published now (this build's version, else the previous one); point counts
        // read a published overlay instead (ADR-0045).
        DatasetInfo? Published(string id) =>
            datasets.FirstOrDefault(d => d.Id == id) ?? (builtIds.Contains(id) ? null : previous?.Datasets.FirstOrDefault(d => d.Id == id));
        OverlayInfo? PublishedOverlay(string id) =>
            overlays.FirstOrDefault(o => o.Id == id) ?? (builtIds.Contains(id) ? null : previous?.Overlays?.FirstOrDefault(o => o.Id == id));

        foreach (var builder in StepSelection.InBuildOrder(derivedBuilders).Where(b => selection.Includes(b.DatasetId)))
        {
            var parts = new FingerprintParts(StepCode.DerivedHash, geographyHashes[GeographyOf(builder).CountryCode])
            {
                Spec = StepFingerprint.SpecHash(builder.DatasetId),
                Datasets = builder.InputDatasetIds.Distinct(StringComparer.Ordinal)
                    .ToDictionary(id => id, id => (builder is IOverlayCountBuilder ? PublishedOverlay(id)?.Version : Published(id)?.Version) ?? "-", StringComparer.Ordinal),
            };
            var previousEntry = previous?.Datasets.FirstOrDefault(d => d.Id == builder.DatasetId);
            var (kept, reason) = await KeepAsync(builder.DatasetId, parts, previousEntry is null ? [] : [previousEntry.ObservationsPath],
                () => PublishedProblem(previousEntry!));
            builtIds.Add(builder.DatasetId);
            if (kept)
            {
                datasets.Add(previousEntry!);
                continue;
            }

            ranIds.Add(builder.DatasetId);
            var issues = new IssueLog();
            var timer = Stopwatch.StartNew();
            DatasetBuildOutput? output = null;
            var rowsRead = 0;
            logger.LogInformation("Building derived dataset {DatasetId} ({Reason})", builder.DatasetId, reason);
            try
            {
                if (builder is IOverlayCountBuilder count)
                {
                    var overlay = PublishedOverlay(count.OverlayId)
                        ?? throw new InvalidDataException($"Overlay {count.OverlayId} is not published; nothing to count.");
                    var features = PointCountOverlayReader.Read(overlay, publisher.ReadArtifact);
                    rowsRead = features.Count;
                    output = count.Build(new PublishedOverlay(overlay, features), GeographyOf(builder), issues);
                }
                else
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

                CheckDeclaredIndicators(builder.DatasetId, builder.IndicatorIds, output.Dataset);
                specChecks?.Run(builder.DatasetId, output.Observations, GeographyOf(builder), issues);
                Publish(builder.DatasetId, output, issues, timer, rowsRead, GeographyOf(builder));
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, ex.Message);
                logger.LogError(ex, "Derived dataset {DatasetId} failed.", builder.DatasetId);
                Publish(builder.DatasetId, null, issues, timer, rowsRead, GeographyOf(builder));
            }

            steps[^1] = WithInputs(steps[^1], parts, null, buildTime);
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
        // Incremental unless --only names the step: only the datasets built in this run (and changed ones) are recomputed.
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

            // ADR-0038: the same dataset versions, boundary levels, geography and code keep the place files.
            var placeParts = PlaceFingerprint(geographyHashes[pack.Code], datasets, countryBoundaries[pack.Code],
                level => steps.LastOrDefault(s => s.Id == StepId(pack, $"boundaries-{level}"))?.Inputs?.Hash, buildTime);
            var (placesKept, placesReason) = await KeepAsync(stepId, placeParts,
                previousPlaces is null ? [] : [$"{previousPlaces.Path}/{Domain.Geography.GeoLevels.Country}/{pack.Code}.json"]);
            if (placesKept)
            {
                continue;
            }

            var issues = new IssueLog();
            var timer = Stopwatch.StartNew();
            logger.LogInformation("Writing place files of {Country} ({Reason})", pack.Code, placesReason);
            PlaceFilesResult? result = null;
            try
            {
                result = placeFiles.Build(new PlaceFilesInput(
                    geographies[pack.Code], datasets, countryBoundaries[pack.Code].Files, pack.PopulationIndicators,
                    ArtifactPublisher.Sources, publisher.LevelNames(pack.Code), buildTime,
                    Rebuilt: options.Force || options.OnlyIds?.Contains(stepId) == true ? null : ranIds,
                    Code: StepCode.PlacesHash), issues, ct);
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

            steps.Add(WithInputs(new BuildStepResult(stepId, PlacesStep,
                issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
                buildTime, timer.ElapsedMilliseconds, result?.ValuesRead ?? 0, issues.HasErrors ? 0 : (result?.Written ?? 0) + (result?.Unchanged ?? 0),
                issues.Issues), placeParts, null, buildTime));
        }

        // The "valid until" of sources that state one, on every build: a kept or carried-over step copies its old issues.
        await CheckValidityAsync(steps, buildTime, builder => Task.FromResult(GeographyOf(builder)), ct);

        // Two-source checks (ADR-0042): findings over the published datasets, written to checks.json. A dependent of the
        // datasets it reads (ADR-0034), kept when their versions are unchanged (ADR-0038); not selected, its step is carried.
        if (checks is not null && checks.Declarations.Count > 0)
        {
            if (!selection.Includes(ChecksStep.StepId))
            {
                steps.AddRange(previousReport?.Steps.Where(s => s.Id == ChecksStep.StepId).Select(s => WithFreshness(s, freshness)) ?? []);
            }
            else
            {
                var checkParts = checks.Fingerprint(geographyHashes, datasets);
                var (checksKept, checksReason) = await KeepAsync(ChecksStep.StepId, checkParts, [ChecksStep.FileName]);
                if (!checksKept)
                {
                    logger.LogInformation("Running the two-source checks ({Reason})", checksReason);
                    steps.Add(WithInputs(checks.Run(geographies, datasets, buildTime, ct), checkParts, null, buildTime));
                }
            }
        }

        // wave 19 L: links found by the build (ADR-0058), written to links.json. A dependent of every dataset (ADR-0034),
        // kept when their versions, the geography and the code are unchanged (ADR-0038); not selected, its step is carried.
        if (links is { Any: true })
        {
            if (!selection.Includes(LinksStep.StepId))
            {
                steps.AddRange(previousReport?.Steps.Where(s => s.Id == LinksStep.StepId).Select(s => WithFreshness(s, freshness)) ?? []);
            }
            else
            {
                var linkParts = links.Fingerprint(geographyHashes, datasets);
                var (linksKept, linksReason) = await KeepAsync(LinksStep.StepId, linkParts, [LinksStep.FileName]);
                if (!linksKept)
                {
                    logger.LogInformation("Finding links between indicators ({Reason})", linksReason);
                    var linksTimer = Stopwatch.StartNew();
                    try
                    {
                        steps.Add(WithInputs(links.Run(geographies, datasets, buildTime, ct), linkParts, null, buildTime));
                    }
                    catch (Exception ex) when (!ct.IsCancellationRequested)
                    {
                        var linkIssues = new IssueLog();
                        linkIssues.Error(IssueCodes.BuildFailed, ex.Message);
                        logger.LogError(ex, "The links step failed.");
                        steps.Add(Step(LinksStep.StepId, LinksStep.StepId, linkIssues, buildTime, linksTimer, 0, 0));
                    }
                }
            }
        }

        // The elected officials' record (ADR-0048): its own step, not a dependent of any dataset; carried when not selected.
        if (representation is { Any: true })
        {
            var stepId = Representation.RepresentationStep.StepId;
            if (!selection.Includes(stepId))
            {
                steps.AddRange(previousReport?.Steps.Where(s => s.Id == stepId).Select(s => WithFreshness(s, freshness)) ?? []);
            }
            else
            {
                var parts = representation.Fingerprint(geographyHashes);
                var (representationKept, representationReason) = await KeepAsync(stepId, parts, representation.Files);
                if (!representationKept)
                {
                    logger.LogInformation("Reading the deputies ({Reason})", representationReason);
                    using var requests = RawRequestLog.Begin(refresh: freshness is not null);
                    steps.Add(WithInputs(await representation.RunAsync(geographies, raw, buildTime, ct), parts, requests.Log, buildTime));
                }
            }
        }

        // The scheduled trains (ADR-0051): their own step, like the representation; carried when not selected.
        if (timetables is { Any: true })
        {
            var stepId = Timetables.TimetablesStep.StepId;
            if (!selection.Includes(stepId))
            {
                steps.AddRange(previousReport?.Steps.Where(s => s.Id == stepId).Select(s => WithFreshness(s, freshness)) ?? []);
            }
            else
            {
                var parts = timetables.Fingerprint(geographyHashes);
                var (timetablesKept, timetablesReason) = await KeepAsync(stepId, parts, timetables.Files);
                if (!timetablesKept)
                {
                    logger.LogInformation("Reading the timetables ({Reason})", timetablesReason);
                    using var requests = RawRequestLog.Begin(refresh: freshness is not null);
                    steps.Add(WithInputs(await timetables.RunAsync(geographies, raw, buildTime, ct), parts, requests.Log, buildTime));
                }
            }
        }

        // 7. Catalog texts (ADR-0029): the featured indicators, category names and every text in the other languages,
        // over the whole catalog (entries kept from the previous build included). Its own report step.
        var textIssues = new IssueLog();
        var textTimer = Stopwatch.StartNew();
        var catalog = new PublishedCatalog(
            PublishedCatalog.CurrentSchemaVersion, buildTime,
            packs.Select(pack => WithTimetable(WithRepresentation(WithPlaces(pack.CountryInfo(geographies[pack.Code], countryBoundaries[pack.Code],
                CountryPacks.PublishedFeatured(pack.Featured, datasets, textIssues)), placeFilesOf[pack.Code]), pack.Code), pack.Code)).ToList(),
            ArtifactPublisher.Sources,
            datasets.OrderBy(d => d.Category, StringComparer.Ordinal).ThenBy(d => d.Id, StringComparer.Ordinal).ToList(),
            overlays.Count == 0 ? null : overlays.OrderBy(o => o.Category, StringComparer.Ordinal).ThenBy(o => o.Id, StringComparer.Ordinal).ToList(),
            CountryPacks.Published(CountryPacks.Categories(packs),
                datasets.Select(d => d.Category).Concat(overlays.Select(o => o.Category))));
        // God's Eye scenes (ADR-0043, wave 13 agent S): checked against this catalog, before its texts are translated.
        catalog = catalog with
        {
            Scenes = CatalogScenes.Load(packs, catalog, textIssues,
                (country, place) => geographies.TryGetValue(country, out var g) && g.Entities.Any(e => e.Id == place)),
            Live = CatalogLive.Published(packs, catalog.Sources, textIssues),
        };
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

        // Entries of builders that no longer exist stay in the catalog (ADR-0034); the changelog reports each as removed once.
        var retired = previous?.Datasets.Where(d => !builders.Any(b => b.DatasetId == d.Id) && !derivedBuilders.Any(b => b.DatasetId == d.Id))
            .Select(d => (ChangelogKinds.Dataset, d.Id))
            .Concat(previous.Overlays?.Where(o => overlayBuilders.All(b => b.OverlayId != o.Id)).Select(o => (ChangelogKinds.Overlay, o.Id)) ?? [])
            .ToHashSet();
        publisher.PublishCatalog(catalog, retired);
        publisher.PublishReport(new BuildReport(buildTime, steps) { Run = run });

        var failed = Failed(steps);
        foreach (var s in steps)
        {
            logger.LogInformation("{Id,-28} {Status,-10} rows read {Read,7}  published {Published,7}  issues {Issues}",
                s.Id, s.KeptSince is null ? s.Status : "kept", s.RowsRead, s.RowsPublished, s.Issues.Count);
        }

        LogTimings(steps, buildTime, wallClock.Elapsed);
        return failed.Count == 0 ? 0 : 1;
    }

    /// <summary>
    /// Replaces the validity issues of every report step whose builder knows its source's "valid until" date (kept, carried
    /// over or run: one rule), from the date in the cached package and the run's clock. The step keeps its status and files.
    /// </summary>
    private async Task CheckValidityAsync(
        List<BuildStepResult> steps, DateTimeOffset buildTime,
        Func<object, Task<GeographyReference>> geographyOf, CancellationToken ct)
    {
        var today = DateOnly.FromDateTime(buildTime.UtcDateTime);
        var checkedSteps = builders.Where(b => b is IValidityChecked).Select(b => (Id: b.DatasetId, Builder: (object)b))
            .Concat(overlayBuilders.Where(b => b is IValidityChecked).Select(b => (Id: b.OverlayId, Builder: (object)b)));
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
                validity = await ((IValidityChecked)checkedBuilder.Builder).ValidUntilAsync(raw, await geographyOf(checkedBuilder.Builder), ct);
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
    private static List<BuildStepResult> Failed(IEnumerable<BuildStepResult> steps) =>
        steps.Where(s => s.Status is DatasetStatus.Failed or DatasetStatus.Stale || s.Issues.Any(i => i.Severity == IssueSeverity.Error)).ToList();

    /// <summary>
    /// The geography a builder reads, loaded from the raw cache when first asked (its pack's, or the first pack's): for
    /// the validity check of a run that builds nothing (<c>--changed</c> with no source changed). A pack that cannot load
    /// it throws, and the check records the validity as unknown.
    /// </summary>
    private Func<object, Task<GeographyReference>> CachedGeographies(CancellationToken ct)
    {
        var packs = countries.ToList();
        var loaded = new Dictionary<string, GeographyReference>(StringComparer.Ordinal);
        return async builder =>
        {
            var code = builder is ICountrySpecific specific ? specific.CountryCode : packs.FirstOrDefault()?.Code;
            var pack = packs.FirstOrDefault(p => p.Code == code)
                ?? throw new InvalidDataException($"No country pack is registered for '{code}'.");
            if (!loaded.TryGetValue(pack.Code, out var geography))
            {
                loaded[pack.Code] = geography = await pack.LoadGeographyAsync(raw, new IssueLog(), ct);
            }

            return geography;
        };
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
            if (await BoundaryInputs.UnchangedAsync(previousReport?.Steps.FirstOrDefault(s => s.Id == stepId), options.Force || options.OnlyIds?.Contains(stepId) == true,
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

    /// <summary>The country's representation file (ADR-0048) when one is published.</summary>
    private CountryInfo WithRepresentation(CountryInfo country, string code) =>
        representation is { Any: true } && representation.CountryCodes.Contains(code) && publisher.Exists(Representation.RepresentationStep.FilePath(code))
            ? country with { Representation = Representation.RepresentationStep.FilePath(code) }
            : country;

    /// <summary>The country's timetable file (ADR-0051) when one is published.</summary>
    private CountryInfo WithTimetable(CountryInfo country, string code) =>
        timetables is { Any: true } && timetables.CountryCodes.Contains(code) && publisher.Exists(Timetables.TimetablesStep.FilePath(code))
            ? country with { Timetable = Timetables.TimetablesStep.FilePath(code) }
            : country;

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

    /// <summary>wave 19 L: the links step as a dependent of every dataset (ADR-0058); none when it is not registered.</summary>
    private IEnumerable<DependentStep> LinksSteps() =>
        links is { Any: true }
            ? [LinksStep.Dependent(builders.Select(b => b.DatasetId).Concat(derivedBuilders.Select(b => b.DatasetId)))]
            : [];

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
    /// A step that ran, with its fingerprint (ADR-0038) when it published: the requests are its own and those of a shared
    /// computation it reused. A failed or stale step records none, so the next build runs it again; nor does a step that
    /// went on without a file a request failed to get (<see cref="RawRequestLog.Unresolved"/>).
    /// </summary>
    private static BuildStepResult WithInputs(BuildStepResult step, FingerprintParts parts, RawRequestLog? requests, DateTimeOffset buildTime) =>
        step.Status is DatasetStatus.Published or DatasetStatus.Partial && (requests?.Unresolved.Count ?? 0) == 0
            ? step with { Inputs = StepFingerprint.Record(parts, [.. requests?.Requests ?? [], .. requests?.Shared ?? []], buildTime), KeptSince = null }
            : step;

    /// <summary>
    /// What the place files read besides the code and the geography: every catalog dataset's version and status, and each
    /// boundary level's file with its step's fingerprint (a level whose step has none is "unknown", which rebuilds).
    /// </summary>
    private static FingerprintParts PlaceFingerprint(
        string geographyHash, IReadOnlyList<DatasetInfo> datasets, CountryBoundaries boundaries, Func<string, string?> boundaryHash,
        DateTimeOffset buildTime) =>
        new(StepCode.PlacesHash, geographyHash)
        {
            Datasets = datasets.ToDictionary(d => d.Id, d => $"{d.Version} {d.Status}", StringComparer.Ordinal),
            Other = boundaries.Files.ToDictionary(
                f => $"boundaries-{f.Key}", f => $"{f.Value} {boundaryHash(f.Key) ?? $"unknown {buildTime:O}"}", StringComparer.Ordinal),
        };

    /// <summary>
    /// The CLI's last lines: how many steps ran, were kept by their fingerprint and were not selected (<c>--only</c>), the
    /// wall time, and the slowest steps with their status (from the report's steps).
    /// </summary>
    private void LogTimings(List<BuildStepResult> steps, DateTimeOffset buildTime, TimeSpan wall)
    {
        var thisRun = steps.Where(s => s.StartedAt == buildTime).ToList();
        var kept = thisRun.Count(s => s.KeptSince is not null);
        logger.LogInformation("{Ran} step(s) ran, {Kept} kept unchanged (ADR-0038), {NotSelected} not selected; {Seconds:F1} s in all. Slowest steps:",
            thisRun.Count - kept, kept, steps.Count - thisRun.Count, wall.TotalSeconds);
        foreach (var s in steps.OrderByDescending(s => s.DurationMs).ThenBy(s => s.Id, StringComparer.Ordinal).Take(SlowestSteps))
        {
            logger.LogInformation("  {Id,-36} {Status,-10} {Seconds,8:F1} s", s.Id, s.KeptSince is null ? s.Status : "kept", s.DurationMs / 1000.0);
        }
    }

    /// <summary>How many steps the timing table lists.</summary>
    private const int SlowestSteps = 15;

    private static BuildStepResult Step(string id, string kind, IssueLog issues, DateTimeOffset start, Stopwatch timer, int read, int published) =>
        new(id, kind, issues.HasErrors ? DatasetStatus.Failed : DatasetStatus.Published, start, timer.ElapsedMilliseconds, read, published, issues.Issues);
}
