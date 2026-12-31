using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Content;

// Country content as published data (ADR-0063): what the web app shows about a country that is editorial rather than a
// value (the dashboard's headline indicators, the words of its levels, the example questions of Analytics). Written by
// the content step from Countries/<CC>/Content/*.json, every id checked against the build's catalog; an entry with an
// unknown id is left out and reported. In content/<CC>.json texts are objects of language code → text ({"en": …, "ro": …}),
// English always present; the web app shows its build language's text, English otherwise. The example questions are
// published once per catalog language (content/<CC>.examples.<language>.json, ADR-0065), their texts plain strings.

/// <summary>
/// <c>content/&lt;CC&gt;.json</c>: a country's dashboard and level words, read by the dashboard and every page that names
/// a level. Small: the example questions are in their own file (<see cref="Examples"/>), loaded by Analytics only.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country the file belongs to.</param>
/// <param name="Collation">
/// BCP 47 locale whose order sorts the country's place names ("ro" puts "Ș" after "S"); null: the default order.
/// </param>
/// <param name="LevelPlurals">Level id → its plural ("Counties") for counts and table labels; a level without one uses the catalog's plural.</param>
/// <param name="CoverageLabels">
/// Level id → how the dashboard's coverage line counts the level's places ("municipalities (UAT)"); a level without one
/// uses its plural in lower case.
/// </param>
/// <param name="Kpis">The dashboard's stat tiles, in order.</param>
/// <param name="Rankings">The dashboard's rankings of the coarsest level with boundaries, in order.</param>
/// <param name="Examples">
/// Language code → the country's example questions in that language (<c>content/&lt;CC&gt;.examples.&lt;language&gt;.json</c>,
/// ADR-0065), one per catalog language, English always; null when none are published. A reader without its language's
/// file reads the English one.
/// </param>
/// <param name="Events">
/// The country's key events, oldest first (ADR-0093): every time chart marks the period that holds one. An additive
/// optional member of contract v4 (ADR-0070): null (left out) when the country has no events file.
/// </param>
/// <param name="Views">
/// Which published figures the app's written views use in this country, and their words (ADR-0104), by id. An additive
/// optional member (ADR-0070): null when the country has no view files; a view that is absent is not shown.
/// </param>
public sealed record CountryContentArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Collation,
    IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> LevelPlurals,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? CoverageLabels,
    IReadOnlyList<ContentKpi> Kpis,
    IReadOnlyList<ContentRanking> Rankings,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, string>? Examples = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ContentEvent>? Events = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ContentView>? Views = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>
/// What a written view of the app is filled with in one country (ADR-0104): "What is here", the local budget's hundred
/// lei. The app knows the view by its id and knows how it reads its figures; the country says which published indicators
/// they are and how its sources are named. Never a value: every number comes from the datasets.
/// </summary>
/// <param name="Id">Kebab-case id the app knows the view by ("what-is-here").</param>
/// <param name="Figures">Its figures, in order.</param>
/// <param name="Texts">Words only this country can give (who counts what), by key, in every catalog language; null: none.</param>
public sealed record ContentView(
    string Id,
    IReadOnlyList<ContentFigure> Figures,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? Texts = null);

