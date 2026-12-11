using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>standouts/&lt;CC&gt;/&lt;level&gt;.json</c> (ADR-0087): for every place of a level, the indicators on which it sits
/// far from what places of its size and wealth usually show. Per indicator, every value and every control becomes a
/// percentile rank among the places with all of them; the indicator's rank is fitted on the controls' ranks by least
/// squares; a place's standardised residual is its distance from that fit in residual standard deviations. Places, never
/// people; never a cause or a verdict; sensitive indicators are never tested.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country.</param>
/// <param name="Controls">The indicators every fit uses (the country's link controls, ADR-0058), with their period.</param>
/// <param name="MinAbsZ">A place lists an indicator only when the absolute standardised residual is at least this.</param>
/// <param name="Indicators">Every indicator tested, in the order <see cref="Standout.Indicator"/> refers to.</param>
/// <param name="Places">Places with at least one stand-out, by id.</param>
/// <param name="Credits">The sources of the controls and of every indicator listed (ADR-0025).</param>
public sealed record StandoutsArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    string Level,
    IReadOnlyList<LinkControl> Controls,
    double MinAbsZ,
    IReadOnlyList<StandoutIndicator> Indicators,
    IReadOnlyList<StandoutPlace> Places,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One indicator fitted on the controls.</summary>
/// <param name="N">Places with the indicator and every control.</param>
/// <param name="RSquared">Share of the variance of the indicator's ranks the controls' ranks account for, three decimals.</param>
/// <param name="ResidualSd">Standard deviation of the residuals in rank points (n − k − 1 degrees of freedom), two decimals.</param>
public sealed record StandoutIndicator(
    string DatasetId,
    string IndicatorId,
    string Period,
    int N,
    double RSquared,
    double ResidualSd);

/// <summary>A place and the indicators it stands out on, largest |z| first (ties by indicator index), at most ten.</summary>
public sealed record StandoutPlace(string Id, IReadOnlyList<Standout> Standouts);

/// <summary>One stand-out.</summary>
/// <param name="Indicator">Index into <see cref="StandoutsArtifact.Indicators"/>.</param>
/// <param name="Rank">The place's percentile rank on the indicator (0 lowest, 100 highest), one decimal.</param>
/// <param name="ExpectedRank">The fitted rank for its controls, one decimal (may fall outside 0–100).</param>
/// <param name="Z">The standardised residual: (rank − expected) / residual SD, two decimals; positive is above.</param>
public sealed record Standout(int Indicator, double Rank, double ExpectedRank, double Z);
