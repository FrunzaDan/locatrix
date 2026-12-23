using System.Diagnostics;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline.Steps;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Runs a build (ADR-0059): resolves which steps run (<c>--only</c>, their dependents, <c>--changed</c>), runs the
/// phases in order (<see cref="PipelinePhase"/>: geography → boundaries (both per country pack, ADR-0032) → datasets →
/// overlays → derived datasets → place files (ADR-0037) → checks, links, representation, timetables → catalog texts),
/// then publishes the catalog and the build report. Each step is isolated (<see cref="StepExecutor"/>): a failing dataset
/// is reported and does not stop the others.
/// </summary>
/// <param name="countries">The country packs, in registration order; the first is the default country of builders.</param>
/// <param name="steps">The registered steps besides those made from builders and packs (checks, links, representation, timetables).</param>
/// <param name="placeFiles">The place-file writer the module <c>Products/Places</c> registers; one places step per pack calls it.</param>
public sealed class PipelineRunner(
    IRawStore raw,
    ArtifactPublisher publisher,
    IEnumerable<ICountryPack> countries,
    IEnumerable<IDatasetBuilder> builders,
    IEnumerable<IDerivedDatasetBuilder> derivedBuilders,
    IEnumerable<IOverlayBuilder> overlayBuilders,
    IEnumerable<IPipelineStep> steps,
    IRemoteFiles remote,
    IPlaceFilesWriter placeFiles,
    SpecChecks specChecks,
    TimeProvider clock,
    ILogger<PipelineRunner> logger)
{
    /// <summary>
    /// Every dataset the pipeline can build (source and derived builders) with the indicator ids it can publish, known
    /// before any download: what the modules' start-up input checks run against (<see cref="Modules.IPipelineModule.CheckInputs"/>: the ratio specs').
    /// </summary>
    public IReadOnlyDictionary<string, IReadOnlyCollection<string>> BuildableIndicators() =>
        builders.Select(b => (b.DatasetId, b.IndicatorIds))
            .Concat(derivedBuilders.Select(b => (b.DatasetId, b.IndicatorIds)))
            .ToDictionary(b => b.DatasetId, b => b.IndicatorIds, StringComparer.Ordinal);

    /// <summary>
    /// The id rules (<see cref="StepIdRules"/>, ADR-0063) over every dataset and overlay builder: checked when the pipeline
    /// is put together (<c>AddBusinessLogic</c>), so a bad id or former id stops the CLI before any download.
    /// </summary>
    public void CheckIds() =>
        StepIdRules.Check(countries.ToList(),
        [
            .. builders.Select(b => (b.DatasetId, (object)b)),
            .. overlayBuilders.Select(b => (b.OverlayId, (object)b)),
            .. derivedBuilders.Select(b => (b.DatasetId, (object)b)),
        ]);

    /// <returns>0 when every step succeeded, 1 when at least one step failed, 2 for a definition or usage error.</returns>
    public async Task<int> RunAsync(PipelineOptions options, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(options);
        var buildTime = clock.GetUtcNow();
        var wallClock = Stopwatch.StartNew();
        var packs = countries.ToList();
        IReadOnlyList<IPipelineStep> all;
        try
        {
            all = StepsInRunOrder(packs);
        }
        catch (InvalidDataException ex)
        {
            logger.LogError("{Error}", ex.Message);
            return 2;
        }

        // An --only or --keep id that names nothing is a typo: fail before any work instead of publishing an empty run.
        // Every run loads the geography and writes the catalog texts, so those are not ids to ask for.
        var known = all.Where(s => s.Phase is not (PipelinePhase.Geography or PipelinePhase.CatalogTexts)).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var (option, ids) in new[] { ("--only", options.OnlyIds), ("--keep", options.KeepIds) })
        {
            var unknown = ids?.Where(id => !known.Contains(id)).Order(StringComparer.Ordinal).ToList();
            if (ids is not null && (ids.Count == 0 || unknown!.Count > 0))
            {
                logger.LogError("{Option} needs known dataset, overlay or boundary step ids; unknown: {Ids}", option, unknown!.Count == 0 ? "(none given)" : string.Join(", ", unknown));
                return 2;
            }
        }

        var previous = publisher.ReadPreviousCatalog();
        var previousReport = publisher.ReadPreviousReport();

        // Which steps run (ADR-0034): --changed asks every candidate's sources first; dependents follow the inputs.
        FreshnessPlan? freshness = null;
        IReadOnlyDictionary<string, string>? codeChanged = null;
        var requested = options.OnlyIds;
        if (options.Changed != ChangedMode.Off)
        {
            var candidates = all.Where(s => s.ChecksSources).Select(s => s.Id).Where(options.Includes);
            var rare = builders.Where(b => b is IRareStep).Select(b => b.DatasetId)
                .Concat(overlayBuilders.Where(b => b is IRareStep).Select(b => b.OverlayId)).ToHashSet(StringComparer.Ordinal);
            freshness = await new SourceFreshness(remote).CheckAsync(candidates, previousReport, options.Changed, buildTime, ct, rare);
            // Steps that read sources nothing can date politely are named with the command that refreshes them, never skipped silently.
            freshness = freshness.WithNotChecked(
                all.Where(s => s.NotChecked is not null && options.Includes(s.Id)).Select(s => (s.Id, s.NotChecked!)), buildTime);
            // The sources cannot see code: a step whose code changed runs too, as a plain build would run it (2026-12-14).
            codeChanged = CodeChanges.Find(previousReport, all.Select(s => (s.Id, s.CodeHash)), options.Includes, options.KeepIds, StepCode.NameOf);
            freshness = freshness.WithCodeChanges(codeChanged);
            requested = freshness.ToRun;
        }

        var selection = StepSelection.Resolve(requested, options.WithDependents,
            all.Select(s => s.DependsOn(all) is { } inputs ? new DependentStep(s.Id, inputs) : null).OfType<DependentStep>());
        PipelineLog.Selection(logger, options, selection, freshness, codeChanged);
        if (options.DryRun)
        {
            // What a build would rerun for its code alone, and whether the cached analyses behind the steps that state a
            // "valid until" date are there for this code (ADR-0071); spec, input and source changes show only in a real build.
            PipelineLog.CodeCheck(logger, previousReport, StepCode.CurrentHashes(), options.KeepIds);
            await ProbeCachedAnalysesAsync(packs, ct);
            return 0;
        }

        var run = new BuildRun(
            options.Changed switch { ChangedMode.UnknownRuns => BuildModes.Changed, ChangedMode.Strict => BuildModes.ChangedStrict, _ => requested is null ? BuildModes.All : BuildModes.Only },
            requested?.Order(StringComparer.Ordinal).ToList(), selection.Dependents, selection.NotRebuilt.Count == 0 ? null : selection.NotRebuilt);
        if (freshness is not null && requested is { Count: 0 } && previousReport is not null)
        {
            // Nothing changed: the published files and the catalog stay as they are; only the report records the check,
            // and the "valid until" dates, which pass with the clock and not with the sources.
            var unchanged = previousReport.Steps.Select(s => StepExecutor.WithFreshness(s, freshness)).ToList();
            await StepExecutor.CheckValidityAsync(unchanged, ValidityChecked(), raw, logger, buildTime, CachedGeographies(packs, ct), ct);
            publisher.PublishReport(new BuildReport(ContractVersion.Current, buildTime, unchanged) { Run = run });
            logger.LogInformation("No checked source changed: nothing was built.{NotChecked}",
                freshness.NotChecked.Count == 0 ? "" : $" Not checked: {string.Join(", ", freshness.NotChecked.Order(StringComparer.Ordinal))} (see above).");
            return StepExecutor.Failed(unchanged).Count == 0 ? 0 : 1;
        }

        if (packs.Count == 0)
        {
            logger.LogError("No country pack is registered.");
            return 2;
        }

        var context = new StepContext(raw, publisher, logger, options, selection, freshness, previous, previousReport, buildTime, packs);
        await RunPhasesAsync(context, all, ct, PipelinePhase.Geography);
        if (context.Aborted)
        {
            return 1;
        }

        await RunPhasesAsync(context, all, ct, PipelinePhase.Boundaries);
        context.CheckPublishedFiles(all.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived).Select(s => s.Id), ct);
        await RunPhasesAsync(context, all, ct, PipelinePhase.Datasets, PipelinePhase.Overlays, PipelinePhase.Derived);
        context.CarryOverUnbuilt();
        // The full-resolution polygons and what is built on them are read up to here (one later reader loads them again):
        // the place files and products after this run without them in memory (RunMemo).
        if (RunMemo.LetGoAll() is > 0 and var released)
        {
            logger.LogInformation("Let go of {Count} shared results (UAT polygons and their locator, protected areas, …) after the derived datasets", released);
        }

        await RunPhasesAsync(context, all, ct, PipelinePhase.Places);
        // The "valid until" of sources that state one, on every build: a kept or carried-over step copies its old issues.
        await StepExecutor.CheckValidityAsync(context.Steps, ValidityChecked(), raw, logger, buildTime, b => Task.FromResult(context.GeographyOf(b)), ct);
        await RunPhasesAsync(context, all, ct,
            PipelinePhase.Checks, PipelinePhase.Links, PipelinePhase.Representation, PipelinePhase.Timetables, PipelinePhase.TimetableStops, PipelinePhase.Content,
            PipelinePhase.CatalogTexts);

        // Entries of builders that no longer exist stay in the catalog (ADR-0034); the changelog reports each as removed
        // once. A renamed entry is not one of them: CarryOverUnbuilt dropped its former id (ADR-0063).
        var retired = previous?.Datasets.Where(d => !builders.Any(b => b.DatasetId == d.Id) && !derivedBuilders.Any(b => b.DatasetId == d.Id))
            .Select(d => (ChangelogKinds.Dataset, d.Id))
            .Concat(previous.Overlays?.Where(o => overlayBuilders.All(b => b.OverlayId != o.Id)).Select(o => (ChangelogKinds.Overlay, o.Id)) ?? [])
            .ToHashSet();
        // The changelog's entries under an unknown id are reported on the catalog's own step (catalog-texts).
        var catalogIssues = new IssueLog();
        publisher.PublishCatalog(context.Catalog!, retired, catalogIssues);
        AddCatalogIssues(context.Steps, catalogIssues);
        // A renamed entry's files under its former id, and a withdrawn entry's, go once the catalog no longer names them (ADR-0063, ADR-0102).
        if (publisher.DeleteFormerFolders(context.Catalog!, CountryPacks.WithdrawnIdsOf(packs)) is { Count: > 0 } deleted)
        {
            logger.LogInformation("Deleted {Count} files under former or withdrawn ids: {Files}", deleted.Count, string.Join(", ", deleted));
        }
        publisher.PublishReport(new BuildReport(ContractVersion.Current, buildTime, context.Steps) { Run = run });

        PipelineLog.Summary(logger, context.Steps, buildTime, wallClock.Elapsed);
        PipelineLog.PartCheck(logger, context.PartHasher);
        return StepExecutor.Failed(context.Steps).Count == 0 ? 0 : 1;
    }

    /// <summary>
    /// Every active step in run order: those made from the country packs and builders (derived datasets in build order;
    /// a cycle is a definition error), then the registered ones, sorted by phase (stable: registration order within one).
    /// </summary>
    private List<IPipelineStep> StepsInRunOrder(List<ICountryPack> packs)
    {
        string Id(ICountryPack pack, string id) => StepContext.StepIdOf(packs.Count, pack, id);
        var registered = steps.Where(s => s.Active).ToList();
        IEnumerable<IPipelineStep> all =
        [
            .. packs.Select(pack => new GeographyStep(pack, Id(pack, "geography"))),
            .. packs.SelectMany(pack => pack.Boundaries.Select(source => new BoundaryLevelStep(pack, source, Id(pack, $"boundaries-{source.Level}")))),
            .. builders.Select(builder => new DatasetStep(builder, specChecks)),
            .. overlayBuilders.Select(builder => new OverlayStep(builder)),
            .. StepSelection.InBuildOrder(derivedBuilders).Select(builder => new DerivedStep(builder, specChecks)),
            .. packs.Select(pack => new PlacesStep(pack, placeFiles, Id(pack, PlacesStep.Kind))),
            .. registered,
            new CatalogTextsStep([.. registered.OfType<ICountryFileStep>()]),
        ];
        return [.. all.OrderBy(s => s.Phase)];
    }

    /// <summary>Runs the steps of each phase in order; stops when a step aborts the build (a geography that failed).</summary>
    /// <summary>
    /// Adds what publishing the catalog reported to the catalog's own report step (<see cref="CatalogTextsStep"/>): a
    /// warning makes a published step partial. Nothing is dropped: without that step the issues are a step of their own.
    /// </summary>
    public static void AddCatalogIssues(List<BuildStepResult> steps, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(steps);
        ArgumentNullException.ThrowIfNull(issues);
        if (issues.Issues.Count == 0)
        {
            return;
        }

        var at = steps.FindIndex(s => s.Id == CatalogTextsStep.StepId);
        if (at < 0)
        {
            steps.Add(new BuildStepResult(CatalogTextsStep.StepId, "texts", issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
                DateTimeOffset.UtcNow, 0, 0, 0, issues.Issues));
            return;
        }

        var step = steps[at];
        steps[at] = step with
        {
            Issues = [.. step.Issues, .. issues.Issues],
            Status = step.Status == DatasetStatus.Published && (issues.HasWarnings || issues.HasErrors) ? DatasetStatus.Partial : step.Status,
        };
    }

    private static async Task RunPhasesAsync(StepContext context, IReadOnlyList<IPipelineStep> all, CancellationToken ct, params PipelinePhase[] phases)
    {
        foreach (var step in all.Where(s => phases.Contains(s.Phase)))
        {
            await step.ExecuteAsync(context, ct);
            if (context.Aborted)
            {
                return;
            }
        }
    }

    /// <summary>
    /// The dry run's look at the cached analyses: the "valid until" check of each step that states one reads it from the
    /// analysis stored for the current code, source file and geography (the flood analysis), so a failure here means the
    /// next build computes it again. Nothing is downloaded or written.
    /// </summary>
    private async Task ProbeCachedAnalysesAsync(List<ICountryPack> packs, CancellationToken ct)
    {
        var geographyOf = CachedGeographies(packs, ct);
        foreach (var (id, builder) in ValidityChecked())
        {
            try
            {
                var validity = await builder.ValidUntilAsync(raw, await geographyOf(builder), ct);
                logger.LogInformation("{Id}: its cached analysis is there for this code (valid until {Until})", id, validity?.Until.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture) ?? "-");
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                logger.LogWarning("{Id}: no cached analysis for this code, source and geography, a build computes it again ({Reason})", id, ex.Message);
            }
        }
    }

    /// <summary>The steps whose builder knows its source's "valid until" date: datasets, then overlays, in registration order.</summary>
    private IEnumerable<(string Id, IValidityChecked Builder)> ValidityChecked() =>
        builders.OfType<IValidityChecked>().Select(b => (((IDatasetBuilder)b).DatasetId, b))
            .Concat(overlayBuilders.OfType<IValidityChecked>().Select(b => (((IOverlayBuilder)b).OverlayId, b)));

    /// <summary>
    /// The geography a builder reads, loaded from the raw cache when first asked (its pack's, or the first pack's): for
    /// the validity check of a run that builds nothing (<c>--changed</c> with no source changed). A pack that cannot load
    /// it throws, and the check records the validity as unknown.
    /// </summary>
    private Func<object, Task<GeographyReference>> CachedGeographies(List<ICountryPack> packs, CancellationToken ct)
    {
        var loaded = new Dictionary<string, GeographyReference>(StringComparer.Ordinal);
        return async builder =>
        {
            var code = builder is ICountrySpecific specific ? specific.CountryCode : packs.Count == 0 ? null : packs[0].Code;
            var pack = packs.FirstOrDefault(p => p.Code == code)
                ?? throw new InvalidDataException($"No country pack is registered for '{code}'.");
            if (!loaded.TryGetValue(pack.Code, out var geography))
            {
                loaded[pack.Code] = geography = await pack.LoadGeographyAsync(raw, new IssueLog(), ct);
            }

            return geography;
        };
    }
}
