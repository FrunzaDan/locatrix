using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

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
    public void Two_2020_independents_are_two_candidates_whose_votes_are_never_added_together()
    {
        // Leliceni (Harghita, SIRUTA 86479) in the 2020 file: UDMR's single candidate 334 votes, two independents whose votes
        // add up to 496 but each has fewer than 334 (split here as 250 + 246); moved to Alba Iulia, placeholder candidates.
        // Aiud: two independents tie for first place, ahead of a party: a tie between candidates, so no value.
        const string Locals =
            "Tip;county_nce;county_name;nr_sv;den_sv;uat_name;uat_siruta;a;a1;a2;a3;a4;b;b1;b2;b3;b4;c;d;e;f;Competitor;VVE\r\n" +
            "P;1;ALBA;1;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA;200\r\n" +
            "P;1;ALBA;1;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-POPESCU ION-MARIAN;150\r\n" +
            "P;1;ALBA;1;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-IONESCU ANA;146\r\n" +
            "P;1;ALBA;2;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA;134\r\n" +
            "P;1;ALBA;2;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-POPESCU ION-MARIAN;100\r\n" +
            "P;1;ALBA;2;S;MUNICIPIUL ALBA IULIA;1017;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-IONESCU ANA;100\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;1213;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-GEORGESCU DAN-ALIN;40\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;1213;1;1;0;0;0;1;1;0;0;0;1;0;1;0;CANDIDAT INDEPENDENT-VASILESCU MIHAI;40\r\n" +
            "P;1;ALBA;9;S;MUNICIPIUL AIUD;1213;1;1;0;0;0;1;1;0;0;0;1;0;1;0;PARTIDUL SOCIAL DEMOCRAT;30\r\n";
        var context = CountyFixtures.Context();

        var winners = AepMayorPartyBuilder.Winners2020(Rows(Locals), context);

        Assert.Equal("UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA", winners["RO_1017"]);
        Assert.False(winners.ContainsKey("RO_1213"));
        var tie = Assert.Single(context.Issues.Issues, i => i.Code == "source.mayor_tie");
        Assert.Contains("RO_1213", tie.Message, StringComparison.Ordinal);
        Assert.Contains("(40 votes each)", tie.Message, StringComparison.Ordinal);
        Assert.All(CandidateNames, n => Assert.DoesNotContain(n.Split(' ')[0], tie.Message, StringComparison.Ordinal));
    }

    [Fact]
    public void Two_2024_independent_columns_are_two_candidates_whose_votes_are_never_added_together()
    {
        // A county file with two independents' columns ("<candidate>-voturi", no party part) and one party's candidate:
        // Alba Iulia's independents have 250 and 246 (496 together), PSD's candidate 334.
        const string County =
            "﻿county_nce,county_name,uat_name,uat_siruta,report_version,report_stage_code,a,b," +
            "\"IONESCU ANA-PARTIDUL SOCIAL DEMOCRAT-voturi\",\"POPESCU ION-MARIAN-voturi\",\"VASILESCU MIHAI-voturi\"\n" +
            "1,ALBA,ALBA IULIA,1017,1,FINAL,100,90,334,250,246\n" +
            "1,ALBA,AIUD,1213,1,FINAL,100,90,10,60,0\n";
        var context = CountyFixtures.Context();
        var parties = AepMayorPartyBuilder.PartiesOfNationalFile(Rows(National2024));

        var winners = AepMayorPartyBuilder.Winners2024(Rows(County), parties, context, "ab");

        Assert.Equal("PARTIDUL SOCIAL DEMOCRAT", winners["RO_1017"]);
        Assert.Equal(AepMayorPartyBuilder.Independent, winners["RO_1213"]);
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
