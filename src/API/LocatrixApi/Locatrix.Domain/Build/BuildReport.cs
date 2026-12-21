using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary><c>build-report.json</c>: one step per geography, boundary level, dataset, overlay and product, with its issues.</summary>
/// <param name="SchemaVersion">The contract's version (<see cref="ContractVersion.Current"/>, ADR-0063); absent in reports written before it.</param>
public sealed record BuildReport(int SchemaVersion, DateTimeOffset GeneratedAt, IReadOnlyList<BuildStepResult> Steps)
{
    /// <summary>What this run was asked to build and what it added (ADR-0034); absent in reports written before it.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public BuildRun? Run { get; init; }
}

/// <summary>Outcome of one pipeline step (a dataset build, geography, or boundaries).</summary>
public sealed record BuildStepResult(
    string Id,
    string Kind,
    string Status,
    DateTimeOffset StartedAt,
    long DurationMs,
    int RowsRead,
    int RowsPublished,
    IReadOnlyList<BuildIssue> Issues)
{
    /// <summary>
    /// The "last modified" of each source this step read, as the files it used say (ADR-0034); what <c>build --changed</c>
    /// compares with the live sources. Absent for steps that read no source and in reports written before it.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public StepSources? Sources { get; init; }

    /// <summary>
    /// The fingerprint of everything the step's files are made from (boundaries since ADR-0034, every step since ADR-0038):
    /// a plain <c>build</c> keeps the published files of a step whose fingerprint is unchanged.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public StepInputs? Inputs { get; init; }

    /// <summary>
    /// Set when the step did not run in this build because its fingerprint was unchanged (ADR-0038): its published files
    /// and catalog entry are the ones built at this time, kept as they were. Absent when the step ran.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public DateTimeOffset? KeptSince { get; init; }

    /// <summary>The last <c>build --changed</c> check of this step: when, what each source said, and whether it ran.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public StepFreshness? Freshness { get; init; }

    /// <summary>
    /// Set in the published report when the step reported many issues (ADR-0038, 2026-12-14 amendment on the report's
    /// size): the file that lists them all, a <see cref="BuildStepIssues"/> (<c>build-report/&lt;id&gt;.json</c>, relative to
    /// the data folder). <see cref="Issues"/> is then empty and <see cref="IssueCounts"/> counts them; the pipeline puts
    /// them back when it reads the report. Absent when the issues are listed here.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? IssuesFile { get; init; }

    /// <summary>With <see cref="IssuesFile"/>: how many issues of each severity and code it lists, errors first.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<IssueCount>? IssueCounts { get; init; }
}

public sealed record BuildIssue(string Severity, string Code, string Message, string? Context = null);

/// <param name="Severity"><see cref="IssueSeverity"/>.</param>
/// <param name="Count">How many issues of the step have this severity and code.</param>
public sealed record IssueCount(string Severity, string Code, int Count);

/// <summary>
/// <c>build-report/&lt;step id&gt;.json</c>: every issue of one step that reported many (<see cref="BuildStepResult.IssuesFile"/>),
/// in the order the step reported them.
/// </summary>
/// <param name="SchemaVersion">The contract's version (<see cref="ContractVersion.Current"/>).</param>
/// <param name="Id">The step's id.</param>
/// <param name="GeneratedAt">The report's <see cref="BuildReport.GeneratedAt"/>: the file belongs to that report.</param>
public sealed record BuildStepIssues(int SchemaVersion, string Id, DateTimeOffset GeneratedAt, IReadOnlyList<BuildIssue> Issues);

/// <summary>
/// <c>build-freshness.json</c> (contract 5): when <c>build --changed</c> last checked each step's sources, from the build
/// report written with it, so a page that shows only the dates need not load the report. Without the build's time, so a
/// build that checked nothing leaves it as it is.
/// </summary>
/// <param name="SchemaVersion">The contract's version (<see cref="ContractVersion.Current"/>).</param>
/// <param name="CheckedAt">Step id → its <see cref="StepFreshness.CheckedAt"/>, in the report's order; a step never checked is not listed.</param>
public sealed record BuildFreshness(int SchemaVersion, IReadOnlyDictionary<string, DateTimeOffset> CheckedAt);

