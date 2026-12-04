using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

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

/// <summary>
/// Published geography reference artifact (geo/&lt;CC&gt;/entities.json). Its credits come after the ids and before the
/// entities, in the shape of the other published files (ADR-0025, 2026-12-04 amendments).
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Edition">The edition of the national register the entities come from (e.g. "SIRUTA 2026-S1").</param>
/// <param name="Source">The address of the register file read.</param>
/// <param name="Attribution">Every required attribution of the register's sources, each once, joined with " · ".</param>
/// <param name="Licence">The file's own licence; null: each source's licence applies.</param>
/// <param name="Sources">Each source of the register once.</param>
/// <param name="Contents">What the file holds: one entry of type <c>geography</c>, the country's code.</param>
/// <param name="Disclaimer">The data disclaimer the web app shows and writes into every download.</param>
/// <param name="Entities">The places, coarse levels first.</param>
public sealed record GeographyArtifact(
    string CountryCode,
    string Edition,
    string Source,
    string Attribution,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LicenceRef? Licence,
    IReadOnlyList<CreditSource> Sources,
    IReadOnlyList<CreditContent> Contents,
    string Disclaimer,
    IReadOnlyList<GeoEntity> Entities);
