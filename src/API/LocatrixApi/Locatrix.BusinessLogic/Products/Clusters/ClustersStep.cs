using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Clusters;

/// <summary>
/// Clusters (ADR-0086): for each country and each level with enough places and published boundaries, which places touch
/// (queen contiguity, <see cref="Contiguity"/>) and the global Moran's I (<see cref="MoransI"/>) of every indicator the
/// links step would test, at its latest period, written to <c>clusters/&lt;CC&gt;/&lt;level&gt;.json</c>. One report step,
/// <c>clusters</c>: a dependent of every dataset and boundary level (ADR-0034), kept when their versions, the geography
/// and the code are unchanged (ADR-0038). An unreadable dataset or boundary file is a warning and is left out.
/// </summary>
public sealed class ClustersStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "clusters";

    /// <summary>Info: a level's counts (places, places with neighbours, indicators, indicators left out, time) or why it was not done.</summary>
    public const string LevelCode = "clusters.level";

    /// <summary>Info: the places of a level that touch no other place (they are counted, never spread).</summary>
    public const string IslandsCode = "clusters.islands";

    /// <summary>Warning: a dataset or boundary file that could not be read; its indicators or the level are left out.</summary>
    public const string UnreadableCode = "clusters.unreadable";

    /// <summary>The fewest places a level needs, and the fewest counted places an indicator needs (as the links step).</summary>
    public const int MinPlaces = 30;

    /// <summary>The contiguity the files record.</summary>
    public const string ContiguityName = "queen";

    /// <summary>Most ids an islands message lists.</summary>
    private const int MaxIslandIds = 100;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;

    public ClustersStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _countries = [.. countries];
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country pack is registered.</summary>
    public bool Active => _countries.Count > 0;

    /// <summary>The path of a level's file.</summary>
    public static string FileOf(string countryCode, string level) => $"clusters/{countryCode}/{level}.json";

    /// <summary>Every dataset and boundary level (ADR-0034).</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        return steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived or PipelinePhase.Boundaries)
            .Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>Levels of a country the step writes: at least <see cref="MinPlaces"/> places and published boundaries.</summary>
    public static IReadOnlyList<string> LevelsOf(ICountryPack pack, GeographyReference geography, IReadOnlyDictionary<string, string> boundaryFiles)
    {
        ArgumentNullException.ThrowIfNull(pack);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(boundaryFiles);
        return [.. pack.Levels(new Dictionary<string, string>()).Select(l => l.Id)
            .Where(l => boundaryFiles.ContainsKey(l) && geography.AtLevel(l).Count() >= MinPlaces)];
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        var boundaries = _countries.ToDictionary(p => p.Code, p => context.BoundariesOf(p.Code).ToCountryBoundaries(), StringComparer.Ordinal);
        var hashes = _countries.SelectMany(p => boundaries[p.Code].Files.Keys.Select(level =>
                (Key: $"{p.Code}/{level}", Hash: context.BoundaryVersion(p, level) ?? $"unknown {context.BuildTime:O}")))
            .ToDictionary(h => h.Key, h => h.Hash, StringComparer.Ordinal);
        var files = _countries.Where(p => context.Geographies.ContainsKey(p.Code))
            .SelectMany(p => LevelsOf(p, context.Geographies[p.Code], boundaries[p.Code].Files).Select(l => FileOf(p.Code, l))).ToList();
        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.GeographyHashes, context.Datasets, hashes), files, ReadsSources: false,
            reason => context.Logger.LogInformation("Finding which neighbouring places are alike ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The clusters step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, boundaries, context.BuildTime, token))), ct);
    }

    /// <summary>What the files are made from (ADR-0038): the code, the geographies, the boundary files, every dataset's version.</summary>
    /// <param name="boundaryHashes">"CC/level" → the version of the level's published files (<see cref="StepContext.BoundaryVersion"/>).</param>
    public FingerprintParts Fingerprint(
        IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets, IReadOnlyDictionary<string, string> boundaryHashes)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(boundaryHashes);
        var spec = $"options {ContiguityName} {MinPlaces}\n"
            + string.Concat(_countries.SelectMany(p => p.PositionIndicators.Select(m => $"position {p.Code} {m.DatasetId} {m.IndicatorId}\n")));
        var countries = _countries.Select(c => c.Code).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(ClustersStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(spec))),
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
            Other = boundaryHashes.ToDictionary(h => $"boundaries-{h.Key}", h => h.Value, StringComparer.Ordinal),
        };
    }

    /// <summary>Finds the neighbours and Moran's I of every level and writes its file (unless only its time would change).</summary>
    /// <param name="boundaries">Country code → its published boundary files and sources.</param>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets,
        IReadOnlyDictionary<string, CountryBoundaries> boundaries, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(boundaries);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var indicators = 0;
        var values = 0;
        foreach (var pack in _countries)
        {
            ct.ThrowIfCancellationRequested();
            if (!geographies.TryGetValue(pack.Code, out var geography) || !boundaries.TryGetValue(pack.Code, out var country))
            {
                issues.Info(LevelCode, $"No geography or boundaries of {pack.Code} were loaded: its levels were not done.", pack.Code);
                continue;
            }

            var (written, read) = RunCountry(pack, geography, country, datasets, buildTime, issues, ct);
            indicators += written;
            values += read;
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, values, indicators, issues.Issues);
    }

    private (int Indicators, int ValuesRead) RunCountry(
        ICountryPack pack, GeographyReference geography, CountryBoundaries country, IReadOnlyList<DatasetInfo> datasets,
        DateTimeOffset buildTime, IssueLog issues, CancellationToken ct)
    {
        var levels = new List<(string Level, List<string> Ids, int[][] Neighbours)>();
        foreach (var level in pack.Levels(new Dictionary<string, string>()).Select(l => l.Id).Where(l => l != Domain.Geography.GeoLevels.Country))
        {
            var context = $"{pack.Code}/{level}";
            var ids = geography.AtLevel(level).Select(e => e.Id).Order(StringComparer.Ordinal).ToList();
            if (ids.Count < MinPlaces)
            {
                issues.Info(LevelCode, $"{context}: {ids.Count} places, fewer than {MinPlaces}: not done.", context);
                continue;
            }

            if (!country.Files.TryGetValue(level, out var path))
            {
                issues.Info(LevelCode, $"{context}: {ids.Count} places but no published boundaries: not done.", context);
                continue;
            }

            try
            {
                var bytes = _store.Read(path) ?? throw new FileNotFoundException($"Published boundaries not found: {path}");
                var repaired = new List<string>();
                var polygons = PlaceNeighbours.ReadPolygons(bytes, repaired);
                var known = ids.ToHashSet(StringComparer.Ordinal);
                var without = ids.Except(polygons.Select(p => p.Id), StringComparer.Ordinal).ToList();
                var neighbours = Contiguity.Queen(ids, polygons);
                var islands = ids.Where((_, i) => neighbours[i].Length == 0).ToList();
                issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
                    $"{context}: {ids.Count} places, queen neighbours {neighbours.Sum(n => n.Length) / 2} pairs ({polygons.Count} polygons read, {repaired.Count} repaired, " +
                    $"{without.Count} places without a polygon, {polygons.Count(p => !known.Contains(p.Id))} polygons of places not in the level)."), context);
                if (islands.Count > 0)
                {
                    issues.Info(IslandsCode,
                        $"{context}: {islands.Count} of {ids.Count} places touch no other place and are left out of every statistic: " +
                        $"{string.Join(", ", islands.Take(MaxIslandIds))}{(islands.Count > MaxIslandIds ? ", …" : string.Empty)}.", context);
                }

                levels.Add((level, ids, neighbours));
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException
                                           or NetTopologySuite.Geometries.TopologyException)
            {
                issues.Warning(UnreadableCode, $"{context}: the boundaries could not be read ({ex.Message}): the level was not done.", context);
            }
        }

        if (levels.Count == 0)
        {
            return (0, 0);
        }

        var placeOf = new Dictionary<string, (string Level, int Index)>(StringComparer.Ordinal);
        foreach (var (level, ids, _) in levels)
        {
            for (var i = 0; i < ids.Count; i++)
            {
                placeOf[ids[i]] = (level, i);
            }
        }

        var placeCounts = levels.ToDictionary(l => l.Level, l => l.Ids.Count, StringComparer.Ordinal);
        var wanted = new List<(DatasetInfo Dataset, HashSet<string> Indicators)>();
        foreach (var dataset in datasets.Where(d => d.CountryCode == pack.Code && d.Status != DatasetStatus.Failed).OrderBy(d => d.Id, StringComparer.Ordinal))
        {
            if (!dataset.GeoLevels.Any(placeCounts.ContainsKey))
            {
                continue;
            }

            var ids = dataset.Indicators.Where(i => IndicatorPairs.NotTested(i, dataset.Indicators) is null
                && !pack.PositionIndicators.Any(m => m.Matches(dataset.Id, i.Id))).Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
            if (ids.Count > 0)
            {
                wanted.Add((dataset, ids));
            }
        }

        var series = new ConcurrentDictionary<string, LatestRead>(StringComparer.Ordinal);
        var parallel = new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) };
        Parallel.ForEach(wanted, parallel, w =>
        {
            try
            {
                series[w.Dataset.Id] = LatestValues.Read(_store, w.Dataset, w.Indicators,
                    id => placeOf.TryGetValue(id, out var place) ? place : null, placeCounts, MinPlaces, skipCoverageGaps: true);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                lock (issues)
                {
                    issues.Warning(UnreadableCode, $"{w.Dataset.Id} could not be read ({ex.Message}): its indicators were not tested for clusters.", w.Dataset.Id);
                }
            }
        });

        var total = 0;
        foreach (var (level, ids, neighbours) in levels)
        {
            ct.ThrowIfCancellationRequested();
            var timer = Stopwatch.StartNew();
            var neighbourLists = neighbours.Select(n => (IReadOnlyList<int>)n).ToList();
            var results = new List<ClusterIndicator>();
            var tooFew = 0;
            var tried = 0;
            foreach (var (dataset, _) in wanted)
            {
                if (!series.TryGetValue(dataset.Id, out var read))
                {
                    continue;
                }

                foreach (var s in read.Series.Where(s => s.Level == level).OrderBy(s => s.IndicatorId, StringComparer.Ordinal))
                {
                    tried++;
                    if (MoransI.Compute(s.Values, neighbourLists) is not { } moran || moran.N < MinPlaces)
                    {
                        tooFew++;
                        continue;
                    }

                    results.Add(new ClusterIndicator(dataset.Id, s.IndicatorId, s.Period, moran.N,
                        Round(moran.I, 4), Round(moran.Z, 2), Round(moran.P, 4)));
                }
            }

            results = [.. results.OrderByDescending(r => r.ZScore).ThenBy(r => r.DatasetId, StringComparer.Ordinal).ThenBy(r => r.IndicatorId, StringComparer.Ordinal)];
            var artifact = new ClustersArtifact(ClustersArtifact.CurrentSchemaVersion, buildTime, pack.Code, level, ContiguityName, ids,
                [.. neighbours.Select(n => (IReadOnlyList<int>)n)], neighbours.Count(n => n.Length == 0), results,
                Credits(pack.Code, level, country, results, datasets, issues));
            Write(FileOf(pack.Code, level), artifact);
            total += results.Count;
            issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
                $"{pack.Code}/{level}: {results.Count} indicators with Moran's I of {tried} with values for {MinPlaces} or more places " +
                $"({tooFew} left out: fewer than {MinPlaces} places with a value next to a place with a value, or no variation); {timer.Elapsed.TotalSeconds:0.0} s."), $"{pack.Code}/{level}");
        }

        return (total, series.Values.Sum(r => r.Series.Sum(s => s.Count)));
    }

    /// <summary>The credits (ADR-0025): the level's boundaries, and every dataset an indicator of the file comes from.</summary>
    private ArtifactCredits Credits(
        string countryCode, string level, CountryBoundaries country, IReadOnlyList<ClusterIndicator> indicators, IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        var registry = ArtifactPublisher.Sources;
        var levelNames = _publisher.LevelNames(countryCode);
        var contents = new List<CreditContent>();
        if (country.Sources.TryGetValue(level, out var boundarySource))
        {
            if (registry.All(s => s.Id != boundarySource))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"The boundaries of {countryCode}/{level} name the source '{boundarySource}', which is not in the source registry.");
            }
            else
            {
                contents.Add(new CreditContent("boundaries", level, levelNames.GetValueOrDefault(level, level), null, [boundarySource], null));
            }
        }

        foreach (var group in indicators.GroupBy(i => i.DatasetId, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var dataset = datasets.First(d => d.Id == group.Key && d.Status != DatasetStatus.Failed);
            var computed = group
                .Select(i => dataset.Indicators.First(d => d.Id == i.IndicatorId) is var indicator && indicator.DerivedLevels.Contains(level)
                    ? PublishedCredits.ComputedNote(indicator, levelNames)
                    : null)
                .OfType<string>().Distinct(StringComparer.Ordinal).ToList();
            foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"{dataset.Id} names the source '{unknown}', which is not in the source registry: the clusters' credits cannot list it.");
            }

            var licence = dataset.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
            contents.Add(new CreditContent("dataset", dataset.Id, dataset.Title, licence,
                [.. dataset.SourceIds.Where(id => registry.Any(s => s.Id == id))], computed.Count > 0 ? computed : null));
        }

        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal).Select(id => registry.First(s => s.Id == id)).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    /// <summary>Writes a file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun).</summary>
    private void Write(string path, ClustersArtifact artifact)
    {
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<ClustersArtifact>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(artifact with { GeneratedAt = previous.GeneratedAt }, Json).AsSpan().SequenceEqual(stored))
                {
                    return;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is simply replaced.
            }
        }

        _store.Write(path, JsonSerializer.SerializeToUtf8Bytes(artifact, Json));
    }

    /// <summary>Rounds half away from zero; + 0.0 turns a rounded -0 into 0 (no "-0" z-scores in the file).</summary>
    private static double Round(double value, int digits) => Math.Round(value, digits, MidpointRounding.AwayFromZero) + 0.0;
}
