using System.Text;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Build;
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
    public void Finds_uat_by_siruta_code() => Assert.Equal("RO_1017", _matcher.ByLocalCode("1017")!.Id);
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

    /// <summary>
    /// Real SIRUTA 2026-S1 rows (siruta_s1_2026.csv): the counties of Argeș and Călărași, one well-formed UAT and the
    /// three UATs whose LAU column is malformed (RO__16365, RO93370, RO104635).
    /// </summary>
    private const string MalformedLauCsv = "﻿SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU\r\n" +
                                           "38;JUDEŢUL ARGEŞ;0;3;1;40;1;0;3;3;RO311;\r\n" +
                                           "519;JUDEŢUL CĂLĂRAŞI;0;51;1;40;1;0;3;12;RO312;\r\n" +
                                           "16365;DÂRMĂNEŞTI;0;3;38;3;2;3;3;3;RO311;RO__16365\r\n" +
                                           "16374;DÂRMĂNEŞTI;117360;3;16365;22;3;3;3;3;RO311;\r\n" +
                                           "92569;MUNICIPIUL CĂLĂRAŞI;0;51;519;1;2;1;3;12;RO312;RO_92569\r\n" +
                                           "93370;DOR MĂRUNT;0;51;519;3;2;3;3;12;RO312;RO93370\r\n" +
                                           "104635;PLĂTĂREŞTI;0;51;519;3;2;3;3;12;RO312;RO104635\r\n";

    [Fact]
    public void Builds_every_uat_id_from_the_siruta_code_and_keeps_the_former_ids()
    {
        var issues = new IssueLog();
        var entities = SirutaRegister.ToEntities(SirutaRegister.Parse(Encoding.UTF8.GetBytes(MalformedLauCsv)), issues);

        var uats = entities.Where(e => e.Level == GeoLevels.Lau).ToDictionary(e => e.Codes.Siruta!);
        Assert.Equal(["RO_16365", "RO_92569", "RO_93370", "RO_104635"], uats.Values.Select(u => u.Id));
        Assert.All(uats.Values, u => Assert.Equal(u.Id, u.Codes.Lau));
        Assert.Equal(("Dârmănești", "RO311"), (uats["16365"].Name, uats["16365"].ParentId));
        Assert.Equal(["RO__16365"], uats["16365"].FormerIds);
        Assert.Equal(["RO93370"], uats["93370"].FormerIds);
        Assert.Equal(["RO104635"], uats["104635"].FormerIds);
        Assert.Null(uats["92569"].FormerIds);
        Assert.Empty(SirutaRegister.InvalidIds(entities));

        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Info, "geo.lau_code"), (issue.Severity, issue.Code));
        Assert.Contains("3 UATs", issue.Message, StringComparison.Ordinal);
        Assert.Contains("16365 Dârmănești: 'RO__16365'", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reports_a_former_id_whose_uat_left_the_register()
    {
        var issues = new IssueLog();
        SirutaRegister.ToEntities(SirutaRegister.Parse(Encoding.UTF8.GetBytes(Csv)), issues);

        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, "geo.former_id"), (issue.Severity, issue.Code));
        Assert.Contains("RO__16365 (SIRUTA 16365)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Finds_ids_that_break_the_contract()
    {
        GeoEntity Uat(string id, string siruta, IReadOnlyList<string>? former = null) =>
            new(id, "RO", GeoLevels.Lau, "X", "RO311", new GeoCodes(Siruta: siruta), FormerIds: former);

        Assert.Empty(SirutaRegister.InvalidIds([Uat("RO_16365", "16365", ["RO__16365"])]));
        Assert.Single(SirutaRegister.InvalidIds([Uat("RO__16365", "16365")]));
        Assert.Single(SirutaRegister.InvalidIds([Uat("RO93370", "93370")]));
        Assert.Single(SirutaRegister.InvalidIds([Uat("RO_1017", "1213")])); // not its own SIRUTA code
        Assert.Single(SirutaRegister.InvalidIds([Uat("RO_1017", "1017", ["RO_1213"]), Uat("RO_1213", "1213")]));
        Assert.Single(SirutaRegister.InvalidIds([Uat("RO_1017", "1017", ["RO1017"]), Uat("RO_1213", "1213", ["RO1017"])]));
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
