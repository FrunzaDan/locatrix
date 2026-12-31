using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

/// <summary>The councils' votes and seats (ADR-0131): the four layouts, the own lines, the first party and nobody's name.</summary>
public class AepCouncilTests
{
    private const string Psd = "PARTIDUL SOCIAL DEMOCRAT";
    private const string Pnl = "PARTIDUL NAȚIONAL LIBERAL";

    // The layout of prezenta.roaep.ro's "pv_final_cnty_cl_<county>.csv" of 2020, columns that are not read cut: a further
    // seats column at the end ("g9") and independents under their names, here placeholders. Counts made up.
    private const string County2020 =
        "﻿county_name,uat_name,uat_siruta,c,\"PARTIDUL SOCIAL DEMOCRAT-voturi\",\"PARTIDUL SOCIAL DEMOCRAT-mandate-faza-1\",\"PARTIDUL SOCIAL DEMOCRAT-mandate-faza-2\"," +
        "\"PARTIDUL NAȚIONAL LIBERAL-voturi\",\"PARTIDUL NAȚIONAL LIBERAL-mandate-faza-1\",\"PARTIDUL NAȚIONAL LIBERAL-mandate-faza-2\"," +
        "\"PACT PENTRU AIUD-voturi\",\"PACT PENTRU AIUD-mandate-faza-1\",\"PACT PENTRU AIUD-mandate-faza-2\"," +
        "\"PLACEHOLDER UNU-voturi\",\"PLACEHOLDER UNU-mandate-faza-1\",\"PLACEHOLDER UNU-mandate-faza-2\"," +
        "\"PLACEHOLDER UNU-voturi\",\"PLACEHOLDER UNU-mandate-faza-1\",\"PLACEHOLDER UNU-mandate-faza-2\",\"PARTIDUL NAȚIONAL LIBERAL-mandate-g9\"\n" +
        "ALBA,\"MUNICIPIUL ALBA IULIA\",1017,100,50,4,1,40,3,0,,,,6,1,0,4,0,0,1\n" +
        "ALBA,\"MUNICIPIUL AIUD\",1213,90,20,2,0,10,1,0,60,5,1,,,,,,,\n";

    private const string National2020 =
        "﻿county_name,c,\"PARTIDUL SOCIAL DEMOCRAT-voturi\",\"PARTIDUL SOCIAL DEMOCRAT-mandate\",\"PARTIDUL NAȚIONAL LIBERAL-voturi\",\"PARTIDUL NAȚIONAL LIBERAL-mandate\"," +
        "\"PACT PENTRU AIUD-voturi\",\"PACT PENTRU AIUD-mandate\",\"Candidat Independent -voturi\",\"Candidat Independent -mandate\"\nALBA,190,70,7,50,5,60,6,10,1\n";

    private static IEnumerable<string[]> Rows(string text) => AepTurnout.Rows(Encoding.UTF8.GetBytes(text), xls: false);

    private static AepCouncilFile File(string type, string year, params string[] onBallot) =>
        AepCouncilElections.Files[type].Single(f => f.Election.Year == year) with { OnBallot = onBallot };

    private static List<AepCouncilBallot> Ballots2020() =>
        AepCouncilReader.Wide(Rows(County2020), AepCouncilReader.Parties(Rows(National2020).First()), "test");

    [Fact]
    public void Reads_a_county_file_with_every_seats_column_and_independents_apart_and_unnamed()
    {
        var alba = Ballots2020()[0];

        Assert.Equal(("1017", "1017", 100d), (alba.Siruta, alba.Unit, alba.Valid));
        Assert.Equal([(Psd, 50d, 5d), (Pnl, 40d, 4d), (null, 6d, 1d), (null, 4d, 0d)], alba.Lists.Select(l => (l.Party, l.Votes, l.Seats)));
        // Two independents of one name are two candidates.
        Assert.Equal(2, alba.Lists.Where(l => l.Party is null).Select(l => l.Independent).Distinct().Count());
        Assert.DoesNotContain("PLACEHOLDER", string.Join(' ', Ballots2020()), StringComparison.Ordinal);
    }

