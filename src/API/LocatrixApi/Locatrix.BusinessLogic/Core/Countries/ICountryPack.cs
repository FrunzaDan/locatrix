using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Countries;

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
    /// The English adjective of the country and of its language ("Romanian"), for published texts that name them
    /// (the residents' places, the language of labels).
    /// </summary>
    string Adjective { get; }

    /// <summary>
    /// Folder of the country's dataset spec files, relative to the BusinessLogic project (ADR-0031):
    /// <c>Countries/&lt;CC&gt;/Specs</c>.
    /// </summary>
    string SpecsFolder { get; }

    /// <summary>Folder of the translations of the country's catalog texts, relative to the BusinessLogic project (ADR-0029).</summary>
    string TranslationsFolder { get; }

    /// <summary>
    /// The code schemes of the country's places, in the order every published file lists a place's codes (ADR-0063):
    /// the local register's scheme and the shared ones of <see cref="Domain.Geography.GeoCodeSchemes"/> it uses.
    /// </summary>
    IReadOnlyList<string> CodeSchemes { get; }

    /// <summary>
    /// The scheme of the national local code of a municipality or locality (one of <see cref="CodeSchemes"/>), which
    /// sources code places by and <see cref="GeographyReference.MunicipalityOf"/> looks up.
    /// </summary>
    string LocalCodeScheme { get; }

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

    /// <summary>Display names of the category ids the country's datasets use.</summary>
    IReadOnlyList<CategoryInfo> Categories { get; }

    /// <summary>The country's catalog entry (<see cref="CountryPacks.StandardCountryInfo"/> unless it needs more).</summary>
    CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries);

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
    /// The folder of the country's content files (ADR-0063: <c>dashboard.json</c>, <c>correlations.json</c>,
    /// <c>groups.json</c>), relative to the BusinessLogic project (<c>Countries/&lt;CC&gt;/Content</c>); null when it has none.
    /// </summary>
    string? ContentFolder => null;

    /// <summary>
    /// The country's live layers (ADR-0050), published in <c>catalog.live</c> when their sources are registered; empty
    /// when it has none.
    /// </summary>
    IReadOnlyList<LiveLayerInfo> LiveLayers => [];

    /// <summary>
    /// The ids the country's datasets and overlays were published under before (ADR-0063, as places' former ids in
    /// ADR-0023): current id → former ids. A fact of Locatrix's own history, so it lives in the pack, not in the
    /// (generic) builders. Published as each entry's <c>formerIds</c>; the web app rewrites links that name one. Checked
    /// at start-up (<see cref="Pipeline.StepIdRules"/>): every key is a dataset or overlay of the pack, no former id is a
    /// current id or listed twice. Empty when nothing was renamed.
    /// </summary>
    IReadOnlyDictionary<string, IReadOnlyList<string>> FormerIds => CountryPacks.NoFormerIds;

    /// <summary>
    /// Datasets and overlays taken back on purpose (ADR-0102): an entry whose builder is gone stays published (ADR-0034),
    /// one named here leaves the catalog and its files are deleted; the changelog keeps its removal. None is a current id.
    /// </summary>
    IReadOnlyCollection<string> WithdrawnIds => [];

    /// <summary>
    /// The controls of the links step (ADR-0058, wave 19 L), in the order they are published: each link's partial ρ is
    /// computed given each control a level has. Empty: links without controls.
    /// </summary>
    IReadOnlyList<LinkControlRef> LinkControls => [];

    /// <summary>
    /// The links step's same-measure families (ADR-0058, wave 19 L): indicators that restate one measure or are linked by
    /// definition; a pair inside one family is not tested. Empty: none.
    /// </summary>
    IReadOnlyList<LinkFamily> LinkFamilies => [];

    /// <summary>
    /// What else the links step leaves out (ADR-0096): indicators never tested, shares of very small groups, indicators
    /// tested only against their partners, and periods too far apart. <see cref="Countries.LinkPairRules.None"/>: nothing.
    /// </summary>
    LinkPairRules LinkPairRules => LinkPairRules.None;

    /// <summary>
    /// The full-resolution polygons of the lowest boundary level, which global sources use to place points and cut grids
    /// (OSM, FIRMS, earthquakes, census grid); null when the country has none, and those builders fail for it.
    /// </summary>
    ILowestLevelPolygons? LowestLevelPolygons => null;

    /// <summary>
    /// Geofabrik's daily OpenStreetMap extract of the country (<c>https://download.geofabrik.de/…-latest.osm.pbf</c>), read
    /// by every OSM-based artifact; null: none for the country.
    /// </summary>
    string? OsmExtractUrl => null;

    /// <summary>
    /// The country's name in NASA FIRMS's yearly country files (<c>viirs-snpp_2023_&lt;name&gt;.csv</c>); null: no FIRMS
    /// layer for the country.
    /// </summary>
    string? FirmsCountryName => null;

    /// <summary>The country's basemap extract (the <c>basemap</c> command, ADR-0019); null: none.</summary>
    BasemapArea? Basemap => null;

    // wave 20 M2: new members (country texts and registers for generic modules) go below this line.

    /// <summary>
    /// How published texts name <see cref="LowestLevelPolygons"/> ("ANCPI's UAT polygons"): the notes of the global
    /// sources that place points in them or cut grids by them (OSM, USGS, NASA FIRMS, Wikidata, GISCO).
    /// </summary>
    string LowestLevelPolygonsName => "the lowest-level polygons";

    /// <summary>
    /// How published texts name the national statistics office ("INS"), the producer of the census 1 km grid that Eurostat
    /// publishes (GISCO).
    /// </summary>
    string StatisticsOffice => "the national statistics office";

    /// <summary>
    /// The neighbouring countries whose census-grid cells on the border the country shares (GISCO's per-country file holds
    /// only the country's own residents in a shared cell), named in the grid's notes (<see cref="CountryTexts.Neighbours"/>);
    /// empty: "neighbouring countries".
    /// </summary>
    IReadOnlyList<string> CensusGridNeighbours => [];

    /// <summary>
    /// The country's register of historic monuments as a Wikidata property, with its texts (plan 2026-12-06 Q3): the
    /// Wikidata monuments layer reads it; null: the country has none, and that layer cannot be built for it.
    /// </summary>
    HeritageRegister? HeritageRegister => null;

    // wave 20b A2: the twins basis goes below this line.

    /// <summary>
    /// The twins step's basis per level (ADR-0066, wave 20b A2): the start year, its tolerance and the indicators places
    /// are compared by. A census identity, justice, sensitive, modelled or categorical indicator is refused (a build
    /// warning). Empty: the country has no twins.
    /// </summary>
    IReadOnlyList<TwinBasisLevel> TwinBasis => [];

    // wave C (ADR-0075): the search index's left-out overlays go below this line.

    /// <summary>
    /// Point overlays the search index (<c>search/&lt;CC&gt;/features.json</c>, ADR-0075) leaves out, with why in English:
    /// a layer whose names may be private persons' names (no person names, the people policy). Every other point layer
    /// with distinctive names is indexed. Empty: none left out.
    /// </summary>
    IReadOnlyDictionary<string, string> SearchIndexLeftOut => CountryPacks.NoneLeftOut;

    // relations wave (ADR-0090): the stand-outs' controls and the register ÷ census pair go below this line.

    /// <summary>
    /// The ids of <see cref="LinkControls"/> the stand-outs fit on (ADR-0087: the owner's |z| threshold was set on size and
    /// wealth); null: every link control. A link control added later (age, ADR-0090) changes Links found, not Stand-outs.
    /// </summary>
    IReadOnlySet<string>? StandoutControlIds => null;

    /// <summary>
    /// Indicators that measure where a place lies (its distance from a large city, ADR-0146). Neighbours are alike in them by
    /// construction, so the clusters and the stand-outs step leave them out. Empty: none.
    /// </summary>
    IReadOnlyList<LinkFamilyMember> PositionIndicators => [];

    /// <summary>
    /// The population by legal domicile and the census residents a place's register ratio divides (ADR-0090: far above 1,
    /// per-inhabitant values divide by people who live elsewhere), both at the census period; null: the country has no
    /// such pair, and the relations files carry no register ratio.
    /// </summary>
    RegisterCensusPair? RegisterCensus => null;

    /// <summary>
    /// What a large city is in the dataset of the distance from the nearest one (ADR-0146); null: the country has none, and
    /// that dataset cannot be built for it.
    /// </summary>
    LargeCityRule? LargeCities => null;
}

