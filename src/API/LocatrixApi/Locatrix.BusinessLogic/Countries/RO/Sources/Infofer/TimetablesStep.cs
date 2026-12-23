using System.Diagnostics;
using System.Globalization;
using System.IO.Compression;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Timetables;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// The scheduled trains (ADR-0051): one report step, <c>timetables</c>, that reads each country's timetables (an
/// <see cref="ITimetableSource"/>) and writes <c>timetables/&lt;CC&gt;.json</c> with the sources' credits. Its own
/// fingerprint (ADR-0038: the step's code, the geography and the cached files), asked for with <c>--only timetables</c>.
/// A failing source keeps the previous file; unchanged content keeps its version. The file's size is reported raw and
/// gzipped; above <see cref="SplitGzipBytes"/> gzipped it is a warning (ADR-0051: split it per operator then).
/// </summary>
public sealed class TimetablesStep(IArtifactStore store, IEnumerable<ITimetableSource> sources) : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "timetables";

    /// <summary>ADR-0051: past this many gzipped bytes the file should be split per operator.</summary>
    public const long SplitGzipBytes = 5L * 1024 * 1024;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly IReadOnlyList<ITimetableSource> _sources = [.. sources];

    string IPipelineStep.Id => StepId;

    public PipelinePhase Phase => PipelinePhase.Timetables;

    /// <summary>Whether any country has a source.</summary>
    public bool Active => _sources.Count > 0;

    /// <summary>Checked by <c>build --changed</c>: the data.gov.ro packages' dates, as for the station overlay and dataset.</summary>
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
            StepId, StepId, Fingerprint(context.GeographyHashes), Files, ReadsSources: true,
            reason => context.Logger.LogInformation("Reading the timetables ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The timetables step failed."),
            (_, token) => RunAsync(context.Geographies, context.Raw, context.BuildTime, token)), ct);
    }

    /// <summary>The country's timetable (ADR-0051) file when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return CountryCodes.Contains(country.Code) && publisher.Exists(FilePath(country.Code))
            ? country with { Timetable = FilePath(country.Code) }
            : country;
    }

    /// <summary>The published path of a country's file, relative to the data root.</summary>
    public static string FilePath(string countryCode) => $"timetables/{countryCode}.json";

    /// <summary>The country codes the step publishes.</summary>
    public IEnumerable<string> CountryCodes => _sources.Select(s => s.CountryCode);

    /// <summary>The files the step publishes (what a kept step must still find).</summary>
    public IReadOnlyList<string> Files => [.. CountryCodes.Select(FilePath)];

    /// <summary>What the files are made from besides the cached files (ADR-0038): the step's code and each country's geography.</summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        return new FingerprintParts(StepCode.HashOf(typeof(TimetablesStep)),
            string.Join(" ", _sources.Select(s => $"{s.CountryCode}={geographyHashes.GetValueOrDefault(s.CountryCode) ?? "-"}").Order(StringComparer.Ordinal)));
    }

    /// <summary>Reads every source and writes its file.</summary>
    public async Task<BuildStepResult> RunAsync(
        IReadOnlyDictionary<string, GeographyReference> geographies, IRawStore raw, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(raw);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var read = 0;
        var published = 0;
        foreach (var source in _sources)
        {
            try
            {
                if (!geographies.TryGetValue(source.CountryCode, out var geography))
                {
                    throw new InvalidDataException($"No geography of {source.CountryCode} was loaded.");
                }

                var (artifact, sourceIds) = await source.FetchAsync(geography, raw, issues, ct);
                read += artifact.Trains.Count;
                published += artifact.Trains.Count;
                var credited = artifact with { Credits = Credits(sourceIds, issues) };
                var bytes = Write(credited, buildTime);
                var gzipped = ReportSize(issues, "timetables.size", FilePath(source.CountryCode), bytes);
                if (gzipped > SplitGzipBytes)
                {
                    issues.Warning("timetables.size", string.Create(CultureInfo.InvariantCulture,
                        $"{FilePath(source.CountryCode)} is {gzipped:N0} bytes gzipped, above {SplitGzipBytes:N0}: ADR-0051 asks for one file per operator."));
                }
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, $"{source.CountryCode}: {ex.Message} The previous file, if any, is kept.");
            }
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, read, issues.HasErrors ? 0 : published, issues.Issues);
    }

    /// <summary>The credits (ADR-0025): every source of the file, as the representation file carries them (no contents entry).</summary>
    public static ArtifactCredits Credits(IReadOnlyList<string> sourceIds, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(sourceIds);
        ArgumentNullException.ThrowIfNull(issues);
        var known = new List<SourceInfo>();
        foreach (var id in sourceIds.Distinct(StringComparer.Ordinal))
        {
            if (ArtifactPublisher.Sources.FirstOrDefault(s => s.Id == id) is { } info)
            {
                known.Add(info);
            }
            else
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"The source '{id}' is not in the source registry: the credits cannot list it.");
            }
        }

        return new ArtifactCredits(
            string.Join(" · ", known.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. known.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            [],
            PublishedCredits.Disclaimer);
    }

    /// <summary>The version of the content: its date and the first 8 hex digits of the SHA-256 of the content without version.</summary>
    public static string ContentHash(TimetableArtifact artifact) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "" }, Json)))[..8];

    /// <summary>The file as written: compact, nulls left out.</summary>
    public static byte[] Serialize(TimetableArtifact artifact) => JsonSerializer.SerializeToUtf8Bytes(artifact, Json);

    /// <summary>Writes the file unless its content is as published (then its version stays); the bytes as published.</summary>
    private byte[] Write(TimetableArtifact artifact, DateTimeOffset buildTime)
    {
        var path = FilePath(artifact.CountryCode);
        var hash = ContentHash(artifact);
        if (store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<TimetableArtifact>(stored, Json) is { } previous && ContentHash(previous) == hash)
                {
                    return stored;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is replaced.
            }
        }

        var bytes = Serialize(artifact with { Version = $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}" });
        store.Write(path, bytes);
        return bytes;
    }

    /// <summary>Reports a file's size raw and gzipped (its own code per file); the gzipped bytes.</summary>
    public static long ReportSize(IssueLog issues, string code, string path, byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(bytes);
        using var buffer = new MemoryStream();
        using (var gzip = new GZipStream(buffer, CompressionLevel.Optimal, leaveOpen: true))
        {
            gzip.Write(bytes);
        }

        var gzipped = buffer.Length;
        issues.Info(code, string.Create(CultureInfo.InvariantCulture, $"{path}: {bytes.Length:N0} bytes, {gzipped:N0} gzipped."));
        return gzipped;
    }
}
