using System.Text.Json.Serialization;

namespace Locatrix.BusinessLogic.Specs;

// The shapes of the spec files (ADR-0031), read strictly: an unknown member, a missing required member or a null where
// none is allowed fails the load. Members with a default value are optional. dataset-spec.schema.json describes the same
// shapes for people and editors; SpecSchemaTests keeps the two in step.
// Every indicator record also takes Kind ("observed", the default, or "modelled") and Scenario (required when
// modelled, refused otherwise): IndicatorKind, ADR-0041.

/// <summary>The kinds of spec file, each naming the generic builder that reads it.</summary>
public static class DatasetSpecKinds
{
    /// <summary>An INS TEMPO matrix "by [category,] county and locality": <see cref="Datasets.TempoLocalityBuilder"/>.</summary>
    public const string TempoLocality = "tempo-locality";

    /// <summary>An annual Eurostat table at NUTS level: <see cref="Datasets.EurostatRegionalBuilder"/>.</summary>
    public const string EurostatRegional = "eurostat-regional";

    /// <summary>Ratios of published indicators: <see cref="Derived.RatioDatasetBuilder"/> (ADR-0012).</summary>
    public const string Ratio = "ratio";

    /// <summary>OpenStreetMap elements with declared tags counted per UAT: <see cref="Datasets.OsmCountBuilder"/> (ADR-0036).</summary>
    public const string OsmCount = "osm-count";

    /// <summary>An INS TEMPO matrix "by [category,] county" (regions, country): <see cref="Datasets.TempoCountyBuilder"/>.</summary>
    public const string TempoCounty = "tempo-county";

    /// <summary>The points of a published overlay counted per UAT and year: <see cref="Derived.PointCountBuilder"/> (ADR-0045).</summary>
    public const string PointCount = "point-count";

    // wave 17 G: the gtfs-static kind constant below (and add it to All)
    /// <summary>Static public-transport timetables (GTFS) counted per UAT: <see cref="Datasets.GtfsStaticBuilder"/> (ADR-0054).</summary>
    public const string GtfsStatic = "gtfs-static";

    public static IReadOnlyList<string> All { get; } = [TempoLocality, EurostatRegional, Ratio, OsmCount, TempoCounty, PointCount, GtfsStatic];
}

/// <summary>A dataset from INS TEMPO matrices laid out by [category,] county and locality.</summary>
/// <param name="FirstYear">First year published; absent: 2015.</param>
/// <param name="SumOver">Dimensions without a "Total" option whose options are added up (e.g. "Forme de proprietate").</param>
/// <param name="SeriesBreaks">Breaks INS states in words or its census rebases show: every value of each year gets that break's flag; one code, one label.</param>
/// <param name="YearOption">
/// The word that starts the yearly options of a period dimension that mixes years and months ("Anul": "Anul 2015" is
/// read, "Luna ianuarie 2015" is not; SOM101E's "Perioade"). Only for matrices whose notes say what the year's value is.
/// </param>
public sealed record TempoLocalitySpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    int? FirstYear = null,
    IReadOnlyList<string>? SumOver = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    string? YearOption = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <param name="Option">The label of the matrix's first (category) dimension holding the indicator; absent when the matrix has no category dimension.</param>
public sealed record TempoIndicatorSpecFile(
    string Matrix,
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    string Aggregation,
    int Decimals,
    string? Option = null,
    string? Direction = null,
    string? Kind = null,
    string? Scenario = null,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null);

/// <summary>A cited target or limit (ADR-0057), as <see cref="CitedReference"/> with translatable label and citation.</summary>
public sealed record CitedReferenceSpecFile(double Value, LocalisedText Label, LocalisedText Citation, string Url, int? InForceFrom = null);

public sealed record SeriesBreakSpecFile(int Year, string Code, LocalisedText Label);

/// <summary>An annual Eurostat table at NUTS level, one indicator per code of <see cref="IndicatorDimension"/>.</summary>
/// <param name="Filters">Fixed query filters (dimension → code), sent in file order.</param>
/// <param name="GeoLevels">The geography levels whose codes are asked for (e.g. country, nuts3).</param>
/// <param name="Notes">Published after the generated notes: caveats the table's metadata (ESMS) states.</param>
public sealed record EurostatRegionalSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string EurostatCode,
    int SinceYear,
    IReadOnlyList<string> GeoLevels,
    IReadOnlyDictionary<string, string> Filters,
    string IndicatorDimension,
    IReadOnlyList<EurostatIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText>? Notes = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <param name="Filters">
