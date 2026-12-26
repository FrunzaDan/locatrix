using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Countries.RO.Geography;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

public class AepVoteChoiceTests
{
    // Real rows of prezenta.roaep.ro "prezidentiale18052025/data/csv/sicpv/pv_part_cntry_prsd.csv" (read 2026-12-21), columns
    // that are not read cut: two Alba Iulia stations, a Bucharest sector 1 station, a station abroad; the last is made up.
    private const string Presidential2025 =
        "﻿precinct_county_nce,precinct_county_name,precinct_name,precinct_nr,uat_name,uat_siruta,a,b,c,d,e,f,\"GEORGE-NICOLAE SIMION-voturi\",\"NICUȘOR-DANIEL DAN-voturi\"\n" +
        "1,ALBA,\"CENTRUL DE ZI PENTRU PERSOANE VÂRSTNICE\",1,\"MUNICIPIUL ALBA IULIA\",1017,1777,1144,1127,17,1800,656,356,771\n" +
        "1,ALBA,\"ŞCOALA GIMNAZIALĂ „VASILE GOLDIŞ”\",2,\"MUNICIPIUL ALBA IULIA\",1017,985,696,690,6,1100,404,214,476\n" +
        "42,\"MUNICIPIUL BUCUREŞTI\",\"LICEUL TEORETIC ”NICOLAE IORGA”\",1,\"BUCUREŞTI SECTORUL 1\",179141,1306,633,625,8,1040,407,176,449\n" +
        "43,STRĂINĂTATE,PRETORIA,1,\"AFRICA DE SUD\",9999,0,104,104,0,400,296,31,73\n" +
        "1,ALBA,\"NOWHERE\",900,\"COMUNA NOWHERE\",777777,10,10,10,0,20,10,4,6\n";

    // Real rows of "europarlamentare09062024/data/csv/sicpv/pv_final_cntry_eup.csv" (read 2026-12-21): two Alba Iulia
    // stations and one abroad. The four independents' columns hold their names in the file; placeholders stand in for them.
    private const string European2024 =
        "﻿precinct_county_nce,precinct_county_name,precinct_name,precinct_nr,uat_name,uat_siruta,a,b,c,d,e,f,\"PARTIDUL PATRIOȚILOR-voturi\",\"PARTIDUL UMANIST SOCIAL LIBERAL-voturi\",\"ALIANȚA DREAPTA UNITĂ USR - PMP - FORȚA DREPTEI-voturi\",\"PLACEHOLDER UNU-voturi\",\"ROMÂNIA SOCIALISTĂ-voturi\",\"PLACEHOLDER DOI-voturi\",\"PARTIDUL REÎNNOIM PROIECTUL EUROPEAN AL ROMÂNIEI-voturi\",\"ALIANȚA AUR-voturi\",\"PARTIDUL DIASPORA UNITĂ-voturi\",\"UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA-voturi\",\"PARTIDUL ALTERNATIVA DREAPTĂ-voturi\",\"PARTIDUL ROMÂNIA MARE-voturi\",\"PARTIDUL S.O.S. ROMÂNIA-voturi\",\"ALIANȚA ELECTORALĂ PSD PNL-voturi\",\"PLACEHOLDER TREI-voturi\",\"PLACEHOLDER PATRU-voturi\"\n" +
        "1,ALBA,\"CENTRUL DE ZI PENTRU PERSOANE VÂRSTNICE\",1,\"MUNICIPIUL ALBA IULIA\",1017,1747,891,1998,1107,857,34,5,9,79,2,6,30,44,180,30,18,9,7,34,374,8,22\n" +
        "1,ALBA,\"ŞCOALA GIMNAZIALĂ „VASILE GOLDIŞ”\",2,\"MUNICIPIUL ALBA IULIA\",1017,995,446,1100,654,430,16,1,2,44,4,2,13,25,70,9,20,3,0,12,210,2,13\n" +
        "43,STRĂINĂTATE,\"PRETORIA - AMBASADĂ\",1,\"AFRICA DE SUD\",9999,0,58,398,340,56,2,0,4,16,0,0,0,6,2,1,0,2,1,4,17,0,3\n";

