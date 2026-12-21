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
/// files are still there, it keeps them and says so instead of spending the time on the polygons and tiles again. Since
/// the ADR-0038 amendment of 2026-12-14 the level's files (GeoJSON, tiles, bounds) are recorded with their SHA-256 like
/// every other step's and re-hashed when kept: a file cut short, edited or deleted rebuilds the level, and its dependents
/// follow the published bytes (<see cref="PublishedVersion"/>), not the inputs, so a level rebuilt into the same files keeps them.
/// </summary>
public static class BoundaryInputs
{
    /// <summary>
    /// The code the levels are built from: the hash of the shared code (<see cref="StepCode.SharedHash"/>, which holds the
    /// packs' boundary builders and the tiling code; by content and path relative to the solution, so the same sources in
    /// another folder give the same hash), plus the geometry library's version and the contract's: a change to that code, to simplification
    /// or to tiling rebuilds every level once.
    /// </summary>
    public static string CodeVersion { get; } =
        string.Create(CultureInfo.InvariantCulture, $"{StepCode.SharedHash}|{typeof(NetTopologySuite.Geometries.Geometry).Assembly.GetName().Version}|contract {ContractVersion.Current}");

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
    /// The files a level published, as the previous catalog lists them: its GeoJSON, and its tiles and bounds file when it
    /// has tiles; none when the catalog does not list the level.
    /// </summary>
    public static IReadOnlyList<string> PublishedFiles(CountryInfo? previousCountry, string level)
    {
        ArgumentNullException.ThrowIfNull(level);
        var tiles = previousCountry?.BoundaryTiles?.GetValueOrDefault(level);
        return previousCountry?.Boundaries.GetValueOrDefault(level) is { } file
            ? [file, .. tiles is null ? [] : new[] { tiles.Path, tiles.BoundsPath }]
            : [];
    }

    /// <summary>
    /// The runner's one call: whether <paramref name="level"/> is kept (the step to report; its published files, as the
    /// previous catalog lists them, are then kept by the step's usual fallback) or must be built, and why.
    /// </summary>
    /// <param name="previous">The level's step in the previous build report.</param>
    /// <param name="forced">The level's step id was named in <c>--only</c>.</param>
    /// <param name="keepByRequest">The level's step id was named in <c>--keep</c> (ADR-0071): kept whatever changed when it can be.</param>
    /// <param name="hasher">Re-hashes the level's published files (ADR-0038, 2026-12-14 amendment); null skips that check.</param>
    public static Task<KeepDecision> UnchangedAsync(
        BuildStepResult? previous, bool forced, GeographyReference geography, string level, CountryInfo? previousCountry,
        IRawStore raw, Func<string, bool> exists, DateTimeOffset buildTime, CancellationToken ct, bool keepByRequest = false,
        PartHasher? hasher = null)
    {
        var published = PublishedFiles(previousCountry, level);
        if (keepByRequest && StepFingerprint.KeepByRequest(previous, published, exists, buildTime) is { Kept: not null } kept)
        {
            return Task.FromResult(kept);
        }

        return UnchangedAsync(previous, forced, CodeVersion, GeographyHash(geography), raw, published, exists, buildTime, ct, hasher);
    }

    /// <summary>
    /// Whether the level is kept, or must be built and why: forced, never built cleanly with recorded inputs and their
    /// source file list (no <c>build-inputs.json</c> entry: ADR-0038 amendment), a published file missing, a source file
    /// no longer cached (or <c>--refresh</c>) or changed, a different code or geography, and (2026-12-14 amendment) a
    /// published file whose bytes are not those recorded (<see cref="StepInputs.Outputs"/>): cut short, edited or gone.
    /// The changed files are named (<see cref="KeepDecision.Damaged"/>) for the step to delete before it builds.
    /// </summary>
    /// <param name="publishedFiles">The level's files the catalog lists (GeoJSON, tiles, bounds); all must exist.</param>
    /// <param name="hasher">
    /// Re-hashes the files recorded with the level's step (null skips the check). A step recorded before the amendment has
    /// none: the listed files are hashed as they are and recorded with the kept step, so the next build checks them.
    /// </param>
    public static async Task<KeepDecision> UnchangedAsync(
        BuildStepResult? previous, bool forced, string codeVersion, string geographyHash, IRawStore raw,
        IReadOnlyList<string> publishedFiles, Func<string, bool> exists, DateTimeOffset buildTime, CancellationToken ct,
        PartHasher? hasher = null)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(publishedFiles);
        ArgumentNullException.ThrowIfNull(exists);
        if (forced)
        {
            return new KeepDecision(null, "asked for");
        }

        if (previous?.Inputs is not { Files: { } files } inputs || previous.Status is not (DatasetStatus.Published or DatasetStatus.Partial))
        {
            return new KeepDecision(null, previous is null ? "not built before" : "no clean build with its inputs recorded");
        }

        if (publishedFiles.Count == 0)
        {
            return new KeepDecision(null, "no published files listed");
        }

        if (publishedFiles.FirstOrDefault(f => !exists(f)) is { } missing)
        {
            return new KeepDecision(null, $"published file missing: {missing}");
        }

        foreach (var file in files)
        {
            var cached = await raw.TryGetCachedAsync(file.Source, file.Url, file.Body, ct);
            if (cached is null || cached.Sha256 != file.Sha256)
            {
                return new KeepDecision(null, cached is null ? $"source file not in the raw cache (or --refresh): {file.Url}" : $"source file changed: {file.Url}");
            }
        }

        if (Hash(codeVersion, geographyHash, files) != inputs.Hash)
        {
            return new KeepDecision(null, "code or geography changed");
        }

        var outputs = inputs.Outputs;
        if (hasher is not null)
        {
            if (outputs is null)
            {
                outputs = hasher.Hash(publishedFiles, ct);
            }
            else if (hasher.Problem(outputs, ct) is { } problem)
            {
                return KeepDecision.PartChanged(problem);
            }
        }

        var issues = previous.Issues.Where(i => i.Code is not (IssueCodes.BuildUnchanged or PartHasher.ChangedCode)).ToList();
        issues.Add(new BuildIssue(IssueSeverity.Info, IssueCodes.BuildUnchanged,
            string.Create(CultureInfo.InvariantCulture, $"Unchanged since {inputs.BuiltAt.UtcDateTime:yyyy-MM-dd HH:mm} UTC (same code, geography and {files.Count} source file(s)): ") +
            $"the published files are kept. --only {previous.Id} or --refresh rebuilds them."));
        var kept = previous with
        {
            StartedAt = buildTime,
            DurationMs = 0,
            Issues = issues,
            KeptSince = inputs.BuiltAt,
            Inputs = ReferenceEquals(outputs, inputs.Outputs) ? inputs : inputs with { Outputs = outputs },
        };
        return new KeepDecision(kept, "kept (unchanged)");
    }

    /// <summary>
    /// The version of a level's published files that its dependents (place files, clusters) record (ADR-0038, 2026-12-14
    /// amendment): SHA-256 of every file the level's step recorded with its SHA-256, so a level rebuilt into the same bytes
    /// keeps them, and changed bytes run them. Null when the step recorded none (failed, or not run this build): the
    /// dependents then run.
    /// </summary>
    public static string? PublishedVersion(BuildStepResult? step)
    {
        if (step?.Inputs?.Outputs is not { Count: > 0 } outputs)
        {
            return null;
        }

        var text = new StringBuilder();
        foreach (var file in outputs.OrderBy(f => f.Path, StringComparer.Ordinal))
        {
            text.Append(file.Path).Append('\t').Append(file.Sha256).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