/// <summary>One figure of a <see cref="ContentView"/>.</summary>
/// <param name="Id">Kebab-case id, once per view.</param>
/// <param name="Refs">
/// The published indicators it is made of, in order (the view says how it uses more than one); empty for a figure made of
/// the points of its <paramref name="Layers"/>.
/// </param>
/// <param name="Label">What it is called here, when the indicator's own name does not do; null: that name.</param>
/// <param name="Icon">A Material Symbols name the app knows.</param>
/// <param name="Group">The question or part of the view it belongs to.</param>
/// <param name="Op">How it is compared (a condition of Find: <c>gt</c>, <c>lt</c>).</param>
/// <param name="Number">The number it is compared with, or another setting the view names.</param>
/// <param name="From">The start of what it covers (an age, a year).</param>
/// <param name="To">The end of what it covers; null with <paramref name="From"/>: and over.</param>
/// <param name="Texts">Its other words, by key (<c>zero</c>, <c>none</c>, <c>note</c>), in every catalog language.</param>
/// <param name="Layers">The map layers (overlay ids) that show where the things it counts are.</param>
/// <param name="Scheduled">Layers made from a timetable, which have no overlay id (<see cref="ContentSchedules"/>).</param>
/// <param name="Live">Ids of the catalog's live layers it names (ADR-0050).</param>
/// <param name="Places">The places its chart opens with (ADR-0145): geography ids, at most six; null: the country.</param>
/// <param name="Others">True: the other places of their level are drawn grey behind them (ADR-0145).</param>
public sealed record ContentFigure(
    string Id,
    IReadOnlyList<ContentIndicator> Refs,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, string>? Label = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Icon = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Group = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Op = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Number = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? From = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? To = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? Texts = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Layers = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Scheduled = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Live = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Places = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Others = null)
{
    /// <summary>Most places one chart over time compares (the web app's <c>MAX_COMPARED</c>).</summary>
    public const int MaxPlaces = 6;
}

/// <summary>The layers the app makes from published timetables, as content names them (ADR-0117).</summary>
public static class ContentSchedules
{
    /// <summary>The scheduled trains.</summary>
    public const string Trains = "trains";

    /// <summary>The scheduled city buses and trams.</summary>
    public const string Transit = "transit";
}

/// <summary>
/// A key event of the country's history that a time chart marks (ADR-0093): joining an alliance, a union, a border-free
/// area. A date, not a value: drawn as a dotted line at the period that holds it, with its icon, and named with its
/// source. Each one cites an official page that states the date.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Date">The day it took effect, <c>yyyy-MM-dd</c>.</param>
/// <param name="Label">What happened, short ("Joined NATO"), in every catalog language.</param>
/// <param name="Icon">A Material Symbols name the web app knows; another name shows its generic event icon.</param>
/// <param name="SourceName">Who states the date ("NATO", "European Union").</param>
/// <param name="SourceUrl">The official page that states the date (https).</param>
public sealed record ContentEvent(
    string Id,
    string Date,
    IReadOnlyDictionary<string, string> Label,
    string Icon,
    string SourceName,
    string SourceUrl);

/// <summary>
/// <c>content/&lt;CC&gt;.examples.&lt;language&gt;.json</c>: the example questions of Analytics in one language (ADR-0065),
/// loaded by the Analytics tabs with examples only. Each is a starting view of published indicators; the texts ask
/// and point, they never state a result or a number.
/// </summary>
/// <param name="Version">As <see cref="CountryContentArtifact.Version"/>.</param>
/// <param name="CountryCode">The country the file belongs to.</param>
/// <param name="Language">The language of every text in the file (a catalog language code: <c>en</c>, <c>ro</c>).</param>
/// <param name="Correlations">The correlation tabs' examples (2D, or 3D with a third indicator), in gallery order.</param>
/// <param name="Groups">The Groups tab's examples, in order.</param>
/// <param name="Gaps">
/// The Gaps tab's examples, in order (wave 21): an additive optional member of contract v4 (ADR-0070), so a reader treats
/// its absence as none; null (left out) when the country has no Gaps examples file.
/// </param>
/// <param name="Clusters">The Neighbours tab's examples (ADR-0145), in order; optional as <paramref name="Gaps"/> is.</param>
/// <param name="Standouts">The Stand-outs tab's examples (ADR-0145), in order; optional as <paramref name="Gaps"/> is.</param>
/// <param name="Relations">The Relations tab's examples (ADR-0145), in order; optional as <paramref name="Gaps"/> is.</param>
/// <param name="Distances">The Distance tab's examples (ADR-0146), in order; optional as <paramref name="Gaps"/> is.</param>
public sealed record ContentExamplesArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    string Language,
    IReadOnlyList<CorrelationExample> Correlations,
    IReadOnlyList<GroupsExample> Groups,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<GapsExample>? Gaps = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ClustersExample>? Clusters = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<StandoutsExample>? Standouts = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<RelationsExample>? Relations = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<DistancesExample>? Distances = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>A published indicator of a published dataset.</summary>
