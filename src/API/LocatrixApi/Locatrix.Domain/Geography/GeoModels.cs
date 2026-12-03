namespace Locatrix.Domain.Geography;

public static class GeoLevels
{
    public const string Country = "country";
    public const string Nuts1 = "nuts1";
    public const string Nuts2 = "nuts2";
    public const string Nuts3 = "nuts3";
    public const string Lau = "lau";
    public const string Locality = "locality";
}

/// <summary>
/// A geographic entity with a canonical id (see ADR-0003): ISO code for countries, NUTS code for NUTS levels,
/// "&lt;CC&gt;_&lt;national code&gt;" for LAU.
/// </summary>
/// <param name="FormerIds">
/// Ids this place was published under before (ADR-0023), so links that name them still open it; null when none.
/// A former id is never the id of another entity.
/// </param>
public sealed record GeoEntity(
    string Id,
    string CountryCode,
    string Level,
    string Name,
    string? ParentId,
    GeoCodes Codes,
    string? Kind = null,
    bool? Urban = null,
    IReadOnlyList<string>? FormerIds = null);

public sealed record GeoCodes(
    string? Siruta = null,
    string? Nuts = null,
    string? Lau = null,
    string? CountyCode = null,
    string? OchaPcode = null);

/// <summary>Published geography reference artifact (geo/&lt;CC&gt;/entities.json).</summary>
public sealed record GeographyArtifact(
    string CountryCode,
    string Edition,
    string Source,
    IReadOnlyList<GeoEntity> Entities);