    private static AepVoteFile File(string type, string year, string round = "") =>
        AepVoteElections.Files[type].Single(f => f.Election.Year == year && f.Election.Round == round);

    private static (List<Observation> Observations, AepTurnoutResult Result) Build(string text, string type, AepVoteFile file, BuildContext context)
    {
        var votes = AepVoteReader.Read(AepTurnout.Rows(Encoding.UTF8.GetBytes(text), xls: false), type, file, context.Issues, "test");
        var result = AepTurnout.AddUp(votes.Stations, context, "test", votes: true);
        var prefix = file.Election.Round.Length > 0 ? file.Election.Round + "_" : "";
        return (AepVoteChoiceBuilder.Observations(result, votes.Slugs, prefix, file.Election.Year, context), result);
    }

    [Fact]
    public void Adds_up_each_candidates_votes_per_uat_with_shares_and_leaves_stations_abroad_out()
    {
        var context = CountyFixtures.Context();

        var (observations, result) = Build(Presidential2025, "presidential", File("presidential", "2025", "r2"), context);

        Assert.Equal(1127 + 690, CountyFixtures.Value(observations, "r2_valid_votes", "RO_1017", "2025"));
        Assert.Equal(771 + 476, CountyFixtures.Value(observations, "r2_dan_votes", "RO_1017", "2025"));
        Assert.Equal(Math.Round(1247.0 / 1817 * 100, 2), CountyFixtures.Value(observations, "r2_dan_share", "RO_1017", "2025"));
        Assert.Equal(Math.Round(570.0 / 1817 * 100, 2), CountyFixtures.Value(observations, "r2_simion_share", "RO_1017", "2025"));
        Assert.Equal(449, CountyFixtures.Value(observations, "r2_dan_votes", "RO_179132", "2025"));
        // The country is its own stations: the 104 votes abroad are not in it.
        Assert.Equal(1817 + 625, CountyFixtures.Value(observations, "r2_valid_votes", "RO", "2025"));
        Assert.Equal(104, result.Abroad.Voters);
        var unplaced = Assert.Single(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched);
        Assert.Contains("SIRUTA 777777 matches no UAT; its 1 stations (10 valid votes)", unplaced.Message, StringComparison.Ordinal);
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.stations_abroad" && i.Message.Contains("1 stations abroad (104 valid votes)", StringComparison.Ordinal));
        Assert.Equal(IssueSeverity.Info, Assert.Single(context.Issues.Issues, i => i.Code == "source.votes_total").Severity);
    }