public sealed record ContentIndicator(string DatasetId, string IndicatorId);

/// <summary>An indicator at one of its dataset's periods.</summary>
/// <param name="Combine">The axis is computed from this indicator and a second one (ADR-0092); null: the published values.</param>
public sealed record ContentAxis(
    ContentIndicator Ref,
    string Period,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] AxisCombine? Combine = null);

/// <summary>
/// An axis computed in the browser from two published indicators of one level (ADR-0092), labelled as computed with its
/// formula: <c>minus</c> = A − B (same unit), <c>over</c> = A ÷ B, <c>share</c> = A ÷ B × 100 (a part of a total).
/// </summary>
/// <param name="Op"><c>minus</c>, <c>over</c> or <c>share</c>.</param>
/// <param name="With">The second indicator (B).</param>
/// <param name="Period">B's period; null: the axis's own period.</param>
public sealed record AxisCombine(
    string Op,
    ContentIndicator With,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Period = null);

/// <summary>A dashboard stat tile: the national value of an indicator and its change.</summary>
/// <param name="Label">The tile's title.</param>
/// <param name="Icon">A Material Symbols name the web app knows; another name shows its generic chart icon.</param>
/// <param name="Lag">Compare with the value this many periods earlier.</param>
public sealed record ContentKpi(ContentIndicator Ref, IReadOnlyDictionary<string, string> Label, string Icon, int Lag);

/// <summary>A dashboard ranking.</summary>
/// <param name="Title">The ranking's title.</param>
/// <param name="Mode">One of the <c>RankingMode</c> values: value, growth, decline.</param>
/// <param name="Lag">For growth and decline: the number of periods between the compared values.</param>
public sealed record ContentRanking(
    ContentIndicator Ref,
    IReadOnlyDictionary<string, string> Title,
    string Mode,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Lag = null);

/// <summary>
/// A ready-made correlation: opening it sets both axes (a third in 3D), their periods and the level, as a shared link does.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Theme">What it is about, for the gallery's filter (one of the web app's themes); null: "Other".</param>
/// <param name="Title">Short title of the card.</param>
/// <param name="Question">The question the scatter answers, one sentence.</param>
/// <param name="Z">The third indicator, for the 3D tab; null: a 2D example.</param>
/// <param name="YFrom">Y shows the % change from this earlier period of its dataset to its own (ADR-0030); null: the published values.</param>
/// <param name="XFrom">X shows the % change from this earlier period of its dataset to its own (ADR-0030); null: the published values.</param>
/// <param name="Line">
/// <c>identity</c>: X and Y count the same thing from two sources, so the chart draws y = x instead of the trend line;
/// null: the trend line.
/// </param>
/// <param name="Level">The level whose places are correlated.</param>
/// <param name="LookFor">What to look for in the chart.</param>
/// <param name="Caveats">Caveats of this pair (the panel adds the general ones); null: none.</param>
public sealed record CorrelationExample(
    string Id,
    string Title,
    string Question,
    ContentAxis X,
    ContentAxis Y,
    string Level,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Theme = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ContentAxis? Z = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? YFrom = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Line = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? XFrom = null);

