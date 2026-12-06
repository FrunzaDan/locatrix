using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Aep;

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
