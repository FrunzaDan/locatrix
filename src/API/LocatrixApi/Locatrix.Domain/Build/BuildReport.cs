namespace Locatrix.Domain.Build;

public sealed record BuildReport(DateTimeOffset GeneratedAt, IReadOnlyList<BuildStepResult> Steps);

/// <summary>Outcome of one pipeline step (a dataset build, geography, or boundaries).</summary>
public sealed record BuildStepResult(
    string Id,
    string Kind,
    string Status,
    DateTimeOffset StartedAt,
    long DurationMs,
    int RowsRead,
    int RowsPublished,
    IReadOnlyList<BuildIssue> Issues);

public sealed record BuildIssue(string Severity, string Code, string Message, string? Context = null);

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
    public const string BuildFailed = "build.failed";
    /// <summary>Values computed from fewer candidates (people) than the privacy threshold were not published (ADR-0020).</summary>
    public const string PrivacyWithheld = "privacy.withheld";
}
