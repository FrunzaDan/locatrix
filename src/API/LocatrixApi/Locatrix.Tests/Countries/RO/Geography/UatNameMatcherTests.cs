using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Geography;

/// <summary>A small real geography (SIRUTA 2026-S1 rows) for the matcher, the MF list and SEAP tests.</summary>
internal static class MatcherGeography
{
    // Real SIRUTA 2026-S1 rows (siruta_s1_2026.csv, read 2026-12-04): Alba's UATs and localities used below, Arad's
    // Târnova, Caraș-Severin's Reșița, Constanța and Eforie with its localities, Bucharest and three of its sectors, and
    // the UATs agent F's MDLPA names need (Câlnic, 23 August, 1 Decembrie, Târgu Mureș, Roșiori de Vede, Iași's
    // Târgu Frumos and Alexandru I.Cuza, Mihail Kogălniceanu, Tâmboești) and agent V's AEP names (Boldești-Gradiștea,
    // Sâniob, Lugașu de Jos, Mavrodin, Ciofrângeni).
    public const string Siruta = """
        SIRUTA;DENLOC;CODP;JUD;SIRSUP;TIP;NIV;MED;REGIUNE;FSJ;NUTS;LAU
        10;JUDEŢUL ALBA;0;1;1;40;1;0;7;1;RO121;
        1017;MUNICIPIUL ALBA IULIA;0;1;10;1;2;1;7;1;RO121;RO_1017
        1035;BĂRĂBANŢ;510001;1;1017;10;3;1;7;1;RO121;
        1213;MUNICIPIUL AIUD;0;1;10;4;2;1;7;1;RO121;RO_1213
        1455;ORAŞ CÂMPENI;0;1;10;2;2;1;7;1;RO121;RO_1455
        1464;CÂMPENI;515500;1;1455;17;3;1;7;1;RO121;
        1936;ORAŞ ZLATNA;0;1;10;2;2;1;7;1;RO121;RO_1936
        1990;DUMBRAVA;516105;1;1936;19;3;1;7;1;RO121;
        1071;CIUGUD;0;1;10;3;2;3;7;1;RO121;RO_1071
        1080;CIUGUD;517240;1;1071;22;3;3;7;1;RO121;
        1106;LIMBA;517242;1;1071;23;3;3;7;1;RO121;
        4366;GALDA DE JOS;0;1;10;3;2;3;7;1;RO121;RO_4366
        7099;SĂSCIORI;0;1;10;3;2;3;7;1;RO121;RO_7099
        7124;DUMBRAVA;517662;1;7099;23;3;3;7;1;RO121;
        8158;UNIREA;0;1;10;3;2;3;7;1;RO121;RO_8158
        8194;DUMBRAVA;517788;1;8158;23;3;3;7;1;RO121;
        4106;CÂLNIC;0;1;10;3;2;3;7;1;RO121;RO_4106
        29;JUDEŢUL ARAD;0;2;1;40;1;0;5;2;RO421;
        12509;TÂRNOVA;0;2;29;3;2;3;5;2;RO421;RO_12509
        12518;TÂRNOVA;317360;2;12509;22;3;3;5;2;RO421;
        118;JUDEŢUL CARAŞ-SEVERIN;0;11;1;40;1;0;5;11;RO422;
        50790;MUNICIPIUL REŞIŢA;0;11;118;1;2;1;5;11;RO422;RO_50790
        136;JUDEŢUL CONSTANŢA;0;13;1;40;1;0;2;14;RO223;
        60419;MUNICIPIUL CONSTANŢA;0;13;136;1;2;1;2;14;RO223;RO_60419
        60455;ORAŞ EFORIE;0;13;136;2;2;1;2;14;RO223;RO_60455
        60464;EFORIE SUD;905360;13;60455;17;3;1;2;14;RO223;
        60473;EFORIE NORD;905350;13;60455;18;3;1;2;14;RO223;
        60598;23 AUGUST;0;13;136;3;2;3;2;14;RO223;RO_60598
        62191;MIHAIL KOGĂLNICEANU;0;13;136;3;2;3;2;14;RO223;RO_62191
        38;JUDEŢUL ARGEŞ;0;3;1;40;1;0;3;3;RO311;
        15493;CIOFRÂNGENI;0;3;38;3;2;3;3;3;RO311;RO_15493
        56;JUDEŢUL BIHOR;0;5;1;40;1;0;6;5;RO111;
        28610;SÂNIOB;0;5;56;3;2;3;6;5;RO111;RO_28610
        29902;LUGAŞU DE JOS;0;5;56;3;2;3;6;5;RO111;RO_29902
        298;JUDEŢUL PRAHOVA;0;29;1;40;1;0;3;31;RO316;
        132379;BOLDEŞTI-GRADIŞTEA;0;29;298;3;2;3;3;31;RO316;RO_132379
        225;JUDEŢUL IAŞI;0;22;1;40;1;0;1;24;RO213;
        95471;ORAŞ TÂRGU FRUMOS;0;22;225;2;2;1;1;24;RO213;RO_95471
        95612;ALEXANDRU I.CUZA;0;22;225;3;2;3;1;24;RO213;RO_95612
        234;JUDEŢUL ILFOV;0;23;1;40;1;0;8;25;RO322;
        102543;1 DECEMBRIE;0;23;234;3;2;3;8;25;RO322;RO_102543
        261;JUDEŢUL MUREŞ;0;26;1;40;1;0;7;28;RO125;
        114319;MUNICIPIUL TÂRGU MUREŞ;0;26;261;1;2;1;7;28;RO125;RO_114319
        341;JUDEŢUL TELEORMAN;0;34;1;40;1;0;3;36;RO317;
        151870;MUNICIPIUL ROŞIORI DE VEDE;0;34;341;4;2;1;3;36;RO317;RO_151870
        153204;MAVRODIN;0;34;341;3;2;3;3;36;RO317;RO_153204
        396;JUDEŢUL VRANCEA;0;39;1;40;1;0;2;41;RO226;
        178046;TÂMBOEŞTI;0;39;396;3;2;3;2;41;RO226;RO_178046
        403;MUNICIPIUL BUCUREŞTI;0;40;1;40;1;0;8;42;RO321;
        179132;MUNICIPIUL BUCUREŞTI;0;40;403;9;2;1;8;42;RO321;RO_179132
        179141;BUCUREŞTI SECTORUL 1;10013;40;179132;6;3;1;8;42;RO321;
        179150;BUCUREŞTI SECTORUL 2;20071;40;179132;6;3;1;8;42;RO321;
        179187;BUCUREŞTI SECTORUL 5;50341;40;179132;6;3;1;8;42;RO321;
        """;

