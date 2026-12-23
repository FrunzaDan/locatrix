using System.Text.Json.Serialization;

namespace Locatrix.Domain.Catalog;

/// <summary>
/// Root of the published catalog (ADR-0009), and since schema version 2 the core file <c>catalog.json</c> (ADR-0044):
/// what lists, maps, search and the dashboard need, loaded by every page. Two kinds of members are in memory only (the
/// pipeline's whole catalog) and published in their own files by <c>Publishing/CatalogFiles</c>: <see cref="Texts"/>
/// (<c>catalog-texts/&lt;language&gt;.json</c>, <see cref="CatalogTexts"/>) and each entry's provenance notes and source
/// URLs (<c>catalog-details.json</c>, <see cref="CatalogDetails"/>). Every file of one build carries its
/// <see cref="GeneratedAt"/>.
/// </summary>
/// <param name="Categories">Display names of the dataset and overlay categories (ADR-0029); absent in older catalogs.</param>
/// <param name="Texts">
/// In memory only (ADR-0044): the catalog's texts in other languages (ADR-0029): language code → English text as written
/// in this catalog → that text in the language. Every text field (names, descriptions, units, notes, flag and category
/// labels…) is looked up by its English value; a text without an entry is shown in English and reported in the build
/// report. Null when no language has translations. Published per language in <c>catalog-texts/</c>, split into the
/// texts of <c>catalog.json</c> and those of <c>catalog-details.json</c>.
/// </param>
/// <param name="UnitForms">
/// How a count is written with its unit in English (ADR-0029, an optional member per ADR-0070): unit as an indicator or
/// overlay property writes it ("units") → CLDR plural category → the unit's form for that category
/// (<c>{"one":"unit"}</c>: "1 unit"). A category without a form, and a unit without an entry, are written with the unit's
/// own text. Only units that count things (<c>Localisation/unit-forms.json</c>); absent when none, and in older catalogs.
/// </param>
/// <param name="LanguageUnitForms">
/// In memory only, like <see cref="Texts"/>: the same forms in the other languages, language code → English unit →
/// that language's plural category → form (Romanian <c>{"one":"unitate","few":"unități","other":"de unități"}</c>).
/// Published in each language's core texts file (<see cref="CatalogTexts.UnitForms"/>).
/// </param>
public sealed record PublishedCatalog(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<CountryInfo> Countries,
    IReadOnlyList<SourceInfo> Sources,
    IReadOnlyList<DatasetInfo> Datasets,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<OverlayInfo>? Overlays = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<CategoryInfo>? Categories = null,
    [property: JsonIgnore] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? Texts = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<SceneInfo>? Scenes = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<LiveLayerInfo>? Live = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? UnitForms = null,
    [property: JsonIgnore] IReadOnlyDictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>>? LanguageUnitForms = null)
{
    /// <summary>
    /// <see cref="ContractVersion.Current"/> (4, ADR-0063: one version for every artifact kind). 3 since the ADR-0044
    /// amendment of 2026-12-04 (indicator descriptions in <c>catalog-details.json</c>); 2 since ADR-0044 (the catalog
    /// split: texts and details in their own files). The web app reads 4 and, for one release, 3, and refuses others.
    /// Version 1 was one file with <c>texts</c> and full provenance, version 2 a core with the indicators' descriptions;
    /// the pipeline still reads both once.
    /// </summary>
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>
/// A live layer (ADR-0050): a feed the reader's browser fetches itself, never published, ranked or stored by Locatrix,
/// shown in God's Eye with the chip "Live · not checked by Locatrix". Listed by the country pack; the web app fetches
/// only URLs listed here. Allowed only when the feed is CORS-open, needs no key, its terms allow display without
/// storage, and its source is in the registry with its licence.
/// </summary>
/// <param name="Id">Stable id (<c>ro-usgs-earthquakes</c>, with its country's prefix as ADR-0063), used in the URL's <c>live=</c> list.</param>
/// <param name="CountryCode">The country whose map shows it.</param>
/// <param name="Title">English title, translated like every catalog text.</param>
/// <param name="SourceIds">Registry sources credited in the chip (licence and link come from there).</param>
/// <param name="Url">
/// The feed URL; <c>{window}</c> is replaced by one of <paramref name="Windows"/>, <c>{start}</c> by that window's start
/// (UTC, to the minute, <c>2026-12-08T07:31:00</c>) at each request.
/// </param>
/// <param name="Kind">How it is drawn: <c>points</c> (the only kind today).</param>
/// <param name="Feed">
/// How its answer is read (ADR-0063): the web app's feed adapter of this kind parses it (<c>usgs-geojson</c>, the USGS
/// summary GeoJSON; <c>emsc-fdsn-geojson</c>, EMSC's FDSN event service as GeoJSON). A feed kind the app does not know is named in the panel and never fetched or drawn.
/// </param>
/// <param name="RefreshSeconds">The source's own cadence; the app never polls faster.</param>
/// <param name="Windows">The time windows the feed offers, short first (<c>hour</c>, <c>day</c>, <c>week</c>); null when it has one.</param>
/// <param name="Bbox">[west, south, east, north] the app keeps features inside; null = the country's box.</param>
/// <param name="FormerIds">
/// Ids the layer had before (wave 20 M2: <c>usgs-earthquakes</c>), as a dataset's former ids (ADR-0063): the web app
/// rewrites a link's <c>live=</c> list that names one. Null when it was never renamed.
/// </param>
public sealed record LiveLayerInfo(
    string Id,
    string CountryCode,
    string Title,
    IReadOnlyList<string> SourceIds,
    string Url,
    string Kind,
    string Feed,
    int RefreshSeconds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Windows = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double[]? Bbox = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? FormerIds = null);

/// <summary>
/// A God's Eye scene (ADR-0043): a stored view of published layers with a question that asks and points, never a
/// result. Declared in the country pack's <c>scenes.json</c>; the pipeline publishes only scenes whose every id and
/// period is in the catalog. Texts are catalog texts (translated through <see cref="PublishedCatalog.Texts"/>).
/// </summary>
/// <param name="Caveats">What the reader should keep in mind (periods of each layer, scope of a source).</param>
/// <param name="Scatter">The same question as a scatter in Analytics → Correlation; null when it has none.</param>
public sealed record SceneInfo(
    string Id,
    string CountryCode,
    string Title,
    string Question,
    string LookFor,
    IReadOnlyList<string> Caveats,
    SceneView View,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SceneScatter? Scatter = null);

/// <summary>What a scene shows: the map's level, fill, optional compare indicator, overlays, value view and camera.</summary>
/// <param name="Level">The level the fill is drawn at (a level id of the country).</param>
/// <param name="Values">The value view (<c>published</c>, <c>change</c>, <c>diff</c>, <c>capita</c>, <c>km2</c>); null = as published.</param>
/// <param name="From">The earlier period of a change or difference view; null otherwise.</param>
/// <param name="Place">A place id to select and frame; null to frame <paramref name="Bbox"/> or the country.</param>
/// <param name="Bbox">[west, south, east, north] in degrees to frame; null to frame the place or the country.</param>
/// <param name="Measures">How overlays of <paramref name="Overlays"/> are coloured: at most one measure per overlay; null = their default colours.</param>
public sealed record SceneView(
    string Level,
    SceneIndicator Fill,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SceneIndicator? Compare = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Overlays = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Values = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? From = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Place = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double[]? Bbox = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<SceneMeasure>? Measures = null);

/// <summary>An overlay of a scene coloured by one of its declared measures (<see cref="OverlayStyle.Measures"/>).</summary>
/// <param name="OverlayId">An overlay the scene shows (in <see cref="SceneView.Overlays"/>).</param>
/// <param name="Property">The measure: one of the overlay's declared measure properties.</param>
public sealed record SceneMeasure(string OverlayId, string Property);

/// <param name="Period">The period shown; null = the indicator's default period.</param>
public sealed record SceneIndicator(
    string DatasetId,
    string IndicatorId,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Period = null);

/// <summary>The scene's question as a correlation (x, y, level), each indicator with its period.</summary>
public sealed record SceneScatter(SceneIndicator X, SceneIndicator Y, string Level);

/// <summary>A dataset or overlay category (the <c>category</c> of a dataset or overlay) with its display name ("Demographics").</summary>
/// <param name="Parent">
/// The id of the category this one sits under (ADR-0047); one level only, so a parent has no parent. Null for a
/// top-level category.
/// </param>
/// <param name="Aliases">
/// Category ids no longer used whose links (<c>?category=</c>) open this category (ADR-0047), as former place ids do
/// (ADR-0023). Null when none.
/// </param>
public sealed record CategoryInfo(
    string Id,
    string Name,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Parent = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Aliases = null);

/// <summary>A country of the catalog: its geography edition, levels and the files of its geography.</summary>
/// <param name="Boundaries">Level id → path of the level's boundary GeoJSON.</param>
/// <param name="BoundarySources">Level id → id of the source (in <see cref="PublishedCatalog.Sources"/>) the boundaries come from.</param>
/// <param name="Bbox">The country's bounding box, [west, south, east, north] in degrees; null when unknown.</param>
/// <param name="BoundaryTiles">
/// Level id → vector tiles of that level's boundaries (ADR-0016, 2026-12-02 amendment). Optional: a level without
/// an entry, and catalogs written before the field existed, are drawn from the GeoJSON in <see cref="Boundaries"/>.
/// </param>
/// <param name="Representation">Path of the country's <c>representation/&lt;CC&gt;.json</c> (ADR-0048); absent when none is published.</param>
/// <param name="Timetable">Path of the country's <c>timetables/&lt;CC&gt;.json</c> (ADR-0051); absent when none is published.</param>
/// <param name="Content">Path of the country's <c>content/&lt;CC&gt;.json</c> (ADR-0063: dashboard, level words, examples); absent when none is published.</param>
/// <param name="Transit">
/// Path of the country's <c>transit/&lt;CC&gt;/index.json</c> (ADR-0074: scheduled city transit, one file per feed); absent
/// when none is published (an additive optional member, ADR-0070).
/// </param>
/// <param name="SearchIndex">
/// Path of the country's <c>search/&lt;CC&gt;/features.json</c> (ADR-0075: the named features of its point overlays);
/// absent when none is published (an additive optional member, ADR-0070).
/// </param>
/// <param name="TimetableStops">
/// Path of the country's <c>timetable-stops/&lt;CC&gt;.json</c>: which places, at every level, hold a stop of the published
/// rail timetable or city transit feeds (<see cref="Timetables.TimetableStopsArtifact"/>); absent when none is published
/// (an additive optional member, ADR-0070).
/// </param>
/// <param name="CodesPath">
/// Path of the country's <c>geo/&lt;CC&gt;/codes.json</c>: its places' codes in other registers
/// (<see cref="Geography.GeoCodesArtifact"/>); absent in catalogs of the contract before, whose <c>entities.json</c> has them.
/// </param>
/// <param name="Knowledge">
/// Path of the country's <c>knowledge/&lt;CC&gt;.json</c> (ADR-0100: its indicators' concepts, how they connect, its themes);
/// absent when none is published (an additive optional member, ADR-0070).
/// </param>
/// <param name="Centres">
/// The country's <c>geo/&lt;CC&gt;/centres.json</c> (ADR-0105: the point of each lowest-level place that its residents live
/// closest to, which distances between places are measured from); absent when none is published (an additive optional
/// member, ADR-0070).
/// </param>
/// <param name="TimetableTracks">
/// Path of the country's <c>timetables/&lt;CC&gt;.tracks.json</c> (ADR-0110: the railway track its scheduled trains run on, under
/// the ODbL); absent when none is published (an additive optional member, ADR-0070).
/// </param>
public sealed record CountryInfo(
    string Code,
    string Name,
    string GeographyEdition,
    IReadOnlyList<GeoLevelInfo> Levels,
    string EntitiesPath,
    IReadOnlyDictionary<string, string> Boundaries,
    IReadOnlyDictionary<string, string> BoundarySources,
    double[]? Bbox,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, BoundaryTiles>? BoundaryTiles = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Places.PlaceFiles? Places = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Representation = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Timetable = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Content = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Transit = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SearchIndex = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? TimetableStops = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? CodesPath = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Knowledge = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] PlaceCentresFile? Centres = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? TimetableTracks = null);

