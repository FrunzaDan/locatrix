using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Sources.Tabular;

// The shape of a `points` spec file (ADR-0061), read strictly by PointsKind; dataset-spec.schema.json ($defs/points)
// describes the same shape and SpecSchemaTests keeps the two in step. No expressions, joins or computed columns: a
// layer that needs them stays a bespoke IOverlayBuilder.

/// <summary>
/// One point overlay read from a CSV with latitude and longitude columns or a GeoJSON file of points. Each row (feature)
/// becomes one point with the id of <paramref name="IdColumn"/>, the name of <paramref name="NameColumn"/> and the
/// declared <paramref name="Properties"/>; every point is placed in its lowest-level area (<c>municipality</c>, <c>uat</c>).
/// </summary>
/// <param name="Id">The overlay id: the file name, starting with the country code of its folder.</param>
/// <param name="Source">The id of the <c>*.source.json</c> that cites the file (its licence and attribution).</param>
/// <param name="CoordinateDecimals">Decimals of the coordinates in the published GeoJSON (the source's precision at most).</param>
/// <param name="Period">What the points describe in time ("2022"); required without <paramref name="DateProperty"/>, refused with it.</param>
/// <param name="DateProperty">
/// The id of a declared <c>date</c> property: the map shows one year at a time by it (ADR-0045) and the period is its
/// first–last year.
/// </param>
/// <param name="Tiles">Publish vector tiles too, for a layer too large for one GeoJSON file (ADR-0016).</param>
public sealed record PointsSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    string Source,
    TabularInputSpecFile Input,
    PointsFormatSpecFile Format,
    string IdColumn,
    string NameColumn,
    IReadOnlyList<PointsPropertySpecFile> Properties,
    IReadOnlyList<LocalisedText> Notes,
    int CoordinateDecimals,
    string? Period = null,
    string? DateProperty = null,
    PointsStyleSpecFile? Style = null,
    PointsTilesSpecFile? Tiles = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>
/// <paramref name="Type"/> "csv" (a header row, then one point per row; <paramref name="Latitude"/> and
/// <paramref name="Longitude"/> name the WGS 84 decimal-degree columns; <paramref name="Delimiter"/> one character, ","
/// when absent) or "geojson" (a FeatureCollection of Point features; columns are the features' property names).
/// </summary>
/// <param name="DecimalSeparator">
/// csv only: "." (when absent) or ",": the decimal mark of the coordinates and the number properties ("44,4268").
/// </param>
/// <param name="ThousandsSeparator">
/// csv only: ",", "." or " " between groups of three digits ("1.234,5", "20,599"); absent: none. It differs from the
/// decimal mark. With either option a number is digits with an optional sign, groups and decimals (no exponent), read by
/// <see cref="PointsReader.Number"/>.
/// </param>
public sealed record PointsFormatSpecFile(
    string Type, string? Latitude = null, string? Longitude = null, string? Delimiter = null, string? DecimalSeparator = null, string? ThousandsSeparator = null);

/// <summary>
/// One published property: the value of <paramref name="Column"/> as <paramref name="Type"/> (text, number, date or url,
/// <see cref="OverlayPropertyKind"/>). <paramref name="Unit"/> and <paramref name="Decimals"/> are for numbers only.
/// </summary>
/// <param name="Values">
/// Text only: the source's codes and the words published for them ("1" → "yes"). A value not listed is published as
/// written and reported.
/// </param>
public sealed record PointsPropertySpecFile(
    string Column, string Id, LocalisedText Name, string Type, LocalisedText? Unit = null, int? Decimals = null, IReadOnlyDictionary<string, string>? Values = null);

/// <summary>The overlay's <see cref="OverlayStyle"/>, with translatable category labels; every member names declared properties.</summary>
public sealed record PointsStyleSpecFile(
    string? ColorBy = null,
    IReadOnlyList<PointsCategorySpecFile>? Categories = null,
    string? SizeBy = null,
    IReadOnlyList<double>? SizeDomain = null,
    IReadOnlyList<string>? Measures = null,
    bool? Ordered = null,
    string? Hue = null,
    string? Icon = null);

public sealed record PointsCategorySpecFile(string Value, LocalisedText Label, int? Severity = null, string? Icon = null);

public sealed record PointsTilesSpecFile(int MinZoom, int MaxZoom);

/// <summary>One declared property, the column it is read from and the words for the column's codes, if it holds codes.</summary>
public sealed record PointsColumn(string Column, OverlayProperty Property, IReadOnlyDictionary<string, string>? Values = null);

/// <summary>A checked <c>points</c> file, as <see cref="PointsOverlayBuilder"/> takes it (texts in English).</summary>
/// <param name="CountryCode">The country of the file's folder: the overlay is built against that pack.</param>
/// <param name="Columns">The declared properties in display order, without <c>municipality</c> and <c>uat</c> (added by placing).</param>
public sealed record PointsSpec(
    string Id,
    string CountryCode,
    string Title,
    string Description,
    string Category,
    string Source,
    TabularInputSpecFile Input,
    PointsFormatSpecFile Format,
    string IdColumn,
    string NameColumn,
    IReadOnlyList<PointsColumn> Columns,
    OverlayStyle Style,
    IReadOnlyList<string> Notes,
    int CoordinateDecimals,
    string? Period,
    string? DateProperty,
    OverlayTileSpec? Tiles,
    DatasetChecks? Checks = null);
