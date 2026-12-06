using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// ADR-0063: every dataset and overlay id starts with its country's code, one id names one entry, and former ids belong
/// to the pack's own entries, are never current and are listed once. A break stops the CLI at start-up.
/// </summary>
public class StepIdRulesTests
{
    private static readonly object Generic = new();

    [Fact]
    public void Prefixed_unique_ids_with_their_former_ids_pass()
    {
        StepIdRules.Check([new IdPack("XX", new() { ["xx-quakes"] = ["quakes"] })], [("xx-people", Generic), ("xx-quakes", Generic)]);
    }

    [Theory]
    [InlineData("quakes")]
    [InlineData("xx-")]
    [InlineData("yy-quakes")]
    public void An_id_without_its_countrys_prefix_is_refused(string id)
    {
        var ex = Assert.Throws<InvalidDataException>(() => StepIdRules.Check([new IdPack("XX")], [(id, Generic)]));

        Assert.Contains($"'{id}' must start with its country's code ('xx-')", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_builder_for_a_second_country_is_checked_against_that_country()
    {
        ICountryPack[] packs = [new IdPack("XX"), new IdPack("YY")];

        StepIdRules.Check(packs, [("yy-quakes", new Specific("YY"))]);
        Assert.Throws<InvalidDataException>(() => StepIdRules.Check(packs, [("xx-quakes", new Specific("YY"))]));
    }

    [Fact]
    public void A_dataset_and_an_overlay_may_not_share_an_id()
    {
        var ex = Assert.Throws<InvalidDataException>(() => StepIdRules.Check([new IdPack("XX")], [("xx-schools", Generic), ("xx-schools", Generic)]));

        Assert.Contains("'xx-schools' names two", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_former_id_that_is_a_current_id_or_listed_twice_is_refused()
    {
        var current = Assert.Throws<InvalidDataException>(() =>
            StepIdRules.Check([new IdPack("XX", new() { ["xx-a"] = ["xx-b"] })], [("xx-a", Generic), ("xx-b", Generic)]));
        var twice = Assert.Throws<InvalidDataException>(() =>
            StepIdRules.Check([new IdPack("XX", new() { ["xx-a"] = ["old"], ["xx-b"] = ["old"] })], [("xx-a", Generic), ("xx-b", Generic)]));

        Assert.Contains("former id 'xx-b' of 'xx-a' is a current id", current.Message, StringComparison.Ordinal);
        Assert.Contains("former id 'old' is listed for both 'xx-a' and 'xx-b'", twice.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Former_ids_of_an_id_the_pack_does_not_build_are_refused()
    {
        ICountryPack[] packs = [new IdPack("XX", new() { ["xx-gone"] = ["gone"] })];

        var ex = Assert.Throws<InvalidDataException>(() => StepIdRules.Check(packs, [("xx-a", Generic)]));

        Assert.Contains("former ids of 'xx-gone', which is none of its datasets or overlays", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Country_ids_are_the_lower_case_code_a_dash_and_the_local_id()
    {
        Assert.Equal("ro-earthquakes", CountryIds.Of("RO", "earthquakes"));
        Assert.True(CountryIds.BelongsTo("ro-earthquakes", "RO"));
        Assert.False(CountryIds.BelongsTo("earthquakes", "RO"));
    }

    private sealed class Specific(string code) : ICountrySpecific
    {
        public string CountryCode => code;
    }

    private sealed class IdPack(string code, Dictionary<string, IReadOnlyList<string>>? formerIds = null) : ICountryPack
    {
        public string Code => code;

        public string Name => $"Land {code}";

        public IReadOnlyList<string> CodeSchemes => [GeoCodeSchemes.Nuts];

        public string LocalCodeScheme => GeoCodeSchemes.Lau;

        public string Adjective => "Landish";

        public string SpecsFolder => $"Countries/{code}/Specs";

        public string TranslationsFolder => "Localisation";

        public IReadOnlyList<IBoundarySource> Boundaries => [];

        public FeaturedIndicators Featured { get; } = new([], []);

        public IReadOnlyList<CategoryInfo> Categories => [];

        public IReadOnlyDictionary<string, IReadOnlyList<string>> FormerIds =>
            formerIds ?? new Dictionary<string, IReadOnlyList<string>>();

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) =>
            throw new NotSupportedException();

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => [];

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries, FeaturedIndicators? featured) =>
            throw new NotSupportedException();
    }
}