/// The indicator's codes of further dimensions (dimension → code), for tables with more than one breakdown (sex, age,
/// unit); every indicator of a file names the same dimensions (ADR-0035).
/// </param>
/// <param name="AllowNegative">Values below zero are valid (a change or a balance); otherwise they are reported and left out.</param>
/// <param name="SeriesBreaks">
/// Breaks of this indicator that Eurostat states in its metadata but does not flag: every value of the year without a
/// flag of Eurostat's own gets this flag (one code, one label across the file).
/// </param>
public sealed record EurostatIndicatorSpecFile(
    string Code,
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    string Aggregation,
    int Decimals,
    string? Direction = null,
    IReadOnlyDictionary<string, string>? Filters = null,
    bool AllowNegative = false,
    string? Kind = null,
    string? Scenario = null,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null);

/// <summary>A dataset of ratios between published indicators (ADR-0012).</summary>
/// <param name="Notes">Published after the ratios' formulas and period rules (both periods and the caveats of a ratio that needs them).</param>
public sealed record RatioSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string TemporalResolution,
    LocalisedText UpdateFrequency,
    IReadOnlyList<RatioIndicatorSpecFile> Ratios,
    IReadOnlyList<LocalisedText>? Notes = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>numerator ÷ denominator × scale; never summed up the levels (aggregation none).</summary>
/// <param name="Period">A rule of <see cref="RatioPeriods.ByName"/>.</param>
/// <param name="FromYear">Numerator periods of earlier years get no value (reported once).</param>
/// <param name="ExcludePlaces">Geo ids left out (numerator and denominator do not cover the same people there).</param>
/// <param name="CarriedFlags">Numerator flag codes the ratio carries (ADR-0027).</param>
/// <param name="SnapshotDenominator">The denominator has exactly one period, used for every numerator period.</param>
/// <param name="DenominatorPlacesOnly">
/// Only the places the denominator has (in any period) are divided: a numerator with UATs over a county-only denominator
/// gives county values, and the UATs are not reported as missing. A place the denominator has lacking one period still is.
/// </param>
/// <param name="ToYear">Numerator periods of later years get no value (reported once).</param>
/// <param name="AllowNegative">A result below zero is published (a balance); otherwise it is reported and left out.</param>
public sealed record RatioIndicatorSpecFile(
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    int Decimals,
    LocalisedText Formula,
    RatioInputSpecFile Numerator,
    RatioInputSpecFile Denominator,
    double Scale,
    string Period,
    LocalisedText PeriodRule,
    string? Direction = null,
    int? FromYear = null,
    IReadOnlyList<string>? ExcludePlaces = null,
    IReadOnlyList<string>? CarriedFlags = null,
    bool SnapshotDenominator = false,
    string? Kind = null,
    string? Scenario = null,
    int? ToYear = null,
    bool AllowNegative = false,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    bool DenominatorPlacesOnly = false,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null);

/// <summary>
/// A numerator or denominator: one input (<see cref="Dataset"/> and <see cref="Indicator"/>, optionally <see cref="Plus"/>),
/// or a signed sum of 2–4 inputs (<see cref="Sum"/>, ADR-0012 wave 13 amendment); never both.
/// </summary>
/// <param name="Plus">Further indicators of the same dataset added to <see cref="Indicator"/> (ADR-0012 amendment).</param>
/// <param name="Sum">Terms added or subtracted, each one input of any dataset, all at the same period.</param>
public sealed record RatioInputSpecFile(
    string? Dataset = null, string? Indicator = null, IReadOnlyList<string>? Plus = null, IReadOnlyList<RatioTermSpecFile>? Sum = null);

/// <summary>One term of a signed sum: an input (dataset and indicator, optionally plus) and its sign, 1 (default) or −1.</summary>
public sealed record RatioTermSpecFile(RatioInputSpecFile Input, int Sign = 1);

/// <summary>
/// OpenStreetMap elements counted per UAT (ADR-0036): one indicator per set of tags, each element located by its point
/// as for the pharmacies (ADR-0018), a 0 flagged "none mapped" (ADR-0027), county and national sums.
/// </summary>
/// <param name="Notes">Published after the OpenStreetMap notes; every tag of every indicator is named in its description or here.</param>
/// <param name="MergeNested">
/// An element whose point lies inside a larger area of the same indicator (a hospital's grounds and one of its
/// buildings) is counted once, as that area; absent: every element counts.
/// </param>
public sealed record OsmCountSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<OsmCountIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    bool MergeNested = false,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One count: the elements matching any condition of <see cref="Match"/> and none of <see cref="Except"/>.</summary>
/// <param name="Counted">The English words for one and several counted elements, used in the build report.</param>
/// <param name="Match">Conditions, any of which selects an element; a condition is tag key → accepted values, all keys required.</param>
/// <param name="Except">Conditions that leave a selected element out (same form).</param>
public sealed record OsmCountIndicatorSpecFile(
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    OsmCountedSpecFile Counted,
    IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>> Match,
    IReadOnlyList<IReadOnlyDictionary<string, IReadOnlyList<string>>>? Except = null,
    string? Kind = null,
    string? Scenario = null);

