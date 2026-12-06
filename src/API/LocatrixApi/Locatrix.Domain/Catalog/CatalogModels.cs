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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<LiveLayerInfo>? Live = null)
{
    /// <summary>
    /// 3 since the ADR-0044 amendment of 2026-12-04 (indicator descriptions in <c>catalog-details.json</c>); 2 since
    /// ADR-0044 (the catalog split: texts and details in their own files). The web app refuses other versions. Version 1
    /// was one file with <c>texts</c> and full provenance, version 2 a core with the indicators' descriptions; the
    /// pipeline still reads both once.
    /// </summary>
    public const int CurrentSchemaVersion = 3;
}

/// <summary>
/// A live layer (ADR-0050): a feed the reader's browser fetches itself, never published, ranked or stored by Locatrix,
/// shown in God's Eye with the chip "Live · not checked by Locatrix". Listed by the country pack; the web app fetches
/// only URLs listed here. Allowed only when the feed is CORS-open, needs no key, its terms allow display without
/// storage, and its source is in the registry with its licence.
/// </summary>
/// <param name="Id">Stable id (<c>usgs-earthquakes</c>), used in the URL's <c>live=</c> list.</param>
/// <param name="CountryCode">The country whose map shows it.</param>
/// <param name="Title">English title, translated like every catalog text.</param>
/// <param name="SourceIds">Registry sources credited in the chip (licence and link come from there).</param>
/// <param name="Url">The feed URL; <c>{window}</c> is replaced by one of <paramref name="Windows"/>.</param>
/// <param name="Kind">How it is drawn: <c>points</c> (the only kind today).</param>
/// <param name="RefreshSeconds">The source's own cadence; the app never polls faster.</param>
/// <param name="Windows">The time windows the feed offers, short first (<c>hour</c>, <c>day</c>, <c>week</c>); null when it has one.</param>
/// <param name="Bbox">[west, south, east, north] the app keeps features inside; null = the country's box.</param>
public sealed record LiveLayerInfo(
    string Id,
    string CountryCode,
    string Title,
    IReadOnlyList<string> SourceIds,
    string Url,
    string Kind,
    int RefreshSeconds,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Windows = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double[]? Bbox = null);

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
/// <param name="Featured">The country's headline indicators for a dashboard (ADR-0029); absent in older catalogs.</param>
/// <param name="Representation">Path of the country's <c>representation/&lt;CC&gt;.json</c> (ADR-0048); absent when none is published.</param>
/// <param name="Timetable">Path of the country's <c>timetables/&lt;CC&gt;.json</c> (ADR-0051); absent when none is published.</param>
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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] FeaturedIndicators? Featured = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Places.PlaceFiles? Places = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Representation = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Timetable = null);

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

/// <summary>
/// A country's headline indicators (ADR-0029, status task 4): what a dashboard features, chosen with the country's
/// pipeline configuration rather than in the web app. Labels and titles are catalog texts (translated through
/// <see cref="PublishedCatalog.Texts"/>); every value shown is still computed from the published observations.
/// </summary>
public sealed record FeaturedIndicators(IReadOnlyList<FeaturedKpi> Kpis, IReadOnlyList<FeaturedRanking> Rankings);

/// <param name="Lag">Compare with the value this many periods earlier (10 years, 12 months…).</param>
public sealed record FeaturedKpi(string DatasetId, string IndicatorId, string Label, int Lag);

/// <param name="Mode">One of <see cref="RankingMode"/> values.</param>
/// <param name="Lag">For growth and decline: the number of periods between the compared values.</param>
public sealed record FeaturedRanking(
    string DatasetId,
    string IndicatorId,
    string Title,
    string Mode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Lag = null);

public static class RankingMode
{
    /// <summary>The highest values of the latest period.</summary>
    public const string Value = "value";
    public const string Growth = "growth";
    public const string Decline = "decline";
}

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