/// <param name="Mode"><see cref="BuildModes"/>: everything, <c>--only</c>, or <c>--changed</c> (with its rule for unknown sources).</param>
/// <param name="Requested">The ids asked for (<c>--only</c>) or found changed (<c>--changed</c>); null when everything was built.</param>
/// <param name="Dependents">Derived datasets rebuilt because they read a rebuilt dataset (directly or through another one).</param>
/// <param name="NotRebuilt">Derived datasets that read a rebuilt dataset but were left as they were (<c>--no-dependents</c>).</param>
public sealed record BuildRun(
    string Mode,
    IReadOnlyList<string>? Requested,
    IReadOnlyList<string> Dependents,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? NotRebuilt = null);

public static class BuildModes
{
    public const string All = "all";
    public const string Only = "only";
    /// <summary><c>--changed</c>: steps whose sources changed or cannot be checked run.</summary>
    public const string Changed = "changed";
    /// <summary><c>--changed=strict</c>: only steps with a source known to have changed run.</summary>
    public const string ChangedStrict = "changed-strict";
}

/// <param name="Versions">One entry per source the step's files came from, deduplicated.</param>
/// <param name="Unprobed">Requests no source entry covers and that carry no date (a query, a page): their change cannot be seen.</param>
/// <param name="UnprobedExamples">Up to five of those URLs.</param>
public sealed record StepSources(IReadOnlyList<SourceVersion> Versions, int Unprobed, IReadOnlyList<string> UnprobedExamples);

/// <param name="Kind"><see cref="SourceKinds"/>.</param>
/// <param name="Id">The source's own name for it: CKAN package, Eurostat dataset code, TEMPO matrix code, or the URL.</param>
/// <param name="Url">What a probe requests (the same metadata request the step made, or the file for a HEAD request).</param>
/// <param name="LastModified">The source's own date as written (null: the answer had none).</param>
public sealed record SourceVersion(string Kind, string Id, string Url, string? LastModified);

public static class SourceKinds
{
    /// <summary>CKAN <c>package_show</c>: the package's <c>metadata_modified</c> (covers its resource files).</summary>
    public const string Ckan = "ckan";
    /// <summary>CKAN <c>package_search</c>: result count and the latest <c>metadata_modified</c> of the results.</summary>
    public const string CkanSearch = "ckan-search";
    /// <summary>Eurostat JSON-stat: the dataset's <c>updated</c>.</summary>
    public const string Eurostat = "eurostat";
    /// <summary>INS TEMPO matrix metadata: <c>ultimaActualizare</c> (covers that matrix's pivot queries).</summary>
    public const string Tempo = "tempo";
    /// <summary>A file whose server sent <c>Last-Modified</c> (Geofabrik's extract); probed with a HEAD request.</summary>
    public const string Http = "http";
}

/// <param name="Hash">
/// SHA-256 of everything below: the code, the geography, every source file the step read and, since ADR-0038, its spec
/// file, the versions of the datasets it read and its other inputs. Equal hashes mean the step would write the same files.
/// </param>
/// <param name="BuiltAt">When the published files were made from these inputs (kept while they are unchanged).</param>
/// <param name="Files">
/// The source files (as cached), so the next build can check them without downloading. Since the ADR-0038 amendment of
/// 2026-12-04 they are written to <c>build-inputs.json</c> (<see cref="BuildInputs"/>), not to the report: absent in the
/// report, filled in again when the pipeline reads it. Reports written before the amendment carry them here.
/// </param>
public sealed record StepInputs(
    string Hash,
    DateTimeOffset BuiltAt,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<InputFile>? Files)
{
    /// <summary>SHA-256 of the step's code group: its source files as compiled, and the .NET runtime (ADR-0038).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Code { get; init; }

    /// <summary>SHA-256 of the geography reference the step matched against (edition, source, every entity).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Geography { get; init; }

    /// <summary>SHA-256 of the step's dataset spec file (ADR-0031), for datasets defined by one.</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public string? Spec { get; init; }

    /// <summary>The published datasets the step read, id → version (derived datasets, place files).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyDictionary<string, string>? Datasets { get; init; }

    /// <summary>Anything else the files depend on, name → value (an overlay's country frame and build year, a level's boundaries).</summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyDictionary<string, string>? Other { get; init; }

    /// <summary>
    /// The files the step published (its observations file, yearly files and records, an overlay's files, every place
    /// file), each with its SHA-256 as published (ADR-0038, 2026-12-14 amendment): a kept step's check re-hashes them and
    /// the step runs when one is missing or differs. Not part of <see cref="Hash"/>. Like <see cref="Files"/>, written to
    /// <c>build-inputs.json</c> and absent in the report; absent for steps recorded before the amendment.
    /// </summary>
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
    public IReadOnlyList<OutputFile>? Outputs { get; init; }
}

