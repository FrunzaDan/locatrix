using Locatrix.BusinessLogic.Core.Pipeline;

namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// Where a country's official statistics count a kind of facility (hospitals), by municipality. A map made by volunteers
/// lacks some of them, so what is measured on such a map is checked against this before it is published (ADR-0102).
/// </summary>
public interface IFacilityRegister : ICountrySpecific
{
    /// <summary>The facility counted: the prefix of the indicators measured to it (<c>hospital</c>).</summary>
    string Facility { get; }

    /// <summary>The municipalities with at least one, in the latest period published.</summary>
    Task<FacilityPlaces> LoadAsync(BuildContext context, CancellationToken ct);
}

/// <summary>The municipalities a register counts a facility in.</summary>
/// <param name="GeoIds">Their place ids.</param>
/// <param name="Authority">Who counts them, as named in texts ("INS").</param>
/// <param name="Period">The period of the counts.</param>
/// <param name="SourceId">The source to credit.</param>
/// <param name="SourceUrls">Where the counts are published.</param>
public sealed record FacilityPlaces(IReadOnlySet<string> GeoIds, string Authority, string Period, string SourceId, IReadOnlyList<string> SourceUrls);