/// <param name="Licence">
/// The licence of the published artifact itself, when it is not simply each source's own: a derived database that
/// must be shared under its input's share-alike licence (ODbL for OpenStreetMap data, ADR-0018). Null otherwise.
/// </param>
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
    Provenance Provenance,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ObservationFlag>? Flags = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Licence? Licence = null);

/// <summary>
/// A status flag the source attaches to some of a dataset's values (ADR-0009, 2026-12-02 amendment). Listed once per
/// code used by the published observations, with the source's own words for it, so the web app never hard-codes them.
/// </summary>
/// <param name="Code">The code as published by the source (on observation rows in the <c>flag</c> column).</param>
/// <param name="Label">The source's label ("provisional"); null when the source did not describe the code (reported).</param>
/// <param name="Count">How many published observations carry the code.</param>
/// <param name="SeriesBreak">
/// True when the source's code list says the code marks a break in the time series (Eurostat "b"), so the web app can
/// draw the break without knowing any source's codes; null otherwise (ADR-0009, 2026-12-03 amendment).
/// </param>
/// <param name="CoverageGap">
/// True when the code marks a value that records only that the source has nothing for the place, where its coverage
/// is known to be incomplete: a 0 that means "none recorded" (no pharmacy mapped in OpenStreetMap), not a measured
/// zero. The web app keeps the value but leaves it out of colour classes and ranks (ADR-0027); null otherwise.
/// </param>
public sealed record ObservationFlag(
    string Code,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label,
    int Count,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? SeriesBreak = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? CoverageGap = null);

/// <param name="Description">
/// In memory only (ADR-0044, 2026-12-04 amendment): what the indicator measures, in English. Published in
/// <c>catalog-details.json</c> (<see cref="IndicatorDetails.Description"/>); read back by <c>Publishing/CatalogFiles</c>.
/// </param>
/// <param name="DerivedLevels">Levels whose values Locatrix computes as sums of smaller areas.</param>
/// <param name="Formula">For indicators Locatrix computes from other datasets: how, in plain words. Null otherwise.</param>
/// <param name="Direction">
/// Which side of the national value is better (<see cref="IndicatorDirection"/>), for rates, per-person values and shares
/// only. Null when no side is defensibly better; the web app then colours magnitude only (ADR-0015).
/// </param>
/// <param name="Kind">
/// <see cref="IndicatorKind"/>: observed (null, the default) or modelled (a projection, ADR-0041): never ranked against
/// observations, left out of movers and stand-outs, labelled "Modelled (scenario)" wherever shown.
/// </param>
/// <param name="Scenario">The scenario of a modelled indicator ("RCP4.5"); null for observed indicators.</param>
/// <param name="Sensitivity">
/// <see cref="IndicatorSensitivity"/> (ADR-0048): identity, civic or justice data. A sensitive indicator has no
/// <see cref="Direction"/>, is coloured in a neutral ramp, is never ranked and is left out of movers, KPIs and
/// stand-outs; the web app shows its fixed note. Null for every other indicator.
/// </param>
/// <param name="Categories">
/// Makes the indicator categorical (ADR-0048): its observations hold the integer <see cref="ValueCategory.Code"/> of
/// one of these, its aggregation is none, and it has no derived levels, value views, correlation axis or rank. The
/// web app draws a value in its <see cref="ValueCategory.Color"/> when it has one, the others in a neutral qualitative
/// palette in this order, and prints the labels. Null for numbers.
/// </param>
/// <param name="PartOf">
/// The id of the total indicator of the same dataset that this one is a part of (ADR-0048): the dataset's parts are
/// drawn as one full bar of every part with its share of the total. Null otherwise.
/// </param>
/// <param name="Band">
/// Two indicators of the same dataset that bound this one, such as the spread of a model ensemble (ADR-0041 amendment,
/// wave 15). Not a confidence interval. Null otherwise.
/// </param>
/// <param name="MoneyBasis">
/// <see cref="IndicatorMoneyBasis"/> (ADR-0046): what the lei of a money indicator are (allocated, contracted, paid,
/// executed); the web app prints the basis and its caveat with every value. Null for indicators that are not money.
/// </param>
/// <param name="Concept">
/// <see cref="IndicatorConcept"/> (ADR-0057): what the indicator is (a population, an area), so the web app finds the
/// denominators of its value views from the catalog. At most one per concept per dataset. Null for most indicators.
/// </param>
/// <param name="Reference">
/// A cited target or limit the indicator is measured against (ADR-0057); requires a <see cref="Direction"/>. Null otherwise.
/// </param>
public sealed record IndicatorDefinition(
    string Id,
    string Name,
    [property: JsonIgnore] string Description,
    string Unit,
    string Aggregation,
    int Decimals,
    IReadOnlyList<string> DerivedLevels,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Formula = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Direction = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Kind = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Scenario = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Sensitivity = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ValueCategory>? Categories = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? PartOf = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IndicatorBand? Band = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? MoneyBasis = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Concept = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] CitedReference? Reference = null);

