using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Search;

/// <summary>
/// <c>search/&lt;CC&gt;/features.json</c> (ADR-0075): the named features of a country's point overlays, so the app can find
/// a station, a dam or a monument by name without loading its layer. Only what the overlays already publish: each
/// feature's id, name and position as its layer gives them. A layer whose names may be private persons' names is left
/// out (the country pack says which), so is a layer without distinctive names.
/// </summary>
/// <param name="Version">
/// <c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.
/// </param>
/// <param name="CountryCode">The country whose overlays are indexed.</param>
/// <param name="Layers">Each indexed overlay with its named features, by overlay id.</param>
/// <param name="Credits">The overlays' sources and licences (ADR-0025): an entry of the index stays under its layer's licence.</param>
public sealed record SearchIndexArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    IReadOnlyList<SearchIndexLayer> Layers,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One overlay's named features in the search index.</summary>
/// <param name="OverlayId">The overlay's id in the catalog (<c>overlays=</c> of a God's Eye link).</param>
/// <param name="OverlayVersion">The version of the overlay file the features were read from.</param>
/// <param name="Features">Its features with a name, in the order the overlay publishes them.</param>
public sealed record SearchIndexLayer(string OverlayId, string OverlayVersion, IReadOnlyList<SearchIndexFeature> Features);

/// <summary>A named point of an overlay.</summary>
/// <param name="Id">The feature's id as the overlay publishes it (<c>feature=</c> of a God's Eye link).</param>
/// <param name="Name">Its name as the overlay publishes it.</param>
/// <param name="Position">[longitude, latitude] in degrees, 5 decimals (about a metre).</param>
/// <param name="Place">The id of the lowest-level place holding it, when its layer gives one; absent otherwise.</param>
public sealed record SearchIndexFeature(
    string Id,
    string Name,
    double[] Position,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Place = null);
