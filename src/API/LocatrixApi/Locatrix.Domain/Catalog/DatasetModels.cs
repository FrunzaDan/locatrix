using System.Text.Json.Serialization;
using Locatrix.Domain.Items;

namespace Locatrix.Domain.Catalog;

/// <param name="Licence">
/// The licence of the published artifact itself, when it is not simply each source's own: a derived database that
/// must be shared under its input's share-alike licence (ODbL for OpenStreetMap data, ADR-0018). Null otherwise.
/// </param>
/// <param name="Items">
/// The records the dataset's counts are made of (ADR-0083: which museums, which schools), published beside its
/// observations; null (omitted) when the source publishes only the numbers.
/// </param>
/// <param name="FormerIds">
/// The ids the dataset was published under before (ADR-0063, as places' former ids in ADR-0023): links naming one
/// still open it, the web app rewriting them to <paramref name="Id"/>. Null (omitted) when it has none.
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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Licence? Licence = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? FormerIds = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DatasetItems? Items = null);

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
/// <param name="SmallGroup">
/// True when the code marks a value of too few people or firms to be ranked (ADR-0103): a real value, shown and coloured,
/// but left out of ranks, stand-outs and verdicts; null otherwise.
/// </param>
public sealed record ObservationFlag(
    string Code,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Label,
    int Count,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? SeriesBreak = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? CoverageGap = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? SmallGroup = null);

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
/// <see cref="IndicatorSensitivity"/> (ADR-0048): identity, civic or justice data. A sensitive indicator is never
/// ranked and is left out of movers, KPIs and stand-outs; the web app shows its fixed note. Identity and civic data have
/// no <see cref="Direction"/> and neutral colours; justice data always has one (ADR-0098). Null for every other indicator.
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
/// <param name="Counts">The two published counts a share or rate is made of (ADR-0103), so the web app can write "3 of 11". Null otherwise.</param>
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
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] CitedReference? Reference = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] SourceTable? Table = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IndicatorListing? Listing = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IndicatorCounts? Counts = null);

/// <summary>
/// The counts behind a share or a rate (ADR-0103): value = <paramref name="Count"/> ÷ <paramref name="Of"/> ×
/// <paramref name="Scale"/>, both of the value's own period, so several periods can be added up before dividing.
/// </summary>
/// <param name="Count">The numerator: the candidates who passed.</param>
/// <param name="Of">The denominator: the candidates present.</param>
/// <param name="Scale">100 for a percentage, 1,000 for a rate per 1,000.</param>
/// <param name="Unit">What <paramref name="Of"/> counts, in English ("live births"), where its indicator's unit says less; null: that unit.</param>
public sealed record IndicatorCounts(
    CountRef Count,
    CountRef Of,
    double Scale,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Unit = null);

/// <summary>A published count, by its dataset and indicator ids.</summary>
/// <param name="Dataset">The dataset id.</param>
/// <param name="Indicator">The indicator id in that dataset.</param>
public sealed record CountRef(string Dataset, string Indicator);

/// <summary>
/// The source's own table a value comes from (ADR-0084): a TEMPO matrix, a Eurostat dataset, a data.gov.ro resource, so
/// the web app can link a value to the exact table it was read from, not only to the publisher's home page.
/// </summary>
/// <param name="Code">The source's code or name for the table ("TUR101C", "demo_r_pjanaggr3").</param>
/// <param name="Url">A page where people can open that table; null when the source has no link to one table.</param>
public sealed record SourceTable(
    string Code,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Url = null);

/// <summary>
/// Marks an indicator that counts things (units, hospitals, firms) whose own source publishes only the totals, not
/// which ones (ADR-0084). The web app then says so beside the count instead of offering a list; when another source
/// lists the same kind of thing, <see cref="Related"/> names that list, shown as that source's, with its own count.
/// An indicator whose dataset lists its records (<see cref="DatasetInfo.Items"/>) needs no listing.
/// </summary>
/// <param name="Related">Another dataset's itemised indicator of the same kind of thing; checked when the catalog is put together.</param>
public sealed record IndicatorListing(
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RelatedItems? Related = null);

/// <summary>An indicator of another dataset whose records list the same kind of thing (ADR-0084).</summary>
/// <param name="Dataset">The dataset id; its catalog entry must list <paramref name="Indicator"/> in its items.</param>
/// <param name="Indicator">The indicator id in that dataset.</param>
public sealed record RelatedItems(string Dataset, string Indicator);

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
