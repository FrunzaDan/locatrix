using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>clusters/&lt;CC&gt;/&lt;level&gt;.json</c> (ADR-0086): which places of a level touch which (queen contiguity: two
/// places are neighbours when their boundaries share at least one point), and, for every indicator the build tests,
/// how much alike neighbouring places are (global Moran's I with row-standardised weights). The web app computes the
/// local clusters of one indicator from the same neighbours. A finding about places, never a cause or a verdict.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country.</param>
/// <param name="Contiguity">How neighbours are found: <c>queen</c> (a shared boundary point is enough).</param>
/// <param name="Ids">Every place of the level, sorted by id; <see cref="Neighbours"/> refers to places by their index here.</param>
/// <param name="Neighbours">Per place (same order as <see cref="Ids"/>), the indexes of its neighbours, ascending; empty for a place that touches none.</param>
/// <param name="Islands">Places that touch no other place of the level (left out of every statistic, counted here).</param>
/// <param name="Indicators">Global Moran's I of every tested indicator at its latest period, most alike first (by z-score).</param>
/// <param name="Credits">The sources of the boundaries and of every indicator listed (ADR-0025).</param>
public sealed record ClustersArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    string Level,
    string Contiguity,
    IReadOnlyList<string> Ids,
    IReadOnlyList<IReadOnlyList<int>> Neighbours,
    int Islands,
    IReadOnlyList<ClusterIndicator> Indicators,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>Global Moran's I of one indicator at one period over the places of the level.</summary>
/// <param name="N">Places with a value and at least one neighbour with a value (the places the statistic counts).</param>
/// <param name="MoransI">Moran's I with row-standardised weights over the <paramref name="N"/> places, four decimals.</param>
/// <param name="ZScore">(I − E[I]) / √Var[I] under the normality assumption (ADR-0086), two decimals.</param>
/// <param name="PValue">Two-sided p-value of <paramref name="ZScore"/> under the standard normal, four decimals.</param>
public sealed record ClusterIndicator(
    string DatasetId,
    string IndicatorId,
    string Period,
    int N,
    double MoransI,
    double ZScore,
    double PValue);