    [Fact]
    public void Adds_up_the_independents_of_a_european_ballot_and_their_names_reach_nothing()
    {
        var context = CountyFixtures.Context();

        var (observations, _) = Build(European2024, "european", File("european", "2024"), context);

        Assert.Equal(857 + 430, CountyFixtures.Value(observations, "valid_votes", "RO_1017", "2024"));
        Assert.Equal(2 + 30 + 8 + 22 + 4 + 13 + 2 + 13, CountyFixtures.Value(observations, "independents_votes", "RO_1017", "2024"));
        Assert.Equal(5 + 6 + 9 + 1 + 2 + 3, CountyFixtures.Value(observations, "other_votes", "RO_1017", "2024"));
        Assert.Equal(584, CountyFixtures.Value(observations, "psd_pnl_votes", "RO_1017", "2024"));
        var parts = observations.Where(o => o.GeoId == "RO_1017" && o.IndicatorId.EndsWith("_votes", StringComparison.Ordinal) && o.IndicatorId != "valid_votes");
        Assert.Equal(1287, parts.Sum(o => o.Value));
        Assert.DoesNotContain(context.Issues.Issues, i => (i.Message + i.Context).Contains("PLACEHOLDER", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(observations, o => o.IndicatorId.Contains("placeholder", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void A_column_on_no_list_stops_the_build_without_naming_it()
    {
        var file = File("european", "2024") with { UnmarkedIndependents = 3 };

        var error = Assert.Throws<InvalidDataException>(() => Build(European2024, "european", file, CountyFixtures.Context()));

        Assert.Contains("4 columns are on no list of competitors (3 expected, the independents'): columns 16, 18, 27, 28", error.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("PLACEHOLDER", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_competitor_not_on_a_places_ballot_has_no_value_and_one_without_votes_has_zero()
    {
        // The layout of "rezultate-finale-vot-sectie-cd.csv" (2020): a blank cell where a competitor did not stand in the
        // county. Counts made up, independents' names replaced, most parties cut.
        const string Text =
            "Numar circumscriptie;Denumire circumscriptie;Număr secție de votare;UAT;UAT_SIRUTA;e;f;g;PARTIDUL SOCIAL DEMOCRAT;PARTIDUL ROMÂNIA MARE;PARTIDUL NAȚIONAL ȚĂRĂNESC MANIU-MIHALACHE;PLACEHOLDER UNU-CANDIDAT INDEPENDENT;PLACEHOLDER DOI-CANDIDAT INDEPENDENT\r\n" +
            "1;ALBA;1;MUNICIPIUL ALBA IULIA;1017;100;0;0;80;;0;20;\r\n" +
            "42;MUNICIPIUL BUCUREŞTI;1;BUCUREŞTI SECTORUL 1;179141;50;0;0;40;10;;;\r\n";
        var file = File("parliamentary", "2020") with { OnBallot = ["psd", "prm"] };
        var context = CountyFixtures.Context();

        var (observations, _) = Build(Text, "parliamentary", file, context);

        Assert.Null(CountyFixtures.Value(observations, "prm_votes", "RO_1017", "2020"));
        Assert.Null(CountyFixtures.Value(observations, "prm_share", "RO121", "2020"));
        Assert.Equal(20, CountyFixtures.Value(observations, "prm_share", "RO_179132", "2020"));
        Assert.Equal(0, CountyFixtures.Value(observations, "other_share", "RO_1017", "2020"));
        Assert.Equal(20, CountyFixtures.Value(observations, "independents_share", "RO_1017", "2020"));
        Assert.Null(CountyFixtures.Value(observations, "independents_share", "RO_179132", "2020"));
        Assert.Equal(Math.Round(10.0 / 150 * 100, 2), CountyFixtures.Value(observations, "prm_share", "RO", "2020"));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Message.Contains("PLACEHOLDER", StringComparison.Ordinal));
        Assert.Equal("PNȚMM", AepCompetitors.ByName("parliamentary")["PARTIDUL NATIONAL TARANESC MANIU MIHALACHE"].Shown);
    }

    [Fact]
    public void Reads_the_2012_file_with_a_row_per_candidate_by_party_and_never_a_candidates_name()
    {
        // Real layout and first station of "rezultatenivelsectieparlamentare2012.csv" (data.gov.ro), candidates' names replaced;
        // the last row's party ("NULL", a candidate without one) and votes are made up.
        const string Text =
            "numeCircumscriptie;numarSectie;Localitate;numeTipColegiu;TotalVoturiValabilExprimateLaNivelSectie;NumeCandidat;numeCompetitor;VoturiCandidat\r\n" +
            "ALBA;1;MUNICIPIUL ALBA IULIA;CAMERA DEPUTATILOR;568;PLACEHOLDER A;UNIUNEA SOCIAL LIBERALĂ;357\r\n" +
            "ALBA;1;MUNICIPIUL ALBA IULIA;CAMERA DEPUTATILOR;568;PLACEHOLDER B;ALIANŢA ROMÂNIA DREAPTĂ;205\r\n" +
            "ALBA;1;MUNICIPIUL ALBA IULIA;SENAT;669;PLACEHOLDER C;UNIUNEA SOCIAL LIBERALĂ;360\r\n" +
            "ALBA;1;MUNICIPIUL ALBA IULIA;CAMERA DEPUTATILOR;568;PLACEHOLDER D;NULL;5\r\n";
        var context = CountyFixtures.Context();

        var (observations, _) = Build(Text, "parliamentary", File("parliamentary", "2012"), context);

        Assert.Equal(567, CountyFixtures.Value(observations, "valid_votes", "RO_1017", "2012"));
        Assert.Equal(357, CountyFixtures.Value(observations, "usl_votes", "RO_1017", "2012"));
        Assert.Equal(5, CountyFixtures.Value(observations, "independents_votes", "RO_1017", "2012"));
        Assert.Null(CountyFixtures.Value(observations, "ppdd_votes", "RO_1017", "2012"));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Message.Contains("PLACEHOLDER", StringComparison.Ordinal));
        // The file's 568 valid votes against the 567 of the rows: said, the sum published.
        var check = Assert.Single(context.Issues.Issues, i => i.Code == "source.votes_total");
        Assert.Equal(IssueSeverity.Warning, check.Severity);
        Assert.Contains("1 of 1 stations differ", check.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_the_senates_rows_of_the_same_2012_file()
    {
        const string Text =
            "numeCircumscriptie;numarSectie;Localitate;numeTipColegiu;TotalVoturiValabilExprimateLaNivelSectie;NumeCandidat;numeCompetitor;VoturiCandidat\r\n" +
            "ALBA;1;MUNICIPIUL ALBA IULIA;CAMERA DEPUTATILOR;568;PLACEHOLDER A;UNIUNEA SOCIAL LIBERALĂ;357\r\n" +
            "ALBA;1;MUNICIPIUL ALBA IULIA;SENAT;360;PLACEHOLDER C;UNIUNEA SOCIAL LIBERALĂ;360\r\n";

        var (observations, _) = Build(Text, "senate", File("senate", "2012"), CountyFixtures.Context());

        Assert.Equal(360, CountyFixtures.Value(observations, "usl_votes", "RO_1017", "2012"));
    }

    [Fact]
    public void Reads_the_coded_2019_candidates_through_the_legend()
    {
        // Real rows of "prezidentiale10112019/data/pv/csv/pv_RO_PRSD_FINAL.csv" (read 2026-12-21).
        const string Text =
            "\"Cod birou electoral\",Județ,Uat,Siruta,Localitate,Secție,Nr,Tip,Versiune,a,b,b1,b2,b3,c,d,e,f,g1,g2,g3,g4,g5,g6,g7,g8,g9,g10,g11,g12,g13,g14\n" +
            "1,ALBA,\"MUNICIPIUL ALBA IULIA\",1017,\"ALBA IULIA\",\"CENTRUL DE ZI\",1,\"Alegeri Prezidentiale\",1,1618,930,880,50,0,919,11,1700,770,407,80,134,9,158,1,2,3,5,65,2,32,9,12\n" +
            "1,ALBA,\"MUNICIPIUL ALBA IULIA\",1017,\"ALBA IULIA\",\"SCOALA\",2,\"Alegeri Prezidentiale\",1,1032,599,527,72,0,594,5,1100,501,271,51,89,14,80,1,2,2,2,54,0,19,6,3\n";

        var (observations, _) = Build(Text, "presidential", File("presidential", "2019", "r1"), CountyFixtures.Context());

        Assert.Equal(407 + 271, CountyFixtures.Value(observations, "r1_iohannis_votes", "RO_1017", "2019"));
        Assert.Equal(158 + 80, CountyFixtures.Value(observations, "r1_dancila_votes", "RO_1017", "2019"));
        Assert.Equal(1 + 2 + 3 + 5 + 2 + 9 + 1 + 2 + 2 + 2 + 0 + 6, CountyFixtures.Value(observations, "r1_other_votes", "RO_1017", "2019"));
        Assert.Equal(1513, CountyFixtures.Value(observations, "r1_valid_votes", "RO_1017", "2019"));
    }

    [Theory]
    [InlineData("presidential", new[] { "r1_simion_share", "r1_dan_votes", "r2_dan_share", "r2_simion_share", "r1_other_share", "r1_valid_votes", "r2_valid_votes" })]
    [InlineData("parliamentary", new[] { "psd_share", "aur_share", "pnl_share", "usr_share", "udmr_share", "sos_share", "pot_share", "independents_share", "other_votes", "valid_votes" })]
    [InlineData("senate", new[] { "psd_share", "usl_votes", "usr_plus_share", "drept_share", "independents_votes", "valid_votes" })]
    [InlineData("european", new[] { "psd_pnl_share", "udmr_share", "sos_share", "independents_votes", "valid_votes" })]
    public void Every_indicator_is_civic_without_direction_and_the_votes_are_parts_of_the_valid_votes(string type, string[] expected)
    {
        var builder = new AepVoteChoiceBuilder(type);
        var indicators = AepVoteChoiceBuilder.Indicators(type);

        Assert.Equal($"ro-vote-{type}", builder.DatasetId);
        Assert.Equal(indicators.Count, indicators.Select(i => i.Id).Distinct().Count());
        Assert.All(expected, id => Assert.Contains(indicators, i => i.Id == id));
        Assert.All(indicators, i => Assert.Equal((IndicatorSensitivity.Civic, null, null), (i.Sensitivity, i.Direction, i.Categories)));
        foreach (var share in indicators.Where(i => i.Id.EndsWith("_share", StringComparison.Ordinal)))
        {
            Assert.Equal((Aggregation.None, "%", null), (share.Aggregation, share.Unit, share.PartOf));
            var votes = Assert.Single(indicators, i => i.Id == share.Id[..^"share".Length] + "votes");
            Assert.EndsWith("valid_votes", votes.PartOf, StringComparison.Ordinal);
        }

        var range = Assert.Single(builder.Checks.Ranges);
        Assert.Equal((0d, 100d), (range.Min, range.Max));
        Assert.Equal(indicators.Where(i => i.Aggregation == Aggregation.None).Select(i => i.Id), range.Indicators);
        Assert.Equal([(GeoLevels.Lau, GeoLevels.Nuts3), (GeoLevels.Nuts3, GeoLevels.Country)], builder.Checks.SumsTo.Select(s => (s.From, s.To)));
    }

    [Fact]
    public void Persons_are_named_on_presidential_ballots_only_and_every_slug_on_a_ballot_is_listed()
    {
        foreach (var (type, files) in AepVoteElections.Files)
        {
            var own = AepCompetitors.Of(type).Where(c => c.Slug != AepCompetitors.Other).Select(c => c.Slug).ToList();
            Assert.Equal(own.Count, own.Distinct().Count());
            Assert.Equal(own.Order(), files.SelectMany(f => f.OnBallot).Distinct().Order());
            Assert.Equal(files.Count, files.Select(f => (f.Election.Round, f.Election.Year)).Distinct().Count());
            Assert.Equal(type == "presidential", files.All(f => !f.HasIndependents));
        }

        // No party list holds a presidential candidate, and no shown party name holds a person's.
        var candidates = AepCompetitors.ByName("presidential").Keys.ToHashSet();
        foreach (var type in new[] { "parliamentary", "european" })
        {
            Assert.DoesNotContain(AepCompetitors.ByName(type).Keys, candidates.Contains);
            Assert.All(AepVoteChoiceBuilder.Indicators(type), i => Assert.DoesNotContain("Diaconescu", i.Name + i.Description, StringComparison.OrdinalIgnoreCase));
        }
    }

    [Fact]
    public void Warns_when_a_competitors_line_does_not_follow_the_one_percent_rule()
    {
        var issues = new IssueLog();
        var own = AepCompetitors.Parliamentary.First(c => c.Slug == "psd");
        var other = AepCompetitors.Parliamentary.First(c => c.Slug == AepCompetitors.Other);

        AepVoteChoiceBuilder.CheckOwnLines([(own, "a", 0.4), (own, "b", 1.0), (other, "a", 0.99)], issues, "ro-vote-parliamentary");
        Assert.Empty(issues.Issues);

        AepVoteChoiceBuilder.CheckOwnLines([(own, "a", 0.4), (other, "a", 1.2)], issues, "ro-vote-parliamentary");
        Assert.Equal(2, issues.Issues.Count);
    }
}