/// <summary>
/// A ready-made view of the Groups tab: one indicator at a period and level, split by a grouping (ask and point, ADR-0048
/// amendment 2026-12-06: the title may be pointed, the texts never state a result).
/// </summary>
/// <param name="Id">Stable kebab-case id.</param>
/// <param name="Indicator">The indicator split into groups, and its period.</param>
/// <param name="By"><c>region</c>, <c>size</c>, <c>urban</c>, or <c>indicator</c> (a categorical indicator, <see cref="ByIndicator"/>).</param>
/// <param name="ByIndicator">The categorical indicator and its period when <see cref="By"/> is <c>indicator</c>; null otherwise.</param>
/// <param name="PerInhabitant">True: the values are divided by the population (computed in the browser, ADR-0030).</param>
/// <param name="Within">True: opens with "Compare within the same size band" on.</param>
public sealed record GroupsExample(
    string Id,
    string Title,
    string Question,
    ContentAxis Indicator,
    string Level,
    string By,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ContentAxis? ByIndicator = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? PerInhabitant = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? Within = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null);

/// <summary>
/// A ready-made view of the Gaps tab (wave 21, ADR-0070): how far apart the places of one level are on one ranked
/// indicator at every period, and optionally whether the places behind caught up. Opening it sets the tab's state as a
/// shared link does (<c>gapind</c>, <c>gaplevel</c>, <c>gapmeasure</c>, <c>gapperiod</c>, <c>gapcatch</c>,
/// <c>gapfrom</c>, <c>gapchange</c>); a member left out keeps the tab's default. Ask and point: the texts never state a
/// result or a number.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Title">Short title of the card; may be pointed, never states a result.</param>
/// <param name="Question">The question the view answers, one sentence.</param>
/// <param name="Indicator">The indicator (ranked: never sensitive or categorical, ADR-0048); every period of it is read.</param>
/// <param name="Level">The level whose places are compared.</param>
/// <param name="LookFor">What to look for in the view.</param>
/// <param name="Theme">What it is about (one of <see cref="CorrelationThemes"/>); null: "Other".</param>
/// <param name="Measure">The measure drawn over time (one of <see cref="GapsMeasures"/>); null: the first the indicator allows.</param>
/// <param name="Period">The Lorenz curve's period, one of the dataset's; null: the latest.</param>
/// <param name="CatchUp">True: opens with "Did the places behind catch up?" open; null: closed.</param>
/// <param name="From">The catching-up start period, one of the dataset's but its latest; only with <see cref="CatchUp"/>; null: the earliest.</param>
/// <param name="Change">
/// The change to the latest period (one of <see cref="GapsChanges"/>); only with <see cref="CatchUp"/>; null: as the
/// indicator's change views do.
/// </param>
/// <param name="Caveats">Caveats of this example (the tab adds the general ones); null: none.</param>
public sealed record GapsExample(
    string Id,
    string Title,
    string Question,
    ContentIndicator Indicator,
    string Level,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Theme = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Measure = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Period = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] bool? CatchUp = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? From = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Change = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null);

/// <summary>
/// A ready-made view of the Neighbours tab (ADR-0145): one indicator at a level, are neighbouring places alike? Opening it sets
/// <c>clind</c>, <c>cllevel</c> and <c>clperiod</c>. Ask and point: the texts never state a result or a number.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Title">Short title of the card; may be pointed, never states a result.</param>
/// <param name="Question">The question the view answers, one sentence.</param>
/// <param name="Indicator">The indicator (never categorical).</param>
/// <param name="Level">The level whose places are compared with their neighbours.</param>
/// <param name="LookFor">What to look for on the map.</param>
/// <param name="Theme">What it is about (one of <see cref="CorrelationThemes"/>); null: "Other".</param>
/// <param name="Period">One of the dataset's periods; null: the latest.</param>
/// <param name="Caveats">Caveats of this example (the tab adds the general ones); null: none.</param>
public sealed record ClustersExample(
    string Id,
    string Title,
    string Question,
    ContentIndicator Indicator,
    string Level,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Theme = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Period = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null);

