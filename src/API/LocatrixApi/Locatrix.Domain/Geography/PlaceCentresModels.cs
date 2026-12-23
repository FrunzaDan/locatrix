using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Geography;

/// <summary>
/// <c>geo/&lt;CC&gt;/centres.json</c> (ADR-0105): one point per lowest-level place, the inhabited census-grid cell its
/// residents live closest to on average, so distances between places start where people live and not in the middle of
/// their land.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country whose places have a centre here.</param>
/// <param name="Level">The places' level.</param>
/// <param name="Centres">Place id → [longitude, latitude] in degrees (EPSG:4326), 4 decimals (about 10 m; a cell is 1 km wide).</param>
/// <param name="Credits">The grid's and the polygons' sources and licences (ADR-0025).</param>
public sealed record PlaceCentresArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    string Level,
    IReadOnlyDictionary<string, double[]> Centres,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}