    [Fact]
    public void A_local_council_has_votes_shares_and_seats_and_the_first_party_is_named_whatever_its_size()
    {
        var context = CountyFixtures.Context();
        var year = AepCouncils.Place(AepCouncilElections.Local, File(AepCouncilElections.Local, "2020", "psd", "pnl"), Ballots2020(), [], context);

        var (observations, categories) = AepCouncilBuilder.Observations(AepCouncilElections.Local, [year], context);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2020");
        string? First(string geo) => Value("largest_party", geo) is { } code ? categories.Single(c => c.Code == code).Label : null;
        Assert.Equal((50d, 50d, 5d), (Value("psd_votes", "RO_1017"), Value("psd_share", "RO_1017"), Value("psd_seats", "RO_1017")));
        Assert.Equal((10d, 1d), (Value("independents_votes", "RO_1017"), Value("independents_seats", "RO_1017")));
        Assert.Equal((60d, 6d), (Value("other_votes", "RO_1213"), Value("other_seats", "RO_1213")));
        // Not on a place's ballot: no value, not 0.
        Assert.Null(Value("other_seats", "RO_1017"));
        Assert.Equal((10d, 9d, 19d), (Value("seats", "RO_1017"), Value("seats", "RO_1213"), Value("seats", "RO121")));
        Assert.Equal((Psd, "PACT PENTRU AIUD"), (First("RO_1017"), First("RO_1213")));
        // A county of the fixture without a station: no national value.
        Assert.Null(Value("seats", "RO"));
    }

    [Fact]
    public void Compares_the_county_files_with_aeps_national_count()
    {
        var national = AepCouncilReader.Wide(Rows(National2020), AepCouncilReader.Parties(Rows(National2020).First()), "test");
        var same = new IssueLog();
        AepCouncils.CompareWithNational(Ballots2020(), national, seats: true, same, "test");
        Assert.Contains("190 votes and 19 seats in the county files, 190 and 19", Assert.Single(same.Issues).Message, StringComparison.Ordinal);

        var less = new IssueLog();
        var other = AepCouncilReader.Wide(Rows(National2020.Replace("50,5,60,6", "50,4,60,6", StringComparison.Ordinal)), AepCouncilReader.Parties(Rows(National2020).First()), "test");
        AepCouncils.CompareWithNational(Ballots2020(), other, seats: true, less, "test");
        var issue = Assert.Single(less.Issues);
        Assert.Equal(IssueSeverity.Warning, issue.Severity);
        Assert.Contains("1 parties differ: PARTIDUL NATIONAL LIBERAL", issue.Message, StringComparison.Ordinal);
    }

    // The 2012 regional files' columns that are read, real layout; the independents share CODU 9 as they do in AEP's files.
    private const string Regional2012 =
        "TUR;DEN_JUD;CIRC;DEN_CIRC;SV;TIPPV;TVVE;NPOZ;CODU;VVE;MAN_1;MAN_2;MAN_3;MAN_4;NUMEC;DENP\n" +
        "1;ALBA;1;MUNICIPIUL ALBA IULIA;0;2;100;0;0;0;0;0;0;0;;\n" +
        "1;ALBA;1;MUNICIPIUL ALBA IULIA;0;2;0;1;5;60;3;1;0;0;;UNIUNEA SOCIAL LIBERALĂ\n" +
        "1;ALBA;1;MUNICIPIUL ALBA IULIA;0;2;0;2;9;25;1;0;0;0;PLACEHOLDER A;CANDIDAT INDEPENDENT\n" +
        "1;ALBA;1;MUNICIPIUL ALBA IULIA;0;2;0;3;9;15;0;0;1;0;PLACEHOLDER B;CANDIDAT INDEPENDENT\n" +
        "1;ALBA;1;MUNICIPIUL ALBA IULIA;7;3;30;0;0;0;0;0;0;0;;\n" +
        "1;ALBA;1;MUNICIPIUL ALBA IULIA;7;3;0;1;5;30;0;0;0;0;;UNIUNEA SOCIAL LIBERALĂ\n" +
        "1;ALBA;0;;0;3;30;0;0;0;0;0;0;0;;\n" +
        "1;ALBA;0;;0;3;0;1;5;30;20;10;0;0;;UNIUNEA SOCIAL LIBERALĂ\n" +
        "2;ALBA;1;MUNICIPIUL ALBA IULIA;0;2;0;1;5;99;9;0;0;0;;UNIUNEA SOCIAL LIBERALĂ\n";