/// <summary>The catalog's entry of a country's places' centres (<see cref="Geography.PlaceCentresArtifact"/>, ADR-0105).</summary>
/// <param name="Path">Path of <c>geo/&lt;CC&gt;/centres.json</c>.</param>
/// <param name="Level">The level whose places have a centre: the country's lowest boundary level.</param>
/// <param name="SourceIds">The sources the centres are computed from (in <see cref="PublishedCatalog.Sources"/>), named where a distance is shown.</param>
public sealed record PlaceCentresFile(string Path, string Level, IReadOnlyList<string> SourceIds);

/// <summary>
/// A PMTiles archive of one boundary level (ADR-0016, 2026-12-02 amendment), drawn instead of the level's GeoJSON. Its
/// one MVT layer <paramref name="Layer"/> holds a feature per place with the properties <c>id</c> (the canonical id,
/// for feature-state) and <c>name</c>. The GeoJSON stays published for downloads.
/// </summary>
/// <param name="BoundsPath">
/// A JSON file with each place's bounding box (<c>{"level":…,"bounds":{"&lt;id&gt;":[west, south, east, north]}}</c>), so
/// the map can move to a place without downloading its polygon.
/// </param>
public sealed record BoundaryTiles(string Path, string Layer, int MinZoom, int MaxZoom, string BoundsPath);

