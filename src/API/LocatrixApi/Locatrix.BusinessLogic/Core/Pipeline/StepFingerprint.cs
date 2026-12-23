using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// What a step's files are made from, apart from its source files (ADR-0038): its code group's hash
/// (<see cref="StepCode"/>), the geography, its spec file, the versions of the published datasets it reads, and other
/// values (an overlay's country frame and build year, the boundary levels of the place files).
/// </summary>
public sealed record FingerprintParts(string Code, string Geography)
{
    public string? Spec { get; init; }

    public IReadOnlyDictionary<string, string>? Datasets { get; init; }

    public IReadOnlyDictionary<string, string>? Other { get; init; }
}

/// <param name="Kept">The step to report when it is kept; null when it must run.</param>
/// <param name="Reason">Why it is kept or must run, in words, for the log.</param>
public sealed record KeepDecision(BuildStepResult? Kept, string Reason)
{
    /// <summary>
    /// An issue the step's report entry carries when it runs for this reason: a published file of it was missing or had
    /// changed (<see cref="PartHasher.ChangedCode"/>), which the report says rather than rebuilding silently.
    /// </summary>
    public BuildIssue? RunIssue { get; init; }

    /// <summary>The published files found changed (cut short or edited): deleted before the step runs to write them again.</summary>
    public IReadOnlyList<string> Damaged { get; init; } = [];

    /// <summary>
    /// The decision for a step whose inputs are unchanged but whose published files are not as recorded
    /// (<see cref="PartHasher.Problem"/>): it runs, says why in its report entry, and its changed files are deleted first.
    /// </summary>
    public static KeepDecision PartChanged(PartProblem problem)
    {
        ArgumentNullException.ThrowIfNull(problem);
        return new KeepDecision(null, problem.Reason)
        {
            RunIssue = new BuildIssue(IssueSeverity.Info, PartHasher.ChangedCode,
                $"Rebuilt although its inputs were unchanged: {problem.Reason}. Published files are written whole, so it was changed " +
                "or removed after the build (by hand, a copy or a cut transfer); a changed file was deleted and the step ran again to write it (ADR-0038)."),
            Damaged = problem.Changed,
        };
    }
}

/// <summary>
/// Step fingerprints (ADR-0038, extending the boundary rule of ADR-0034 to every step): each step that ran records the
/// hash of everything its files are made from; the next plain <c>build</c> recomputes it from the source files in the
/// raw cache (their recorded SHA-256, no download, no re-hashing) and the current code, spec, geography and inputs, and
/// keeps the step's published files when nothing changed. When in doubt the step runs: no fingerprint, a failed last
/// build, no source file list (its <c>build-inputs.json</c> entry missing, 2026-12-04 amendment), a published file
/// missing or unreadable, a source file not cached (or <c>--refresh</c>) or different, and (2026-12-14 amendment) a
/// published file it recorded missing or with another SHA-256 (a yearly file cut short, a records file deleted).
/// </summary>
public static class StepFingerprint
{
    /// <summary>
    /// Changes when the way fingerprints are computed changes, or the contract (ADR-0063), so every step runs once: files of
    /// two contracts never stay side by side for longer than a failed step keeps its last ones.
    /// </summary>
    public static readonly string Format = string.Create(CultureInfo.InvariantCulture, $"fingerprint 1 contract {ContractVersion.Current}");

    private static readonly Lazy<IReadOnlyDictionary<string, string>> SpecHashes = new(() =>
    {
        var byPath = DatasetSpecLoader.EmbeddedFiles().ToDictionary(f => f.Path, f => f.Json, StringComparer.Ordinal);
        return DatasetSpecs.Embedded.Files
            .Where(f => byPath.ContainsKey(f.Path))
            .ToDictionary(f => f.DatasetId, f => Sha256(byPath[f.Path]), StringComparer.Ordinal);
    });

    /// <summary>SHA-256 of the spec file that defines <paramref name="datasetId"/> (ADR-0031), or null for a bespoke builder.</summary>
    public static string? SpecHash(string datasetId) => SpecHashes.Value.GetValueOrDefault(datasetId);

    private static readonly System.Text.Json.JsonSerializerOptions DefinitionJson = new(System.Text.Json.JsonSerializerDefaults.Web);

