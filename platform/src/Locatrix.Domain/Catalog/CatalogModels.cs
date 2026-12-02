using System.Text.Json.Serialization;

namespace Locatrix.Domain.Catalog;

/// <summary>Root of the published catalog artifact (catalog.json). Schema documented in docs/architecture.</summary>
public sealed record PublishedCatalog(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<CountryInfo> Countries,
    IReadOnlyList<SourceInfo> Sources,
    IReadOnlyList<DatasetInfo> Datasets,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<OverlayInfo>? Overlays = null)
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

/// <param name="DerivedLevels">Levels whose values Locatrix computes as sums of smaller areas.</param>
/// <param name="Formula">For indicators Locatrix computes from other datasets: how, in plain words. Null otherwise.</param>
public sealed record IndicatorDefinition(
    string Id,
    string Name,
    string Description,
    string Unit,
    string Aggregation,
    int Decimals,
    IReadOnlyList<string> DerivedLevels,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Formula = null);

public sealed record Provenance(
    IReadOnlyList<string> SourceUrls,
    DateTimeOffset RetrievedAt,
    string? SourceUpdatedAt,
    string GeographyEdition,
    IReadOnlyList<string> Notes);

/// <summary>
/// A map layer of points or polygons that are not observations of a geographic entity (stations, earthquakes,
/// protected areas). Published as one GeoJSON file per overlay (ADR-0013).
/// </summary>
/// <param name="Geometry">One of <see cref="OverlayGeometry"/> values.</param>
/// <param name="Period">What the features describe in time, in words (e.g. "2025", "1900–2026").</param>
/// <param name="Properties">The feature properties shown to users, in display order. Every feature also has <c>name</c>.</param>
public sealed record OverlayInfo(
    string Id,
    string Title,
    string Description,
    string Category,
    string CountryCode,
    string Geometry,
    IReadOnlyList<string> SourceIds,
    string Period,
    int FeatureCount,
    string Status,
    string Version,
    string Path,
    IReadOnlyList<OverlayProperty> Properties,
    OverlayStyle Style,
    Provenance Provenance);

/// <param name="Kind">One of <see cref="OverlayPropertyKind"/> values.</param>
public sealed record OverlayProperty(
    string Id,
    string Name,
    string Kind,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Unit = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Decimals = null);

/// <summary>
/// How features differ on the map: by a category property (colour) and/or a numeric property (size).
/// <paramref name="Measures"/> lists numeric properties the reader may colour features by instead of the categories.
/// </summary>
public sealed record OverlayStyle(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ColorBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<OverlayCategory>? Categories = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SizeBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double[]? SizeDomain = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Measures = null);

public sealed record OverlayCategory(string Value, string Label);

public static class OverlayGeometry
{
    public const string Point = "point";
    public const string Polygon = "polygon";
}

public static class OverlayPropertyKind
{
    public const string Text = "text";
    public const string Number = "number";
    /// <summary>ISO 8601 date or date-time.</summary>
    public const string Date = "date";
    public const string Url = "url";
}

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
