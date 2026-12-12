using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Decides whether a boundary level must be rebuilt (ADR-0034). Its files are made from three things: the pipeline's code,
/// the geography reference and the source files the level's builder read. Their hash is recorded with the step; when the
/// next build finds the same hash (the source files checked in the raw cache, without downloading) and the published
/// files are still there, it keeps them and says so instead of spending the time on the polygons and tiles again.
/// </summary>
public static class BoundaryInputs
{
    /// <summary>
    /// The code the levels are built from: the hash of the shared code (<see cref="StepCode.SharedHash"/>, which holds the
    /// packs' boundary builders and the tiling code; by content and path relative to the solution, so the same sources in
    /// another folder give the same hash), plus the geometry library's version: a change to that code, to simplification
    /// or to tiling rebuilds every level once.
    /// </summary>
    public static string CodeVersion { get; } =
        $"{StepCode.SharedHash}|{typeof(NetTopologySuite.Geometries.Geometry).Assembly.GetName().Version}";

    /// <summary>SHA-256 of the geography reference as the boundary builders use it: edition, source and every entity.</summary>
    public static string GeographyHash(GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var bytes = JsonSerializer.SerializeToUtf8Bytes(new
        {
            geography.CountryCode,
            geography.Edition,
            geography.SourceUrl,
            geography.Entities,
        });
        return Convert.ToHexStringLower(SHA256.HashData(bytes));
    }

    /// <summary>The inputs of a level just built from <paramref name="geography"/> with these requests (this code).</summary>
    public static StepInputs Record(GeographyReference geography, IReadOnlyList<RawRequest> requests, DateTimeOffset builtAt) =>
        Record(CodeVersion, GeographyHash(geography), requests, builtAt);

    /// <summary>The inputs of a level just built: its source files as requested, and the hash of everything.</summary>
    public static StepInputs Record(string codeVersion, string geographyHash, IReadOnlyList<RawRequest> requests, DateTimeOffset builtAt)
    {
        ArgumentNullException.ThrowIfNull(requests);
        var files = requests
            .Select(r => new InputFile(r.SourceId, r.Url, r.File.Sha256, r.Body))
            .DistinctBy(f => (f.Source, f.Url, f.Body))
            .ToList();
        return new StepInputs(Hash(codeVersion, geographyHash, files), builtAt, files);
    }

    public static string Hash(string codeVersion, string geographyHash, IReadOnlyList<InputFile> files)
    {
        ArgumentNullException.ThrowIfNull(files);
        var text = new StringBuilder().Append(codeVersion).Append('\n').Append(geographyHash).Append('\n');
        foreach (var f in files.OrderBy(f => f.Source, StringComparer.Ordinal).ThenBy(f => f.Url, StringComparer.Ordinal).ThenBy(f => f.Body, StringComparer.Ordinal))
        {
            text.Append(f.Source).Append('\t').Append(f.Url).Append('\t').Append(f.Body).Append('\t').Append(f.Sha256).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }

    /// <summary>
    /// The runner's one call: the step to report when <paramref name="level"/> is unchanged (its published files, as the
    /// previous catalog lists them, are then kept by the runner's usual fallback), or null when it must be built.
    /// </summary>
    /// <param name="previous">The level's step in the previous build report.</param>
    /// <param name="forced">The level's step id was named in <c>--only</c>.</param>
    /// <param name="keepByRequest">The level's step id was named in <c>--keep</c> (ADR-0071): kept whatever changed when it can be.</param>
    public static Task<BuildStepResult?> UnchangedAsync(
        BuildStepResult? previous, bool forced, GeographyReference geography, string level, CountryInfo? previousCountry,
        IRawStore raw, Func<string, bool> exists, DateTimeOffset buildTime, CancellationToken ct, bool keepByRequest = false)
    {
        ArgumentNullException.ThrowIfNull(level);
        var tiles = previousCountry?.BoundaryTiles?.GetValueOrDefault(level);
        string[] published = previousCountry?.Boundaries.GetValueOrDefault(level) is { } file
            ? [file, .. tiles is null ? [] : new[] { tiles.Path, tiles.BoundsPath }]
            : [];
        if (keepByRequest && StepFingerprint.KeepByRequest(previous, published, exists, buildTime).Kept is { } kept)
        {
            return Task.FromResult<BuildStepResult?>(kept);
        }

        return UnchangedAsync(previous, forced, CodeVersion, GeographyHash(geography), raw, published, exists, buildTime, ct);
    }

    /// <summary>
    /// The step to report when the level is unchanged, or null when it must be built: forced, never built cleanly with
    /// recorded inputs and their source file list (no <c>build-inputs.json</c> entry: ADR-0038 amendment), a published
    /// file missing, a source file no longer cached (or <c>--refresh</c>) or changed, or a different code or geography.
    /// </summary>
    /// <param name="publishedFiles">The level's files the catalog lists (GeoJSON, tiles, bounds); all must exist.</param>
    public static async Task<BuildStepResult?> UnchangedAsync(
        BuildStepResult? previous, bool forced, string codeVersion, string geographyHash, IRawStore raw,
        IReadOnlyList<string> publishedFiles, Func<string, bool> exists, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(publishedFiles);
        ArgumentNullException.ThrowIfNull(exists);
        if (forced || previous?.Inputs is not { Files: { } files } inputs || previous.Status is not (DatasetStatus.Published or DatasetStatus.Partial)
            || publishedFiles.Count == 0 || !publishedFiles.All(exists))
        {
            return null;
        }

        foreach (var file in files)
        {
            var cached = await raw.TryGetCachedAsync(file.Source, file.Url, file.Body, ct);
            if (cached is null || cached.Sha256 != file.Sha256)
            {
                return null;
            }
        }

        if (Hash(codeVersion, geographyHash, files) != inputs.Hash)
        {
            return null;
        }

        var issues = previous.Issues.Where(i => i.Code != IssueCodes.BuildUnchanged).ToList();
        issues.Add(new BuildIssue(IssueSeverity.Info, IssueCodes.BuildUnchanged,
            string.Create(CultureInfo.InvariantCulture, $"Unchanged since {inputs.BuiltAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC (same code, geography and {files.Count} source file(s)): ") +
            $"the published files are kept. --only {previous.Id} or --refresh rebuilds them."));
        return previous with { StartedAt = buildTime, DurationMs = 0, Issues = issues, KeptSince = inputs.BuiltAt };
    }
}
