using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Locatrix.Domain.Catalog;

/// <summary>
/// A map layer of points or polygons that are not observations of a geographic entity (stations, earthquakes,
/// protected areas). Published as one GeoJSON file per overlay (ADR-0013), and optionally as vector tiles (ADR-0016).
/// </summary>
/// <param name="Geometry">One of <see cref="OverlayGeometry"/> values.</param>
/// <param name="Period">What the features describe in time, in words (e.g. "2025", "1900–2026").</param>
/// <param name="Properties">The feature properties shown to users, in display order. Every feature also has <c>name</c>.</param>
/// <param name="Licence">The licence of the published layer itself, as for <see cref="DatasetInfo.Licence"/> (ADR-0018).</param>
/// <param name="Time">When set, the features are shown one period at a time by this date property (ADR-0045).</param>
/// <param name="FormerIds">
/// The ids the overlay was published under before (ADR-0063: <c>earthquakes</c> before <c>ro-earthquakes</c>): links
/// naming one still open it, the web app rewriting them to <paramref name="Id"/>. Null (omitted) when it has none.
/// </param>
/// <param name="ByteSize">
/// The size in bytes of <paramref name="Path"/> as published (uncompressed; a server may send it gzipped): the file the
/// web app loads whole when the overlay is switched on without tiles, listed in "Points nearby" or downloaded. A tiled
/// overlay is drawn from <see cref="OverlayTiles"/> instead (its own <see cref="OverlayTiles.ByteSize"/>). Measured when
/// the file is written, or by the catalog's publisher for an entry kept from a catalog without it; absent in older catalogs.
/// </param>
/// <param name="FilePeriod">
/// For an overlay by period (<paramref name="Time"/>) whose file at <paramref name="Path"/> holds one period only: that
/// period ("2025"), every feature of it. The web app draws the file while it shows that period and the tiles for any
/// other. Absent when the file is not one whole period, or not known to be (a catalog written before 2026-12-21).
/// </param>
/// <param name="FileFeatureCount">
/// For an overlay with tiles: how many features the file at <paramref name="Path"/> holds, which can be fewer than
/// <paramref name="FeatureCount"/> (one period of the layer, or an overview of it). Absent without tiles: the file is
/// then the whole layer.
/// </param>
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
    Provenance Provenance,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] OverlayTiles? Tiles = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Licence? Licence = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] OverlayTime? Time = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? FormerIds = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? ByteSize = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FilePeriod = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? FileFeatureCount = null);

/// <summary>
/// An overlay shown one period at a time (ADR-0045): <paramref name="Property"/> is one of its <c>date</c> properties;
/// <paramref name="Resolution"/> is one of <see cref="OverlayTimeResolution"/> values. Tiles carry the period as a
/// property of the same id, so the filter works on tiled layers.
/// </summary>
public sealed record OverlayTime(string Property, string Resolution);

public static class OverlayTimeResolution
{
    public const string Year = "year";

    public static readonly IReadOnlyList<string> All = [Year];
}

/// <summary>
/// A PMTiles archive of the overlay's features (ADR-0016), drawn instead of the GeoJSON file. Tiles hold one MVT
/// layer named <paramref name="Layer"/> with <c>id</c>, <c>name</c> and the declared properties that have a value.
/// </summary>
/// <param name="ByteSize">
/// The archive's size in bytes as published: the most a reader can fetch, since the map reads only the tiles in view
/// (HTTP Range requests). Measured as for <see cref="OverlayInfo.ByteSize"/>; absent in older catalogs.
/// </param>
public sealed record OverlayTiles(
    string Path, string Layer, int MinZoom, int MaxZoom,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] long? ByteSize = null);

/// <param name="Kind">One of <see cref="OverlayPropertyKind"/> values.</param>
/// <param name="Bands">
/// For a number: how good or bad a value is against a cited reference (a legal limit), as consecutive bands in
/// ascending order. The source of the reference goes in the overlay's notes.
/// </param>
/// <param name="Group">
/// Properties about one thing (one pollutant of a station) share a group; a feature's card leaves a group out when
/// none of its properties has a value for that feature.
/// </param>
public sealed record OverlayProperty(
    string Id,
    string Name,
    string Kind,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Unit = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Decimals = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ValueBand>? Bands = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Group = null);