/// <summary>
/// A cited value an indicator is measured against (ADR-0057): a target or a limit from a law, a plan or an
/// international body, in the indicator's unit. Only on an indicator with a direction and aggregation none.
/// </summary>
/// <param name="Value">The target or limit, in the indicator's unit.</param>
/// <param name="Label">What it is, in English ("EU 2030 target"); an EU-wide target says so.</param>
/// <param name="Citation">The act or document, by name and number ("Council Resolution 2021/C 66/01").</param>
/// <param name="Url">Where the citation can be read.</param>
/// <param name="InForceFrom">The first year the target or limit applies; before it, the worse side is never red. Null: in force.</param>
public sealed record CitedReference(
    double Value,
    string Label,
    string Citation,
    string Url,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? InForceFrom = null);

/// <summary>What an indicator is, for the web app to find it without naming a dataset (ADR-0057). Closed list.</summary>
public static class IndicatorConcept
{
    /// <summary>Usually resident population (people who live in the place), persons.</summary>
    public const string PopulationResident = "population.resident";

    /// <summary>Population by legal domicile (includes people living abroad), persons.</summary>
    public const string PopulationDomicile = "population.domicile";

    /// <summary>Total area of the place, km².</summary>
    public const string AreaKm2 = "area.km2";
}

/// <summary>One value of a categorical indicator (ADR-0048): the integer its observations hold and its label ("PSD").</summary>
/// <param name="Code">The integer the indicator's observations hold.</param>
/// <param name="Label">The value as the source writes it.</param>
/// <param name="Color">
/// The value's own colour, light theme, as <c>#rrggbb</c> (ADR-0048 amendment: the main parties' colours, set by the
/// owner). Null: the web app gives it a neutral qualitative slot.
/// </param>
public sealed record ValueCategory(
    int Code,
    string Label,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Color = null);

/// <summary>
/// The indicators of the same dataset that bound an indicator (ADR-0041 amendment): <paramref name="Low"/> and
/// <paramref name="High"/> are indicator ids, <paramref name="Label"/> says what the band is ("10th–90th percentile of
/// the models").
/// </summary>
public sealed record IndicatorBand(string Low, string High, string Label);

/// <summary>What kind of data a sensitive indicator holds (ADR-0048).</summary>
public static class IndicatorSensitivity
{
    /// <summary>Ethnicity, mother tongue, religion.</summary>
    public const string Identity = "identity";

    /// <summary>Election turnout, the mayor's party.</summary>
    public const string Civic = "civic";

    /// <summary>Crime, convictions, offences solved: counts of the police's and courts' activity.</summary>
    public const string Justice = "justice";
}

/// <summary>What the lei of a money indicator are (ADR-0046); never added across bases.</summary>
public static class IndicatorMoneyBasis
{
    /// <summary>A programme's assigned sum, often over several years; not paid.</summary>
    public const string Allocated = "allocated";