/// <summary>
/// A ready-made view of the Stand-outs tab (ADR-0145): which places sit far from what their size and wealth suggest on one ranked
/// indicator. Opening it sets <c>soind</c>, <c>solevel</c> and <c>sodir</c>. No period (the tab's size and wealth are always the
/// latest) and no place (none is singled out). Ask and point: the texts never state a result, a number or a place.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Title">Short title of the card; may be pointed, never states a result.</param>
/// <param name="Question">The question the view answers, one sentence.</param>
/// <param name="Indicator">The indicator (ranked: never sensitive or categorical, ADR-0048).</param>
/// <param name="Level">The level whose places are fitted.</param>
/// <param name="LookFor">What to look for in the lists and on the map.</param>
/// <param name="Theme">What it is about (one of <see cref="CorrelationThemes"/>); null: "Other".</param>
/// <param name="Direction">Which side it opens on (one of <see cref="StandoutDirections"/>); null: both.</param>
/// <param name="Caveats">Caveats of this example (the tab adds the general ones); null: none.</param>
public sealed record StandoutsExample(
    string Id,
    string Title,
    string Question,
    ContentIndicator Indicator,
    string Level,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Theme = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Direction = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null);

/// <summary>The sides of a <see cref="StandoutsExample"/> (the web app's <c>sodir</c>).</summary>
public static class StandoutDirections
{
    /// <summary>Above what size and wealth suggest.</summary>
    public const string Above = "above";

    /// <summary>Below it.</summary>
    public const string Below = "below";
}

/// <summary>
/// A ready-made view of the Relations tab (ADR-0145): one indicator against every other (<see cref="RelationsModes.With"/>), or a main
/// one against several at once (<see cref="RelationsModes.Explain"/>). Opening it sets <c>rmode</c>, <c>rlevel</c>, and <c>rind</c> with
/// <c>rcat</c>, or <c>ry</c> with <c>rx</c>. Always the latest periods. Ask and point: the texts never state a result or a number.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Title">Short title of the card; may be pointed, never states a result.</param>
/// <param name="Question">The question the view answers, one sentence.</param>
/// <param name="Mode">One of <see cref="RelationsModes"/>.</param>
/// <param name="Level">The level whose places are compared.</param>
/// <param name="Indicator">The indicator picked, or the main one.</param>
/// <param name="LookFor">What to look for in the table.</param>
/// <param name="Others">The indicators set against the main one, in order, one to six; exactly with <see cref="RelationsModes.Explain"/>.</param>
/// <param name="Categories">The catalog categories the list keeps; only with <see cref="RelationsModes.With"/>; null: all.</param>
/// <param name="Theme">What it is about (one of <see cref="CorrelationThemes"/>); null: "Other".</param>
/// <param name="Caveats">Caveats of this example (the tab adds the general ones); null: none.</param>
public sealed record RelationsExample(
    string Id,
    string Title,
    string Question,
    string Mode,
    string Level,
    ContentIndicator Indicator,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<ContentIndicator>? Others = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Categories = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Theme = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null)
{
    /// <summary>Most indicators set against the main one.</summary>
    public const int MaxOthers = 6;
}

/// <summary>
/// A ready-made view of the Distance tab (ADR-0146): one indicator by distance from the nearest large city, at two periods or as the
/// change between them. Opening it sets <c>diind</c>, <c>difrom</c>, <c>diperiod</c> and <c>dishow</c>. Ask and point: the texts never state
/// a result or a number.
/// </summary>
/// <param name="Id">Stable kebab-case id (keys and test names, never shown).</param>
/// <param name="Title">Short title of the card; may be pointed, never states a result.</param>
/// <param name="Question">The question the view answers, one sentence.</param>
/// <param name="Indicator">The indicator (ranked: never sensitive or categorical, ADR-0048), at the level the distances have.</param>
/// <param name="LookFor">What to look for along the distance.</param>
/// <param name="Theme">What it is about (one of <see cref="CorrelationThemes"/>); null: "Other".</param>
/// <param name="Period">The later period; null: the latest.</param>
/// <param name="From">The earlier period drawn beside it, before <see cref="Period"/>; null: one period only.</param>
/// <param name="Show">One of <see cref="DistanceShows"/>; <c>change</c> needs <see cref="From"/>; null: the values.</param>
/// <param name="Caveats">Caveats of this example (the tab adds the general ones); null: none.</param>
public sealed record DistancesExample(
    string Id,
    string Title,
    string Question,
    ContentIndicator Indicator,
    string LookFor,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Theme = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Period = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? From = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Show = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Caveats = null);

