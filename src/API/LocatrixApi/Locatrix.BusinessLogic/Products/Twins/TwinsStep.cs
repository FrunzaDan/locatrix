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
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Twins;

/// <summary>
/// Twins (ADR-0066, wave 20b A2): for each country and level its pack gives a basis for
/// (<see cref="ICountryPack.TwinBasis"/>), every place's nearest places at the start year, written to
/// <c>twins/&lt;CC&gt;/&lt;level&gt;.json</c>. One report step, <c>twins</c>: a dependent of the basis datasets
/// (ADR-0034), kept when their versions, the geography, the basis and the code are unchanged (ADR-0038). A refused or
/// missing basis entry is a warning and is left out; places without every basis value are counted (info). A level whose
/// file would pass the split size (<see cref="DefaultSplitBytes"/>) is split per parent (wave F2): an index at
/// <see cref="FileOf"/> and one part per parent at <see cref="PartOf"/>, so a place page loads its county's twins only.
/// </summary>
public sealed class TwinsStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "twins";

    /// <summary>Info: a level's counts (places compared, places without a basis value, periods used, time).</summary>
    public const string LevelCode = "twins.level";

    /// <summary>Info: a level not compared (too few places with every basis value, no geography), with why.</summary>
    public const string LevelSkippedCode = "twins.level-skipped";

    /// <summary>Warning: a basis entry the step refuses (sensitive, modelled, categorical, over the cap); it is left out.</summary>
    public const string RefusedCode = "twins.basis-refused";

    /// <summary>Warning: a basis entry that is not published, failed, or has no period near the start year; it is left out.</summary>
    public const string MissingCode = "twins.basis-missing";

    /// <summary>Twins per place.</summary>
    public const int TwinCount = 5;

    /// <summary>The most basis indicators: population, density, wealth and at most 3 more (ADR-0066).</summary>
    public const int MaxBasis = 6;

    /// <summary>The fewest places with every basis value a level needs to be compared.</summary>
    public const int MinPlaces = 10;

    /// <summary>A period near the start year counts only when it has values for at least this share of the level's places.</summary>
    public const double MinPeriodShare = 0.5;

    /// <summary>A level's file over this many bytes is split per parent (the municipalities' whole file was 793 kB).</summary>
    public const int DefaultSplitBytes = 100 * 1024;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;
    private readonly int _splitBytes;

    /// <param name="splitBytes">A level's file over this many bytes is split per parent (tests pass a small one).</param>
    public TwinsStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries, int splitBytes = DefaultSplitBytes)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _countries = [.. countries.Where(c => c.TwinBasis.Count > 0)];
        _splitBytes = splitBytes;
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build, after the place files.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country declares a basis.</summary>
    public bool Active => _countries.Count > 0;

    /// <summary>The path of a level's file (whole, or the index of its parts).</summary>
    public static string FileOf(string countryCode, string level) => $"twins/{countryCode}/{level}.json";

    /// <summary>The folder of a split level's parts.</summary>
    public static string PartsFolderOf(string countryCode, string level) => $"twins/{countryCode}/{level}";

    /// <summary>The path of a split level's part: the places under one parent.</summary>
    public static string PartOf(string countryCode, string level, string parentId) => $"{PartsFolderOf(countryCode, level)}/{parentId}.json";

    /// <summary>
    /// The files the step writes: one per country and basis level, then the parts each published index names (a kept
    /// step must still find every part, ADR-0038).
    /// </summary>
    public IReadOnlyList<string> Files
    {
        get
        {
            var levels = _countries.SelectMany(c => c.TwinBasis.Select(b => FileOf(c.Code, b.Level))).Distinct(StringComparer.Ordinal).ToList();
            return [.. levels, .. levels.SelectMany(PublishedParts)];
        }
    }

    /// <summary>The basis datasets (ADR-0034): <c>--only &lt;basis dataset&gt;</c> reruns the step.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        var basis = BasisDatasets();
        return steps.Where(s => basis.Contains(s.Id)).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.GeographyHashes, context.Datasets), Files, ReadsSources: false,
            reason => context.Logger.LogInformation("Finding places that started alike ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The twins step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token))), ct);
    }

    /// <summary>What the files are made from (ADR-0038): the code, the geographies, the basis, the basis datasets' versions.</summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var spec = new StringBuilder()
            .Append(CultureInfo.InvariantCulture, $"options {TwinCount} {MaxBasis} {MinPlaces} {MinPeriodShare} {_splitBytes}\n");
        foreach (var pack in _countries)
        {
            foreach (var basis in pack.TwinBasis)
            {
                spec.Append(CultureInfo.InvariantCulture, $"basis {pack.Code} {basis.Level} {basis.StartYear} {basis.ToleranceYears} ")
                    .AppendJoin(",", basis.Indicators.Select(i => $"{i.DatasetId}/{i.IndicatorId}")).Append('\n');
            }
        }

        var basisIds = BasisDatasets();
        var countries = _countries.Select(c => c.Code).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(TwinsStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(spec.ToString()))),
            Datasets = datasets.Where(d => basisIds.Contains(d.Id)).ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
        };
    }

    /// <summary>Compares every basis level of every country and writes its file (unless only its time would change).</summary>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var reader = new TwinBasisReader(_store);
        var compared = 0;
        foreach (var pack in _countries)
        {
            geographies.TryGetValue(pack.Code, out var geography);
            foreach (var basis in pack.TwinBasis)
            {
                ct.ThrowIfCancellationRequested();
                var artifact = Level(pack, basis, geography, datasets, reader, buildTime, issues, ct);
                compared += artifact.Places.Count;
                Publish(pack.Code, basis.Level, artifact, geography, issues);
            }
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, reader.ValuesRead, compared, issues.Issues);
    }

    private TwinsArtifact Level(
        ICountryPack pack, TwinBasisLevel basis, GeographyReference? geography, IReadOnlyList<DatasetInfo> datasets,
        TwinBasisReader reader, DateTimeOffset buildTime, IssueLog issues, CancellationToken ct)
    {
        var timer = Stopwatch.StartNew();
        var context = $"{pack.Code}/{basis.Level}";
        var empty = new TwinsArtifact(TwinsArtifact.CurrentSchemaVersion, buildTime, pack.Code, basis.Level, basis.StartYear, basis.ToleranceYears, [], 0, []);
        if (geography is null)
        {
            issues.Info(LevelSkippedCode, $"No geography of {pack.Code} was loaded: {basis.Level} was not compared.", context);
            return empty;
        }

        var places = geography.AtLevel(basis.Level).Select(e => e.Id).Order(StringComparer.Ordinal).ToList();
        var indicators = TwinBasisRules.Accepted(pack.Code, basis, datasets, issues);
        var columns = new List<(TwinBasisIndicator Indicator, DatasetInfo Dataset, IReadOnlyDictionary<string, double> Values)>();
        foreach (var (reference, dataset) in indicators)
        {
            (string Period, IReadOnlyDictionary<string, double> Values)? found;
            try
            {
                found = reader.Nearest(dataset, reference.IndicatorId, basis, places, MinPeriodShare);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                issues.Warning(MissingCode, $"{context}: {reference.DatasetId} could not be read ({ex.Message}): left out of the basis.", context);
                continue;
            }

            if (found is null)
            {
                issues.Warning(MissingCode,
                    $"{context}: {reference.DatasetId}/{reference.IndicatorId} has no period within {basis.ToleranceYears} year(s) of {basis.StartYear} with values for at least {MinPeriodShare:P0} of the places: left out of the basis.",
                    context);
                continue;
            }

            columns.Add((new TwinBasisIndicator(reference.DatasetId, reference.IndicatorId, found.Value.Period), dataset, found.Value.Values));
        }

        var complete = places.Where(id => columns.Count > 0 && columns.All(c => c.Values.ContainsKey(id))).ToList();
        var without = places.Count - complete.Count;
        var basisOut = columns.Select(c => c.Indicator).ToList();
        if (columns.Count < 2 || complete.Count < MinPlaces)
        {
            issues.Info(LevelSkippedCode,
                $"{context}: {columns.Count} basis indicators, {complete.Count} places with every value (at least 2 and {MinPlaces} are needed): not compared.", context);
            return empty with { Basis = basisOut, PlacesWithout = places.Count, Credits = Credits(columns.Select(c => c.Dataset), basis.Level, pack.Code, issues) };
        }

        var values = complete.Select(id => (IReadOnlyList<double>)[.. columns.Select(c => c.Values[id])]).ToList();
        var ranks = TwinFinder.PercentileRanks(values);
        var twins = TwinFinder.Nearest(ranks, complete, TwinCount, ct);
        var twinPlaces = complete.Select((id, i) => new TwinPlace(id, values[i], twins[i])).ToList();
        issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
            $"{context}: {complete.Count} places compared at {basis.StartYear} ({string.Join(", ", basisOut.Select(b => $"{b.DatasetId}/{b.IndicatorId} {b.Period}"))}); " +
            $"{without} of {places.Count} places lack a basis value and have no twins; {timer.Elapsed.TotalSeconds:0.00} s."), context);
        return empty with
        {
            Basis = basisOut,
            PlacesWithout = without,
            Places = twinPlaces,
            Credits = Credits(columns.Select(c => c.Dataset), basis.Level, pack.Code, issues),
        };
    }

    private HashSet<string> BasisDatasets() =>
        _countries.SelectMany(c => c.TwinBasis.SelectMany(b => b.Indicators.Select(i => i.DatasetId))).ToHashSet(StringComparer.Ordinal);

    /// <summary>The credits of the basis datasets (ADR-0025), with the note on values the pipeline computed at this level.</summary>
    private ArtifactCredits Credits(IEnumerable<DatasetInfo> used, string level, string countryCode, IssueLog issues)
    {
        var registry = ArtifactPublisher.Sources;
        var levelNames = _publisher.LevelNames(countryCode);
        var contents = new List<CreditContent>();
        foreach (var dataset in used.DistinctBy(d => d.Id).OrderBy(d => d.Id, StringComparer.Ordinal))
        {
            var computed = dataset.Indicators.Where(i => i.DerivedLevels.Contains(level))
                .Select(i => PublishedCredits.ComputedNote(i, levelNames)).OfType<string>().Distinct(StringComparer.Ordinal).ToList();
            foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"{dataset.Id} names the source '{unknown}', which is not in the source registry: the twins' credits cannot list it.");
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

    /// <summary>
    /// Writes a level's file whole or, over the split size with every place under a parent, an index and one part per
    /// parent (<see cref="Split"/>); a part no longer written is deleted.
    /// </summary>
    private void Publish(string countryCode, string level, TwinsArtifact artifact, GeographyReference? geography, IssueLog issues)
    {
        var path = FileOf(countryCode, level);
        var parents = geography?.AtLevel(level).ToDictionary(e => e.Id, e => e.ParentId, StringComparer.Ordinal);
        var written = new HashSet<string>(StringComparer.Ordinal);
        if (parents is not null
            && artifact.Places.Count > 0
            && artifact.Places.All(p => parents.GetValueOrDefault(p.Id) is not null)
            && JsonSerializer.SerializeToUtf8Bytes(artifact, Json).Length > _splitBytes)
        {
            var parts = new List<TwinsPart>();
            foreach (var part in Split(artifact, parents))
            {
                var partPath = PartOf(countryCode, level, part.ParentId!);
                var bytes = Write(partPath, part);
                written.Add(partPath);
                parts.Add(new TwinsPart(part.ParentId!, partPath, part.Places.Count, Convert.ToHexStringLower(SHA256.HashData(bytes))[..8]));
            }

            Write(path, artifact with { Places = [], Parts = parts });
            issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
                $"{countryCode}/{level}: split into {parts.Count} parts, one per parent; {path} is their index."), $"{countryCode}/{level}");
        }
        else
        {
            Write(path, artifact);
        }

        foreach (var stale in _store.List(PartsFolderOf(countryCode, level)).Where(f => f.EndsWith(".json", StringComparison.Ordinal) && !written.Contains(f)))
        {
            _store.Delete(stale);
        }
    }

    /// <summary>
    /// A level's places split per parent, parents in id order: each part holds the parent's places, the count of the
    /// parent's places without a basis value, and the start values of its places' twins under other parents.
    /// </summary>
    /// <param name="artifact">The level's whole file.</param>
    /// <param name="parents">Every place of the level (compared or not) with its parent; each compared place has one.</param>
    public static IReadOnlyList<TwinsArtifact> Split(TwinsArtifact artifact, IReadOnlyDictionary<string, string?> parents)
    {
        ArgumentNullException.ThrowIfNull(artifact);
        ArgumentNullException.ThrowIfNull(parents);
        var byId = artifact.Places.ToDictionary(p => p.Id, StringComparer.Ordinal);
        var perParent = parents.Values.OfType<string>().CountBy(p => p, StringComparer.Ordinal).ToDictionary(StringComparer.Ordinal);
        return
        [
            .. artifact.Places.GroupBy(p => parents[p.Id]!, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal).Select(group =>
            {
                List<TwinPlace> own = [.. group];
                var ownIds = own.Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
                List<TwinStart> others =
                [
                    .. own.SelectMany(p => p.Twins).Select(t => t.Id).Where(id => !ownIds.Contains(id)).Distinct(StringComparer.Ordinal)
                        .Order(StringComparer.Ordinal).Select(id => new TwinStart(id, byId[id].Values)),
                ];
                return artifact with
                {
                    PlacesWithout = perParent.GetValueOrDefault(group.Key) - own.Count,
                    Places = own,
                    ParentId = group.Key,
                    Others = others,
                };
            }),
        ];
    }

    /// <summary>The parts a published index names (none for a whole file or a missing or unreadable one).</summary>
    private IEnumerable<string> PublishedParts(string indexPath)
    {
        if (_store.Read(indexPath) is not { } bytes)
        {
            return [];
        }

        try
        {
            return JsonSerializer.Deserialize<TwinsArtifact>(bytes, Json)?.Parts?.Select(p => p.Path) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    /// <summary>
    /// Writes a file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun); returns the
    /// bytes the store then holds.
    /// </summary>
    private byte[] Write(string path, TwinsArtifact artifact)
    {
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<TwinsArtifact>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(artifact with { GeneratedAt = previous.GeneratedAt }, Json).AsSpan().SequenceEqual(stored))
                {
                    return stored;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is simply replaced.
            }
        }

        var bytes = JsonSerializer.SerializeToUtf8Bytes(artifact, Json);
        _store.Write(path, bytes);
        return bytes;
    }
}