/// <summary>
/// Population by domicile (<paramref name="Register"/>) and census residents (<paramref name="Census"/>), both read at
/// <paramref name="Period"/> (the census year), at every level where both have values (<see cref="ICountryPack.RegisterCensus"/>).
/// </summary>
public sealed record RegisterCensusPair(IndicatorRef Register, IndicatorRef Census, string Period);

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
    /// <summary>A pack with no renamed dataset or overlay (<see cref="ICountryPack.FormerIds"/>).</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<string>> NoFormerIds { get; } =
        new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);

    /// <summary>A pack whose search index leaves no point overlay out (<see cref="ICountryPack.SearchIndexLeftOut"/>).</summary>
    public static IReadOnlyDictionary<string, string> NoneLeftOut { get; } = new Dictionary<string, string>(StringComparer.Ordinal);

    /// <summary>Every id the packs withdrew (<see cref="ICountryPack.WithdrawnIds"/>).</summary>
    public static IEnumerable<string> WithdrawnIdsOf(IEnumerable<ICountryPack> packs) => packs.SelectMany(p => p.WithdrawnIds);

    /// <summary>
    /// The former ids of a dataset or overlay of <paramref name="countryCode"/>, as its catalog entry carries them
    /// (<see cref="DatasetInfo.FormerIds"/>, <see cref="OverlayInfo.FormerIds"/>); null when it has none.
    /// </summary>
    public static IReadOnlyList<string>? FormerIdsOf(IEnumerable<ICountryPack> packs, string countryCode, string id)
    {
        ArgumentNullException.ThrowIfNull(packs);
        var pack = packs.FirstOrDefault(p => string.Equals(p.Code, countryCode, StringComparison.Ordinal));
        return pack is not null && pack.FormerIds.TryGetValue(id, out var former) && former.Count > 0 ? former : null;
    }

    /// <summary>
    /// The usual catalog entry: the pack's code, name and levels, the geography edition, <c>geo/&lt;CC&gt;/entities.json</c>
    /// and <c>codes.json</c>, the boundaries published (the headline indicators are in the pack's content, ADR-0065).
    /// </summary>
    public static CountryInfo StandardCountryInfo(ICountryPack pack, GeographyReference geography, CountryBoundaries boundaries)
    {
        ArgumentNullException.ThrowIfNull(pack);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(boundaries);
        return new CountryInfo(
            geography.CountryCode, pack.Name, geography.Edition,
            pack.Levels(boundaries.Files),
            $"geo/{geography.CountryCode}/entities.json", boundaries.Files, boundaries.Sources, boundaries.Bbox,
            boundaries.Tiles is { Count: > 0 } ? boundaries.Tiles : null,
            CodesPath: Publishing.GeographyPublisher.CodesPathOf(geography.CountryCode));
    }

    /// <summary>The pack registered for <paramref name="countryCode"/>; throws when there is none.</summary>
    public static ICountryPack Of(IEnumerable<ICountryPack> packs, string countryCode)
    {
        ArgumentNullException.ThrowIfNull(packs);
        return packs.FirstOrDefault(p => string.Equals(p.Code, countryCode, StringComparison.Ordinal))
            ?? throw new InvalidDataException($"No country pack is registered for '{countryCode}'.");
    }

    /// <summary>The pack's lowest-level polygons; throws when the country has none (a builder that needs them cannot run).</summary>
    public static ILowestLevelPolygons LowestLevelPolygonsOf(ICountryPack pack)
    {
        ArgumentNullException.ThrowIfNull(pack);
        return pack.LowestLevelPolygons
            ?? throw new InvalidDataException($"{pack.Name} has no lowest-level polygons to place points in.");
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
}

/// <summary>
/// A dataset or overlay builder that serves one country only implements this: the runner builds it against that pack
/// (its geography in <see cref="Pipeline.BuildContext.Geography"/>, the pack in <see cref="Pipeline.BuildContext.Country"/>).
/// Builders without it run against the first registered pack.
/// </summary>
public interface ICountrySpecific
{
    /// <summary>The code of the pack the builder serves (<see cref="ICountryPack.Code"/>).</summary>
    string CountryCode { get; }
}