/// <summary>A published file of a step (relative to the data folder, '/') and its SHA-256 as published.</summary>
public sealed record OutputFile(string Path, string Sha256);

public sealed record InputFile(
    string Source,
    string Url,
    string Sha256,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Body = null);

/// <param name="Changed"><see cref="FreshnessStates"/> for the step as a whole.</param>
/// <param name="Ran">Whether the step was rebuilt in that run.</param>
/// <param name="Reason">Why it ran or not, in words.</param>
public sealed record StepFreshness(DateTimeOffset CheckedAt, string Changed, bool Ran, string Reason, IReadOnlyList<SourceCheck> Sources);

/// <param name="Built">The date the step's last build saw.</param>
/// <param name="Live">The date the source gives now (null when the probe failed or the answer had none).</param>
/// <param name="Error">Why the probe gave no date.</param>
public sealed record SourceCheck(
    string Kind,
    string Id,
    string? Built,
    string? Live,
    string Changed,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Error = null);

public static class FreshnessStates
{
    public const string Yes = "yes";
    public const string No = "no";
    public const string Unknown = "unknown";
}

public static class IssueSeverity
{
    public const string Info = "info";
    public const string Warning = "warning";
    public const string Error = "error";
}

public static class IssueCodes
{
    public const string GeoUnmatched = "geo.unmatched";
    public const string GeoAmbiguous = "geo.ambiguous";
    public const string GeoFuzzyMatch = "geo.fuzzy_match";
    public const string ValueInvalid = "value.invalid";
    public const string ValueOutOfRange = "value.out_of_range";
    public const string SourceMissingPeriod = "source.missing_period";
    public const string SourceMissingResource = "source.missing_resource";
    public const string SourceHttpError = "source.http_error";
    public const string SourceSchemaChanged = "source.schema_changed";
    /// <summary>Values carry a status flag the source does not describe; they are published with the bare code.</summary>
    public const string SourceFlagUnknown = "source.flag_unknown";
    public const string DuplicateObservation = "duplicate.observation";
    /// <summary>The observations were large enough to be published as one file per year (ADR-0009, 2026-12-03 amendment).</summary>
    public const string ObservationsSplit = "observations.split";
    /// <summary>A dataset's records do not add up to its published counts; the records were not published (ADR-0083).</summary>
    public const string ItemsMismatch = "items.mismatch";
    /// <summary>A dataset's records were published (ADR-0083): how many, for which indicators, the file's size.</summary>
    public const string ItemsPublished = "items.published";

    /// <summary>An indicator's related list (ADR-0084) names a dataset or indicator without published records: dropped.</summary>
    public const string ItemsRelatedMissing = "items.related-missing";
    /// <summary>An artifact names a source the registry does not have, so its file's credits cannot list it (ADR-0025 amendment).</summary>
    public const string CreditsSourceUnknown = "credits.source_unknown";
    public const string BuildFailed = "build.failed";
    /// <summary>A step's inputs were the same as for its published files, which were kept as they are (ADR-0034).</summary>
    public const string BuildUnchanged = "build.unchanged";
    /// <summary>A step reused a result computed by an earlier build from the same inputs (the flood analysis, ADR-0038).</summary>
    public const string CacheReused = "cache.reused";
    /// <summary>Values computed from fewer candidates (people) than the privacy threshold were not published (ADR-0020).</summary>
    public const string PrivacyWithheld = "privacy.withheld";
}
