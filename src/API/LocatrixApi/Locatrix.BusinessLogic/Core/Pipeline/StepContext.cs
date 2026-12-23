using System.Collections.Concurrent;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// One build run as its steps see it (ADR-0059): what the run was asked for, the previous build, and what the earlier
/// phases have published so far (geographies, boundary levels, datasets, overlays, place files, report steps).
/// </summary>
public sealed class StepContext
{
    private readonly ConcurrentDictionary<string, string?> _publishedProblems = new(StringComparer.Ordinal);
    private readonly Dictionary<string, BoundaryLevels> _boundaries = new(StringComparer.Ordinal);

    /// <param name="logger">The runner's logger: every step's lines keep one category.</param>
    public StepContext(
        IRawStore raw, ArtifactPublisher publisher, ILogger logger, PipelineOptions options, StepSelection selection,
        FreshnessPlan? freshness, PublishedCatalog? previous, BuildReport? previousReport, DateTimeOffset buildTime, IReadOnlyList<ICountryPack> packs)
    {
        Raw = raw;
        Publisher = publisher;
        Logger = logger;
        Options = options;
        Selection = selection;
        Freshness = freshness;
        Previous = previous;
        PreviousReport = previousReport;
        BuildTime = buildTime;
        Packs = packs;
        Executor = new StepExecutor(this);
        PartHasher = new PartHasher(publisher.ReadArtifact);
    }

    public IRawStore Raw { get; }

    public ArtifactPublisher Publisher { get; }

    public ILogger Logger { get; }

    public PipelineOptions Options { get; }

    public StepSelection Selection { get; }

    /// <summary>The source check of <c>--changed</c>; null otherwise.</summary>
    public FreshnessPlan? Freshness { get; }

    public PublishedCatalog? Previous { get; }

    public BuildReport? PreviousReport { get; }

    public DateTimeOffset BuildTime { get; }

    /// <summary>The country packs, in registration order; the first is the default country of builders.</summary>
    public IReadOnlyList<ICountryPack> Packs { get; }

    public StepExecutor Executor { get; }

    /// <summary>Hashes the steps' published files for the keep check (ADR-0038, 2026-12-14 amendment); its totals are logged.</summary>
    public PartHasher PartHasher { get; }

    /// <summary>A dataset's published files now (observations, yearly and records files) for the keep check, or none.</summary>
    public PublishedParts DatasetParts(Func<DatasetInfo?> entry) =>
        new(() => entry() is { } dataset ? Publisher.DatasetParts(dataset) : [], PartHasher);

    /// <summary>The report's steps so far, in run order.</summary>
    public List<BuildStepResult> Steps { get; } = [];

    /// <summary>Country code → its geography reference (Geography phase).</summary>
    public Dictionary<string, GeographyReference> Geographies { get; } = new(StringComparer.Ordinal);

    /// <summary>Country code → the geography part of fingerprints (ADR-0038).</summary>
    public Dictionary<string, string> GeographyHashes { get; } = new(StringComparer.Ordinal);


    /// <summary>The catalog's datasets as this build publishes them (built, kept or carried over).</summary>
    public List<DatasetInfo> Datasets { get; } = [];

    /// <summary>The catalog's overlays as this build publishes them.</summary>
    public List<OverlayInfo> Overlays { get; } = [];

    /// <summary>The dataset and overlay ids selected in this run (built or kept): the others are carried over.</summary>
    public HashSet<string> BuiltIds { get; } = new(StringComparer.Ordinal);

    /// <summary>The datasets whose builder ran (not kept): the place files recompute only these (ADR-0037 amendment).</summary>
    public HashSet<string> RanIds { get; } = new(StringComparer.Ordinal);

    /// <summary>Country code → its place files (the previous ones until the step publishes new ones).</summary>
    public Dictionary<string, Domain.Places.PlaceFiles?> PlaceFiles { get; } = new(StringComparer.Ordinal);

    /// <summary>
    /// Source id → its publisher's icon and logo as published (ADR-0085, paths from the data root): the logos step's result,
    /// or the previous catalog's while the step is kept or not run. The catalog's sources carry them.
    /// </summary>
    public Dictionary<string, SourceImages> SourceImages { get; } = new(StringComparer.Ordinal);

    /// <summary>The catalog to publish (CatalogTexts phase).</summary>
    public PublishedCatalog? Catalog { get; set; }

    /// <summary>Set when a geography failed: the build stops after the report.</summary>
    public bool Aborted { get; set; }

    /// <summary>One pack keeps the plain step ids ("geography", "boundaries-lau"); with several, each is prefixed with its code.</summary>
    public static string StepIdOf(int packCount, ICountryPack pack, string id)
    {
        ArgumentNullException.ThrowIfNull(pack);
        return packCount == 1 ? id : $"{pack.Code.ToLowerInvariant()}-{id}";
    }

    /// <summary>A pack's step id as this run names it.</summary>
    public string StepId(ICountryPack pack, string id) => StepIdOf(Packs.Count, pack, id);

    /// <summary>The pack a builder runs against: its own country's (<see cref="ICountrySpecific"/>) or the first pack.</summary>
    public ICountryPack PackOf(object builder) =>
        builder is ICountrySpecific specific ? CountryPacks.Of(Packs, specific.CountryCode) : Packs[0];

