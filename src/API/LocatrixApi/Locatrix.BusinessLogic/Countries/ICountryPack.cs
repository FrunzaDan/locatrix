using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries;

/// <summary>
/// Everything the pipeline knows about one country (ADR-0032): its geographic reference, the boundary levels it
/// publishes, the words of its levels and its catalog content. The generic pipeline loops over the registered packs and
/// never names a country; a second country is a second pack (<c>Countries/&lt;CC&gt;/</c>), registered in DI.
/// </summary>
public interface ICountryPack
{
    /// <summary>ISO 3166-1 alpha-2 code, as in the published ids and paths (<c>geo/&lt;CC&gt;/</c>).</summary>
    string Code { get; }

    /// <summary>The country's English name in the catalog.</summary>
    string Name { get; }

    /// <summary>
    /// Folder of the country's dataset spec files, relative to the BusinessLogic project (ADR-0031):
    /// <c>Countries/&lt;CC&gt;/Specs</c>.
    /// </summary>
    string SpecsFolder { get; }

    /// <summary>Folder of the translations of the country's catalog texts, relative to the BusinessLogic project (ADR-0029).</summary>
    string TranslationsFolder { get; }

    /// <summary>
    /// Downloads and checks the national register and returns the geographic reference every build step runs against
    /// (entities, levels, former ids, name aliases, local codes). A broken register throws; problems go to
    /// <paramref name="issues"/>.
    /// </summary>
    Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct);

    /// <summary>The boundary levels, in build order; one build step each.</summary>
    IReadOnlyList<IBoundarySource> Boundaries { get; }

    /// <summary>
    /// The geographic levels, coarse first, with their names, plurals and count forms per language, and whether the
    /// catalog publishes their boundaries (a level is in <paramref name="boundaries"/>).
    /// </summary>
    IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries);

    /// <summary>The dashboard's headline indicators; entries missing from the catalog are reported and left out.</summary>
    FeaturedIndicators Featured { get; }

    /// <summary>Display names of the category ids the country's datasets use.</summary>
    IReadOnlyList<CategoryInfo> Categories { get; }

    /// <summary>The country's catalog entry (<see cref="CountryPacks.StandardCountryInfo"/> unless it needs more).</summary>
    CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries, FeaturedIndicators? featured);

    /// <summary>
    /// The published population indicators, in order of preference, that cut a level's places into population bands
    /// (ADR-0037): for each level the first one with values at that level is used. Empty: no bands. Only an order of
    /// preference for the bands: each must carry a population concept (ADR-0057, else a build warning); the web app
    /// finds its denominators from the catalog's concepts, not from this list.
    /// </summary>
    IReadOnlyList<IndicatorRef> PopulationIndicators => [];

    /// <summary>
    /// The country's God's Eye scenes file (ADR-0043), relative to the BusinessLogic project
    /// (<c>Countries/&lt;CC&gt;/scenes.json</c>); null when the country has none.
    /// </summary>
    string? ScenesFile => null;

    /// <summary>
    /// The country's two-source checks file (ADR-0042), relative to the BusinessLogic project
    /// (<c>Countries/&lt;CC&gt;/checks.json</c>); null when the country has none.
    /// </summary>
    string? ChecksFile => null;

    /// <summary>
    /// The country's live layers (ADR-0050), published in <c>catalog.live</c> when their sources are registered; empty
    /// when it has none.
    /// </summary>
    IReadOnlyList<LiveLayerInfo> LiveLayers => [];

    /// <summary>
    /// The controls of the links step (ADR-0058, wave 19 L), in the order they are published: each link's partial ρ is
    /// computed given each control a level has. Empty: links without controls.
    /// </summary>
    IReadOnlyList<Analytics.LinkControlRef> LinkControls => [];

    /// <summary>
    /// The links step's same-measure families (ADR-0058, wave 19 L): indicators that restate one measure or are linked by
    /// definition; a pair inside one family is not tested. Empty: none.
    /// </summary>
    IReadOnlyList<Analytics.LinkFamily> LinkFamilies => [];
}

/// <summary>An indicator of a published dataset.</summary>
public sealed record IndicatorRef(string DatasetId, string IndicatorId);

/// <summary>Builds one boundary level of a country from its source.</summary>
public interface IBoundarySource
{
    /// <summary>The level id (<see cref="Domain.Geography.GeoLevels"/>).</summary>
    string Level { get; }

    /// <summary>Whether the level's bounding box is the country's (<see cref="Domain.Catalog.CountryInfo.Bbox"/>).</summary>
    bool FramesCountry { get; }

    Task<BoundaryArtifact> BuildAsync(GeographyReference geography, IssueLog issues, CancellationToken ct);
}