    /// <summary>
    /// The part a published dataset adds to the fingerprint of a step that reads it: its version and status, a hash of
    /// its indicator definitions, and one of the other catalog fields a reading step uses that the version does not
    /// follow. The version follows the credits, the observations and the records only, so without the definitions a
    /// changed direction, sensitivity or kind in a spec (the ranks, colours and stand-outs built from it) would keep the
    /// reading step's old files (2026-12-15: <c>ro-infant-mortality-uat</c> gained lower-is-better, places kept). The
    /// other fields: what each flag code means (its label, series break, coverage gap, small group: the gaps, places, links and
    /// ratios), the category (links, relations, places) and the licence with its commercial-use status (inherited by a
    /// ratio). Not the flags' counts, which follow the observations, nor any date: a refresh that brings the same
    /// content keeps the reading steps.
    /// </summary>
    public static string DatasetPart(DatasetInfo dataset)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var definitions = System.Text.Json.JsonSerializer.Serialize(dataset.Indicators, DefinitionJson);
        var flags = (dataset.Flags ?? []).Select(f => new { f.Code, f.Label, f.SeriesBreak, f.CoverageGap, f.SmallGroup });
        var others = System.Text.Json.JsonSerializer.Serialize(new { dataset.Category, dataset.Licence, flags }, DefinitionJson);
        return $"{dataset.Version} {dataset.Status} {Sha256(definitions)[..16]} {Sha256(others)[..16]}";
    }

    /// <summary>
    /// The part a published overlay adds to the fingerprint of a point count (<see cref="IOverlayCountBuilder"/>): its
    /// version, and what a count reads that the version does not follow: the status (a stale overlay is a warning of the
    /// count), the year it was read (the last year counted is the one before) and the licence's commercial-use status.
    /// Only the year of the date, so a refresh that brings the same features keeps the count.
    /// </summary>
    public static string OverlayPart(OverlayInfo overlay)
    {
        ArgumentNullException.ThrowIfNull(overlay);
        return string.Create(CultureInfo.InvariantCulture,
            $"{overlay.Version} {overlay.Status} read {overlay.Provenance.RetrievedAt.UtcDateTime.Year} {overlay.Licence?.CommercialUse ?? "-"}");
    }

    /// <summary>The geography part (the same hash as the boundaries', <see cref="BoundaryInputs.GeographyHash"/>).</summary>
    public static string GeographyHash(GeographyReference geography) => BoundaryInputs.GeographyHash(geography);

    /// <summary>The fingerprint of a step that has just run with these parts and these requests (its own and shared ones).</summary>
    public static StepInputs Record(FingerprintParts parts, IEnumerable<RawRequest> requests, DateTimeOffset builtAt)
    {
        ArgumentNullException.ThrowIfNull(parts);
        ArgumentNullException.ThrowIfNull(requests);
        var files = requests
            .Select(r => new InputFile(r.SourceId, r.Url, r.File.Sha256, r.Body))
            .DistinctBy(f => (f.Source, f.Url, f.Body))
            .OrderBy(f => f.Source, StringComparer.Ordinal).ThenBy(f => f.Url, StringComparer.Ordinal).ThenBy(f => f.Body, StringComparer.Ordinal)
            .ToList();
        return new StepInputs(Hash(parts, files), builtAt, files)
        {
            Code = parts.Code,
            Geography = parts.Geography,
            Spec = parts.Spec,
            Datasets = Sorted(parts.Datasets),
            Other = Sorted(parts.Other),
        };
    }

    /// <summary>SHA-256 of the parts and every source file (source, URL, body, SHA-256), in a fixed order.</summary>
    public static string Hash(FingerprintParts parts, IReadOnlyList<InputFile> files)
    {
        ArgumentNullException.ThrowIfNull(parts);
        ArgumentNullException.ThrowIfNull(files);
        var text = new StringBuilder()
            .Append(Format).Append('\n')
            .Append("code\t").Append(parts.Code).Append('\n')
            .Append("geography\t").Append(parts.Geography).Append('\n')
            .Append("spec\t").Append(parts.Spec ?? "-").Append('\n');
        foreach (var (id, version) in (parts.Datasets ?? new Dictionary<string, string>()).OrderBy(d => d.Key, StringComparer.Ordinal))
        {
            text.Append("dataset\t").Append(id).Append('\t').Append(version).Append('\n');
        }

        foreach (var (name, value) in (parts.Other ?? new Dictionary<string, string>()).OrderBy(d => d.Key, StringComparer.Ordinal))
        {
            text.Append("other\t").Append(name).Append('\t').Append(value).Append('\n');
        }

        foreach (var f in files.OrderBy(f => f.Source, StringComparer.Ordinal).ThenBy(f => f.Url, StringComparer.Ordinal).ThenBy(f => f.Body, StringComparer.Ordinal))
        {
            text.Append("file\t").Append(f.Source).Append('\t').Append(f.Url).Append('\t').Append(f.Body).Append('\t').Append(f.Sha256).Append('\n');
        }

        return Sha256(text.ToString());
    }

    /// <summary>
    /// Whether the step can keep its published files: the step to report when it can (its previous entry with
    /// <see cref="BuildStepResult.KeptSince"/> and a <c>build.unchanged</c> info), or the reason it must run.
    /// </summary>
    /// <param name="previous">The step's entry in the previous build report.</param>
    /// <param name="publishedFiles">The files the previous catalog lists for the step; all must exist.</param>
    /// <param name="publishedProblem">
    /// A closer look at the step's published files, asked last (it may read them): why they cannot be kept (cut short,
    /// another version, a listed file missing), or null when they can.
    /// </param>
    /// <param name="owned">
    /// Every file the step publishes (2026-12-14 amendment), checked after everything else: each file recorded with its
    /// SHA-256 (<see cref="StepInputs.Outputs"/>) is re-hashed and must be there unchanged. A step recorded before the
    /// amendment has none: the files as published now are hashed and recorded with the kept step, so the next build
    /// checks them. Null skips the check (and keeps the recorded files as they are).
    /// </param>
    public static async Task<KeepDecision> DecideAsync(
        BuildStepResult? previous, FingerprintParts parts, IRawStore raw, IReadOnlyList<string> publishedFiles, Func<string, bool> exists,
        DateTimeOffset buildTime, CancellationToken ct, Func<string?>? publishedProblem = null, PublishedParts? owned = null)
    {
        ArgumentNullException.ThrowIfNull(parts);
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(publishedFiles);
        ArgumentNullException.ThrowIfNull(exists);
        var timer = Stopwatch.StartNew();
        if (previous is null)
        {
            return new KeepDecision(null, "not built before");
        }

        if (previous.Status is not (DatasetStatus.Published or DatasetStatus.Partial))
        {
            return new KeepDecision(null, $"its last build was {previous.Status}");
        }

        if (previous.Inputs is not { Code: not null } inputs)
        {
            return new KeepDecision(null, "no fingerprint recorded yet");
        }

        if (inputs.Files is not { } files)
        {
            return new KeepDecision(null, $"no source file list recorded (no {BuildInputs.FileName} entry for its fingerprint)");
        }

        if (publishedFiles.Count == 0)
        {
            return new KeepDecision(null, "no published files listed");
        }

        if (publishedFiles.FirstOrDefault(f => !exists(f)) is { } missingFile)
        {
            return new KeepDecision(null, $"published file missing: {missingFile}");
        }

        foreach (var file in files)
        {
            var cached = await raw.TryGetCachedAsync(file.Source, file.Url, file.Body, ct);
            if (cached is null)
            {
                return new KeepDecision(null, $"source file not in the raw cache (or --refresh): {Short(file.Url)}");
            }

            if (cached.Sha256 != file.Sha256)
            {
                return new KeepDecision(null, $"source file changed: {Short(file.Url)}");
            }
        }

        if (Hash(parts, files) != inputs.Hash)
        {
            return new KeepDecision(null, Difference(inputs, parts));
        }

        if (publishedProblem?.Invoke() is { } problem)
        {
            return new KeepDecision(null, problem);
        }

        var outputs = inputs.Outputs;
        if (owned is not null)
        {
            if (outputs is null)
            {
                outputs = owned.Hasher.Hash(owned.Paths(), ct);
            }
            else if (owned.Hasher.Problem(outputs, ct) is { } partProblem)
            {
                return KeepDecision.PartChanged(partProblem);
            }
        }

        var since = inputs.BuiltAt.UtcDateTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);
        // The notes of the run that made the files: "kept" is written again, "rebuilt for a changed file" was that run's.
        var issues = previous.Issues.Where(i => i.Code is not (IssueCodes.BuildUnchanged or PartHasher.ChangedCode)).ToList();
        issues.Add(new BuildIssue(IssueSeverity.Info, IssueCodes.BuildUnchanged,
            $"Kept: unchanged since {since} UTC (same code, geography, spec, input datasets and {files.Count} source file(s)); " +
            $"the published files were not rebuilt. --only {previous.Id} or --force rebuilds them (ADR-0038)."));
        var kept = previous with
        {
            StartedAt = buildTime,
            DurationMs = timer.ElapsedMilliseconds,
            Issues = issues,
            KeptSince = inputs.BuiltAt,
            Inputs = ReferenceEquals(outputs, inputs.Outputs) ? inputs : inputs with { Outputs = outputs },
        };
        return new KeepDecision(kept, $"kept (unchanged since {since} UTC)");
    }

    /// <summary>
    /// A step named in <c>--keep</c> (ADR-0071): its previous entry and published files are kept whatever changed, with the
    /// warning <see cref="PipelineOptions.KeptByRequestCode"/>; its recorded fingerprint stays, so the next build without
    /// <c>--keep</c> runs it when anything changed. It cannot be kept when it never published, its last build failed or a
    /// published file is missing or unreadable: then it runs (the reason says why).
    /// </summary>
    public static KeepDecision KeepByRequest(
        BuildStepResult? previous, IReadOnlyList<string> publishedFiles, Func<string, bool> exists, DateTimeOffset buildTime,
        Func<string?>? publishedProblem = null)
    {
        ArgumentNullException.ThrowIfNull(publishedFiles);
        ArgumentNullException.ThrowIfNull(exists);
        var problem = previous is null ? "not built before"
            : previous.Status is not (DatasetStatus.Published or DatasetStatus.Partial) ? $"its last build was {previous.Status}"
            : publishedFiles.Count == 0 ? "no published files listed"
            : publishedFiles.FirstOrDefault(f => !exists(f)) is { } missing ? $"published file missing: {missing}"
            : publishedProblem?.Invoke();
        if (problem is not null)
        {
            return new KeepDecision(null, $"--keep could not keep it: {problem}");
        }

        var since = previous!.KeptSince ?? previous.Inputs?.BuiltAt ?? previous.StartedAt;
        var sinceText = since.UtcDateTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture);
        var issues = previous.Issues.Where(i => i.Code is not (IssueCodes.BuildUnchanged or PipelineOptions.KeptByRequestCode)).ToList();
        issues.Add(new BuildIssue(IssueSeverity.Warning, PipelineOptions.KeptByRequestCode,
            $"Kept by request (--keep): the published files of {sinceText} UTC were kept without checking whether its code, spec, " +
            "geography, input datasets or source files changed. A build without --keep rebuilds it if they did; a data release " +
            "never holds such a step (tools/data/pack.sh refuses it, ADR-0071)."));
        var kept = previous with { StartedAt = buildTime, DurationMs = 0, Issues = issues, KeptSince = since };
        return new KeepDecision(kept, $"kept by request (--keep; published {sinceText} UTC)");
    }

    /// <summary>Which recorded part differs from the current one, in words.</summary>
    public static string Difference(StepInputs recorded, FingerprintParts current)
    {
        ArgumentNullException.ThrowIfNull(recorded);
        ArgumentNullException.ThrowIfNull(current);
        var changes = new List<string>();
        if (recorded.Code != current.Code)
        {
            changes.Add("code changed");
        }

        if (recorded.Geography != current.Geography)
        {
            changes.Add("geography changed");
        }

        if (recorded.Spec != current.Spec)
        {
            changes.Add("spec file changed");
        }

        var datasets = Changed(recorded.Datasets, current.Datasets);
        if (datasets.Count > 0)
        {
            changes.Add($"input datasets changed: {string.Join(", ", datasets.Take(5))}{(datasets.Count > 5 ? $" and {datasets.Count - 5} more" : "")}");
        }

        var other = Changed(recorded.Other, current.Other);
        if (other.Count > 0)
        {
            changes.Add($"changed: {string.Join(", ", other)}");
        }

        return changes.Count == 0 ? "fingerprint changed" : string.Join("; ", changes);
    }

    private static List<string> Changed(IReadOnlyDictionary<string, string>? before, IReadOnlyDictionary<string, string>? now)
    {
        before ??= new Dictionary<string, string>();
        now ??= new Dictionary<string, string>();
        return before.Keys.Union(now.Keys).Order(StringComparer.Ordinal)
            .Where(k => before.GetValueOrDefault(k) != now.GetValueOrDefault(k))
            .ToList();
    }

    private static SortedDictionary<string, string>? Sorted(IReadOnlyDictionary<string, string>? values) =>
        values is null ? null : new SortedDictionary<string, string>(values.ToDictionary(), StringComparer.Ordinal);

    private static string Short(string url) => url.Length > 100 ? url[..97] + "..." : url;

    private static string Sha256(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
}
