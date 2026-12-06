using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Core.Geography;

public class GeoMatcherTests
{
    private readonly GeoMatcher _matcher = TestGeography.Create().Matcher;

    [Fact]
    public void Matches_county_name_regardless_of_diacritics_and_prefix()
    {
        var match = _matcher.MatchName(GeoLevels.Nuts3, "JUDEŢUL CARAŞ-SEVERIN");
        Assert.Equal(MatchKind.Exact, match.Kind);
        Assert.Equal("RO422", match.Entity!.Id);
    }

    [Fact]
    public void Uses_alias_table_for_known_abbreviations()
    {
        var match = _matcher.MatchName(GeoLevels.Nuts3, "MUN. BUC.");
        Assert.Equal(MatchKind.Alias, match.Kind);
        Assert.Equal("RO321", match.Entity!.Id);
    }

    [Fact]
    public void Resolves_encoding_damaged_names_with_single_character_wildcard()
    {
        var match = _matcher.MatchName(GeoLevels.Nuts3, "CARA?-SEVERIN");
        Assert.Equal(MatchKind.Wildcard, match.Kind);
        Assert.Equal("RO422", match.Entity!.Id);
    }

    [Fact]
    public void Unknown_names_are_reported_as_unmatched_not_guessed()
    {
        var match = _matcher.MatchName(GeoLevels.Nuts3, "ATLANTIDA");
        Assert.Equal(MatchKind.Unmatched, match.Kind);
        Assert.Null(match.Entity);
    }

    [Fact]
    public void Name_matching_respects_the_requested_level_and_parent()
    {
        Assert.False(_matcher.MatchName(GeoLevels.Lau, "Alba").IsMatch);
        Assert.Equal("RO_1213", _matcher.MatchName(GeoLevels.Lau, "AIUD", parentId: "RO121").Entity!.Id);
        Assert.False(_matcher.MatchName(GeoLevels.Lau, "AIUD", parentId: "RO321").IsMatch);
    }

    [Fact]
    public void Finds_uat_by_siruta_code() => Assert.Equal("RO_1017", _matcher.ByLocalCode("1017")!.Id);
}