    [Fact]
    public void Reads_the_2012_totals_stations_and_county_seats_and_tells_independents_of_one_code_apart()
    {
        var locals = AepCouncilReader.Regional2012(Rows(Regional2012), local: true, "test");
        var local = Assert.Single(locals.Ballots);
        Assert.Empty(locals.CountySeats);
        Assert.Equal(100, local.Valid);
        Assert.Equal([(60d, 4d), (25d, 1d), (15d, 1d)], local.Lists.Select(l => (l.Votes, l.Seats)));
        Assert.Equal(2, local.Lists.Where(l => l.Party is null).Select(l => l.Independent).Distinct().Count());

        var counties = AepCouncilReader.Regional2012(Rows(Regional2012), local: false, "test");
        var station = Assert.Single(counties.Ballots);
        Assert.Equal(("1/7", 30d), (station.Unit, station.Valid));
        Assert.Equal(30, Assert.Single(Assert.Single(counties.CountySeats).Lists).Seats);
    }

    // The columns read of the 2016 reports and list of mandates; every independent has the code 999, and one stray mark
    // before "SV" as in the file.
    private const string Reports2016 =
        "Nivel,Alegeri,NumeJudet,NrCircumscriptie,Siruta,Localitate,NrSectie,c,CodUnic,Candidatura,TipCompetitor,PozitieBuletin,NrVoturiValabile\n" +
        "CE,CONSILIERI LOCALI,ALBA,1,1017,MUNICIPIUL ALBA IULIA,,90,39,PARTIDUL SOCIAL DEMOCRAT,Partid,1,50\n" +
        "CE,CONSILIERI LOCALI,ALBA,1,1017,MUNICIPIUL ALBA IULIA,,90,999,PLACEHOLDER A,Candidat Independent,2,30\n" +
        "CE,CONSILIERI LOCALI,ALBA,1,1017,MUNICIPIUL ALBA IULIA,,90,999,PLACEHOLDER B,Candidat Independent,3,10\n" +
        "\uFEFFSV,CONSILIERI JUDETENI,ALBA,1,1017,MUNICIPIUL ALBA IULIA,4,80,39,PARTIDUL SOCIAL DEMOCRAT,Partid,1,80\n";

    private const string Mandates2016 =
        "Alegeri,NumeJudet,NrCircumscriptie,Siruta,CodUnic,TipCompetitor,Competitor,CandidaturaPersoana,PozitieBuletin,NumarMandate\n" +
        "CONSILIERI LOCALI,ALBA,1,1017,39,Partid,PARTIDUL SOCIAL DEMOCRAT,,1,9\n" +
        "CONSILIERI LOCALI,ALBA,1,1017,999,Candidat Independent,PLACEHOLDER A,,2,1\n" +
        "CONSILIERI JUDETENI,ALBA,,,39,Partid,PARTIDUL SOCIAL DEMOCRAT,,1,31\n";

    [Fact]
    public void Joins_the_2016_votes_and_seats_by_the_place_on_the_ballot_paper()
    {
        var seats = AepCouncilReader.Seats2016(Rows(Mandates2016), local: true, "test");

        var local = Assert.Single(AepCouncilReader.Reports2016(Rows(Reports2016), local: true, seats, "test"));

        Assert.Equal([(Psd, 50d, 9d), (null, 30d, 1d), (null, 10d, 0d)], local.Lists.Select(l => (l.Party, l.Votes, l.Seats)));
        Assert.Equal(80, Assert.Single(AepCouncilReader.Reports2016(Rows(Reports2016), local: false, seats, "test")).Valid);
        Assert.Equal(31, Assert.Single(Assert.Single(AepCouncilReader.CountySeats2016(Rows(Mandates2016), "test")).Lists).Seats);
    }

