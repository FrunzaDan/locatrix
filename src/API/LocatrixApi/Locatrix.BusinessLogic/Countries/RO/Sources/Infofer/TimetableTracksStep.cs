using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Timetables;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The track of the scheduled trains (ADR-0110): one report step, <c>timetable-tracks</c>, that reads each country's
/// published <c>timetables/&lt;CC&gt;.json</c> and writes <c>timetables/&lt;CC&gt;.tracks.json</c>, a separate file because its
/// lines are OpenStreetMap's and so under the ODbL (ADR-0018). Apart from the timetable step, so that a failure here keeps
/// the timetable, and rebuilt when that step's file changes. Unchanged content keeps its version.
/// </summary>
public sealed class TimetableTracksStep(IArtifactStore store, IEnumerable<ITimetableTracksSource> sources) : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "timetable-tracks";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private static readonly HashSet<string> Reads = new(StringComparer.Ordinal) { TimetablesStep.StepId };

    private readonly IReadOnlyList<ITimetableTracksSource> _sources = [.. sources];

    string IPipelineStep.Id => StepId;

    /// <summary>In the timetable steps' phase, registered after the step whose file it reads.</summary>
    public PipelinePhase Phase => PipelinePhase.Timetables;

    public bool Active => _sources.Count > 0;

    /// <summary>Checked by <c>build --changed</c>: the timetable packages and the OpenStreetMap extract carry dates.</summary>
    public bool ChecksSources => true;

    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => Reads;

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(), Files, ReadsSources: true,
            reason => context.Logger.LogInformation("Finding the track of the scheduled trains ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The timetable tracks step failed."),
            (_, token) => RunAsync(context.Raw, context.BuildTime, token)), ct);
    }

    /// <summary>The country's tracks, when published for a published timetable.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return _sources.Any(s => s.CountryCode == country.Code)
               && publisher.Exists(FilePath(country.Code)) && publisher.Exists(TimetablesStep.FilePath(country.Code))
            ? country with { TimetableTracks = FilePath(country.Code) }
            : country;
    }

    /// <summary>The published path of a country's file, relative to the data root.</summary>
    public static string FilePath(string countryCode) => $"timetables/{countryCode}.tracks.json";

    /// <summary>The files the step publishes (what a kept step must still find).</summary>
    public IReadOnlyList<string> Files => [.. _sources.Select(s => FilePath(s.CountryCode))];

    /// <summary>What the files are made from besides the cached files (ADR-0038): the code and each published timetable.</summary>
    public FingerprintParts Fingerprint() => new(StepCode.HashOf(typeof(TimetableTracksStep)), "-")
    {
        Other = _sources.Select(s => TimetablesStep.FilePath(s.CountryCode)).ToDictionary(
            p => p, p => store.Read(p) is { } bytes ? Convert.ToHexStringLower(SHA256.HashData(bytes)) : "-", StringComparer.Ordinal),
    };

    /// <summary>Reads each published timetable, finds its tracks and writes the file; a failure keeps the previous one.</summary>
    public async Task<BuildStepResult> RunAsync(IRawStore raw, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        int read = 0, published = 0;
        foreach (var source in _sources)
        {
            try
            {
                var path = TimetablesStep.FilePath(source.CountryCode);
                var timetable = store.Read(path) is { } bytes ? JsonSerializer.Deserialize<TimetableArtifact>(bytes, Json) : null;
                if (timetable is null)
                {
                    throw new InvalidDataException($"{path} is not published: its trains' tracks cannot be found.");
                }

                var found = await source.FetchAsync(timetable, raw, issues, ct);
                read += found.Trains;
                published += found.Legs.Count;
                var licence = SourceRegistry.OpenStreetMap.Licence;
                var tracks = new TimetableTracks(
                    TimetableTracks.CurrentSchemaVersion, "", source.CountryCode, timetable.Version, found.Legs,
                    TimetablesStep.Credits(found.SourceIds, issues) with { Licence = new LicenceRef(licence.Id, licence.Name, licence.Url) });
                TimetablesStep.ReportSize(issues, "timetable-tracks.size", FilePath(source.CountryCode), Write(tracks, buildTime));
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, $"{source.CountryCode}: {ex.Message} The previous file, if any, is kept.");
            }
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, issues.HasErrors ? 0 : published, issues.Issues);
    }

    /// <summary>The first 8 hex digits of the SHA-256 of the content without its version.</summary>
    public static string ContentHash(TimetableTracks tracks) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(tracks with { Version = "" }, Json)))[..8];

    /// <summary>Writes the file unless its content is as published (then its version stays); the bytes as published.</summary>
    private byte[] Write(TimetableTracks tracks, DateTimeOffset buildTime)
    {
        var path = FilePath(tracks.CountryCode);
        var hash = ContentHash(tracks);
        if (store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<TimetableTracks>(stored, Json) is { } previous && ContentHash(previous) == hash)
                {
                    return stored;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is replaced.
            }
        }

        var bytes = JsonSerializer.SerializeToUtf8Bytes(
            tracks with { Version = string.Create(CultureInfo.InvariantCulture, $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}") }, Json);
        store.Write(path, bytes);
        return bytes;
    }
}
