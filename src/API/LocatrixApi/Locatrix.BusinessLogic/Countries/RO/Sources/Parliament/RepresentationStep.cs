using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Representation;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;

/// <summary>
/// The elected officials' record (ADR-0048): one report step, <c>representation</c>, that reads each country's chamber
/// (an <see cref="IRepresentationSource"/>) and writes <c>representation/&lt;CC&gt;.json</c> with the chamber's credit. Its
/// own fingerprint (ADR-0038: the step's code, the geography and the cached pages), asked for with
/// <c>--only representation</c>. A failing source keeps the previous file; unchanged content keeps its version.
/// </summary>
public sealed class RepresentationStep(IArtifactStore store, IEnumerable<IRepresentationSource> sources) : IPipelineStep, ICountryFileStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "representation";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IReadOnlyList<IRepresentationSource> _sources = [.. sources];

    string IPipelineStep.Id => StepId;

    public PipelinePhase Phase => PipelinePhase.Representation;

    /// <summary>Whether any country has a source.</summary>
    public bool Active => _sources.Count > 0;

    /// <summary>
    /// Not checked by <c>build --changed</c>: none of the 1,169 cached answers of the two sites carries a date
    /// (2026-12-21), the lists of members would not show a changed group or counter, and a refresh asks for every page.
    /// </summary>
    public string? NotChecked =>
        "cdep.ro and senat.ro date none of their pages, so only reading every page again (over 1,100, closed legislatures included) would tell, " +
        "and cdep.ro asks for a captcha after a few hundred.";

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
            reason => context.Logger.LogInformation("Reading the deputies ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The representation step failed."),
            (_, token) => RunAsync(context.Geographies, context.Raw, context.BuildTime, token)), ct);
    }

    /// <summary>The country's representation (ADR-0048) file when one is published.</summary>
    public CountryInfo WithCountryFile(CountryInfo country, ArtifactPublisher publisher)
    {
        ArgumentNullException.ThrowIfNull(country);
        ArgumentNullException.ThrowIfNull(publisher);
        return CountryCodes.Contains(country.Code) && publisher.Exists(FilePath(country.Code))
            ? country with { Representation = FilePath(country.Code) }
            : country;
    }

    /// <summary>The published path of a country's file, relative to the data root.</summary>
    public static string FilePath(string countryCode) => $"representation/{countryCode}.json";

    /// <summary>The country codes the step publishes.</summary>
    public IEnumerable<string> CountryCodes => _sources.Select(s => s.CountryCode).Distinct(StringComparer.Ordinal);

    /// <summary>The files the step publishes (what a kept step must still find).</summary>
    public IReadOnlyList<string> Files => [.. CountryCodes.Select(FilePath)];

    /// <summary>What the files are made from besides the cached pages (ADR-0038): the step's code and each country's geography.</summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        return new FingerprintParts(StepCode.HashOf(typeof(RepresentationStep)),
            string.Join(" ", CountryCodes.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}").Order(StringComparer.Ordinal)));
    }

    /// <summary>Reads every source and writes its file; the request log of the step's scope dates the reading.</summary>
    public async Task<BuildStepResult> RunAsync(
        IReadOnlyDictionary<string, GeographyReference> geographies, IRawStore raw, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(raw);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var listed = 0;
        var published = 0;
        foreach (var country in _sources.GroupBy(s => s.CountryCode))
        {
            try
            {
                if (!geographies.TryGetValue(country.Key, out var geography))
                {
                    throw new InvalidDataException($"No geography of {country.Key} was loaded.");
                }

                // One file per country: each chamber's source adds its legislatures (deputies first).
                var legislatures = new List<Legislature>();
                foreach (var source in country)
                {
                    legislatures.AddRange(await source.FetchAsync(geography, raw, issues, ct));
                }

                listed += legislatures.Sum(l => l.Constituencies.Sum(c => c.Members.Count));
                var requests = RawRequestLog.Current?.Requests ?? [];
                var readOn = (requests.Count == 0 ? buildTime : requests.Max(r => r.File.RetrievedAt)).UtcDateTime;
                var artifact = new RepresentationArtifact(
                    RepresentationArtifact.CurrentSchemaVersion, "", country.Key, readOn.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                    legislatures, Credits(country, issues));
                if (Write(artifact, buildTime))
                {
                    published++;
                }
            }
            catch (Exception ex) when (!ct.IsCancellationRequested)
            {
                issues.Error(IssueCodes.BuildFailed, $"{country.Key}: {ex.Message} The previous file, if any, is kept.");
            }
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, listed, issues.HasErrors ? 0 : listed, issues.Issues);
    }

    /// <summary>The chambers' credit (ADR-0025): each source, with its attribution and licence note, and the disclaimer.</summary>
    private static ArtifactCredits Credits(IEnumerable<IRepresentationSource> chambers, IssueLog issues)
    {
        var infos = new List<SourceInfo>();
        foreach (var source in chambers)
        {
            if (ArtifactPublisher.Sources.FirstOrDefault(s => s.Id == source.SourceId) is { } info)
            {
                infos.Add(info);
            }
            else
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"The source '{source.SourceId}' is not in the source registry: the credits cannot list it.");
            }
        }

        return new ArtifactCredits(
            string.Join("; ", infos.Select(i => i.Attribution)), null,
            [.. infos.Select(info => new CreditSource(info.Id, info.Name, info.Publisher, info.Url, info.Attribution, info.Licence))],
            [], PublishedCredits.Disclaimer);
    }

    /// <summary>The version of the content: its date and the first 8 hex digits of the SHA-256 of the content without version and reading date.</summary>
    public static string ContentHash(RepresentationArtifact artifact) =>
        Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(artifact with { Version = "", ReadOn = "" }, Json)))[..8];

    /// <summary>Writes the file unless its content is as published (then its version and reading date stay); true when written.</summary>
    private bool Write(RepresentationArtifact artifact, DateTimeOffset buildTime)
    {
        var path = FilePath(artifact.CountryCode);
        var hash = ContentHash(artifact);
        if (store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<RepresentationArtifact>(stored, Json) is { } previous && ContentHash(previous) == hash)
                {
                    return false;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is replaced.
            }
        }

        var versioned = artifact with { Version = $"{buildTime.UtcDateTime:yyyyMMdd}-{hash}" };
        store.Write(path, JsonSerializer.SerializeToUtf8Bytes(versioned, Json));
        return true;
    }
}