    [Fact]
    public void A_county_council_has_votes_per_place_and_seats_per_county_only()
    {
        const string Text =
            "Tip;county_name;nr_sv;uat_name;uat_siruta;c;Competitor;VVE\n" +
            "CJ;ALBA;1;MUNICIPIUL ALBA IULIA;1017;70;PARTIDUL SOCIAL DEMOCRAT;30\n" +
            "CJ;ALBA;1;MUNICIPIUL ALBA IULIA;1017;70;PARTIDUL NAȚIONAL LIBERAL;40\n" +
            "CJ;ALBA;2;MUNICIPIUL AIUD;1213;35;PARTIDUL SOCIAL DEMOCRAT;30\n" +
            "CJ;ALBA;2;MUNICIPIUL AIUD;1213;35;CANDIDAT INDEPENDENT-PLACEHOLDER;5\n" +
            "P;ALBA;2;MUNICIPIUL AIUD;1213;35;PARTIDUL SOCIAL DEMOCRAT;999\n";
        var ballots = AepCouncilReader.StationRows2020(Rows(Text), "test");
        List<AepCouncilBallot> seats = [new("ALBA", "", "", "", 0, [new(Psd, 0, 60, 18), new(Pnl, 0, 40, 12)])];
        var context = CountyFixtures.Context();

        var (observations, categories) = AepCouncilBuilder.Observations(AepCouncilElections.County,
            [AepCouncils.Place(AepCouncilElections.County, File(AepCouncilElections.County, "2020", "psd", "pnl"), ballots, seats, context)], context);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2020");
        string First(string geo) => categories.Single(c => c.Code == Value("first_party", geo)).Label;
        Assert.Equal((60d, 40d, 5d), (Value("psd_votes", "RO121"), Value("pnl_votes", "RO121"), Value("independents_votes", "RO121")));
        Assert.Equal((18d, 12d, 0d, 30d), (Value("psd_seats", "RO121"), Value("pnl_seats", "RO121"), Value("independents_seats", "RO121"), Value("seats", "RO121")));
        Assert.Null(Value("psd_seats", "RO_1017"));
        Assert.Equal((Pnl, Psd, Psd), (First("RO_1017"), First("RO_1213"), First("RO121")));
        Assert.DoesNotContain(context.Issues.Issues, i => (i.Message + i.Context).Contains("PLACEHOLDER", StringComparison.Ordinal));
    }

    [Fact]
    public void Two_lists_with_as_many_seats_are_a_tie_and_independents_are_never_added_together()
    {
        var place = new AepCouncilPlace();
        place.Add(new AepCouncilBallot("ALBA", "1017", "", "1", 0, [new(Psd, 0, 50, 4), new(Pnl, 0, 40, 4), new(null, 1, 5, 3), new(null, 2, 5, 3)]));
        Assert.Equal((null, 4d), place.First(bySeats: true));
        Assert.Equal((Psd, 50d), place.First(bySeats: false));
    }

    [Fact]
    public void An_own_line_needs_one_percent_and_two_counties()
    {
        var other = new AepCompetitor(AepCompetitors.Other, "x", null, "x");
        var psd = AepCompetitors.Councils.Single(c => c.Slug == "psd");
        var issues = new IssueLog();

        AepCouncils.CheckOwnLines([(psd, Psd, 0.4, 40), (psd, Psd, 30, 41), (other, "ALIANȚA PENTRU PRAHOVA", 1.2, 1), (other, "PARTIDUL VERDE", 0.8, 30)], issues, "test");
        Assert.Empty(issues.Issues);

        AepCouncils.CheckOwnLines([(psd, Psd, 0.4, 40), (other, "PARTIDUL VERDE", 1.1, 30)], issues, "test");
        Assert.Equal(2, issues.Issues.Count(i => i.Code == "source.votes_own_line"));
    }

    [Theory]
    [InlineData("PARTIDUL ALIANŢA LIBERALILOR ŞI DEMOCRAŢILOR – ALDE", "PARTIDUL ALIANȚA LIBERALILOR ȘI DEMOCRAȚILOR")]
    [InlineData("ALIANȚA U.S.R. PLUS", "ALIANȚA USR PLUS")]
    [InlineData("PARTIDUL POPORULUI - DAN DIACONESCU", "PP-DD")]
    [InlineData("MIŞCAREA PENTRU BOTOŞANI", "MIŞCAREA PENTRU BOTOŞANI")]
    public void A_party_has_one_name_and_never_a_persons(string written, string shown) => Assert.Equal(shown, AepCompetitors.CouncilParty(written));

