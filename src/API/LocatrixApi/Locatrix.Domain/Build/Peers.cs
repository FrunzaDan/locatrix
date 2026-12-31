using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>peers/&lt;CC&gt;/&lt;level&gt;.json</c> (ADR-0147): what the page of a place needs to find the places most like it and to set it
/// beside them. The traits say what "alike" means, the measures what is compared; the browser finds the nearest places itself, so a
/// reader can leave a trait out. Which indicators they are is the country's written view <c>similar-places</c> (ADR-0104). A finding
/// about places, never a verdict: no score, no rank, no place called good or bad.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country.</param>
/// <param name="Count">How many of the nearest places are compared.</param>
/// <param name="Places">The level's place ids, ordinal order; every <see cref="PeerSeries.Values"/> follows it.</param>
/// <param name="Traits">What makes two places alike, in the view's order.</param>
/// <param name="Measures">What a place is compared on, in the view's order; never a trait.</param>
/// <param name="Checks">What the page warns about for some places before it compares them (many registered people live elsewhere), in the view's
/// order; neither a trait nor a measure. The view has the limit and the words. Null: the view has none.</param>
/// <param name="Credits">The sources of all of them (ADR-0025).</param>
public sealed record PeersArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    string Level,
    int Count,
    IReadOnlyList<string> Places,
    IReadOnlyList<PeerSeries> Traits,
    IReadOnlyList<PeerSeries> Measures,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<PeerSeries>? Checks = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One indicator's values over the places of a <see cref="PeersArtifact"/>.</summary>
/// <param name="Id">The figure's id in the view, which has its words.</param>
/// <param name="DatasetId">The published dataset.</param>
/// <param name="IndicatorId">One of its indicators.</param>
/// <param name="Period">The period used, or the last one of a mean.</param>
/// <param name="FromPeriod">The first period of a mean over several (<see cref="Period"/> included); null: one period.</param>
/// <param name="Values">A value per place, rounded to the indicator's decimals; null: none.</param>
public sealed record PeerSeries(
    string Id,
    string DatasetId,
    string IndicatorId,
    string Period,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FromPeriod,
    IReadOnlyList<double?> Values);