    public static IReadOnlyList<SirutaRecord> Records() =>
        SirutaRegister.Parse(System.Text.Encoding.UTF8.GetBytes(Siruta.Replace("\r", "", StringComparison.Ordinal)));

    public static GeographyReference Create()
    {
        var records = Records();
        return new GeographyReference("RO", "TEST", "test://siruta", SirutaRegister.ToEntities(records),
            SirutaRegister.LocalityParents(records), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    public static (GeographyReference Geography, UatLocalities Localities) WithLocalities()
    {
        var geography = Create();
        return (geography, UatLocalities.FromSiruta(Records(), geography));
    }
}

public class UatNameMatcherTests
{
    private static readonly (GeographyReference Geography, UatLocalities Localities) Fixture = MatcherGeography.WithLocalities();

    private static GeoEntity County(string id) => Fixture.Geography.Matcher.ById(id)!;

    // Real names: MF "Lista entităților publice" 01.11.2026 (column E and entity names), SEAP contracts 2025 T3 (authority
    // names), MDLPA's PNRR list ("Județul ALBA prin Consiliul Județean ALBA"), census-style plain names.
    [Theory]
    [InlineData("RO121", "Comuna Ciugud", UatMatchKind.Exact, "RO_1071")]
    [InlineData("RO121", "COMUNA CIUGUD", UatMatchKind.Exact, "RO_1071")]
    [InlineData("RO121", "Municipiul Alba Iulia", UatMatchKind.Exact, "RO_1017")]
    [InlineData("RO121", "ORAS ZLATNA", UatMatchKind.Exact, "RO_1936")]
    [InlineData("RO121", "Orașul Câmpeni", UatMatchKind.Exact, "RO_1455")]
    [InlineData("RO121", "Ciugud, judetul Alba", UatMatchKind.Exact, "RO_1071")]
    [InlineData("RO121", "PRIMARIA COMUNEI GALDA DE JOS", UatMatchKind.Prefix, "RO_4366")]
    [InlineData("RO121", "UAT Comuna Ciugud", UatMatchKind.Prefix, "RO_1071")]
    [InlineData("RO121", "U.A.T. ORAŞUL ZLATNA", UatMatchKind.Prefix, "RO_1936")]
    [InlineData("RO121", "CL Ciugud", UatMatchKind.Prefix, "RO_1071")]
    [InlineData("RO121", "Consiliul Local al Comunei Unirea", UatMatchKind.Prefix, "RO_8158")]
    [InlineData("RO121", "Orasul Cimpeni", UatMatchKind.Spelling, "RO_1455")]
    [InlineData("RO421", "COMUNA TIRNOVA", UatMatchKind.Spelling, "RO_12509")]
    [InlineData("RO421", "Comuna Tarnova", UatMatchKind.Exact, "RO_12509")]
    [InlineData("RO321", "Sectorul 1 al Municipiului Bucuresti", UatMatchKind.Sector, "RO_179132")]
    [InlineData("RO321", "SECTOR 4 (PRIMARIA SECTORULUI 4 BUCURESTI)", UatMatchKind.Sector, "RO_179132")]
    [InlineData("RO321", "MUNICIPIUL BUCURESTI", UatMatchKind.Exact, "RO_179132")]
    [InlineData("RO121", "Limba", UatMatchKind.Village, "RO_1071")]
    [InlineData("RO121", "Bărăbanţ", UatMatchKind.Village, "RO_1017")]
    [InlineData("RO121", "Dumbrava", UatMatchKind.Ambiguous, null)]
    [InlineData("RO121", "Comuna Hemeius", UatMatchKind.Unmatched, null)]
    [InlineData("RO223", "Eforie Nord", UatMatchKind.Village, "RO_60455")]
    [InlineData("RO223", "Eforie Sud", UatMatchKind.Village, "RO_60455")]
    [InlineData("RO223", "Constanța", UatMatchKind.Exact, "RO_60419")]
    [InlineData("RO223", "Județul Constanța", UatMatchKind.Unmatched, null)]
    [InlineData("RO422", "Municpiul Resita", UatMatchKind.Exact, "RO_50790")]
    // Agent F's MDLPA forms (wave 15): ASCII "I" for "Â", an Excel date read back, TG/RM, "Cons. Local", "Municipiu",
    // the article, and the three names SIRUTA writes otherwise.
    [InlineData("RO121", "CL CILNIC", UatMatchKind.Spelling, "RO_4106")]
    [InlineData("RO223", "2020-08-23", UatMatchKind.Spelling, "RO_60598")]
    [InlineData("RO322", "CL 2019-12-01 00:00:00", UatMatchKind.Spelling, "RO_102543")]
    [InlineData("RO125", "Primaria Municipiului Tg. Mures", UatMatchKind.Prefix, "RO_114319")]
    [InlineData("RO125", "TG MURES", UatMatchKind.Exact, "RO_114319")]
    [InlineData("RO121", "Cons. Local Ciugud", UatMatchKind.Prefix, "RO_1071")]
    [InlineData("RO121", "Municipiu Aiud", UatMatchKind.Exact, "RO_1213")]
    [InlineData("RO317", "Municipiul Rosiorii de Vede", UatMatchKind.Spelling, "RO_151870")]
    [InlineData("RO213", "Orasul Targul Frumos", UatMatchKind.Spelling, "RO_95471")]
    [InlineData("RO213", "Comuna Alexandru Ioan Cuza", UatMatchKind.Renamed, "RO_95612")]
    [InlineData("RO223", "Mihai Kogalniceanu", UatMatchKind.Renamed, "RO_62191")]
    [InlineData("RO226", "Comuna Tamboiesti", UatMatchKind.Renamed, "RO_178046")]
    // Agent V's AEP names (wave 15).
    [InlineData("RO223", "23 AUG", UatMatchKind.Renamed, "RO_60598")]
    [InlineData("RO316", "BOLDESTI GRARDISTEA", UatMatchKind.Renamed, "RO_132379")]
    [InlineData("RO111", "CIUHOI", UatMatchKind.Renamed, "RO_28610")]
    [InlineData("RO111", "LUNGASU DE JOS", UatMatchKind.Renamed, "RO_29902")]
    [InlineData("RO317", "MOVRODIN", UatMatchKind.Renamed, "RO_153204")]
    [InlineData("RO311", "CIOFRINGENI", UatMatchKind.Spelling, "RO_15493")]
    [InlineData("RO121", "CL Ciugud (FOST CL Necunoscut)", UatMatchKind.Prefix, "RO_1071")]
    [InlineData("RO121", "CL Necunoscut (fost CL Ciugud)", UatMatchKind.Renamed, "RO_1071")]
    [InlineData("RO121", "CL Necunoscut (fost CL Dumbrava)", UatMatchKind.Unmatched, null)]
    public void Resolves_real_names_by_kind(string county, string label, UatMatchKind kind, string? uat)
    {
        var match = UatNameMatcher.Resolve(Fixture.Geography, County(county), label, Fixture.Localities);

        Assert.Equal(kind, match.Kind);
        Assert.Equal(uat, match.Uat?.Id);
    }

    [Fact]
    public void Without_localities_a_village_is_unmatched_and_a_sector_still_finds_bucharest()
    {
        Assert.Equal(UatMatchKind.Unmatched, UatNameMatcher.Resolve(Fixture.Geography, County("RO121"), "Limba", null).Kind);
        Assert.Equal("RO_179132", UatNameMatcher.Resolve(Fixture.Geography, County("RO321"), "Sectorul 5", null).Uat?.Id);
    }

    [Fact]
    public void Reports_fuzzy_matches_as_information_and_left_out_names_as_warnings_with_their_money_and_tallies_them()
    {
        var issues = new IssueLog();
        var tally = new UatMatchTally();
        UatNameMatcher.Match(Fixture.Geography, County("RO121"), "Comuna Ciugud", issues, Fixture.Localities, tally, 100);
        UatNameMatcher.Match(Fixture.Geography, County("RO121"), "Orasul Cimpeni", issues, Fixture.Localities, tally, 50);
        UatNameMatcher.Match(Fixture.Geography, County("RO121"), "Limba", issues, Fixture.Localities, tally, 25);
        UatNameMatcher.Match(Fixture.Geography, County("RO121"), "Dumbrava", issues, Fixture.Localities, tally, 10);
        UatNameMatcher.Match(Fixture.Geography, County("RO121"), "Comuna Hemeius", issues, Fixture.Localities, tally, 1234.4);

        Assert.Equal(2, issues.Issues.Count(i => i.Code == "geo.fuzzy_match" && i.Severity == IssueSeverity.Info));
        Assert.Contains(issues.Issues, i => i.Code == "geo.ambiguous" && i.Severity == IssueSeverity.Warning && i.Message.Contains("10 lei", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "geo.unmatched" && i.Message.Contains("1,234 lei", StringComparison.Ordinal));
        Assert.Equal("1 exact (100 lei), 1 spelling (50 lei), 1 village (25 lei), 1 ambiguous (10 lei), 1 unmatched (1,234 lei)", tally.Summary(withMoney: true));
        tally.Report(issues, "Test", withMoney: false);
        Assert.Contains(issues.Issues, i => i.Code == "geo.match_tally" && i.Message.StartsWith("Test: 5 names matched as 1 exact, 1 spelling", StringComparison.Ordinal));
    }

    [Fact]
    public void The_four_argument_match_keeps_its_behaviour()
    {
        var issues = new IssueLog();

        var match = UatNameMatcher.Match(Fixture.Geography, County("RO121"), "Orasul Cimpeni", issues);

        Assert.Null(match.Entity);
        Assert.Contains(issues.Issues, i => i.Code == "geo.unmatched");
        Assert.Equal("RO_1071", UatNameMatcher.Match(Fixture.Geography, County("RO121"), "CIUGUD", new IssueLog()).Entity?.Id);

        // The other sources' aliases are read only by the new overload.
        Assert.Null(UatNameMatcher.Match(Fixture.Geography, County("RO317"), "MOVRODIN", new IssueLog()).Entity);
    }

    [Theory]
    [InlineData("PRIMARIA COMUNEI LUDESTI", "LUDESTI", "comună", true)]
    [InlineData("COMUNA CIUGUD", "CIUGUD", "comună", false)]
    [InlineData("CONSILIUL LOCAL AL MUNICIPIULUI ALBA IULIA", "ALBA IULIA", "municipiu", true)]
    [InlineData("U A T ORASUL ZLATNA", "ZLATNA", "oraș", true)]
    [InlineData("ORASU NOU", "ORASU NOU", null, false)]
    [InlineData("SASCUT JUDETUL BACAU", "SASCUT", null, false)]
    [InlineData("", "", null, false)] // an empty locality (ANAF, wave 24) used to throw
    [InlineData("CIUGUD", "CIUGUD", null, false)]
    public void Strips_types_forms_and_a_trailing_county(string key, string core, string? type, bool form)
    {
        Assert.Equal((core, type, form), UatNameMatcher.StripForms(key));
    }

    // Names of the MF list (01.11.2026) against SIRUTA's: the article or final vowel differs, and a/i.
    [Theory]
    [InlineData("Sfantul Gheorghe", "SFÂNTU GHEORGHE")]
    [InlineData("Rosiorii de Vede", "ROŞIORI DE VEDE")]
    [InlineData("Lipov", "LIPOVU")]
    [InlineData("Tirgsorul Vechi", "TÂRGŞORU VECHI")]
    [InlineData("Vartoapele", "VÂRTOAPE")]
    [InlineData("Hemeiusi", "HEMEIUŞ")]
    public void The_article_key_reads_names_with_or_without_their_article(string source, string siruta)
    {
        Assert.Equal(UatNameMatcher.ArticleKey(siruta), UatNameMatcher.ArticleKey(source));
    }

    [Theory]
    [InlineData("Județul ALBA prin Consiliul Județean ALBA", true)]
    [InlineData("JUDETUL ILFOV", true)]
    [InlineData("CONSILIUL JUDETEAN HARGHITA-DIRECTIA JUDETEANA DE EVIDENTA A PERSOANELOR", true)]
    [InlineData("COMUNA CIUGUD", false)]
    public void Recognises_county_councils(string label, bool council)
    {
        Assert.Equal(council, UatNameMatcher.IsCountyCouncil(label));
    }

    [Fact]
    public void Indexes_only_localities_of_published_uats()
    {
        Assert.Equal(13, Fixture.Localities.Count);
        Assert.Equal(["RO_1936", "RO_7099", "RO_8158"], Fixture.Localities.UatsWithLocality("RO121", "DUMBRAVA").Order());
    }
}