    [Theory]
    [InlineData(AepCouncilElections.Local, "largest_party")]
    [InlineData(AepCouncilElections.County, "first_party")]
    public void Every_council_indicator_is_civic_without_direction_and_sums_where_its_values_are(string type, string first)
    {
        var builder = new AepCouncilBuilder(type);
        var indicators = AepCouncilBuilder.Indicators(type, []);

        Assert.Equal($"ro-vote-{type}", builder.DatasetId);
        Assert.Equal(first, indicators[0].Id);
        Assert.Equal(indicators.Count, indicators.Select(i => i.Id).Distinct().Count());
        Assert.All(indicators, i => Assert.Equal((IndicatorSensitivity.Civic, null), (i.Sensitivity, i.Direction)));
        Assert.All(indicators.Where(i => i.Id.EndsWith("_votes", StringComparison.Ordinal) && i.Id != "valid_votes"), i => Assert.Equal("valid_votes", i.PartOf));
        Assert.All(indicators.Where(i => i.Id.EndsWith("_seats", StringComparison.Ordinal)), i => Assert.Equal("seats", i.PartOf));
        // A county council's seats are the county's: never summed from municipalities.
        Assert.Equal(type == AepCouncilElections.Local, builder.Checks.SumsTo.Single(s => s.From == GeoLevels.Lau).Indicators.Contains("seats"));
        Assert.Contains("seats", builder.Checks.SumsTo.Single(s => s.From == GeoLevels.Nuts3).Indicators);
        var own = AepCompetitors.Of(type).Select(c => c.Slug).Order(StringComparer.Ordinal);
        Assert.Equal(own, AepCouncilElections.Files[type].SelectMany(f => f.OnBallot).Distinct().Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData(6, 2, 2, AepMayorMajorityBuilder.Majority, 60.0)]
    [InlineData(5, 3, 2, AepMayorMajorityBuilder.LargestOnly, 50.0)]
    [InlineData(4, 4, 2, AepMayorMajorityBuilder.NobodysMajority, 40.0)]
    [InlineData(3, 5, 2, AepMayorMajorityBuilder.NobodysMajority, 30.0)]
    [InlineData(3, 7, 0, AepMayorMajorityBuilder.OthersMajority, 30.0)]
    [InlineData(0, 7, 3, AepMayorMajorityBuilder.OthersMajority, 0.0)]
    public void The_mayors_party_has_a_majority_only_above_half_of_the_seats(int psd, int pnl, int udmr, int category, double percent)
    {
        var council = new AepCouncilPlace();
        council.Add(new AepCouncilBallot("ALBA", "1017", "", "1", 0, [new(Psd, 0, 1, psd), new(Pnl, 0, 1, pnl), new("UNIUNEA DEMOCRATĂ MAGHIARĂ DIN ROMÂNIA", 0, 1, udmr)]));

        Assert.Equal((category, percent), AepMayorMajorityBuilder.Classify("PARTIDUL SOCIAL DEMOCRAT", council));
        Assert.Equal((AepMayorMajorityBuilder.IndependentMayor, null), AepMayorMajorityBuilder.Classify(AepMayorPartyBuilder.Independent, council));
        Assert.Equal((AepMayorMajorityBuilder.NoList, null), AepMayorMajorityBuilder.Classify("PACT PENTRU AIUD", council));
    }

    [Fact]
    public void A_place_without_a_mayors_party_or_with_several_councils_has_no_majority()
    {
        AepCouncilPlace Council(int ballots)
        {
            var place = new AepCouncilPlace();
            for (var i = 0; i < ballots; i++)
            {
                place.Add(new AepCouncilBallot("X", "", "", $"{i}", 0, [new(Psd, 0, 1, 9)]));
            }

            return place;
        }

        var issues = new IssueLog();
        var observations = AepMayorMajorityBuilder.Compute("2024", new Dictionary<string, string> { ["RO_1017"] = Psd, ["RO_179132"] = Psd },
            new Dictionary<string, AepCouncilPlace> { ["RO_1017"] = Council(1), ["RO_1213"] = Council(1), ["RO_179132"] = Council(6) }, issues);

        Assert.All(observations, o => Assert.Equal("RO_1017", o.GeoId));
        Assert.Contains("2 places with a council have no mayor's party", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Bucharests_general_mayor_of_2024_is_added_up_over_the_sectors_stations()
    {
        // The layout of "pv_final_cnty_pcj_b.csv", columns that are not read cut; counts and candidates made up.
        const string Text =
            "precinct_county_name,precinct_nr,uat_siruta,report_type_code,\"PLACEHOLDER A-PARTIDUL SOCIAL DEMOCRAT-voturi\",\"PLACEHOLDER B-voturi\"\n" +
            "Sector 1,1,179141,PG_SV,60,50\nSector 2,300,179150,PG_SV,10,40\n";
        var context = CountyFixtures.Context();

        var winner = Assert.Single(AepMayorPartyBuilder.GeneralMayor2024([.. Rows(Text)], [Psd], context));

        Assert.Equal(("RO_179132", AepMayorPartyBuilder.Independent), (winner.Key, winner.Value));
        Assert.Empty(context.Issues.Issues);
    }
}