    /// <summary>Contract value at signing; spent over the contract's years, not payments.</summary>
    public const string Contracted = "contracted";

    /// <summary>Payments made in the period.</summary>
    public const string Paid = "paid";

    /// <summary>Budget execution: money actually spent or received by the budget in the period.</summary>
    public const string Executed = "executed";
}

/// <summary>
/// Whether an indicator's values were measured or come from a model (ADR-0041). Absent in the published file means
/// <see cref="Observed"/>; a modelled indicator always names its <see cref="IndicatorDefinition.Scenario"/>.
/// </summary>
public static class IndicatorKind
{
    public const string Observed = "observed";
    public const string Modelled = "modelled";
}

public static class IndicatorDirection
{
    public const string HigherIsBetter = "higher-is-better";
    public const string LowerIsBetter = "lower-is-better";
}

/// <summary>Where a dataset's or overlay's values came from and when.</summary>
/// <param name="SourceUrls">
/// In memory only (ADR-0044): the files the build read (up to 20). Published in <c>catalog-details.json</c>
/// (<see cref="CatalogEntryDetails.SourceUrls"/>); read back by <c>Publishing/CatalogFiles</c>.
/// </param>
/// <param name="Notes">
/// In memory only (ADR-0044): the source's and the build's notes on the values. Published in <c>catalog-details.json</c>
/// (<see cref="CatalogEntryDetails.Notes"/>); read back by <c>Publishing/CatalogFiles</c>.
/// </param>
public sealed record Provenance(
    [property: JsonIgnore] IReadOnlyList<string> SourceUrls,
    DateTimeOffset RetrievedAt,
    string? SourceUpdatedAt,
    string GeographyEdition,
    [property: JsonIgnore] IReadOnlyList<string> Notes);

/// <summary>
/// A map layer of points or polygons that are not observations of a geographic entity (stations, earthquakes,
/// protected areas). Published as one GeoJSON file per overlay (ADR-0013), and optionally as vector tiles (ADR-0016).
/// </summary>
/// <param name="Geometry">One of <see cref="OverlayGeometry"/> values.</param>
/// <param name="Period">What the features describe in time, in words (e.g. "2025", "1900–2026").</param>
/// <param name="Properties">The feature properties shown to users, in display order. Every feature also has <c>name</c>.</param>
/// <param name="Licence">The licence of the published layer itself, as for <see cref="DatasetInfo.Licence"/> (ADR-0018).</param>
/// <param name="Time">When set, the features are shown one period at a time by this date property (ADR-0045).</param>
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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] OverlayTime? Time = null);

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
public sealed record OverlayTiles(string Path, string Layer, int MinZoom, int MaxZoom);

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
/// </summary>
public sealed record OverlayStyle(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ColorBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<OverlayCategory>? Categories = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? SizeBy = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double[]? SizeDomain = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Measures = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Ordered = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Hue = null);

/// <summary>Hues an overlay may ask for (<see cref="OverlayStyle.Hue"/>).</summary>
public static class OverlayHue
{
    /// <summary>Nature: protected areas, forests.</summary>
    public const string Green = "green";

    public static readonly IReadOnlyList<string> All = [Green];
}

/// <param name="Severity">
/// For categories a cited source ranks from less to more severe (IGSU's flood depth classes): 1 (least) to 3 (most). The
/// web app then draws them on the "worse" ramp with a warning icon instead of neutral colours (ADR-0015). All or none.
/// </param>
public sealed record OverlayCategory(
    string Value,
    string Label,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Severity = null);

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

    // ADR-0047 (wave 15): new categories; a category with no dataset or overlay is not published.
    public const string PublicMoney = "public-money";
    public const string Climate = "climate";
    public const string Hazards = "hazards";
    public const string Land = "land";
    public const string Heritage = "heritage";
    public const string Society = "society";
    public const string Civic = "civic";
    public const string Safety = "safety";
}
