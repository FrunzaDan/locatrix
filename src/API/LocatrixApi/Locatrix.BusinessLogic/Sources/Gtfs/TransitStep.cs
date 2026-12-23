using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Transit;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>A feed to publish: the country of its spec file and the feed (source, URL).</summary>
public sealed record TransitFeedSource(string CountryCode, GtfsFeedSpec Feed);

/// <summary>
/// Scheduled city transit (ADR-0074): one report step, <c>transit</c>, that reads every feed of the <c>gtfs-static</c>
/// spec files from the raw cache (<see cref="GtfsTransit"/>) and writes <c>transit/&lt;CC&gt;/&lt;feed&gt;.json</c> per feed
/// and <c>transit/&lt;CC&gt;/index.json</c>, which the catalog's country entry names (<see cref="CountryInfo.Transit"/>).
/// No country is named here: the feeds and their countries come from the spec files. A feed whose calendar ended before
/// the build date is left out with a warning (<c>gtfs.expired</c>), as the counts leave it out; a feed that cannot be
/// read is an error and its previous file and index entry are kept (as they are: a file of the contract before is read
/// by the web app and the stop index for one release, ADR-0063). Unchanged content keeps its version; files the index
/// no longer lists are deleted. Each file's size is reported raw and gzipped; above <see cref="SplitGzipBytes"/> gzipped
/// it is a warning.
/// </summary>
public sealed class TransitStep(IArtifactStore store, IReadOnlyList<TransitFeedSource> feeds) : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "transit";

    /// <summary>Past this many gzipped bytes a feed's file should be split (ADR-0051's limit for the trains' file).</summary>
    public const long SplitGzipBytes = 5L * 1024 * 1024;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>Every feed of every <c>gtfs-static</c> spec file, with the country of its file; a feed listed twice once.</summary>
    public static IReadOnlyList<TransitFeedSource> FeedsOf(DatasetSpecs specs)
    {
        ArgumentNullException.ThrowIfNull(specs);
        return [.. specs.Files.Where(f => f.Kind == GtfsStaticKind.Name)
            .SelectMany(f => specs.Spec<GtfsStaticSpec>(f.DatasetId).Feeds.Select(feed => new TransitFeedSource(f.CountryCode, feed)))
            .DistinctBy(f => (f.CountryCode, f.Feed.Source.Id))];
    }

    string IPipelineStep.Id => StepId;

    public PipelinePhase Phase => PipelinePhase.Timetables;

    /// <summary>Whether any feed is declared.</summary>
    public bool Active => feeds.Count > 0;

    /// <summary>Checked by <c>build --changed</c>: the feeds' <c>Last-Modified</c>, as for the dataset that counts them.</summary>
    public bool ChecksSources => true;

    /// <summary>Its own step, not a dependent of any dataset.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

    /// <summary>Not selected, its step is carried; kept when its fingerprint is unchanged (ADR-0038); otherwise run.</summary>
    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.BuildTime), Files, ReadsSources: true,
            reason => context.Logger.LogInformation("Reading the city transit feeds ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The transit step failed."),
            (_, token) => RunAsync(context.Raw, context.BuildTime, token)), ct);
    }

    /// <summary>The country's transit index (ADR-0074) when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return CountryCodes.Contains(country.Code, StringComparer.Ordinal) && publisher.Exists(IndexPath(country.Code))
            ? country with { Transit = IndexPath(country.Code) }
            : country;
    }

    /// <summary>The published path of a country's index, relative to the data root.</summary>
    public static string IndexPath(string countryCode) => $"transit/{countryCode}/index.json";

    /// <summary>The published path of one feed's file.</summary>
    public static string FeedPath(string countryCode, string feedId) => $"transit/{countryCode}/{feedId}.json";

    /// <summary>The country codes the step publishes.</summary>
    public IEnumerable<string> CountryCodes => feeds.Select(f => f.CountryCode).Distinct(StringComparer.Ordinal);

    /// <summary>The files a kept step must still find: each index and the feed files it lists.</summary>
    public IReadOnlyList<string> Files =>
        [.. CountryCodes.SelectMany(cc => (Stored<TransitIndexArtifact>(IndexPath(cc))?.Feeds.Select(f => f.Path) ?? []).Prepend(IndexPath(cc)))];

    /// <summary>
    /// What the files are made from besides the cached feeds (ADR-0038): the module's code, the spec files that list the
    /// feeds, and which published feeds have expired by the build date (so a kept step reruns when one does).
    /// </summary>
    public FingerprintParts Fingerprint(DateTimeOffset buildTime)
    {
        var today = Iso(Today(buildTime, null));
        var expired = CountryCodes
            .SelectMany(cc => (Stored<TransitIndexArtifact>(IndexPath(cc))?.Feeds ?? []).Where(f => string.CompareOrdinal(f.ValidTo, today) < 0).Select(f => $"{cc}/{f.Id}"))
            .Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(TransitStep)), "")
        {
            Spec = string.Join(" ", feeds.Select(f => $"{f.CountryCode}/{f.Feed.Source.Id}={f.Feed.Url}")),
            Other = new Dictionary<string, string>(StringComparer.Ordinal) { ["expired"] = string.Join(" ", expired) },
        };
    }

    /// <summary>Reads every feed and writes its file and each country's index.</summary>
    public async Task<BuildStepResult> RunAsync(IRawStore raw, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        int read = 0, published = 0;
        long totalRaw = 0, totalGzip = 0;
        foreach (var country in feeds.GroupBy(f => f.CountryCode, StringComparer.Ordinal))
        {
            var cc = country.Key;
            var previous = Stored<TransitIndexArtifact>(IndexPath(cc));
            var entries = new List<(TransitFeedEntry Entry, string TimeZone)>();
            foreach (var source in country)
            {
                var feed = source.Feed;
                var name = DisplayName(feed.Source);
                try
                {
                    var file = await raw.GetAsync(feed.Source.Id, feed.Url, ct);
                    GtfsTransitFeed transit;
                    await using (var stream = file.OpenRead())
                    {
                        transit = GtfsTransit.Read(stream, buildTime);
                    }

                    read += transit.TripsRead;
                    var today = Today(buildTime, transit.TimeZone);
                    if (transit.To < today)
                    {
                        issues.Warning("gtfs.expired", string.Create(CultureInfo.InvariantCulture,
                            $"{name}: the feed's calendar ended on {transit.To:yyyy-MM-dd}, before the build date {today:yyyy-MM-dd}; its trips are not published until the feed is renewed."),
                            feed.Url);
                        continue;
                    }

                    Report(issues, name, feed.Url, transit);
                    var artifact = ToArtifact(feed, name, transit);
                    var path = FeedPath(cc, feed.Source.Id);
                    var bytes = Write(path, artifact, buildTime);
                    var gzip = ReportSize(issues, path, bytes);
                    (totalRaw, totalGzip) = (totalRaw + bytes.Length, totalGzip + gzip);
                    published += artifact.Trips.Count;
                    entries.Add((Entry(feed, name, path, artifact), transit.TimeZone));
                }
                // FormatException: an unclosed quote in a feed file (CsvFormatException) fails that feed only, like a bad zip.
                catch (Exception ex) when (ex is InvalidDataException or FormatException or IOException or HttpRequestException)
                {
                    var kept = previous?.Feeds.FirstOrDefault(f => f.Id == feed.Source.Id && store.Exists(f.Path));
                    issues.Error(IssueCodes.BuildFailed, $"{name}: {ex.Message} " +
                        (kept is null ? "No previous file exists." : $"The previous file {kept.Path} is kept."), feed.Url);
                    if (kept is not null)
                    {
                        entries.Add((kept, previous!.TimeZone));
                    }
                }
            }

            WriteIndex(issues, cc, [.. country.Select(f => f.Feed.Source)], entries, buildTime);
        }

        issues.Info("transit.size", string.Create(CultureInfo.InvariantCulture, $"All feed files: {totalRaw:N0} bytes, {totalGzip:N0} gzipped."));
        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, published, issues.Issues);
    }

    /// <summary>The city and operator as shown: the source name after its "…: " prefix ("Timișoara, STPT Timișoara (SMTT)").</summary>
    public static string DisplayName(SourceInfo source)
    {
        ArgumentNullException.ThrowIfNull(source);
        var at = source.Name.LastIndexOf(": ", StringComparison.Ordinal);
        return at >= 0 && at + 2 < source.Name.Length ? source.Name[(at + 2)..].Trim() : source.Name;
    }

    /// <summary>A feed's file (no version yet).</summary>
    public static TransitFeedArtifact ToArtifact(GtfsFeedSpec feed, string name, GtfsTransitFeed transit)
    {
        ArgumentNullException.ThrowIfNull(feed);
        ArgumentNullException.ThrowIfNull(transit);
        var packed = TransitTrips.Pack(transit.Trips);
        return new TransitFeedArtifact(
            TransitFeedArtifact.CurrentSchemaVersion, "", feed.Source.Id, name, feed.Source.Id, transit.TimeZone,
            Iso(transit.From), Iso(transit.To), transit.Routes, transit.Stops, transit.Services,
            packed.Patterns, packed.Profiles, packed.Trips, transit.Shapes.Count > 0 ? transit.Shapes : null, Credits([feed.Source]),
            packed.TimeKinds, packed.ProfileTimeKinds, transit.LeftOut.Count > 0 ? transit.LeftOut : null);
    }

    /// <summary>A feed's entry in the index: its file, the extent of its stops, its calendar and counts, and its modes.</summary>
    public static TransitFeedEntry Entry(GtfsFeedSpec feed, string name, string path, TransitFeedArtifact artifact)
    {
        ArgumentNullException.ThrowIfNull(feed);
        ArgumentNullException.ThrowIfNull(artifact);
        double[] bbox = artifact.Stops.Count == 0
            ? [0, 0, 0, 0]
            : [artifact.Stops.Min(s => s.Longitude), artifact.Stops.Min(s => s.Latitude), artifact.Stops.Max(s => s.Longitude), artifact.Stops.Max(s => s.Latitude)];
        var modes = artifact.Patterns.Select(p => artifact.Routes[p.Route].Mode).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        return new TransitFeedEntry(feed.Source.Id, name, feed.Source.Id, path, bbox, artifact.ValidFrom, artifact.ValidTo, artifact.Stops.Count, artifact.Trips.Count, modes);
    }

    /// <summary>The credits (ADR-0025) of the given sources, as the registry lists them.</summary>
    public static ArtifactCredits Credits(IReadOnlyList<SourceInfo> sources)
    {
        ArgumentNullException.ThrowIfNull(sources);
        var known = sources.DistinctBy(s => s.Id).ToList();
        return new ArtifactCredits(
            string.Join(" · ", known.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. known.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            [],
            PublishedCredits.Disclaimer);
    }

    /// <summary>The first 8 hex digits of the SHA-256 of a feed's file without its version.</summary>
    public static string ContentHash(TransitFeedArtifact artifact) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "" }, Json)))[..8];

    /// <summary>The first 8 hex digits of the SHA-256 of an index without its version.</summary>
    public static string ContentHash(TransitIndexArtifact artifact) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "" }, Json)))[..8];

    private void WriteIndex(IssueLog issues, string cc, IReadOnlyList<SourceInfo> sources, List<(TransitFeedEntry Entry, string TimeZone)> entries, DateTimeOffset buildTime)
    {
        var listed = entries.Select(e => e.Entry).OrderBy(e => e.Id, StringComparer.Ordinal).ToList();
        if (listed.Count == 0)
        {
            issues.Warning("transit.none", $"{cc}: no feed could be published; the country has no transit index.");
        }
        else
        {
            var zones = entries.GroupBy(e => e.TimeZone, StringComparer.Ordinal).OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal).ToList();
            if (zones.Count > 1)
            {
                issues.Warning("transit.timezone",
                    $"{cc}: the feeds are in {zones.Count} time zones ({string.Join(", ", zones.Select(z => z.Key))}); the index names the most common, each feed's file its own.");
            }

            var credited = sources.Where(s => listed.Any(e => e.SourceId == s.Id)).OrderBy(s => s.Id, StringComparer.Ordinal).ToList();
            var index = new TransitIndexArtifact(TransitIndexArtifact.CurrentSchemaVersion, "", cc, zones[0].Key, listed, Credits(credited));
            var hash = ContentHash(index);
            if (Stored<TransitIndexArtifact>(IndexPath(cc)) is not { } stored || ContentHash(stored) != hash)
            {
                store.Write(IndexPath(cc), JsonSerializer.SerializeToUtf8Bytes(index with { Version = $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}" }, Json));
            }
        }

        // Files the index no longer lists (expired feeds, feeds dropped from the spec; the index itself when none is left) go.
        var keep = listed.Select(e => e.Path).Concat(listed.Count > 0 ? [IndexPath(cc)] : []).ToHashSet(StringComparer.Ordinal);
        foreach (var path in store.List($"transit/{cc}").Where(p => p.EndsWith(".json", StringComparison.Ordinal) && !keep.Contains(p)))
        {
            store.Delete(path);
            issues.Info("transit.deleted", $"{path}: no longer listed in the index; deleted.");
        }
    }

    /// <summary>Writes a feed's file unless its content is as published (then its version stays); the bytes as published.</summary>
    private byte[] Write(string path, TransitFeedArtifact artifact, DateTimeOffset buildTime)
    {
        var hash = ContentHash(artifact);
        if (store.Read(path) is { } bytes && Parse<TransitFeedArtifact>(bytes) is { } previous && ContentHash(previous) == hash)
        {
            return bytes;
        }

        var written = JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}" }, Json);
        store.Write(path, written);
        return written;
    }

    private T? Stored<T>(string path) where T : class => store.Read(path) is { } bytes ? Parse<T>(bytes) : null;

    private static T? Parse<T>(byte[] bytes) where T : class
    {
        try
        {
            return JsonSerializer.Deserialize<T>(bytes, Json);
        }
        catch (JsonException)
        {
            return null; // An unreadable old file is replaced.
        }
    }

    private static void Report(IssueLog issues, string name, string url, GtfsTransitFeed transit)
    {
        if (transit.Clipped is { } clipped)
        {
            issues.Info(GtfsCalendarSpan.IssueCode, clipped.Message(name), url);
        }

        foreach (var defect in transit.Defects)
        {
            var message = string.Create(CultureInfo.InvariantCulture,
                $"{name}: {defect.Count} {defect.What}.{(defect.Examples.Count == 0 ? "" : $" Examples: {string.Join("; ", defect.Examples)}{(defect.Count > defect.Examples.Count ? "; …" : "")}.")}");
            if (defect.IsWarning)
            {
                issues.Warning(defect.Code, message, url);
            }
            else
            {
                issues.Info(defect.Code, message, url);
            }
        }
    }

    private static long ReportSize(IssueLog issues, string path, byte[] bytes)
    {
        using var buffer = new MemoryStream();
        using (var gzip = new GZipStream(buffer, CompressionLevel.Optimal, leaveOpen: true))
        {
            gzip.Write(bytes);
        }

        var gzipped = buffer.Length;
        issues.Info("transit.size", string.Create(CultureInfo.InvariantCulture, $"{path}: {bytes.Length:N0} bytes, {gzipped:N0} gzipped."));
        if (gzipped > SplitGzipBytes)
        {
            issues.Warning("transit.size", string.Create(CultureInfo.InvariantCulture,
                $"{path} is {gzipped:N0} bytes gzipped, above {SplitGzipBytes:N0}: it should be split."));
        }

        return gzipped;
    }

    /// <summary>The build date in the feed's time zone (UTC when unknown or not found on this machine).</summary>
    internal static DateOnly Today(DateTimeOffset buildTime, string? timeZone)
    {
        var zone = timeZone is not null && TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out var found) ? found : TimeZoneInfo.Utc;
        return DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(buildTime, zone).DateTime);
    }

    private static string Iso(DateOnly date) => date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
}
