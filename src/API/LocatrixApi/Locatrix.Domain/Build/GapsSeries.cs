using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>gaps/&lt;CC&gt;/index.json</c> (wave F3, plan question 4): which datasets have their Gaps measures over time
/// published, one file per dataset and level. Only datasets published per year are listed (ADR-0009): the Analytics
/// "Gaps" tab reads a listed file for its line over time instead of every yearly file, and still loads the observations
/// of the period it shows. A dataset or level not listed, or listed for another dataset version, is read as before.
/// New in contract 4 as an additive kind (ADR-0070): absent means none.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="MinPlaces">The fewest places a level has to be listed (as the tab's fifths need).</param>
/// <param name="Files">Every file, by dataset id then level.</param>
public sealed record GapsSeriesIndex(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    int MinPlaces,
    IReadOnlyList<GapsSeriesFile> Files)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One dataset's measures at one level.</summary>
/// <param name="DatasetVersion">The dataset version the measures were computed from; a reader uses the file only when the catalog's version is the same.</param>
/// <param name="Path">The file's path, relative to the data root: <c>gaps/&lt;CC&gt;/&lt;level&gt;/&lt;dataset id&gt;.json</c>.</param>
/// <param name="Hash">The first 8 hex characters of the SHA-256 of the file's bytes: a reader appends it to the path so a changed file is fetched anew.</param>
/// <param name="Indicators">Indicators in the file.</param>
public sealed record GapsSeriesFile(string DatasetId, string DatasetVersion, string Level, string Path, string Hash, int Indicators);

/// <summary>
/// <c>gaps/&lt;CC&gt;/&lt;level&gt;/&lt;dataset id&gt;.json</c>: for every ranked indicator of a dataset (not sensitive, not
/// categorical, ADR-0048) and every period it has at the level, the spread of the places' values, each place counted once,
/// computed as the web app's Gaps tab computes it (<c>shared/analytics/inequality.ts</c>; a shared fixture pins both).
/// Values the catalog flags as coverage gaps are left out (ADR-0027). Measures that need a ratio basis (the coefficient
/// of variation, the ratio of the fifths) are left to the reader, which knows the indicator's basis; Gini is given
/// wherever it is defined. No generation time, so an unchanged file keeps its bytes and hash.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country.</param>
/// <param name="DatasetVersion">The dataset version the measures were computed from.</param>
/// <param name="Indicators">The dataset's ranked indicators with a period at the level, by id.</param>
/// <param name="Credits">The dataset's sources (ADR-0025).</param>
public sealed record GapsSeriesArtifact(
    int SchemaVersion,
    string CountryCode,
    string Level,
    string DatasetId,
    string DatasetVersion,
    IReadOnlyList<GapsSeriesIndicator> Indicators,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One indicator's measures, period by period.</summary>
/// <param name="GapPlaces">Places with a coverage-gap value (ADR-0027) at one period at least, counted once; absent when none.</param>
/// <param name="GapFlags">The coverage-gap flag codes those values carry (the catalog's labels say what they mean), sorted; absent when none.</param>
/// <param name="Periods">Every period the dataset lists for the indicator at the level, earliest first.</param>
public sealed record GapsSeriesIndicator(
    string IndicatorId,
    IReadOnlyList<GapsPeriod> Periods,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? GapPlaces = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? GapFlags = null);

/// <summary>The spread of one period's values over the places of the level (coverage gaps left out).</summary>
/// <param name="N">Places with a value.</param>
/// <param name="Mean">The places' mean; absent with no place.</param>
/// <param name="Sd">The population standard deviation (divides by n); absent with no place.</param>
/// <param name="Gini">Gini of the values; absent under 2 places, with a value below 0 or a sum of 0.</param>
/// <param name="Bottom">The bottom fifth by value (⌊n/5⌋ places, ties by id); absent under 5 places.</param>
/// <param name="Top">The top fifth; absent under 5 places.</param>
/// <param name="Negatives">Values below 0; absent when none.</param>
/// <param name="BreakFlag">The first flag code (ordinal order) of the period's values, coverage gaps included, that the catalog marks as a series break; absent when none.</param>
public sealed record GapsPeriod(
    string Period,
    int N,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Mean = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Sd = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? Gini = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] GapsFifth? Bottom = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] GapsFifth? Top = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? Negatives = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? BreakFlag = null);

/// <summary>A fifth of the places: how many, and their values' mean and median.</summary>
public sealed record GapsFifth(int Count, double Mean, double Median);