    /// <summary>The geography a builder runs against: its pack's (<see cref="PackOf"/>).</summary>
    public GeographyReference GeographyOf(object builder) => Geographies[PackOf(builder).Code];

    /// <summary>A country's boundary levels as published or kept so far (Boundaries phase); its bbox starts as the previous catalog's.</summary>
    public BoundaryLevels BoundariesOf(string countryCode)
    {
        if (!_boundaries.TryGetValue(countryCode, out var levels))
        {
            _boundaries[countryCode] = levels = new BoundaryLevels(Previous?.Countries.FirstOrDefault(c => c.Code == countryCode)?.Bbox);
        }

        return levels;
    }

    /// <summary>
    /// The version of a boundary level's published files as this build has them (<see cref="BoundaryInputs.PublishedVersion"/>):
    /// what the place files and clusters record, so a level rebuilt into the same bytes keeps them. Null when the level's
    /// step recorded no files this build (it failed): its dependents then run.
    /// </summary>
    public string? BoundaryVersion(ICountryPack pack, string level) =>
        BoundaryInputs.PublishedVersion(Steps.LastOrDefault(s => s.Id == StepId(pack, $"boundaries-{level}")));

    public DatasetInfo? PreviousDataset(string id) => Previous?.Datasets.FirstOrDefault(d => d.Id == id);

    public OverlayInfo? PreviousOverlay(string id) => Previous?.Overlays?.FirstOrDefault(o => o.Id == id);

    /// <summary>A dataset as published now: this build's version, else the previous one unless this run rebuilt it.</summary>
    public DatasetInfo? CurrentDataset(string id) =>
        Datasets.FirstOrDefault(d => d.Id == id) ?? (BuiltIds.Contains(id) ? null : PreviousDataset(id));

    /// <summary>An overlay as published now: this build's version, else the previous one unless this run rebuilt it.</summary>
    public OverlayInfo? CurrentOverlay(string id) =>
        Overlays.FirstOrDefault(o => o.Id == id) ?? (BuiltIds.Contains(id) ? null : PreviousOverlay(id));

    /// <summary>
    /// The keep check's look at each published observations file (whole JSON, the catalog's version, its yearly files
    /// there), for every dataset that may be kept, up front and in parallel: one at a time it takes ~0.6 s for ~170 MB.
    /// </summary>
    public void CheckPublishedFiles(IEnumerable<string> datasetIds, CancellationToken ct)
    {
        var keepable = datasetIds.Where(id => Selection.Includes(id) && Options.MayKeep(Selection, id))
            .Select(PreviousDataset).OfType<DatasetInfo>().ToList();
        Parallel.ForEach(keepable, new ParallelOptions { CancellationToken = ct }, d => _publishedProblems[d.Id] = Publisher.PublishedProblem(d));
    }

    /// <summary>What is wrong with a dataset's published files (null when nothing), from the up-front check when it ran.</summary>
    public string? PublishedProblem(DatasetInfo entry)
    {
        ArgumentNullException.ThrowIfNull(entry);
        return _publishedProblems.TryGetValue(entry.Id, out var problem) ? problem : Publisher.PublishedProblem(entry);
    }

    /// <summary>
    /// Datasets and overlays not rebuilt in this run (<c>--only</c>) keep their previous catalog entry and build-report step;
    /// so do entries whose builder no longer exists (ADR-0034), unless the entry was renamed: an entry under a former id
    /// of one this catalog has (<see cref="ICountryPack.FormerIds"/>, ADR-0063) is dropped, with its report step; so is one the
    /// pack withdrew (<see cref="ICountryPack.WithdrawnIds"/>, ADR-0102). While
    /// the renamed one has never published (its first build failed), the entry under the former id stays.
    /// </summary>
    public void CarryOverUnbuilt()
    {
        if (Previous is null)
        {
            return;
        }

        var datasets = Previous.Datasets.Where(d => !BuiltIds.Contains(d.Id)).ToList();
        var overlays = (Previous.Overlays ?? []).Where(o => !BuiltIds.Contains(o.Id)).ToList();
        var current = Datasets.Select(d => (d.CountryCode, d.Id)).Concat(datasets.Select(d => (d.CountryCode, d.Id)))
            .Concat(Overlays.Select(o => (o.CountryCode, o.Id))).Concat(overlays.Select(o => (o.CountryCode, o.Id)));
        var dropped = current.SelectMany(e => CountryPacks.FormerIdsOf(Packs, e.CountryCode, e.Id) ?? [])
            .Concat(CountryPacks.WithdrawnIdsOf(Packs))
            .ToHashSet(StringComparer.Ordinal);
        Datasets.AddRange(datasets.Where(d => !dropped.Contains(d.Id)));
        Overlays.AddRange(overlays.Where(o => !dropped.Contains(o.Id)));
        var keptIds = Datasets.Select(d => d.Id).Concat(Overlays.Select(o => o.Id))
            .Where(id => !BuiltIds.Contains(id)).ToHashSet(StringComparer.Ordinal);
        Steps.AddRange(PreviousReport?.Steps.Where(s => keptIds.Contains(s.Id)).Select(s => StepExecutor.WithFreshness(s, Freshness)) ?? []);
    }
}

/// <summary>A source's published icon and logo (ADR-0085); either may be absent. <paramref name="LogoLight"/>: the logo needs a contour on light pages.</summary>
public sealed record SourceImages(string? Icon, string? Logo, bool LogoLight = false);