/// <param name="Name">The level's name in the singular ("County").</param>
/// <param name="Plural">Its plural for headings and lists ("Counties"); absent in older catalogs (ADR-0029).</param>
/// <param name="Counts">
/// How a number of places of the level is written, per language code, by plural category of that language (CLDR:
/// <c>one</c>, <c>few</c>, <c>other</c>…), with <c>{n}</c> for the formatted number: English
/// <c>{"one":"{n} county","other":"{n} counties"}</c>, Romanian <c>{"one":"{n} județ","few":"{n} județe","other":"{n} de județe"}</c>.
/// Per language rather than through <see cref="PublishedCatalog.Texts"/> because languages have different categories.
/// </param>
public sealed record GeoLevelInfo(
    string Id,
    string Name,
    bool HasBoundaries,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Plural = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? Counts = null);

/// <summary>The modes of a dashboard ranking (<c>ContentRanking.Mode</c>, ADR-0063).</summary>
public static class RankingMode
{
    /// <summary>The highest values of the latest period.</summary>
    public const string Value = "value";
    public const string Growth = "growth";
    public const string Decline = "decline";
}

/// <param name="Icon">
/// The publisher's square icon (its site's favicon or touch icon) as the pipeline fetched it, a path from the data root
/// (<c>logos/&lt;sha&gt;.&lt;ext&gt;</c>, ADR-0085); absent when none was found. Shown only to identify the publisher.
/// </param>
/// <param name="Logo">
/// The publisher's logo as its own site or portal page shows it (a header image, its structured-data or <c>og:logo</c>
/// image, a portal's uploaded organisation image), a path like <see cref="Icon"/>; absent when none was found.
/// </param>
/// <param name="LogoLight">
/// True when much of the <see cref="Logo"/>'s outline is light on transparency (made for a dark header, ADR-0085): the
/// app draws it on a dark plate on light pages. Absent otherwise.
/// </param>
/// <param name="LogoHint">
/// In memory only: where the pipeline looks for the publisher's logo (the source file's <c>logo</c>); null to look on
/// the source's <see cref="Url"/>.
/// </param>
public sealed record SourceInfo(
    string Id,
    string Name,
    string Publisher,
    string Url,
    Licence Licence,
    string Attribution,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Logo = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? LogoLight = null,
    [property: JsonIgnore] SourceLogoHint? LogoHint = null);

/// <summary>
/// Where the pipeline looks for a publisher's logo (ADR-0085): exactly one member is set. <see cref="From"/> is the
/// publisher's own page, searched for icons and logos (a source reached through a portal or a code host would otherwise
/// get the host's); <see cref="Image"/> is the image itself, when a page has none to find; <see cref="None"/> says why
/// the source has no logo (a person: never a photo).
/// </summary>
public sealed record SourceLogoHint(string? From = null, string? Image = null, string? None = null);

/// <param name="CommercialUse">One of <see cref="CommercialUse"/> values.</param>
public sealed record Licence(string Id, string Name, string Url, string CommercialUse);

public static class CommercialUse
{
    public const string Allowed = "allowed";
    public const string NotAllowed = "not-allowed";
    public const string Unconfirmed = "unconfirmed";
}