/// <summary>"pharmacy" / "pharmacies": the build report's words for the counted elements (English, not published in the catalog).</summary>
public sealed record OsmCountedSpecFile(string One, string Other);

// tempo-county (wave 14 N): an INS TEMPO matrix laid out by [category,] county, per year.

/// <summary>
/// A dataset from INS TEMPO matrices laid out by [category,] county (with INS's development regions and national total
/// when the matrix has them), per year: <see cref="Datasets.TempoCountyBuilder"/>.
/// </summary>
/// <param name="FirstYear">First year published; absent: every year the matrix gives.</param>
/// <param name="SeriesBreaks">As for <see cref="TempoLocalitySpecFile"/>: every value of each year gets that break's flag.</param>
/// <param name="Places">
/// Labels of the matrix's place dimension that are no county name, each with the place it stands for and a note saying
/// why (e.g. INS gives Bucharest and Ilfov together as "Mun. Bucuresti -incl. SAI": the development region).
/// </param>
public sealed record TempoCountySpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    int? FirstYear = null,
    IReadOnlyList<SeriesBreakSpecFile>? SeriesBreaks = null,
    IReadOnlyList<TempoCountyPlaceSpecFile>? Places = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <param name="Label">The label as the matrix writes it.</param>
/// <param name="GeoId">The place its values are published for (a county or a development region).</param>
/// <param name="Note">Published in the dataset's notes.</param>
public sealed record TempoCountyPlaceSpecFile(string Label, string GeoId, LocalisedText Note);

// point-count (ADR-0045, wave 14 P): the points of a published overlay counted per UAT and year.

/// <summary>
/// The features of a published overlay of the same build counted per UAT (their <c>uat</c> property) and year (ADR-0045):
/// one indicator per set of <see cref="PointCountIndicatorSpecFile.Filters"/>, UAT rows for every UAT and covered year
/// (0 under the <see cref="Zero"/> rule), county, region and national sums.
/// </summary>
/// <param name="Overlay">The overlay id, built by the same pipeline; its <c>uat</c> property locates each point.</param>
/// <param name="DateProperty">A <c>date</c> property of the overlay whose year is the period; absent: one snapshot period, <see cref="SnapshotPeriod"/>.</param>
/// <param name="SnapshotPeriod">The period of a count without <see cref="DateProperty"/> (e.g. "2024"); refused with a date property.</param>
/// <param name="Zero">
/// <c>none-recorded</c>: the source covers the whole country in each covered year, so a UAT without a point gets 0;
/// <c>coverage-gap</c>: the 0 carries a flag (ADR-0027, labelled <see cref="ZeroLabel"/>) and is never ranked.
/// </param>
/// <param name="ZeroLabel">The flag's label of a <c>coverage-gap</c> zero ("none recorded on Wikidata"); refused with <c>none-recorded</c>.</param>
/// <param name="FromYear">The first year counted; absent: the first year of a matching feature.</param>
/// <param name="ToYear">The last year counted; absent: the last year that ended before the overlay's source was read.</param>
public sealed record PointCountSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string Overlay,
    string Zero,
    IReadOnlyList<PointCountIndicatorSpecFile> Indicators,
    IReadOnlyList<LocalisedText> Notes,
    string? DateProperty = null,
    string? SnapshotPeriod = null,
    LocalisedText? ZeroLabel = null,
    int? FromYear = null,
    int? ToYear = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One count: the overlay's features that pass every filter of <see cref="Filters"/> (none: every feature).</summary>
/// <param name="Counted">The English words for one and several counted features, used in the build report.</param>
/// <param name="FromYear">This indicator's first year, when later than the file's (a second instrument that starts later).</param>
/// <param name="ToYear">This indicator's last year, when earlier than the file's.</param>
public sealed record PointCountIndicatorSpecFile(
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    OsmCountedSpecFile Counted,
    IReadOnlyList<PointCountFilterSpecFile>? Filters = null,
    int? FromYear = null,
    int? ToYear = null,
    string? Kind = null,
    string? Scenario = null);

/// <summary>
/// One condition on a feature property: exactly one of <see cref="EqualTo"/> (<c>equals</c>), <see cref="OneOf"/>
/// (<c>in</c>), <see cref="AtLeast"/>, <see cref="AtMost"/>. Text tests compare the property's text; number tests need a
/// <c>number</c> property. A feature without the property fails the condition.
/// </summary>
public sealed record PointCountFilterSpecFile(
    string Property,
    [property: JsonPropertyName("equals")] string? EqualTo = null,
    [property: JsonPropertyName("in")] IReadOnlyList<string>? OneOf = null,
    double? AtLeast = null,
    double? AtMost = null);
