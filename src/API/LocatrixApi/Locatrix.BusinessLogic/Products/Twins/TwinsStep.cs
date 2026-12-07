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
/// missing basis entry is a warning and is left out; places without every basis value are counted (info).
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

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;

    public TwinsStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _countries = [.. countries.Where(c => c.TwinBasis.Count > 0)];
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build, after the place files.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country declares a basis.</summary>
    public bool Active => _countries.Count > 0;

    /// <summary>The path of a level's file.</summary>
    public static string FileOf(string countryCode, string level) => $"twins/{countryCode}/{level}.json";

    /// <summary>The files the step writes: one per country and basis level.</summary>
    public IReadOnlyList<string> Files =>
        [.. _countries.SelectMany(c => c.TwinBasis.Select(b => FileOf(c.Code, b.Level))).Distinct(StringComparer.Ordinal)];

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
            .Append(CultureInfo.InvariantCulture, $"options {TwinCount} {MaxBasis} {MinPlaces} {MinPeriodShare}\n");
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
            Datasets = datasets.Where(d => basisIds.Contains(d.Id)).ToDictionary(d => d.Id, d => $"{d.Version} {d.Status}", StringComparer.Ordinal),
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
                Write(FileOf(pack.Code, basis.Level), artifact);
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

    /// <summary>Writes a file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun).</summary>
    private void Write(string path, TwinsArtifact artifact)
    {
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<TwinsArtifact>(stored, Json) is { } previous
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
}
