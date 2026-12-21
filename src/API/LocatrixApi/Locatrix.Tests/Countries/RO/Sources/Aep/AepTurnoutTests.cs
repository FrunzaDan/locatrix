using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Countries.RO.Geography;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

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

    [Theory]
    [InlineData("presidential", new[] { "r1_turnout", "r2_turnout" })]
    [InlineData("local", new[] { "turnout" })]
    [InlineData("referendum", new[] { "turnout" })]
    public void A_turnout_dataset_declares_a_warning_range_of_0_to_100_on_its_turnout_indicators(string type, string[] indicators)
    {
        var checks = Assert.IsAssignableFrom<IDeclaresChecks>(new AepTurnoutBuilder(type)).Checks!;
        Assert.Equal($"ro-turnout-{type}", checks.DatasetId);
        var range = Assert.Single(checks.Ranges);
        Assert.Equal(indicators, range.Indicators);
        Assert.Equal((0d, 100d, IssueSeverity.Warning, 10), (range.Min, range.Max, range.Severity, range.NamePlaces));
        Assert.Empty(checks.SumsTo);
    }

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
        var (geography, localities) = MatcherGeography.WithLocalities();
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
        var (geography, localities) = MatcherGeography.WithLocalities();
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
        var (geography, localities) = MatcherGeography.WithLocalities();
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
    public void Reports_a_station_whose_code_is_another_uat_than_its_name_s_other_stations()
    {
        // As in the 2009 European file, where one of Vulcan's 18 stations carries a code of Uricani.
        var context = new BuildContext(null!, MatcherGeography.WithLocalities().Geography, new IssueLog());
        AepStation[] stations =
        [
            new("ALBA", "1017", "MUNICIPIUL ALBA IULIA", "1", 100, 50),
            new("ALBA", "1017", "MUNICIPIUL ALBA IULIA", "2", 100, 40),
            new("ALBA", "1071", "MUNICIPIUL ALBA IULIA", "3", 100, 30),
        ];

        var result = AepTurnout.AddUp(stations, context, "test");

        Assert.Equal(90, result.ByUat["RO_1017"].Voters);
        Assert.Equal(30, result.ByUat["RO_1071"].Voters);
        var issue = Assert.Single(context.Issues.Issues, i => i.Code == "source.station_code_conflict");
        Assert.Contains("1 stations of 'MUNICIPIUL ALBA IULIA' (ALBA), 30 voters, carry the code of RO_1071", issue.Message, StringComparison.Ordinal);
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
