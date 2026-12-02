using System.Text;
using Locatrix.BusinessLogic.Geography;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Geography;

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
    public void Finds_uat_by_siruta_code() => Assert.Equal("RO_1017", _matcher.BySiruta("1017")!.Id);
}

public class SirutaRegisterTests
{
    private const string Csv = "﻿SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU\r\n" +
                               "10;JUDEŢUL ALBA;0;1;1;40;1;0;7;1;RO121;\r\n" +
                               "1017;MUNICIPIUL ALBA IULIA;0;1;10;1;2;1;7;1;RO121;RO_1017\r\n" +
                               "1026;ALBA IULIA;510005;1;1017;9;3;1;7;1;RO121;\r\n" +
                               "1213;MUNICIPIUL AIUD;0;1;10;4;2;1;7;1;RO121;RO_1213\r\n";

    [Fact]
    public void Builds_country_county_and_uat_entities_with_crosswalk()
    {
        var entities = SirutaRegister.ToEntities(SirutaRegister.Parse(Encoding.UTF8.GetBytes(Csv)));

        Assert.Equal(4, entities.Count); // country + 1 county + 2 UATs; the locality (NIV 3) is not published
        var county = Assert.Single(entities, e => e.Level == GeoLevels.Nuts3);
        Assert.Equal(("RO121", "Alba", "10"), (county.Id, county.Name, county.Codes.Siruta));

        var uat = entities.Single(e => e.Id == "RO_1017");
        Assert.Equal(("RO121", "municipiu", true), (uat.ParentId, uat.Kind, uat.Urban));
    }

    [Fact]
    public void Fails_loudly_when_columns_are_missing()
    {
        var broken = Encoding.UTF8.GetBytes("SIRUTA;DENLOC\r\n10;X\r\n");
        Assert.Throws<InvalidDataException>(() => SirutaRegister.Parse(broken));
    }

    [Theory]
    [InlineData("https://x/download/siruta_s1_2026.csv", "2026-S1")]
    [InlineData("https://x/download/siruta_an_2024.csv", "2024-AN")]
    [InlineData("http://data.gov.ro/storage/siruta.csv", null)]
    public void Parses_edition_from_file_name(string url, string? expected) =>
        Assert.Equal(expected, RomanianGeographyLoader.ParseEdition(url));
}
