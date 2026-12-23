using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Edu;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Edu;

public class ExamAggregationTests
{
    private static readonly SchoolDirectory Schools = new(new Dictionary<string, IReadOnlyDictionary<string, string>>
    {
        // Real codes and localities (2025-2026 network): Alba Iulia (1026) and Aiud (1222).
        ["2025-2026"] = new Dictionary<string, string> { ["0161102422"] = "1026", ["0161100022"] = "1026", ["0161103328"] = "1222" },
        ["2024-2025"] = new Dictionary<string, string> { ["0161102856"] = "1222" },
    });

    private static ExamFile File()
    {
        var bySchool = new Dictionary<string, ExamTally>
        {
            ["0161102422"] = new(12, 11, 9, 77.0),
            ["0161100022"] = new(3, 3, 2, 18.0),
            ["0161103328"] = new(9, 9, 5, 54.0),
            ["0161102856"] = new(1, 0, 0, 0),
            ["4061304226"] = new(5, 5, 4, 30.0), // a UCECOM school missing from every network
        };
        return new ExamFile(bySchool, bySchool.Values.Aggregate(ExamTally.Zero, ExamTally.Add) + new ExamTally(2, 1, 1, 6.0), 32);
    }

    [Fact]
    public void Adds_schools_up_per_uat_and_county_and_keeps_every_candidate_in_the_national_total()
    {
        var placed = ExamAggregation.Aggregate(File(), Schools, "2025-2026", TestGeography.Create());

        Assert.Equal(new ExamTally(15, 14, 11, 95.0), placed.ByGeo["RO_1017"]);
        Assert.Equal(new ExamTally(10, 9, 5, 54.0), placed.ByGeo["RO_1213"]);
        Assert.Equal(new ExamTally(25, 23, 16, 149.0), placed.ByGeo["RO121"]);
        Assert.Equal(new ExamTally(32, 29, 21, 185.0), placed.ByGeo["RO"]); // with the unmatched school and 2 without a code
        Assert.Equal(5, placed.UnmatchedSchools["4061304226"]);
        Assert.Equal(1, placed.CandidatesByFallbackYear["2024-2025"]);
    }

    [Fact]
    public void Withholds_values_from_fewer_than_ten_candidates_and_their_only_county_partner()
    {
        var geography = TestGeography.Create();
        var placed = ExamAggregation.Aggregate(File(), Schools, "2025-2026", geography);
        var issues = new IssueLog();

        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.NationalEvaluationSpec.Indicators, placed.ByGeo, "2026", geography, issues, "EN 2026");

        double? Value(string indicator, string geo) =>
            observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

        // Aiud: 10 enrolled (counts published), 9 present (every result withheld).
        Assert.Equal(10, Value("en_candidates_enrolled", "RO_1213"));
        Assert.Equal(9, Value("en_candidates_present", "RO_1213"));
        Assert.Null(Value("en_share_average_5", "RO_1213"));
        Assert.Null(Value("en_mean_average", "RO_1213"));
        Assert.Null(Value("en_candidates_average_5", "RO_1213"));

        // Aiud is Alba's only withheld UAT: Alba Iulia's results are withheld too, or Aiud's would follow from the county's.
        Assert.Equal(14, Value("en_candidates_present", "RO_1017"));
        Assert.Null(Value("en_candidates_average_5", "RO_1017"));
        Assert.Null(Value("en_share_average_5", "RO_1017"));

        // The county and the country count every candidate.
        Assert.Equal(69.5652, Value("en_share_average_5", "RO121")); // 16 / 23
        Assert.Equal(72.4138, Value("en_share_average_5", "RO")); // 21 / 29
        Assert.Equal(6.3793, Value("en_mean_average", "RO")); // 185 / 29

        var withheld = Assert.Single(issues.Issues);
        Assert.Equal(IssueCodes.PrivacyWithheld, withheld.Code);
        Assert.Equal(IssueSeverity.Info, withheld.Severity);
        Assert.Contains("en_share_average_5 2 (1 secondary)", withheld.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("en_candidates_enrolled", withheld.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Computes_uat_rates_and_means_from_counts_when_no_value_is_withheld()
    {
        var byGeo = new Dictionary<string, ExamTally>
        {
            ["RO_1017"] = new(15, 14, 11, 95.0),
            ["RO_1213"] = new(12, 12, 6, 60.0),
            ["RO121"] = new(27, 26, 17, 155.0),
        };
        var issues = new IssueLog();

        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.NationalEvaluationSpec.Indicators, byGeo, "2026", TestGeography.Create(), issues, "EN 2026");

        Assert.Contains(new Observation("en_share_average_5", "RO_1017", "2026", 78.5714, SmallGroups.Flag), observations); // 11 / 14: a small group (ADR-0103)
        Assert.Contains(new Observation("en_mean_average", "RO_1017", "2026", 6.7857, SmallGroups.Flag), observations); // 95 / 14
        Assert.Contains(new Observation("en_candidates_present", "RO_1017", "2026", 14), observations); // a count is never flagged
        Assert.Contains(new Observation("en_share_average_5", "RO121", "2026", 65.3846), observations); // 17 / 26
        Assert.Equal(15, observations.Count);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Computes_the_pass_rate_from_counts_and_never_publishes_an_empty_group()
    {
        var geography = TestGeography.Create();
        var byGeo = new Dictionary<string, ExamTally>
        {
            ["RO_1017"] = new(12, 0, 0, 0), // everyone absent: no rate
            ["RO121"] = new(40, 30, 21, 0),
        };

        var observations = ExamResultsBuilder.Observations(
            ExamResultsBuilder.BaccalaureateSpec.Parts[0].Indicators, byGeo, "2026", geography, new IssueLog(), "Bac 2026");

        Assert.DoesNotContain(observations, o => o.GeoId == "RO_1017" && o.IndicatorId == "bac_pass_rate");
        Assert.Contains(new Observation("bac_pass_rate", "RO121", "2026", 70), observations);
        Assert.Contains(new Observation("bac_candidates_present", "RO_1017", "2026", 0), observations);
    }
}
