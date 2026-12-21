using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Publishes a country's geography: <c>geo/&lt;CC&gt;/entities.json</c>, its places' codes (<c>codes.json</c>), each boundary level's GeoJSON with its credits
/// (ADR-0025 amendment), and the level's vector tiles and bounds file (ADR-0016, 2026-12-02 amendment).
/// </summary>
/// <param name="sources">The source registry, for the credits.</param>
public sealed class GeographyPublisher(IArtifactStore store, IReadOnlyList<SourceInfo> sources)
{
    /// <summary>The path of a country's place codes.</summary>
    public static string CodesPathOf(string countryCode) => $"geo/{countryCode}/codes.json";

    /// <summary>
    /// Writes <c>geo/&lt;CC&gt;/entities.json</c> and the places' codes next to it, their credits after the ids (ADR-0025
    /// amendment). The codes first, so an <c>entities.json</c> without them never stands alone.
    /// </summary>
    /// <param name="issues">Gets a warning for a register source the registry does not have.</param>
    public void PublishEntities(GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var credits = PublishedCredits.ForGeography(geography, sources, issues);
        var artifact = new GeographyArtifact(
            ContractVersion.Current, geography.CountryCode, geography.Edition, geography.SourceUrl,
            credits.Attribution, credits.Licence, credits.Sources, credits.Contents, credits.Disclaimer,
            [.. geography.Entities.Select(GeoPlace.Of)]);
        var codes = new GeoCodesArtifact(
            ContractVersion.Current, geography.CountryCode, geography.Edition, geography.SourceUrl,
            credits.Attribution, credits.Licence, credits.Sources, credits.Contents, credits.Disclaimer,
            [.. geography.Entities.Select(e => new PlaceCodes(e.Id, e.Codes))]);
        store.Write(CodesPathOf(geography.CountryCode), JsonSerializer.SerializeToUtf8Bytes(codes, PublishedJson.Compact));
        store.Write(Path.Combine("geo", geography.CountryCode, "entities.json"), JsonSerializer.SerializeToUtf8Bytes(artifact, PublishedJson.Compact));
    }

    /// <summary>Writes a boundary level's GeoJSON with its credits between <c>type</c> and <c>features</c> (ADR-0025 amendment).</summary>
    /// <param name="levelName">The level's name in the catalog ("County"), for the credits' title.</param>
    /// <param name="issues">Gets a warning for a source the registry does not have.</param>
    /// <returns>The file's path.</returns>
    public string PublishBoundaries(string countryCode, BoundaryArtifact boundaries, string levelName, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(boundaries);
        var relative = $"geo/{countryCode}/boundaries-{boundaries.Level}.geojson";
        var credits = PublishedCredits.ForBoundaries(boundaries.Level, levelName, boundaries.SourceId, sources, issues);
        store.Write(relative, BoundaryCredits.Add(boundaries.GeoJson, credits, PublishedJson.Compact));
        return relative;
    }

    /// <summary>
    /// Writes a boundary level's vector tiles and bounds file next to its GeoJSON. The archive's size goes to the build
    /// report; above <see cref="OverlayTiling.WarnBytes"/> it is a warning.
    /// </summary>
    public BoundaryTiles PublishBoundaryTiles(string countryCode, string level, BoundaryTileArchive tiles, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(tiles);
        ArgumentNullException.ThrowIfNull(issues);
        var entry = new BoundaryTiles(
            $"geo/{countryCode}/boundaries-{level}.pmtiles", tiles.Layer, tiles.MinZoom, tiles.MaxZoom, $"geo/{countryCode}/bounds-{level}.json");
        store.Write(entry.Path, tiles.Archive);
        store.Write(entry.BoundsPath, tiles.Bounds);
        if (tiles.Archive.Length > OverlayTiling.WarnBytes)
        {
            issues.Warning("geo.tiles.size",
                $"The {level} tile archive is {tiles.Archive.Length / (1024 * 1024)} MB, above {OverlayTiling.WarnBytes / (1024 * 1024)} MB: reconsider the zooms or the hosting (ADR-0016).");
        }

        return entry;
    }
}
