using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Geography;

/// <summary>Points are placed in the lowest-level polygons of the geography's own pack (ADR-0032 amendment 2026-12-06).</summary>
public class LowestLevelPlacingTests
{
    [Fact]
    public async Task Places_points_in_the_polygons_of_the_geographys_pack_once_per_country()
    {
        var aa = new PolygonPack("AA", 0);
        var bb = new PolygonPack("BB", 10);
        using var placing = new LowestLevelPlacing([aa, bb]);

        var geography = Geography("BB");
        var locator = await placing.LocatorAsync(geography, CancellationToken.None);
        Assert.Same(locator, await placing.LocatorAsync(geography, CancellationToken.None));
        Assert.Equal((0, 1), (aa.Loads, bb.Loads));

        var properties = new Dictionary<string, object?>();
        Assert.True(LowestLevelPlacing.AddPlace(properties, locator, new Point(10.5, 10.5), geography));
        Assert.Equal(("BB_1", "Town, Province"), ((string)properties["uat"]!, (string)properties["municipality"]!));
        Assert.False(LowestLevelPlacing.AddPlace([], locator, new Point(0.5, 0.5), geography));
    }

    [Fact]
    public async Task A_country_without_lowest_level_polygons_cannot_place_points()
    {
        using var placing = new LowestLevelPlacing([new PolygonPack("AA", 0) { WithPolygons = false }]);
        var ex = await Assert.ThrowsAsync<InvalidDataException>(() => placing.LocatorAsync(Geography("AA"), CancellationToken.None));
        Assert.Contains("AA land has no lowest-level polygons", ex.Message, StringComparison.Ordinal);
        await Assert.ThrowsAsync<InvalidDataException>(() => placing.LocatorAsync(Geography("CC"), CancellationToken.None));
    }

    private static GeographyReference Geography(string code) => new(code, "test", $"test://{code}",
    [
        new GeoEntity(code, code, GeoLevels.Country, code, null, RomanianCodes.Of()),
        new GeoEntity($"{code}1", code, GeoLevels.Nuts3, "Province", code, RomanianCodes.Of()),
        new GeoEntity($"{code}_1", code, GeoLevels.Lau, "Town", $"{code}1", RomanianCodes.Of()),
    ]);

    /// <summary>A country whose one town is the unit square at (<paramref name="offset"/>, <paramref name="offset"/>).</summary>
    private sealed class PolygonPack(string code, double offset) : ICountryPack, ILowestLevelPolygons
    {
        public bool WithPolygons { get; init; } = true;

        public int Loads { get; private set; }

        public string Code => code;


        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];


        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Name => $"{code} land";

        public string Adjective => $"{code}ish";

        public string SpecsFolder => $"Countries/{code}/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public FeaturedIndicators Featured { get; } = new([], []);

        public IReadOnlyList<CategoryInfo> Categories => [];

        public ILowestLevelPolygons? LowestLevelPolygons => WithPolygons ? this : null;

        public string SourceUrl => $"test://{code}/polygons";

        public IReadOnlyList<string> SourceIds => [$"{code.ToLowerInvariant()}-polygons"];

        public Task<Dictionary<string, Geometry>> LoadAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
        {
            Loads++;
            var factory = new GeometryFactory();
            var square = factory.CreatePolygon(
            [
                new(offset, offset), new(offset + 1, offset), new(offset + 1, offset + 1), new(offset, offset + 1), new(offset, offset),
            ]);
            return Task.FromResult(new Dictionary<string, Geometry>(StringComparer.Ordinal) { [$"{code}_1"] = square });
        }

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => Task.FromResult(Geography(code));

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries, FeaturedIndicators? featured) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries, featured);
    }
}