/// <summary>What the boundary steps published for one country, for its catalog entry.</summary>
/// <param name="Files">Level → GeoJSON path.</param>
/// <param name="Sources">Level → id of the source the boundaries come from.</param>
/// <param name="Bbox">The country's bounding box; null until a framing level was published once.</param>
/// <param name="Tiles">Level → vector tiles (ADR-0016 amendment).</param>
public sealed record CountryBoundaries(
    IReadOnlyDictionary<string, string> Files,
    IReadOnlyDictionary<string, string> Sources,
    double[]? Bbox,
    IReadOnlyDictionary<string, BoundaryTiles>? Tiles = null);

/// <summary>Country-independent helpers over the packs.</summary>
public static class CountryPacks
{
    /// <summary>
    /// The usual catalog entry: the pack's code, name and levels, the geography edition, <c>geo/&lt;CC&gt;/entities.json</c>,
    /// the boundaries published, and the featured indicators that passed <see cref="PublishedFeatured"/>.
    /// </summary>
    public static CountryInfo StandardCountryInfo(
        ICountryPack pack, GeographyReference geography, CountryBoundaries boundaries, FeaturedIndicators? featured)
    {
        ArgumentNullException.ThrowIfNull(pack);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(boundaries);
        return new CountryInfo(
            geography.CountryCode, pack.Name, geography.Edition,
            pack.Levels(boundaries.Files),
            $"geo/{geography.CountryCode}/entities.json", boundaries.Files, boundaries.Sources, boundaries.Bbox,
            boundaries.Tiles is { Count: > 0 } ? boundaries.Tiles : null,
            featured);
    }

    /// <summary>Level id → its English name in the catalog ("County"), for the credits' notes on computed levels.</summary>
    public static IReadOnlyDictionary<string, string> LevelNames(ICountryPack pack)
    {
        ArgumentNullException.ThrowIfNull(pack);
        return pack.Levels(new Dictionary<string, string>()).ToDictionary(l => l.Id, l => l.Name, StringComparer.Ordinal);
    }

    /// <summary>The catalog's categories: every pack's, the first name of an id kept, in registration order.</summary>
    public static IReadOnlyList<CategoryInfo> Categories(IEnumerable<ICountryPack> packs)
    {
        ArgumentNullException.ThrowIfNull(packs);
        return packs.SelectMany(p => p.Categories).DistinctBy(c => c.Id, StringComparer.Ordinal).ToList();
    }

    /// <summary>
    /// The categories a catalog publishes (ADR-0047): those a dataset or overlay uses, and the parents of those; the
    /// rest (a new category before its first dataset) are left out, so no page lists an empty category.
    /// </summary>
    public static IReadOnlyList<CategoryInfo> Published(IReadOnlyList<CategoryInfo> categories, IEnumerable<string> used)
    {
        ArgumentNullException.ThrowIfNull(categories);
        ArgumentNullException.ThrowIfNull(used);
        var keep = new HashSet<string>(used, StringComparer.Ordinal);
        foreach (var category in categories.Where(c => keep.Contains(c.Id) && c.Parent is not null).ToList())
        {
            keep.Add(category.Parent!);
        }

        return categories.Where(c => keep.Contains(c.Id)).ToList();
    }

    /// <summary>
    /// The featured entries whose dataset and indicator are in the catalog; the others are reported (warning
    /// <c>catalog.featured_missing</c>) and left out, so the dashboard never names a missing indicator.
    /// </summary>
    public static FeaturedIndicators? PublishedFeatured(FeaturedIndicators featured, IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(featured);
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(issues);
        bool Known(string datasetId, string indicatorId, string what)
        {
            var dataset = datasets.FirstOrDefault(d => d.Id == datasetId && d.Status != DatasetStatus.Failed);
            if (dataset?.Indicators.Any(i => i.Id == indicatorId) == true)
            {
                return true;
            }

            issues.Warning("catalog.featured_missing",
                $"The featured {what} {datasetId}/{indicatorId} is not in the catalog; left out of the dashboard.");
            return false;
        }

        var kpis = featured.Kpis.Where(k => Known(k.DatasetId, k.IndicatorId, "indicator")).ToList();
        var rankings = featured.Rankings.Where(r => Known(r.DatasetId, r.IndicatorId, "ranking")).ToList();
        return kpis.Count + rankings.Count == 0 ? null : new FeaturedIndicators(kpis, rankings);
    }
}

/// <summary>
/// A dataset or overlay builder for a country other than the first registered pack implements this to be built against
/// that country's geography. Builders without it use the first pack's geography.
/// </summary>
public interface ICountrySpecific
{
    string CountryCode { get; }
}
