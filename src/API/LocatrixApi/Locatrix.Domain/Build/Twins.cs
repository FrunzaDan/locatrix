using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>twins/&lt;CC&gt;/&lt;level&gt;.json</c> (ADR-0066): for every place of a level, the places of the same level that
/// started from the most similar position at the start year, found by the build. The start is the country's basis
/// (population, density, wealth and a few more published indicators), each at its period nearest the start year; each
/// basis value becomes a percentile rank among the level's places that have every basis value, and twins are the
/// nearest places by Euclidean distance over those ranks. A finding about places, never a verdict: no similarity
/// percentage, no rank, not coloured better or worse.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country.</param>
/// <param name="StartYear">The year the basis describes, as the country declares it.</param>
/// <param name="ToleranceYears">How far from the start year a basis indicator's period may be.</param>
/// <param name="Basis">The basis indicators, in the order of every place's <see cref="TwinPlace.Values"/>, with the period used.</param>
/// <param name="PlacesWithout">Places of the level missing at least one basis value: they have no twins and are not listed.</param>
/// <param name="Places">Every place with all basis values, by id.</param>
/// <param name="Credits">The sources of the basis indicators (ADR-0025).</param>
public sealed record TwinsArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    string Level,
    int StartYear,
    int ToleranceYears,
    IReadOnlyList<TwinBasisIndicator> Basis,
    int PlacesWithout,
    IReadOnlyList<TwinPlace> Places,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>A basis indicator and the published period of it the step used (the one nearest the start year).</summary>
public sealed record TwinBasisIndicator(string DatasetId, string IndicatorId, string Period);

/// <summary>A place's start values and its twins.</summary>
/// <param name="Id">The place's canonical id (ADR-0023).</param>
/// <param name="Values">The place's value of each basis indicator at its period, as published, in the basis order.</param>
/// <param name="Twins">The nearest places of the level, nearest first (ties by id); at most the step's count.</param>
public sealed record TwinPlace(string Id, IReadOnlyList<double> Values, IReadOnlyList<TwinMatch> Twins);

/// <summary>One twin of a place.</summary>
/// <param name="Id">The twin's canonical id.</param>
/// <param name="Distance">
/// The Euclidean distance between the two places' percentile ranks (0–100 per basis indicator), one decimal: 0 is the
/// same start on every basis indicator.
/// </param>
public sealed record TwinMatch(string Id, double Distance);
