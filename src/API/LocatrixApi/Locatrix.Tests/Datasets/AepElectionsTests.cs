using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Datasets;

public class AepTurnoutTests
{
    // Real rows of "rezultate-finale-vot-sectie-cd.csv" (parliament 2020, data.gov.ro, read 2026-12-04), party columns cut:
    // two Alba Iulia stations, a Bucharest sector 1 station and a station abroad (SIRUTA 9999).
    private const string Parliament2020 =
        "﻿Numar circumscriptie;Denumire circumscriptie;Instituție secție de votare;Număr secție de votare;UAT;UAT_SIRUTA;a;a1;a2;a3;b;b1;b2;b3;c;d;e;f;g\r\n" +
        "1;ALBA;CENTRUL DE ZI PENTRU PERSOANE VÂRSTNICE;1;MUNICIPIUL ALBA IULIA;1017;1660;1635;22;3;659;634;22;3;1800;1141;649;7;3\r\n" +
        "1;ALBA;ŞCOALA GIMNAZIALĂ „VASILE GOLDIŞ”;2;MUNICIPIUL ALBA IULIA;1017;1034;1019;15;0;376;361;15;0;1110;734;370;5;1\r\n" +
        "42;MUNICIPIUL BUCUREŞTI;LICEUL TEORETIC;1;BUCUREŞTI SECTORUL 1;179141;1300;1290;10;0;600;590;10;0;1400;800;595;5;0\r\n" +
        "43;STRĂINĂTATE;KABUL;1;AFGANISTAN;9999;68;0;68;0;68;0;68;0;600;532;68;0;0\r\n";

    // Real rows of prezenta.roaep.ro "prezidentiale18052025/data/csv/simpv/presence_now.csv" (read 2026-12-04), age columns cut:
    // Alba Iulia (UAT code 1017), a postal-vote bureau and a station abroad (SR).
    private const string Presence2025 =
        "﻿Judet,UAT,Localitate,Siruta,\"Nr sectie de votare\",\"Nume sectie de votare\",Mediu,\"Înscriși pe liste permanente\",LP,LS,LSC,UM,LT\n" +
        "AB,\"MUNICIPIUL ALBA IULIA\",\"ALBA IULIA\",1017,1,\"CENTRUL DE ZI PENTRU PERSOANE VÂRSTNICE\",U,1777,1061,83,0,0,1144\n" +
        "AB,\"MUNICIPIUL ALBA IULIA\",\"ALBA IULIA\",1017,2,\"ŞCOALA GIMNAZIALĂ „VASILE GOLDIŞ”\",U,985,567,130,0,0,697\n" +
        "SR,ROMANIA,BUCUREȘTI,9999,1,\"BIROUL ELECTORAL PENTRU VOTUL PRIN CORESPONDENȚĂ NR. 1\",U,0,0,0,2691,0,2691\n" +
        "SR,\"AFRICA DE SUD\",PRETORIA,9999,1,PRETORIA,U,0,0,104,0,0,104\n";

    // Real rows of "rezultateromania.csv" (European Parliament 2019): names, no SIRUTA; Bucharest's sector as the circumscription.
    private const string Ep2019 =
        "﻿\"Cod birou electoral\",Județ,Uat,Localitate,Secție,Nr,Tip,a,a1,a2,b,b1,b2,b3,c,d,e,f,h,i\n" +
        "1,ALBA,\"MUNICIPIUL ALBA IULIA\",\"ALBA IULIA\",\"CENTRUL DE ZI PENTRU PERSOANE VÂRSTNICE\",1,Europarlamentare,1612,1612,0,946,901,0,45,1646,700,931,15,0,0\n" +
        "42,\"SECTOR 1\",\"MUNICIPIUL BUCUREŞTI\",\"BUCUREŞTI SECTORUL 1\",\"LICEUL TEORETIC ”NICOLAE IORGA”\",1,Europarlamentare,1312,1312,0,880,701,0,179,1560,680,868,12,\"FARA CAZURI SPECIALE\",INTACTA\n" +
        "1,ALBA,\"COMUNA NOWHERE\",\"NOWHERE\",\"SCOALA\",500,Europarlamentare,100,100,0,50,50,0,0,100,50,50,0,0,0\n";

    private static IReadOnlyList<string[]> Rows(string text) => [.. AepTurnout.Rows(Encoding.UTF8.GetBytes(text), xls: false)];

    [Fact]
    public void Adds_up_stations_per_uat_by_siruta_with_bucharest_sectors_and_keeps_stations_abroad_apart()
    {
        var context = CountyFixtures.Context();
        var layout = new AepStationLayout(false, "Denumire circumscriptie", "UAT_SIRUTA", null, "Număr secție de votare", "a1", "b");

        var stations = AepTurnout.ReadStations(Rows(Parliament2020), layout, context.Issues, "test");
        var result = AepTurnout.AddUp(stations, context, "test");
        var observations = AepTurnout.Observations(result, "registered", "voters", "turnout", "2020", context);

        Assert.Equal(4, stations.Count);
        Assert.Equal(1635 + 1019, CountyFixtures.Value(observations, "registered", "RO_1017", "2020"));
        Assert.Equal(659 + 376, CountyFixtures.Value(observations, "voters", "RO_1017", "2020"));
        Assert.Equal(Math.Round(1035.0 / 2654 * 100, 2), CountyFixtures.Value(observations, "turnout", "RO_1017", "2020"));
        Assert.Equal(600, CountyFixtures.Value(observations, "voters", "RO_179132", "2020"));
        Assert.Equal(1035, CountyFixtures.Value(observations, "voters", "RO121", "2020"));
        // The country is the sum of the UATs: the 68 voters abroad are not in it.
        Assert.Equal(1635, CountyFixtures.Value(observations, "voters", "RO", "2020"));
        Assert.Equal(68, result.Abroad.Voters);
        Assert.Equal(1703, result.FileTotal.Voters);
    }

    [Fact]
    public void Reads_aeps_presence_files_with_turnout_as_all_lists_over_the_permanent_lists()
    {
        var context = CountyFixtures.Context();
        var layout = new AepStationLayout(false, "Judet", "Siruta", null, "Nr sectie de votare", "Înscriși pe liste permanente", "LT");

        var stations = AepTurnout.ReadStations(Rows(Presence2025), layout, context.Issues, "test");
        var result = AepTurnout.AddUp(stations, context, "test");
        var observations = AepTurnout.Observations(result, "r2_registered", "r2_voters", "r2_turnout", "2025", context);

        Assert.Equal(2762, CountyFixtures.Value(observations, "r2_registered", "RO_1017", "2025"));
        Assert.Equal(1841, CountyFixtures.Value(observations, "r2_voters", "RO_1017", "2025"));
        Assert.Equal(66.65, CountyFixtures.Value(observations, "r2_turnout", "RO_1017", "2025"));
        Assert.Equal(2, result.AbroadStations);
        Assert.Equal(2795, result.Abroad.Voters);
    }

