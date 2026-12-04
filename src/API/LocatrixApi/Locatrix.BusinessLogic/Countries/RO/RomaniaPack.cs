using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// Romania (ADR-0032): SIRUTA from data.gov.ro for the geography (<see cref="RomanianGeographyLoader"/>, with
/// <see cref="RomanianGeoAliases"/>, and the development regions of <see cref="DevelopmentRegions"/>), counties from HDX
/// COD-AB, development regions dissolved from them (ADR-0035) and UATs from ANCPI (with their vector tiles), and the
/// words and headline indicators of <see cref="RomaniaCatalogContent"/>. The builders of Romanian sources
/// (<c>Datasets/</c>, <c>Derived/</c>, <c>Overlays/</c>) belong to this pack conceptually and can move here later.
/// </summary>
public sealed class RomaniaPack(CountyBoundaryBuilder counties, RegionBoundaryBuilder regions, UatBoundaryBuilder uats) : ICountryPack
{
    public string Code => SirutaRegister.CountryCode;

    public string Name => "Romania";

    public string SpecsFolder => "Countries/RO/Specs";

    public string TranslationsFolder => "Localisation";

    /// <summary>Counties first: they frame the country (and the regions are dissolved from the same coverage).</summary>
    public IReadOnlyList<IBoundarySource> Boundaries { get; } = [counties, regions, uats];

    public FeaturedIndicators Featured => RomaniaCatalogContent.Featured;

    public IReadOnlyList<CategoryInfo> Categories => RomaniaCatalogContent.Categories;

    public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
        RomanianGeographyLoader.LoadAsync(raw, issues, ct);

    public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => RomaniaCatalogContent.Levels(boundaries);

    public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries, FeaturedIndicators? featured) =>
        CountryPacks.StandardCountryInfo(this, geography, boundaries, featured);
}
