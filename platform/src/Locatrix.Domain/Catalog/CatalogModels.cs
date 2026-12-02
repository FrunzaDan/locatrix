namespace Locatrix.Domain.Catalog;

/// <summary>Root of the published catalog artifact (catalog.json). Schema documented in docs/architecture.</summary>
public sealed record PublishedCatalog(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<CountryInfo> Countries,
    IReadOnlyList<SourceInfo> Sources,
    IReadOnlyList<DatasetInfo> Datasets)
{
    public const int CurrentSchemaVersion = 1;
}

public sealed record CountryInfo(
    string Code,
    string Name,
    string GeographyEdition,
    IReadOnlyList<GeoLevelInfo> Levels,
    string EntitiesPath,
    IReadOnlyDictionary<string, string> Boundaries,
    /// <summary>Level id → id of the source (in <see cref="PublishedCatalog.Sources"/>) the boundaries come from.</summary>
    IReadOnlyDictionary<string, string> BoundarySources,
    double[]? Bbox);

public sealed record GeoLevelInfo(string Id, string Name, bool HasBoundaries);

public sealed record SourceInfo(
    string Id,
    string Name,
    string Publisher,
    string Url,
    Licence Licence,
    string Attribution);

/// <param name="CommercialUse">One of <see cref="CommercialUse"/> values.</param>
public sealed record Licence(string Id, string Name, string Url, string CommercialUse);

public static class CommercialUse
{
    public const string Allowed = "allowed";
    public const string NotAllowed = "not-allowed";
    public const string Unconfirmed = "unconfirmed";
}

public sealed record DatasetInfo(
    string Id,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<string> SourceIds,
    string CountryCode,
    IReadOnlyList<string> GeoLevels,
    string TemporalResolution,
    string UpdateFrequency,
    IReadOnlyList<string> Periods,
    IReadOnlyList<IndicatorDefinition> Indicators,
    int EntityCount,
    int ObservationCount,
    string Status,
    string Version,
    string ObservationsPath,
    Provenance Provenance);

public sealed record IndicatorDefinition(
    string Id,
    string Name,
    string Description,
    string Unit,
    string Aggregation,
    int Decimals,
    IReadOnlyList<string> DerivedLevels);

public sealed record Provenance(
    IReadOnlyList<string> SourceUrls,
    DateTimeOffset RetrievedAt,
    string? SourceUpdatedAt,
    string GeographyEdition,
    IReadOnlyList<string> Notes);

public static class DatasetStatus
{
    public const string Published = "published";
    /// <summary>Published, but some source rows could not be used (see build report).</summary>
    public const string Partial = "partial";
    /// <summary>The latest build failed; the previously published version is still served.</summary>
    public const string Stale = "stale";
    public const string Failed = "failed";
}

public static class Aggregation
{
    /// <summary>Additive measure: values may be summed up the hierarchy.</summary>
    public const string Sum = "sum";
    /// <summary>Non-additive (rates, ratios, per-capita): never summed.</summary>
    public const string None = "none";
}

public static class TemporalResolution
{
    public const string Annual = "annual";
    public const string Quarterly = "quarterly";
    public const string Monthly = "monthly";
    public const string Snapshot = "snapshot";
}

public static class Categories
{
    public const string Demographics = "demographics";
    public const string Economy = "economy";
    public const string Labour = "labour";
    public const string Education = "education";
    public const string Health = "health";
    public const string Infrastructure = "infrastructure";
    public const string Housing = "housing";
    public const string Environment = "environment";
    public const string Transport = "transport";
    public const string Administration = "administration";
    public const string Tourism = "tourism";
}
