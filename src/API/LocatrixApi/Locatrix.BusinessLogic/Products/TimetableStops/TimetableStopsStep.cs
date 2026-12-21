using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Timetables;
using Locatrix.Domain.Transit;
using Microsoft.Extensions.Logging;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Products.TimetableStops;

/// <summary>
/// Which places hold a timetable stop: one report step, <c>timetable-stops</c>, that reads each country's published rail
/// timetable (<see cref="CountryInfo.Timetable"/>, stations by the place the timetable gives them) and city transit feeds
/// (<see cref="CountryInfo.Transit"/>, stops placed in the lowest-level polygon their position lies in) and writes
/// <c>timetable-stops/&lt;CC&gt;.json</c> (<see cref="TimetableStopsArtifact"/>), which the catalog's country entry names
/// (<see cref="CountryInfo.TimetableStops"/>). The files are found through the timetable steps' own country entries
/// (<see cref="ICountryFileStep"/> of the <see cref="PipelinePhase.Timetables"/> phase), so no path or country is named
/// here. Kept while the files read, the geography and the code are unchanged (ADR-0038); unchanged content keeps its
/// version. A country with neither file has no index (its file is deleted).
/// </summary>
/// <param name="steps">Every pipeline step, resolved when the step runs (it is one of them).</param>
public sealed class TimetableStopsStep(
    IArtifactStore store, IEnumerable<ICountryPack> countries, LowestLevelPlacing placing, Func<IEnumerable<IPipelineStep>> steps)
    : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "timetable-stops";

    /// <summary>Info: the file's places per level and its size.</summary>
    public const string SizeCode = "timetable-stops.size";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly IReadOnlyList<ICountryPack> _countries = [.. countries];

    string IPipelineStep.Id => StepId;

    /// <summary>After the timetable steps, whose files it reads.</summary>
    public PipelinePhase Phase => PipelinePhase.TimetableStops;

    public bool Active => _countries.Count > 0;

    /// <summary>The timetable steps (<c>--only timetables</c> or <c>transit</c> reruns it).</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps)
    {
        ArgumentNullException.ThrowIfNull(steps);
        return steps.Where(s => s.Phase == PipelinePhase.Timetables).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);
    }

    /// <summary>The published path of a country's index, relative to the data root.</summary>
    public static string FileOf(string countryCode) => $"timetable-stops/{countryCode}.json";

    /// <summary>The files a kept step must still find: one per country (a country without one reruns the cheap step).</summary>
    public IReadOnlyList<string> Files => [.. _countries.Select(c => FileOf(c.Code))];

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        var inputs = _countries.ToDictionary(c => c.Code, c => Inputs(c.Code, context.Publisher), StringComparer.Ordinal);
        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(inputs, context.GeographyHashes), Files, ReadsSources: true,
            reason => context.Logger.LogInformation("Indexing the places with a timetable stop ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The timetable stops step failed."),
            (_, token) => RunAsync(inputs, context.Geographies, context.BuildTime, token)), ct);
    }

    /// <summary>The country's stop index when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return _countries.Any(c => c.Code == country.Code) && publisher.Exists(FileOf(country.Code))
            ? country with { TimetableStops = FileOf(country.Code) }
            : country;
    }

    /// <summary>The files a country's index is read from: its rail timetable and its transit index (each null when not published).</summary>
    public sealed record CountryInputs(string? Timetable, string? Transit);

    /// <summary>The country's timetable files, as the timetable steps name them in its catalog entry.</summary>
    public CountryInputs Inputs(string countryCode, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(publisher);
        var stub = new CountryInfo(countryCode, countryCode, "", [], "", new Dictionary<string, string>(), new Dictionary<string, string>(), null);
        var entry = steps().Where(s => s.Phase == PipelinePhase.Timetables).OfType<ICountryFileStep>()
            .Aggregate(stub, (country, step) => step.WithCountryFile(country, publisher));
        return new CountryInputs(entry.Timetable, entry.Transit);
    }

    /// <summary>
    /// What the files are made from (ADR-0038): the code, each country's geography, and the SHA-256 of every file read
    /// (the timetable, the transit index and each feed it lists).
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, CountryInputs> inputs, IReadOnlyDictionary<string, string> geographyHashes)
    {
        ArgumentNullException.ThrowIfNull(inputs);
        ArgumentNullException.ThrowIfNull(geographyHashes);
        var files = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (_, input) in inputs)
        {
            foreach (var path in FilesRead(input))
            {
                files[path] = store.Read(path) is { } bytes ? Convert.ToHexStringLower(SHA256.HashData(bytes)) : "-";
            }
        }

        return new FingerprintParts(StepCode.HashOf(typeof(TimetableStopsStep)),
            string.Join(" ", _countries.Select(c => $"{c.Code}={geographyHashes.GetValueOrDefault(c.Code) ?? "-"}").Order(StringComparer.Ordinal)))
        {
            Other = files,
        };
    }

    /// <summary>Indexes each country and writes its file unless its content is unchanged.</summary>
    public async Task<BuildStepResult> RunAsync(
        IReadOnlyDictionary<string, CountryInputs> inputs, IReadOnlyDictionary<string, GeographyReference> geographies, DateTimeOffset buildTime,
        CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(inputs);
        ArgumentNullException.ThrowIfNull(geographies);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        int read = 0, published = 0;
        foreach (var pack in _countries)
        {
            var cc = pack.Code;
            var input = inputs.GetValueOrDefault(cc) ?? new CountryInputs(null, null);
            if (!geographies.TryGetValue(cc, out var geography))
            {
                issues.Error(IssueCodes.BuildFailed, $"{cc}: no geography was loaded; the previous index, if any, is kept.");
                continue;
            }

            var timetable = input.Timetable is { } t ? Parse<TimetableArtifact>(t, issues) : null;
            var transit = input.Transit is { } i ? Parse<TransitIndexArtifact>(i, issues) : null;
            if (timetable is null && transit is null)
            {
                issues.Info(SizeCode, $"{cc}: no rail timetable or city transit index is published; the country has no stop index.", cc);
                if (store.Exists(FileOf(cc)))
                {
                    store.Delete(FileOf(cc));
                }

                continue;
            }

            var rail = timetable?.Stations.Select(s => s.PlaceId).ToList() ?? [];
            var railOutside = rail.Count(p => p is null);
            if (railOutside > 0)
            {
                issues.Info(TimetableStopIndex.UnplacedCode, string.Create(CultureInfo.InvariantCulture,
                    $"{cc}: {railOutside} of {rail.Count} rail stations have no place in the timetable (abroad or without a position); not counted."), input.Timetable);
            }

            var stops = transit is null ? [] : await TransitPlacesAsync(transit, geography, issues, ct);
            read += rail.Count + stops.Count;
            var levels = TimetableStopIndex.Levels(rail, stops, geography.Entities, issues);
            published += levels.Sum(l => l.Places.Count);
            var credits = MergedCredits([.. new[] { timetable?.Credits, transit?.Credits }.OfType<ArtifactCredits>()]);
            Write(new TimetableStopsArtifact(TimetableStopsArtifact.CurrentSchemaVersion, "", cc, timetable?.Version, transit?.Version, levels, credits),
                buildTime, issues);
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, published, issues.Issues);
    }

    /// <summary>The credits of the files read, merged (ADR-0025): every source once, attribution in order.</summary>
    public static ArtifactCredits MergedCredits(IReadOnlyList<ArtifactCredits> credits)
    {
        ArgumentNullException.ThrowIfNull(credits);
        var sources = credits.SelectMany(c => c.Sources).DistinctBy(s => s.Id).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null, sources, [], PublishedCredits.Disclaimer);
    }

    /// <summary>The first 8 hex digits of the SHA-256 of an index without its version.</summary>
    public static string ContentHash(TimetableStopsArtifact artifact)
    {
        ArgumentNullException.ThrowIfNull(artifact);
        return Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "" }, Json)))[..8];
    }

    private IEnumerable<string> FilesRead(CountryInputs input)
    {
        if (input.Timetable is { } timetable)
        {
            yield return timetable;
        }

        if (input.Transit is { } index)
        {
            yield return index;
            if (store.Read(index) is { } bytes && Parse<TransitIndexArtifact>(bytes) is { } transit)
            {
                foreach (var feed in transit.Feeds)
                {
                    yield return feed.Path;
                }
            }
        }
    }

    /// <summary>The lowest-level place of each stop of every feed the index lists (null: in none); each feed's unplaced stops reported.</summary>
    private async Task<List<string?>> TransitPlacesAsync(TransitIndexArtifact index, GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        var locator = await placing.LocatorAsync(geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var places = new List<string?>();
        foreach (var entry in index.Feeds)
        {
            if (FeedStops(entry.Path, issues) is not { } stops)
            {
                continue;
            }

            var outside = 0;
            foreach (var stop in stops)
            {
                var place = locator.Find(factory.CreatePoint(new Coordinate(stop.Longitude, stop.Latitude)))?.Id;
                outside += place is null ? 1 : 0;
                places.Add(place);
            }

            if (outside > 0)
            {
                issues.Info(TimetableStopIndex.UnplacedCode, string.Create(CultureInfo.InvariantCulture,
                    $"{entry.Id}: {outside} of {stops.Count} stops lie outside every lowest-level polygon (abroad or at sea); not counted."), entry.Path);
            }
        }

        return places;
    }

    /// <summary>
    /// The stops of a feed's file: alike in this contract and the one before (whose trips are written otherwise), so a feed
    /// kept from the last build still counts. Null, reported, when the file is missing, unreadable or of another contract.
    /// </summary>
    public IReadOnlyList<TransitStop>? FeedStops(string path, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        if (Parse<StopsOfFeed>(path, issues) is not { } feed)
        {
            return null;
        }

        if (feed.Stops is null || !ContractVersion.IsReadable(feed.SchemaVersion))
        {
            var version = feed.SchemaVersion?.ToString(CultureInfo.InvariantCulture) ?? "none";
            issues.Warning(IssueCodes.SourceSchemaChanged,
                $"{path} has schema version {version}; this build reads versions {ContractVersion.Previous} and {ContractVersion.Current} (ADR-0063): not counted.", path);
            return null;
        }

        return feed.Stops;
    }

    private sealed record StopsOfFeed(int? SchemaVersion, IReadOnlyList<TransitStop>? Stops);

    private void Write(TimetableStopsArtifact artifact, DateTimeOffset buildTime, IssueLog issues)
    {
        var path = FileOf(artifact.CountryCode);
        var hash = ContentHash(artifact);
        var bytes = store.Read(path);
        if (bytes is null || Parse<TimetableStopsArtifact>(bytes) is not { } stored || ContentHash(stored) != hash)
        {
            bytes = JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") }, Json);
            store.Write(path, bytes);
        }

        var perLevel = string.Join(", ", artifact.Levels.Select(l => string.Create(CultureInfo.InvariantCulture,
            $"{l.Level} {l.Places.Count:N0} ({l.Places.Count(p => p.Rail > 0):N0} rail, {l.Places.Count(p => p.Transit > 0):N0} city transit)")));
        issues.Info(SizeCode, string.Create(CultureInfo.InvariantCulture, $"{path}: places with a stop: {perLevel}; {bytes.Length:N0} bytes."), artifact.CountryCode);
    }

    private T? Parse<T>(string path, IssueLog issues) where T : class
    {
        if (store.Read(path) is not { } bytes)
        {
            issues.Warning(IssueCodes.SourceMissingResource, $"{path} is named by the timetable steps but not published; not read.", path);
            return null;
        }

        if (Parse<T>(bytes) is { } parsed)
        {
            return parsed;
        }

        issues.Warning(IssueCodes.SourceSchemaChanged, $"{path} could not be read; not counted.", path);
        return null;
    }

    private static T? Parse<T>(byte[] bytes) where T : class
    {
        try
        {
            return JsonSerializer.Deserialize<T>(bytes, Json);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