/// <summary>What a <see cref="DistancesExample"/> draws (the web app's <c>dishow</c>).</summary>
public static class DistanceShows
{
    /// <summary>The values at each period.</summary>
    public const string Values = "values";

    /// <summary>Each place's % change between the two periods.</summary>
    public const string Change = "change";
}

/// <summary>The modes of a <see cref="RelationsExample"/> (the web app's <c>rmode</c>).</summary>
public static class RelationsModes
{
    /// <summary>One indicator against every other one.</summary>
    public const string With = "with";

    /// <summary>A main indicator against several at once.</summary>
    public const string Explain = "explain";
}

/// <summary>The measures a <see cref="GapsExample"/> may draw over time (the web app's <c>gapmeasure</c>).</summary>
public static class GapsMeasures
{
    /// <summary>The Gini coefficient.</summary>
    public const string Gini = "gini";

    /// <summary>The coefficient of variation.</summary>
    public const string Cv = "cv";

    /// <summary>The top fifth's mean ÷ the bottom fifth's.</summary>
    public const string Ratio = "ratio";

    /// <summary>The top fifth's mean − the bottom fifth's.</summary>
    public const string Gap = "gap";

    /// <summary>The standard deviation.</summary>
    public const string Sd = "sd";
}

/// <summary>How a <see cref="GapsExample"/> shows the change to the latest period (the web app's <c>gapchange</c>).</summary>
public static class GapsChanges
{
    /// <summary>The difference.</summary>
    public const string Difference = "diff";

    /// <summary>The % change.</summary>
    public const string Percent = "pct";
}

/// <summary>The groupings of a <see cref="GroupsExample"/>.</summary>
public static class GroupsBy
{
    /// <summary>The place's region (the level above).</summary>
    public const string Region = "region";

    /// <summary>Population size bands.</summary>
    public const string Size = "size";

    /// <summary>Urban or rural.</summary>
    public const string Urban = "urban";

    /// <summary>A categorical indicator (<see cref="GroupsExample.ByIndicator"/>).</summary>
    public const string Indicator = "indicator";
}

/// <summary>The operations of a computed axis (<see cref="AxisCombine.Op"/>, ADR-0092).</summary>
public static class AxisOps
{
    /// <summary>A − B, both in one unit.</summary>
    public const string Minus = "minus";

    /// <summary>A ÷ B.</summary>
    public const string Over = "over";

    /// <summary>A ÷ B × 100: A as a share of the total B.</summary>
    public const string Share = "share";
}

/// <summary>The lines a <see cref="CorrelationExample"/> may draw instead of the trend line.</summary>
public static class CorrelationLines
{
    /// <summary>y = x: two sources counting the same thing.</summary>
    public const string Identity = "identity";
}

/// <summary>The themes of the correlation examples, in the order the web app's filter shows them (<c>CORRELATION_THEMES</c>).</summary>
public static class CorrelationThemes
{
    public const string People = "people";
    public const string Health = "health";
    public const string Education = "education";
    public const string Economy = "economy";
    public const string PublicMoney = "public-money";
    public const string HousingEnvironment = "housing-environment";
    public const string SafetyJustice = "safety-justice";
    public const string Civic = "civic";
    public const string TwoSources = "two-sources";

    /// <summary>Pointed questions about money, need and fairness; the texts ask and point.</summary>
    public const string HardQuestions = "hard-questions";
}
