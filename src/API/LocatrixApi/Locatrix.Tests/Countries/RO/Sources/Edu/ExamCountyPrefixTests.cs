using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

/// <summary>The county of a school in no UAT, from the first two digits of its SIIIR code (observed rule, ADR-0020 privacy).</summary>
public class ExamCountyPrefixTests
{
    private static SchoolDirectory Schools(params (string Code, string Siruta)[] codes) =>
        new(new Dictionary<string, IReadOnlyDictionary<string, string>>
        {
            ["2025-2026"] = codes.ToDictionary(c => c.Code, c => c.Siruta),
        });

    [Fact]
    public void Checks_the_prefix_against_every_school_whose_locality_is_known()
    {
        var geography = TestGeography.Create();

        // Real: Alba Iulia (01 → Alba) and Bucharest sector 1 (40 → Bucharest). Locality 99999 is in no UAT: not compared.
        var holds = Schools(("0161102422", "1026"), ("4061100016", "179141"), ("0161199999", "99999")).CheckCountyPrefix(geography);
        // Made up: a code starting with 11 (Caraș-Severin) in Alba Iulia.
        var broken = Schools(("0161102422", "1026"), ("1161102422", "1026")).CheckCountyPrefix(geography);

        Assert.Equal((2, 0, true), (holds.Checked, holds.Mismatches, holds.Holds));
        Assert.Equal((2, 1, false), (broken.Checked, broken.Mismatches, broken.Holds));
        Assert.Contains("1161102422", broken.Examples[0], StringComparison.Ordinal);
    }

    [Fact]
    public void Counts_a_school_in_no_network_in_its_county_and_hides_it_like_a_withheld_uat()
    {
        var geography = TestGeography.Create();
        var schools = Schools(("0161102422", "1026"), ("0161103328", "1222"));
        var bySchool = new Dictionary<string, ExamTally>
        {
            ["0161102422"] = new(30, 28, 20, 0),
            ["0161103328"] = new(12, 12, 8, 0),
            ["0161206017"] = new(4, 4, 3, 0), // made up: an Alba code (prefix 01) in no network
            ["4061304226"] = new(5, 5, 4, 0), // UCECOM "Spiru Haret", Bucharest
            ["X1"] = new(2, 2, 1, 0), // no valid code: national only
        };
        var file = new ExamFile(bySchool, bySchool.Values.Aggregate(ExamTally.Zero, ExamTally.Add), 53);
        var issues = new IssueLog();

        var placed = ExamAggregation.Aggregate(file, schools, "2025-2026", geography, countyByPrefix: true);
        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.BaccalaureateSpec.Parts[0].Indicators, placed.ByGeo, "2026", geography, issues, "Bac 2026", placed.CountyOnlyByCounty);

        Assert.Equal(new ExamTally(46, 44, 31, 0), placed.ByGeo["RO121"]);
        Assert.Equal(new ExamTally(5, 5, 4, 0), placed.ByGeo["RO321"]);
        Assert.Equal(new ExamTally(4, 4, 3, 0), placed.CountyOnlyByCounty["RO121"]);
        Assert.Equal(["0161206017", "4061304226"], placed.CountyOnlySchools.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(2, Assert.Single(placed.UnmatchedSchools).Value);
        Assert.Equal(9, placed.CandidatesCountyOnly);

        // Alba's 4 candidates in no UAT would follow from the county minus its UATs: Aiud (the smallest UAT) is withheld.
        Assert.DoesNotContain(observations, o => o.GeoId == "RO_1213");
        Assert.Contains(observations, o => o.GeoId == "RO_1017" && o.IndicatorId == "bac_pass_rate");
        Assert.Contains(new Observation("bac_candidates_enrolled", "RO121", "2026", 46), observations);
        Assert.Contains(issues.Issues, i => i.Message.Contains("(lau,", StringComparison.Ordinal)
            && i.Message.Contains("bac_candidates_enrolled 1 (1 secondary)", StringComparison.Ordinal)
            && i.Message.Contains("bac_pass_rate 1 (1 secondary)", StringComparison.Ordinal));

        // Bucharest has only the 5 UCECOM candidates: below 10, so the county value itself is withheld.
        Assert.DoesNotContain(observations, o => o.GeoId == "RO321");
    }
}
