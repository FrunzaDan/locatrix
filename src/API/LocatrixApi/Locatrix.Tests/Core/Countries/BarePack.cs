using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Countries;

/// <summary>
/// A pack with only its required members and the defaults of the others (no heritage register), for tests of the members
/// generic modules read; <paramref name="neighbours"/> are its census-grid neighbours.
/// </summary>
internal sealed class BarePack(IReadOnlyList<string>? neighbours = null) : ICountryPack
{
    public string Code => "XX";

    public string Name => "Nowhere";

    public string Adjective => "Nowherish";

    public string SpecsFolder => "";

    public string TranslationsFolder => "";

    public IReadOnlyList<string> CodeSchemes => [];

    public string LocalCodeScheme => "";

    public IReadOnlyList<IBoundarySource> Boundaries => [];

    public IReadOnlyList<CategoryInfo> Categories => [];

    public IReadOnlyList<string> CensusGridNeighbours => neighbours ?? [];

    public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => throw new NotSupportedException();

    public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

    public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
        throw new NotSupportedException();
}