    [Fact]
    public void Matches_names_when_a_file_has_no_siruta_and_reports_a_name_that_matches_no_uat()
    {
        var context = CountyFixtures.Context();
        var layout = new AepStationLayout(false, "Județ", null, "Uat", "Nr", "a1", "b");

        var stations = AepTurnout.ReadStations(Rows(Ep2019), layout, context.Issues, "test");
        var result = AepTurnout.AddUp(stations, context, "test");
        var observations = AepTurnout.Observations(result, "registered", "voters", "turnout", "2019", context);

        Assert.Equal(946, CountyFixtures.Value(observations, "voters", "RO_1017", "2019"));
        Assert.Equal(880, CountyFixtures.Value(observations, "voters", "RO_179132", "2019"));
        Assert.Equal(1, result.UnplacedStations);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("NOWHERE", StringComparison.Ordinal) && i.Message.Contains("50 voters", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_one_station_once_in_files_with_a_row_per_competitor_and_only_the_ballot_asked_for()
    {
        // Real layout of the 2020 locals file (bd_sectii): a row per ballot and competitor; competitors replaced by placeholders.
        const string Locals =
            "﻿Tip;county_nce;county_name;nr_sv;den_sv;uat_name;uat_siruta;a;a1;a2;a3;a4;b;b1;b2;b3;b4;c;d;e;f;Competitor;VVE\r\n" +
            "CJ;1;ALBA;1;CENTRUL DE ZI;MUNICIPIUL ALBA IULIA;1017;1663;1642;11;10;0;666;656;0;10;0;648;18;1804;1138;PARTIDUL A;34\r\n" +
            "P;1;ALBA;1;CENTRUL DE ZI;MUNICIPIUL ALBA IULIA;1017;1663;1642;11;10;0;667;657;0;10;0;650;17;1804;1137;PARTIDUL A;300\r\n" +
            "P;1;ALBA;1;CENTRUL DE ZI;MUNICIPIUL ALBA IULIA;1017;1663;1642;11;10;0;667;657;0;10;0;650;17;1804;1137;PARTIDUL B;350\r\n";
        var context = CountyFixtures.Context();
        var layout = new AepStationLayout(false, "county_name", "uat_siruta", null, "nr_sv", "a1", "b", [("Tip", "P")]);

        var stations = AepTurnout.ReadStations(Rows(Locals), layout, context.Issues, "test");

        var station = Assert.Single(stations);
        Assert.Equal(667, station.Voters);
        Assert.Equal(1642, station.Registered);
    }

    [Fact]
    public void Decodes_utf16_files_of_2012_and_2016()
    {
        var bytes = new byte[] { 0xFF, 0xFE }.Concat(Encoding.Unicode.GetBytes("a,b\r\n1,2\r\n")).ToArray();

        Assert.Equal("a,b\r\n1,2\r\n", AepTurnout.Decode(bytes));
    }

    [Fact]
    public void Finds_aeps_national_totals_in_its_list_of_elections()
    {
        // Real entry of prezenta.roaep.ro/history/data/json/elections.json (read 2026-12-04), cut to the fields read.
        const string Json = """[{"id":31,"link":"https://prezenta.roaep.ro/prezidentiale18052025/","initial_count_lp":17988218,"LT":11641866,"presence":64.72}]""";

        var totals = AepTurnoutBuilder.FindTotals(Encoding.UTF8.GetBytes(Json), "prezidentiale18052025");

        Assert.Equal((11641866d, (double?)17988218d, 64.72), totals);
        Assert.Null(AepTurnoutBuilder.FindTotals(Encoding.UTF8.GetBytes(Json), "parlamentare01122024"));

        // The 2019 entries (prezenta.bec.ro links) have no count of the permanent lists.
        const string Json2019 = """[{"id":7,"link":"https://prezenta.bec.ro/prezidentiale10112019","LT":9359036,"presence":47.66}]""";
        Assert.Equal((9359036d, (double?)null, 47.66), AepTurnoutBuilder.FindTotals(Encoding.UTF8.GetBytes(Json2019), "prezidentiale10112019"));
    }

    [Fact]
    public void Every_turnout_indicator_is_civic_with_no_direction_and_every_election_type_has_files()
    {
        foreach (var (type, files) in AepElections.Turnout)
        {
            Assert.NotEmpty(files);
            foreach (var indicator in AepTurnoutBuilder.Indicators(type, files))
            {
                Assert.Equal(IndicatorSensitivity.Civic, indicator.Sensitivity);
                Assert.Null(indicator.Direction);
            }

            // One value per round and year.
            Assert.Equal(files.Count, files.Select(f => (f.Round, f.Year)).Distinct().Count());
        }
    }
    // Names as AEP's files write them (2012 locals and parliament, 2018–2019 files), matched through the shared matcher
    // with SIRUTA's localities: no private alias list (wave 16).
    [Theory]
    [InlineData("RO311", "CIOFRINGENI", "RO_15493")]
    [InlineData("RO223", "23 AUG", "RO_60598")]
    [InlineData("RO111", "LUNGASU DE JOS", "RO_29902")]
    [InlineData("RO316", "BOLDESTI GRARDISTEA", "RO_132379")]
    [InlineData("RO121", "COMUNA CIUGUD", "RO_1071")]
    [InlineData("RO121", "LIMBA", "RO_1071")]
    [InlineData("RO321", "BUCUREŞTI SECTORUL 1", "RO_179132")]
    [InlineData("RO321", "SECTORUL 5", "RO_179132")]
    [InlineData("RO121", "BĂRĂBAN_", "RO_1017")]
    [InlineData("RO121", "COMUNA NOWHERE", null)]
    public void Matches_aep_names_through_the_shared_matcher_and_reports_non_exact_matches(string county, string label, string? uat)
    {
        var (geography, localities) = Countries.MatcherGeography.WithLocalities();
        var context = new BuildContext(null!, geography, new IssueLog());

        var match = AepTurnout.MatchUatName(context, geography.Matcher.ById(county)!, label, localities);

        Assert.Equal(uat, match?.Id);
        if (label is "CIOFRINGENI" or "23 AUG" or "LIMBA" or "BĂRĂBAN_")
        {
            Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoFuzzyMatch && i.Message.Contains(label, StringComparison.Ordinal));
        }
    }

    [Fact]
    public void A_dumbrava_of_three_uats_is_ambiguous_reported_and_left_out()
    {
        var (geography, localities) = Countries.MatcherGeography.WithLocalities();
        var context = new BuildContext(null!, geography, new IssueLog());

        Assert.Null(AepTurnout.MatchUatName(context, geography.Matcher.ById("RO121")!, "DUMBRAVA", localities));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoAmbiguous && i.Message.Contains("DUMBRAVA", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_the_2012_parliament_file_once_per_station_from_the_chamber_rows_and_matches_names()
    {
        // Real layout and counts of "rezultatenivelsectieparlamentare2012.csv" (data.gov.ro, read 2026-12-05): a row per
        // station, chamber and candidate; candidate names replaced by placeholders; the second station's counts are made up.
        const string Parliament2012 =
            "﻿numarCircumscriptie;numeCircumscriptie;numarSectie;Localitate;numarColegiu;numeTipColegiu;NrAlegatoriListe;NrAlegatoriListePermanent;NrAlegatoriListeSuplimentare;NrAlegatoriUrnaSpeciala;NrAlegatoriPrezentatiLaUrne;NrAlegatoriPrezentiLaUrneListaPermanenta;NrAlegatoriPrezentiLaUrneListaSuplimentara;NrAlegatoriPrezentiLaUrneListaSpeciala;NrBuletineVotPrimite;NrBuletineVotAnulate;TotalVoturiValabilExprimateLaNivelSectie;NrVoturiNule;NrVoturiAlbe;NumeCandidat;numeCompetitor;pozitieBuletin;VoturiCandidat\r\n" +
            "1;ALBA;1;MUNICIPIUL ALBA IULIA;1;CAMERA DEPUTATILOR;1516;1506;10;0;698;688;10;0;1664;966;668;28;2;CANDIDATE A;UNIUNEA SOCIAL LIBERALĂ;1;357\r\n" +
            "1;ALBA;1;MUNICIPIUL ALBA IULIA;1;CAMERA DEPUTATILOR;1516;1506;10;0;698;688;10;0;1664;966;668;28;2;CANDIDATE B;ALIANŢA ROMÂNIA DREAPTĂ;3;205\r\n" +
            "1;ALBA;1;MUNICIPIUL ALBA IULIA;1;SENAT;1516;1506;10;0;698;688;10;0;1664;966;669;26;3;CANDIDATE C;UNIUNEA SOCIAL LIBERALĂ;1;360\r\n" +
            "1;ALBA;300;LIMBA;2;CAMERA DEPUTATILOR;900;880;20;0;500;480;20;0;1000;500;490;10;0;CANDIDATE D;UNIUNEA SOCIAL LIBERALĂ;1;300\r\n" +
            "43;Strainatate (CE. 43);1;KABUL;1;CAMERA DEPUTATILOR;0;0;0;0;40;0;40;0;100;60;40;0;0;CANDIDATE E;UNIUNEA SOCIAL LIBERALĂ;1;20\r\n";
        var layout = AepElections.Turnout["parliamentary"].Single(f => f.Year == "2012").Layout;
        var (geography, localities) = Countries.MatcherGeography.WithLocalities();
        var context = new BuildContext(null!, geography, new IssueLog());

        var stations = AepTurnout.ReadStations(Rows(Parliament2012), layout, context.Issues, "test");
        var result = AepTurnout.AddUp(stations, context, "test", localities);

        Assert.Equal(3, stations.Count);
        Assert.Equal(1, result.AbroadStations);
        Assert.Equal(new AepTally(1506, 698), result.ByUat["RO_1017"]);
        // "LIMBA" is a village of Ciugud in SIRUTA: placed on Ciugud and reported.
        Assert.Equal(new AepTally(880, 500), result.ByUat["RO_1071"]);
        Assert.Contains(context.Issues.Issues, i => i.Code == "geo.match_tally" && i.Message.Contains("1 exact, 1 village", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Message.Contains("CANDIDATE", StringComparison.Ordinal));
    }

    [Fact]
    public void Skips_the_total_row_of_a_workbook_and_counts_the_2016_diaspora_abroad()
    {
        // Real layout of the 2014 presidential workbook: its last row is the total, with no station number.
        var rows = CountyFixtures.Rows("""
            Judet|SV|Localitate|SIRUTA|Inscrisi|Prezenti
            ALBA|1|MUNICIPIUL ALBA IULIA|1017|1541|941
            DIASPORA|1|||0|120
            ||||18284066|9723232
            """);
        var context = CountyFixtures.Context();
        var layout = new AepStationLayout(true, "Judet", "SIRUTA", "Localitate", "SV", "Inscrisi", "Prezenti");

        var stations = AepTurnout.ReadStations(rows, layout, context.Issues, "test");
        var result = AepTurnout.AddUp(stations, context, "test");

        Assert.Equal(2, stations.Count);
        Assert.Equal(1, result.AbroadStations);
        Assert.Equal(941, result.ByUat["RO_1017"].Voters);
    }

    [Fact]
    public void Falls_back_to_the_uat_name_when_a_siruta_code_is_not_in_siruta_2026()
    {
        var rows = CountyFixtures.Rows("""
            Denumire circumscriptie|UAT|UAT_SIRUTA|Numar|a1|b
            ALBA|MUNICIPIUL AIUD|99999|1|100|50
            """);
        var context = CountyFixtures.Context();
        var layout = new AepStationLayout(false, "Denumire circumscriptie", "UAT_SIRUTA", "UAT", "Numar", "a1", "b");

        var result = AepTurnout.AddUp(AepTurnout.ReadStations(rows, layout, context.Issues, "test"), context, "test");

        Assert.Equal(50, result.ByUat["RO_1213"].Voters);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoFuzzyMatch && i.Message.Contains("99999", StringComparison.Ordinal));
    }
}

public class AepMayorPartyTests
{
    // Placeholder candidate names stand in for the real ones (the layout is real): the test checks that none of them is kept.
    private static readonly string[] CandidateNames = ["POPESCU ION-MARIAN", "IONESCU ANA", "GEORGESCU DAN-ALIN", "VASILESCU MIHAI"];

    // Layout of prezenta.roaep.ro "locale09062024v2/data/csv/sicpv/pv_final_cntry_p.csv" (read 2026-12-04), party columns cut.
    private const string National2024 =
        "﻿county_nce,county_name,report_version,a,b,\"PARTIDUL NAȚIONAL LIBERAL-voturi\",\"PARTIDUL NAȚIONAL LIBERAL-mandate\",\"PARTIDUL SOCIAL DEMOCRAT-voturi\",\"ALIANȚA DREAPTA UNITĂ USR - PMP - FORȚA DREPTEI-voturi\",\"FORȚA DREPTEI-voturi\",\"Candidat Independent -voturi\"\n";

    // Layout of "pv_final_cnty_p_ab.csv" (a row per UAT, "<candidate>-<party>-voturi" columns), with placeholder candidates;
    // Alba Iulia (1017) and Aiud (1213) are real codes, 179141 is Bucharest's sector 1.
    private const string County2024 =
        "﻿county_nce,county_name,uat_name,uat_siruta,report_version,report_stage_code,a,b," +
        "\"POPESCU ION-MARIAN-PARTIDUL NAȚIONAL LIBERAL-voturi\",\"IONESCU ANA-PARTIDUL SOCIAL DEMOCRAT-voturi\"," +
        "\"GEORGESCU DAN-ALIN-ALIANȚA DREAPTA UNITĂ USR - PMP - FORȚA DREPTEI-voturi\",\"VASILESCU MIHAI-Candidat Independent -voturi\"\n" +
        "1,ALBA,ALBA IULIA,1017,1,FINAL,100,90,40,10,30,10\n" +
        "1,ALBA,AIUD,1213,1,FINAL,100,90,10,10,10,60\n" +
        "42,BUCUREȘTI,BUCUREŞTI SECTORUL 1,179141,1,FINAL,100,90,10,50,30,0\n";

    private static IReadOnlyList<string[]> Rows(string text) => [.. AepTurnout.Rows(Encoding.UTF8.GetBytes(text), xls: false)];

    [Theory]
    [InlineData("POPESCU ION-MARIAN-PARTIDUL NAȚIONAL LIBERAL-voturi", "PARTIDUL NAȚIONAL LIBERAL")]
    [InlineData("GEORGESCU DAN-ALIN-ALIANȚA DREAPTA UNITĂ USR - PMP - FORȚA DREPTEI-voturi", "ALIANȚA DREAPTA UNITĂ USR - PMP - FORȚA DREPTEI")]
    [InlineData("VASILESCU MIHAI-Candidat Independent -voturi", AepMayorPartyBuilder.Independent)]
    [InlineData("VASILESCU MIHAI-PARTIDUL NECUNOSCUT-voturi", null)]
    public void Reads_only_the_party_of_a_2024_column(string column, string? party)
    {
        var parties = AepMayorPartyBuilder.PartiesOfNationalFile(Rows(National2024));

        Assert.Equal(party, AepMayorPartyBuilder.Party2024(column, parties));
    }

    [Fact]
    public void Reads_a_2024_column_with_no_party_as_an_independent_candidate()
    {
        // Independents' columns in the county files are "<candidate>-voturi", with no party part.
        var parties = AepMayorPartyBuilder.PartiesOfNationalFile(Rows(National2024));

        Assert.Equal(AepMayorPartyBuilder.Independent, AepMayorPartyBuilder.PartyOrIndependent2024("VASILESCU MIHAI-voturi", parties));
        Assert.Equal("PARTIDUL SOCIAL DEMOCRAT", AepMayorPartyBuilder.PartyOrIndependent2024("IONESCU ANA-PARTIDUL SOCIAL DEMOCRAT-voturi", parties));
    }

    [Fact]
    public void Picks_the_party_with_most_votes_per_uat_and_leaves_out_bucharests_sectors()
    {
        var context = CountyFixtures.Context();
        var parties = AepMayorPartyBuilder.PartiesOfNationalFile(Rows(National2024));

        var winners = AepMayorPartyBuilder.Winners2024(Rows(County2024), parties, context, "ab");

        Assert.Equal("PARTIDUL NAȚIONAL LIBERAL", winners["RO_1017"]);
        Assert.Equal(AepMayorPartyBuilder.Independent, winners["RO_1213"]);
        Assert.Equal(2, winners.Count);
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("sector of Bucharest", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_independents_of_2020_without_their_names_and_sums_bucharests_general_mayor_over_its_sectors()
    {
        // Layout of the 2020 locals file (bd_sectii): a row per ballot, station and competitor; placeholder candidates.
        const string Locals =
            "﻿Tip;county_nce;county_name;nr_sv;den_sv;uat_name;uat_siruta;a;a1;a2;a3;a4;b;b1;b2;b3;b4;c;d;e;f;Competitor;VVE\r\n" +
            "P;1;ALBA;1;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL SOCIAL DEMOCRAT;300\r\n" +
            "P;1;ALBA;2;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-POPESCU ION-MARIAN;200\r\n" +
            "P;1;ALBA;2;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL SOCIAL DEMOCRAT;50\r\n" +
            "P;1;ALBA;3;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-POPESCU ION-MARIAN;200\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;1213;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL A;10\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;1213;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL B;10\r\n" +
            "P;42;BUCURESTI;1;S;SECTOR 1;179141;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL A;99\r\n" +
            "PG;42;BUCURESTI;1;S;SECTOR 1;179141;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL NAȚIONAL LIBERAL;70\r\n" +
            "PG;42;BUCURESTI;1;S;SECTOR 2;179150;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL NAȚIONAL LIBERAL;20\r\n" +
            "PG;42;BUCURESTI;1;S;SECTOR 2;179150;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-IONESCU ANA;80\r\n";
        var context = CountyFixtures.Context();

        var winners = AepMayorPartyBuilder.Winners2020(Rows(Locals), context);

        Assert.Equal(AepMayorPartyBuilder.Independent, winners["RO_1017"]);
        Assert.Equal("PARTIDUL NAȚIONAL LIBERAL", winners["RO_179132"]);
        // Aiud: a tie, reported and left out.
        Assert.False(winners.ContainsKey("RO_1213"));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.mayor_tie" && i.Message.Contains("RO_1213", StringComparison.Ordinal));
    }

    [Fact]
    public void A_vote_count_of_nan_is_left_out_of_2020_and_reported()
    {
        const string Locals =
            "Tip;county_nce;county_name;nr_sv;den_sv;uat_name;uat_siruta;a;a1;a2;a3;a4;b;b1;b2;b3;b4;c;d;e;f;Competitor;VVE\r\n" +
            "P;1;ALBA;1;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL SOCIAL DEMOCRAT;300\r\n" +
            "P;1;ALBA;2;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL A;nan\r\n" +
            "P;1;ALBA;3;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL B;Infinity\r\n";
        var context = CountyFixtures.Context();

        var winners = AepMayorPartyBuilder.Winners2020(Rows(Locals), context);

        Assert.Equal("PARTIDUL SOCIAL DEMOCRAT", winners["RO_1017"]);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("2020: 2 vote counts are not finite", StringComparison.Ordinal));
    }

    [Fact]
    public void The_national_value_is_the_sum_of_every_county_when_each_has_a_station()
    {
        var context = CountyFixtures.Context();
        var oneUatPerCounty = context.Geography.AtLevel(GeoLevels.Lau).GroupBy(u => u.ParentId).Select(g => g.First().Id).ToList();
        var byUat = oneUatPerCounty.ToDictionary(id => id, _ => new AepTally(100, 40), StringComparer.Ordinal);
        var result = new AepTurnoutResult(byUat, new AepTally(0, 68), 1, AepTally.Zero, 0, new AepTally(100.0 * byUat.Count, 40.0 * byUat.Count + 68), byUat.Count + 1);

        var observations = AepTurnout.Observations(result, "registered", "voters", "turnout", "2020", context);

        // The country is the sum of the UATs: the 68 voters abroad are not in it.
        Assert.Equal(40.0 * byUat.Count, CountyFixtures.Value(observations, "voters", "RO", "2020"));
        Assert.Equal(40, CountyFixtures.Value(observations, "turnout", "RO", "2020"));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == "value.invalid");
    }

    [Fact]
    public void A_file_without_some_county_gives_no_national_value()
    {
        var context = CountyFixtures.Context();
        var byUat = new Dictionary<string, AepTally>(StringComparer.Ordinal) { ["RO_1017"] = new AepTally(100, 40) };
        var result = new AepTurnoutResult(byUat, AepTally.Zero, 0, AepTally.Zero, 0, new AepTally(100, 40), 1);

        var observations = AepTurnout.Observations(result, "registered", "voters", "turnout", "2009", context);

        Assert.Equal(40, CountyFixtures.Value(observations, "voters", "RO121", "2009"));
        Assert.Null(CountyFixtures.Value(observations, "voters", "RO", "2009"));
        var issue = Assert.Single(context.Issues.Issues, i => i.Code == "value.invalid");
        Assert.Contains("no polling station in 1 counties (București)", issue.Message, StringComparison.Ordinal);
        var without = Assert.Single(context.Issues.Issues, i => i.Code == "source.uats_without_stations");
        Assert.Contains("2 UATs have no polling station in the file and no value: RO_1213 (Municipiul Aiud), RO_179132", without.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_file_cut_at_excel_95s_last_row_loses_its_last_county()
    {
        // AEP's 2009 European election file has exactly 16,384 rows and stops inside Vâlcea's list.
        var issues = new IssueLog();
        List<AepStation> stations =
        [
            new("Vaslui", "161794", "VASLUI", "1", 1000, 400),
            new("Valcea", "167473", "RAMNICU VALCEA", "1", 1200, 300),
            new("Valcea", "170685", "LADESTI", "265", 875, 299),
        ];

        Assert.Same(stations, AepTurnout.DropCutCounty(stations, 16_000, issues, "test"));
        var kept = AepTurnout.DropCutCounty(stations, AepTurnout.Excel95DataRows, issues, "test");

        Assert.Equal("Vaslui", Assert.Single(kept).County);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal("source.file_cut", issue.Code);
        Assert.Contains("2 stations read (2,075 registered, 599 voters)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Places_a_2020_mayor_ballot_whose_siruta_is_gone_by_its_uat_name()
    {
        // Băneasa (Constanța) is 63171 in the 2020 file and 61069 in SIRUTA 2026; here the same case moved to Aiud.
        const string Locals =
            "Tip;county_nce;county_name;nr_sv;den_sv;uat_name;uat_siruta;a;a1;a2;a3;a4;b;b1;b2;b3;b4;c;d;e;f;Competitor;VVE\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;63171;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL A;10\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;63171;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL B;30\r\n" +
            "P;1;ALBA;9;S;NO SUCH PLACE;77777;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL B;30\r\n";
        var context = CountyFixtures.Context();

        var winners = AepMayorPartyBuilder.Winners2020(Rows(Locals), context);

        Assert.Equal("PARTIDUL B", winners["RO_1213"]);
        Assert.Contains(context.Issues.Issues, i => i.Code == "geo.fuzzy_match" && i.Message.Contains("63171", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "geo.unmatched" && i.Message.Contains("77777", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_the_2012_elected_mayor_by_circumscription_name_without_candidate_names()
    {
        // Real rows of the 2012 locals file "sud-muntenia.csv" (UTF-16, ';'; Pitești's circumscription), moved to Alba Iulia and
        // Bucharest for the test geography; candidate names replaced by a placeholder. MAN_1 = 1 marks the elected mayor.
        const string Header = "TUR;JUD;;DEN_JUD;;CIRC;;DEN_CIRC;;SV;TIPPV;TA;TAP;TACO;TASU;TASP;TAPU;TAPUP;TAPUCO;TAPUSU;TAPUSP;TVVE;TVN;BVP;BVA;NPOZ;CODU;VVE;NR_CONS;NCI;PRAG_5;PRAG_7;PRAG_8;VVE_PRAG;COEF;VVU;VVNU;MAN_1;MAN_2;MAN_3;MAN_4;TUR_2;;NUMEC;;SEX;;DENP\r\n";
        const string Locals2012 = Header +
            "1;1;;ALBA;;1;;MUNICIPIUL ALBA IULIA;;0;1;152346;150595;324;1309;118;70796;69364;5;1309;118;69303;1468;166136;95346;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;;;;0;;\r\n" +
            "1;1;;ALBA;;1;;MUNICIPIUL ALBA IULIA;;0;1;0;0;0;0;0;0;0;0;0;0;0;0;0;0;1;63;757;1;1;0;0;0;0;0;0;0;0;0;0;0;0;;CANDIDATE PLACEHOLDER;;1;;UNIUNEA NAŢIONALĂ PENTRU PROGRESUL ROMÂNIEI\r\n" +
            "1;1;;ALBA;;1;;MUNICIPIUL ALBA IULIA;;0;1;0;0;0;0;0;0;0;0;0;0;0;0;0;0;2;62;47994;1;1;0;0;0;0;0;0;0;1;0;0;0;0;;CANDIDATE PLACEHOLDER;;1;;UNIUNEA SOCIAL LIBERALĂ\r\n" +
            "1;1;;ALBA;;2;;MUNICIPIUL AIUD;;0;1;0;0;0;0;0;0;0;0;0;0;0;0;0;0;1;999;5000;1;1;0;0;0;0;0;0;0;1;0;0;0;0;;CANDIDATE PLACEHOLDER;;1;;CANDIDAT INDEPENDENT\r\n" +
            "1;42;;BUCUREŞTI;;1;;SECTORUL 1;;0;1;0;0;0;0;0;0;0;0;0;0;0;0;0;0;1;62;9000;1;1;0;0;0;0;0;0;0;1;0;0;0;0;;CANDIDATE PLACEHOLDER;;1;;UNIUNEA SOCIAL LIBERALĂ\r\n" +
            "1;42;;BUCUREŞTI;;0;;;;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;1;62;90000;1;1;0;0;0;0;0;0;0;1;0;0;0;0;;CANDIDATE PLACEHOLDER;;1;;UNIUNEA SOCIAL LIBERALĂ\r\n";
        var context = CountyFixtures.Context();
        var bytes = new byte[] { 0xFF, 0xFE }.Concat(Encoding.Unicode.GetBytes(Locals2012)).ToArray();

        var winners = AepMayorPartyBuilder.Winners2012(AepTurnout.Rows(bytes, xls: false), context, "test.csv");

        Assert.Equal("UNIUNEA SOCIAL LIBERALĂ", winners["RO_1017"]);
        Assert.Equal(AepMayorPartyBuilder.Independent, winners["RO_1213"]);
        Assert.Equal("UNIUNEA SOCIAL LIBERALĂ", winners["RO_179132"]);
        Assert.DoesNotContain(winners.Values, v => v.Contains("PLACEHOLDER", StringComparison.Ordinal));

        // The same rows give the 2012 turnout: the circumscription's total row of the mayor ballot.
        var layout = new AepStationLayout(false, "DEN_JUD", null, "DEN_CIRC", "CIRC", "TAP", "TAPU", [("TIPPV", "1"), ("SV", "0"), ("CODU", "0"), ("TUR", "1")]);
        var station = Assert.Single(AepTurnout.ReadStations(AepTurnout.Rows(bytes, xls: false), layout, context.Issues, "test"));
        Assert.Equal(150595, station.Registered);
        Assert.Equal(70796, station.Voters);
    }

    [Fact]
    public void No_candidate_name_reaches_the_observations_the_categories_or_the_build_report()
    {
        var context = CountyFixtures.Context();
        var parties = AepMayorPartyBuilder.PartiesOfNationalFile(Rows(National2024));
        var w2024 = AepMayorPartyBuilder.Winners2024(Rows(County2024), parties, context, "ab");
        var w2020 = new Dictionary<string, string> { ["RO_1017"] = AepMayorPartyBuilder.Party2020("CANDIDAT INDEPENDENT-POPESCU ION-MARIAN") };

        var categories = AepMayorPartyBuilder.CategoryList(new Dictionary<string, IReadOnlyDictionary<string, string>> { ["2020"] = w2020, ["2024"] = w2024 });
        var indicator = AepMayorPartyBuilder.Indicator(categories);
        var published = JsonSerializer.Serialize(indicator) + JsonSerializer.Serialize(categories) + string.Join("\n", w2024.Values.Concat(w2020.Values))
            + string.Join("\n", context.Issues.Issues.Select(i => i.Message));

        // Each full name and each surname (short given names such as "ANA" are also inside party names).
        foreach (var name in CandidateNames.Concat(CandidateNames.Select(n => n.Split(' ')[0])))
        {
            Assert.DoesNotContain(name, published, StringComparison.OrdinalIgnoreCase);
        }

        Assert.All(categories, c => Assert.DoesNotContain(c.Label, CandidateNames));
        Assert.Equal(IndicatorSensitivity.Civic, indicator.Sensitivity);
        Assert.Equal(Aggregation.None, indicator.Aggregation);
        Assert.Null(indicator.Direction);
    }

    [Fact]
    public void Codes_parties_by_their_mayors_in_the_latest_year_then_alphabetically_one_list_for_every_year()
    {
        var winners = new Dictionary<string, IReadOnlyDictionary<string, string>>
        {
            ["2020"] = new Dictionary<string, string> { ["RO_1"] = "PARTIDUL ALIANŢA LIBERALILOR ŞI DEMOCRAŢILOR", ["RO_2"] = "PARTIDUL SOCIAL DEMOCRAT" },
            ["2024"] = new Dictionary<string, string> { ["RO_1"] = "PARTIDUL SOCIAL DEMOCRAT", ["RO_2"] = "PARTIDUL SOCIAL DEMOCRAT", ["RO_3"] = "PARTIDUL NAȚIONAL LIBERAL" },
        };

        var categories = AepMayorPartyBuilder.CategoryList(winners);

        Assert.Equal(
            [new ValueCategory(1, "PARTIDUL SOCIAL DEMOCRAT", "#d62b2b"), new ValueCategory(2, "PARTIDUL NAȚIONAL LIBERAL", "#1f5fbf"), new ValueCategory(3, "PARTIDUL ALIANŢA LIBERALILOR ŞI DEMOCRAŢILOR")],
            categories);
    }

    [Theory]
    [InlineData("PARTIDUL SOCIAL DEMOCRAT", "#d62b2b")]
    [InlineData("PARTIDUL NATIONAL LIBERAL", "#1f5fbf")]
    [InlineData("UNIUNEA SALVAŢI ROMÂNIA", "#00a6d6")]
    [InlineData("ALIANȚA PENTRU UNIREA ROMÂNILOR", "#f2c200")]
    [InlineData("UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA", "#1e9e3e")]
    [InlineData("ALIANȚA ELECTORALĂ PSD PNL", null)]
    [InlineData("independent", null)]
    public void Gives_the_main_parties_their_own_colour_and_alliances_none(string party, string? color)
    {
        var winners = new Dictionary<string, IReadOnlyDictionary<string, string>> { ["2024"] = new Dictionary<string, string> { ["RO_1"] = party } };

        Assert.Equal(color, Assert.Single(AepMayorPartyBuilder.CategoryList(winners)).Color);
    }

    [Theory]
    [InlineData("PARTIDUL POPORULUI - DAN DIACONESCU", "PP-DD")]
    [InlineData("Partidul Poporului - Dan Diaconescu", "PP-DD")]
    [InlineData("PARTIDUL SOCIAL DEMOCRAT", "PARTIDUL SOCIAL DEMOCRAT")]
    public void Shows_a_party_whose_registered_name_contains_a_persons_name_by_its_abbreviation(string party, string shown) =>
        Assert.Equal(shown, AepMayorPartyBuilder.ShownParty(party));

    // Real rows of the 2016 locals' "exportmandate.csv" (data.gov.ro, package "…-2014-t1", read 2026-12-05), candidate names
    // ("CandidaturaPersoana", and "Competitor" of an independent) replaced by the placeholders: Alba Iulia and Aiud (PNL),
    // Fărău's independent mayor moved to a code the test geography does not have, Bucharest's general mayor and sector 1's
    // mayor, and a county councillors' row (not a mayor).
    private const string Mandates2016 =
        "﻿Alegeri,NrJudet,NumeJudet,NrCircumscriptie,Siruta,Localitate,CodUnic,TipCompetitor,Competitor,CandidaturaPersoana,PozitieBuletin,NumarCandidati,NumarMandate\r\n" +
        "CONSILIERI JUDETENI,1,ALBA,,,,1,Partid,PARTIDUL NAȚIONAL LIBERAL,,3,42,19\r\n" +
        "PRIMARI,1,ALBA,1,1017,MUNICIPIUL ALBA IULIA,1,Partid,PARTIDUL NAȚIONAL LIBERAL,POPESCU ION-MARIAN,2,1,1\r\n" +
        "PRIMARI,1,ALBA,2,1213,MUNICIPIUL AIUD,1,Partid,PARTIDUL NAȚIONAL LIBERAL,IONESCU ANA,3,1,1\r\n" +
        "PRIMARI,1,ALBA,33,4302,FĂRĂU,999,Candidat Independent,GEORGESCU DAN-ALIN,GEORGESCU DAN-ALIN,4,1,1\r\n" +
        "PRIMAR GENERAL,42,MUNICIPIUL BUCUREŞTI,,,,51,Alianta,ALIANŢA ELECTORALĂ PSD + UNPR,VASILESCU MIHAI,3,1,1\r\n" +
        "PRIMARI,42,MUNICIPIUL BUCUREŞTI,1,179141,BUCUREŞTI SECTORUL 1,51,Alianta,ALIANŢA ELECTORALĂ PSD + UNPR,IONESCU ANA,3,1,1\r\n";

    [Fact]
    public void Reads_the_2016_mayors_from_aeps_list_of_mandates_by_siruta_without_candidate_names()
    {
        var context = CountyFixtures.Context();
        var mayors = AepMayorPartyBuilder.Mayors2016(Rows(Mandates2016), "exportmandate.csv");

        var winners = AepMayorPartyBuilder.Winners2016(mayors, context);

        Assert.Equal(5, mayors.Count);
        Assert.Equal(AepMayorPartyBuilder.Independent, mayors.Single(m => m.Siruta == "4302").Party);
        Assert.Equal("PARTIDUL NAȚIONAL LIBERAL", winners["RO_1017"]);
        Assert.Equal("PARTIDUL NAȚIONAL LIBERAL", winners["RO_1213"]);
        Assert.Equal("ALIANŢA ELECTORALĂ PSD + UNPR", winners["RO_179132"]);
        Assert.Equal(3, winners.Count);
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.sector_mayors" && i.Message.Contains("1 sector mayors", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("4302", StringComparison.Ordinal));
        var published = string.Join("\n", mayors.Select(m => m.ToString())) + string.Join("\n", context.Issues.Issues.Select(i => i.Message));
        foreach (var name in CandidateNames.Concat(CandidateNames.Select(n => n.Split(' ')[0])))
        {
            Assert.DoesNotContain(name, published, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public void Names_the_2016_mayoralties_decided_only_in_the_round_run_again_and_does_not_merge_them()
    {
        var context = CountyFixtures.Context();
        var firstRound = AepMayorPartyBuilder.Mayors2016(Rows(Mandates2016), "exportmandate.csv");
        // The final list ("…-2014-t2", exportmandate-2.csv) adds the mayors of 19 June 2016 (Șag and Vîlcelele in the real file).
        var final = AepMayorPartyBuilder.Mayors2016(Rows(Mandates2016 + "PRIMARI,1,ALBA,9,9999,ŞAG,39,Partid,PARTIDUL SOCIAL DEMOCRAT,IONESCU ANA,1,1,1\r\n"), "exportmandate-2.csv");

        AepMayorPartyBuilder.ReportReruns2016(firstRound, final, context);

        var rerun = Assert.Single(context.Issues.Issues, i => i.Code == "source.mayor_rerun");
        Assert.Contains("'ŞAG' (ALBA)", rerun.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("IONESCU", rerun.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_the_2016_turnout_from_the_circumscription_rows_of_the_mayor_ballot()
    {
        // Real rows of the 2016 locals' "exportpvpag1.csv" (read 2026-12-05): the mayor ballot's circumscription rows of Alba
        // Iulia, Aiud and Bucharest's sector 1, the local councils' row of Alba Iulia and a station row of the general-mayor
        // ballot (neither read); the operator's name ("NumeUtilizator") cut.
        const string Reports2016 =
            "﻿Nivel,Alegeri,NrJudet,NumeJudet,NrCircumscriptie,Siruta,Localitate,NrSectie,Sector,a,a1,a2,a3,a4,b,b1,b2,b3,b4,c,d,e,f,DataIncarcare,StareProcesId\r\n" +
            "CE,CONSILIERI LOCALI,1,ALBA,1,1017,MUNICIPIUL ALBA IULIA,,,62615,61803,290,484,38,23532,23004,6,484,38,22639,893,68440,44908,6/6/2016 11:40:07 AM,2\r\n" +
            "CE,PRIMARI,1,ALBA,1,1017,MUNICIPIUL ALBA IULIA,,,62615,61803,290,484,38,23532,23004,6,484,38,22825,707,68444,44912,6/6/2016 11:40:57 AM,2\r\n" +
            "CE,PRIMARI,1,ALBA,2,1213,MUNICIPIUL AIUD,,,22373,22105,17,215,36,10379,10128,0,215,36,10060,319,24503,14124,6/6/2016 10:52:33 AM,2\r\n" +
            "CE,PRIMARI,42,MUNICIPIUL BUCUREŞTI,1,179141,BUCUREŞTI SECTORUL 1,,,212429,207593,3602,1052,182,77724,76411,80,1052,181,74731,2886,231708,153984,6/8/2016 3:40:57 PM,2\r\n" +
            "SV,PRIMAR GENERAL,42,MUNICIPIUL BUCUREŞTI,1,179141,BUCUREŞTI SECTORUL 1,1,1,1358,1344,7,7,0,589,582,0,7,0,576,13,1673,1084,6/7/2016 12:22:20 PM,2\r\n";
        var context = CountyFixtures.Context();
        var file = Assert.Single(AepElections.Turnout["local"], f => f.Year == "2016");

        var stations = AepTurnout.ReadStations(Rows(Reports2016), file.Layout, context.Issues, "test");
        var observations = AepTurnout.Observations(AepTurnout.AddUp(stations, context, "test"), "registered", "voters", "turnout", "2016", context);

        Assert.Equal(3, stations.Count);
        Assert.Equal(61803, CountyFixtures.Value(observations, "registered", "RO_1017", "2016"));
        Assert.Equal(23532, CountyFixtures.Value(observations, "voters", "RO_1017", "2016"));
        Assert.Equal(38.08, CountyFixtures.Value(observations, "turnout", "RO_1017", "2016"));
        Assert.Equal(77724, CountyFixtures.Value(observations, "voters", "RO_179132", "2016"));
        Assert.Equal(SourceRegistry.AepOgl.Id, file.SourceId);
    }
}

public class AepVotersAgeSexTests
{
    // Real rows of prezenta.roaep.ro "prezidentiale24112019/data/presence/csv/presence_now.csv" (read 2026-12-05): two Alba
    // Iulia stations, the columns per single year of age cut except the first two (which are never read); a station
    // abroad with made-up counts.
    private const string Presence2019 =
        "﻿Judet,UAT,Localitate,Siruta,\"Nr sectie de votare\",\"Nume sectie de votare\",Mediu,\"Votanti lista\",LP,LS,LSC,UM,LT,\"Barbati 18-24\",\"Barbati 25-34\",\"Barbati 35-44\",\"Barbati 45-64\",\"Barbati 65+\",\"Femei 18-24\",\"Femei 25-34\",\"Femei 35-44\",\"Femei 45-64\",\"Femei 65+\",\"Barbati 18\",\"Barbati 19\"\n" +
        "AB,\"MUNICIPIUL ALBA IULIA\",\"ALBA IULIA\",1017,1,\"CENTRUL DE ZI PENTRU PERSOANE VÂRSTNICE\",U,1622,925,69,0,0,994,31,56,93,176,112,39,77,100,183,127,7,6\n" +
        "AB,\"MUNICIPIUL ALBA IULIA\",\"ALBA IULIA\",1017,10,\"COLEGIUL NAŢIONAL „HOREA CLOŞCA ŞI CRIŞAN”\",U,1444,677,141,0,0,818,22,59,73,120,85,37,55,83,182,102,2,2\n" +
        "SR,FRANTA,PARIS,9999,1,PARIS,U,0,0,10,0,0,10,1,1,1,1,1,1,1,1,1,1,0,0\n";

    private static AepStationLayout Layout => AepElections.AgeSex["presidential"].Single(f => f.Year == "2019" && f.Round == "r2").Layout
        with
    { Parts = [.. AepElections.AgeSexBands.Select(b => b.Column)] };

    [Fact]
    public void Adds_up_the_ten_age_and_sex_groups_per_uat_with_shares_and_leaves_stations_abroad_out()
    {
        var context = CountyFixtures.Context();
        var stations = AepTurnout.ReadStations(AepTurnout.Rows(Encoding.UTF8.GetBytes(Presence2019), xls: false), Layout, context.Issues, "test");
        AepVotersAgeSexBuilder.CheckGroupsAddUp(stations, context.Issues, "test");
        var result = AepTurnout.AddUp(stations, context, "test");

        var observations = AepVotersAgeSexBuilder.Observations(result, "r2_", "2019", context);

        Assert.Equal(994 + 818, CountyFixtures.Value(observations, "r2_voters", "RO_1017", "2019"));
        Assert.Equal(31 + 22, CountyFixtures.Value(observations, "r2_men_18_24", "RO_1017", "2019"));
        Assert.Equal(127 + 102, CountyFixtures.Value(observations, "r2_women_65_plus", "RO_1017", "2019"));
        Assert.Equal(Math.Round(229.0 / 1812 * 100, 2), CountyFixtures.Value(observations, "r2_women_65_plus_share", "RO_1017", "2019"));
        Assert.Equal(1812, CountyFixtures.Value(observations, "r2_voters", "RO121", "2019"));
        Assert.Equal(1, result.AbroadStations);
        var check = Assert.Single(context.Issues.Issues, i => i.Code == "source.age_sex_total");
        Assert.Equal(IssueSeverity.Info, check.Severity);
    }

    [Fact]
    public void Reports_stations_whose_groups_do_not_add_up_to_the_voters()
    {
        var issues = new IssueLog();
        List<AepStation> stations = [new("AB", "1017", "", "1", 100, 50, [10, 10, 10, 10, 5, 0, 0, 0, 0, 0])];

        AepVotersAgeSexBuilder.CheckGroupsAddUp(stations, issues, "test");

        var issue = Assert.Single(issues.Issues);
        Assert.Equal(IssueSeverity.Warning, issue.Severity);
        Assert.Contains("1 of 1 stations differ (groups 45, LT 50)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_indicator_is_civic_without_direction_and_the_counts_are_parts_of_the_round_total()
    {
        foreach (var (type, files) in AepElections.AgeSex)
        {
            Assert.All(files, f => Assert.Null(f.Package));
            var indicators = AepVotersAgeSexBuilder.Indicators(type, files);
            Assert.All(indicators, i => Assert.Equal(IndicatorSensitivity.Civic, i.Sensitivity));
            Assert.All(indicators, i => Assert.Null(i.Direction));
            foreach (var round in files.Select(f => f.Round).Distinct())
            {
                var prefix = round.Length > 0 ? round + "_" : "";
                Assert.Equal(10, indicators.Count(i => i.PartOf == prefix + "voters"));
                Assert.Contains(indicators, i => i.Id == prefix + "voters" && i.PartOf is null);
            }

            Assert.Equal(files.Count, files.Select(f => (f.Round, f.Year)).Distinct().Count());
        }

        // Only the ten group columns are read: no column per single year of age.
        Assert.All(AepElections.AgeSexBands, b => Assert.Matches(@"^(Barbati|Femei) (\d\d-\d\d|65\+)$", b.Column));
    }

    [Fact]
    public void Places_a_station_without_siruta_by_its_uat_name_in_the_county_its_plate_code_stands_for()
    {
        // prezidentiale10112019: nine stations have no SIRUTA code; the county is a licence-plate code ("AB").
        List<AepStation> stations =
        [
            new("AB", "1017", "MUNICIPIUL ALBA IULIA", "1", 100, 50),
            new("AB", "", "MUNICIPIUL AIUD", "2", 80, 40),
            new("ZZ", "", "NOWHERE", "3", 10, 5),
        ];
        var context = CountyFixtures.Context();

        Assert.Equal("RO121", AepTurnout.CountiesOfLabels(stations, context)["AB"]);
        var result = AepTurnout.AddUp(stations, context, "test");

        Assert.Equal(40, result.ByUat["RO_1213"].Voters);
        Assert.Equal(1, result.UnplacedStations);
    }
}