/// <summary>
/// Values up to and including <paramref name="UpTo"/> (above the previous band's bound) fall in this band; the last
/// band has no bound. <paramref name="Rating"/> is one of <see cref="BandRating"/> values; <paramref name="Label"/>
/// says what the band means ("Meets the 2030 EU limit").
/// </summary>
public sealed record ValueBand(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? UpTo,
    string Rating,
    string Label);

public static class BandRating
{
    public const string Good = "good";
    /// <summary>Acceptable today, but short of a stricter or later reference.</summary>
    public const string Fair = "fair";
    public const string Poor = "poor";

    public static readonly IReadOnlyList<string> All = [Good, Fair, Poor];
}

/// <summary>
/// How features differ on the map: by a category property (colour) and/or a numeric property (size).
/// <paramref name="Measures"/> lists numeric properties the reader may colour features by instead of the categories.
/// <paramref name="Ordered"/>: the categories are classes from least to most (population density), neither better nor
/// worse: drawn light → dark on one neutral hue, as a solid layer without outlines (a grid, ADR-0022). Null otherwise.
/// <paramref name="Hue"/>: a hue the layer's subject calls for, one of <see cref="OverlayHue"/> ("green" for nature):
/// the web app draws its categories in shades of that hue instead of the categorical colours. Null otherwise.
/// <paramref name="Icon"/>: what the features are pictures of, an icon by its Material Symbols name (<see cref="OverlayIcon"/>).
/// Null: the web app picks one from the layer's subject, or draws plain points.
/// </summary>
public sealed record OverlayStyle(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ColorBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<OverlayCategory>? Categories = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SizeBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double[]? SizeDomain = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Measures = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Ordered = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Hue = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon = null);

/// <summary>Hues an overlay may ask for (<see cref="OverlayStyle.Hue"/>).</summary>
public static class OverlayHue
{
    /// <summary>Nature: protected areas, forests.</summary>
    public const string Green = "green";

    public static readonly IReadOnlyList<string> All = [Green];
}

/// <summary>
/// The icons an overlay or one of its categories may name (<see cref="OverlayStyle.Icon"/>, <see cref="OverlayCategory.Icon"/>):
/// Material Symbols names (<c>local_gas_station</c>). Only the form is checked here: which icons exist is the web app's
/// business (<c>npm run icons:add</c>), and it ignores one it does not have.
/// </summary>
public static partial class OverlayIcon
{
    public const string Pattern = "^[a-z][a-z0-9_]*$";

    public static bool IsName(string icon) => NameRegex().IsMatch(icon);

    [GeneratedRegex(@"\A[a-z][a-z0-9_]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex NameRegex();
}

/// <param name="Severity">
/// For categories a cited source ranks from less to more severe (IGSU's flood depth classes): 1 (least) to 3 (most). The
/// web app then draws them on the "worse" ramp with a warning icon instead of neutral colours (ADR-0015). All or none.
/// </param>
/// <param name="Icon">The icon of this category's features (<see cref="OverlayIcon"/>); null: the layer's own.</param>
/// <param name="Rating">
/// For categories a cited standard ranks from bad to good (the status of a water body, ADR-0140): -2 (worst) to 2 (best),
/// 0 in the middle. The web app then draws them on the rating scale, dark red to dark green. On every category or none,
/// never beside a severity.
/// </param>
public sealed record OverlayCategory(
    string Value,
    string Label,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Severity = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Rating = null);

public static class OverlayGeometry
{
    public const string Point = "point";
    public const string Polygon = "polygon";
    /// <summary>LineString or MultiLineString (rivers, ADR-0045).</summary>
    public const string Line = "line";
}

public static class OverlayPropertyKind
{
    public const string Text = "text";
    public const string Number = "number";
    /// <summary>ISO 8601 date or date-time.</summary>
    public const string Date = "date";
    public const string Url = "url";
}
