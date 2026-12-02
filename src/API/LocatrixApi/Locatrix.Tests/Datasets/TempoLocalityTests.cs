using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Datasets;

public class TempoLocalityTests
{
    // Row layout and labels as returned by the TEMPO pivot for LOC104B (verified 2026-12-02). The county totals are set to
    // fit the two-UAT test geography, not INS's real Alba totals.
    private const string Header = "Surse de finantare, Judete, Localitati , Ani, UM: Numar, Valoare\n";
    private static readonly string[] Listed = ["1017 MUNICIPIUL ALBA IULIA", "1213 MUNICIPIUL AIUD"];
    private static readonly Dictionary<string, string> Indicators = new() { ["Total"] = "dwellings_completed" };

    private static TempoLocalityBuilder.CountyResult Read(string body, IReadOnlyList<string>? listed = null) =>
        TempoLocalityBuilder.ReadCounty(TempoTable.Parse(Header + body, 6).Rows, listed ?? Listed, Indicators, TestGeography.Create(), "LOC104B Alba");

    [Fact]
    public void Writes_zero_for_a_listed_locality_without_a_row_when_the_county_total_matches()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2024, Numar, 243
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 243
            """);

        Assert.Equal("RO121", result.CountyId);
        Assert.Equal(1, result.ZerosWritten);
        Assert.Empty(result.Problems);
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1213", Period: "2024", Value: 0 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1017", Value: 243 });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO121", Value: 243 });
    }

    [Fact]
    public void Leaves_a_locality_without_a_value_when_the_county_total_does_not_match()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2024, Numar, 300
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 243
            """);

        Assert.Equal(0, result.ZerosWritten);
        Assert.DoesNotContain(result.Observations, o => o.GeoId == "RO_1213");
        Assert.Contains(result.Problems, p => p.Code == IssueCodes.ValueInvalid);
    }

    [Fact]
    public void Reports_a_listed_locality_with_no_uat_and_skips_years_before_the_first()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2014, Numar, 100
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2014, Numar, 100
            Total, Alba, TOTAL, Anul 2024, Numar, 10
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 10
            """, [.. Listed, "99999 COMUNA INEXISTENTA"]);

        // Listed but with no values: recorded, not a warning.
        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.GeoUnmatched, Warning: false } && p.Message.Contains("99999", StringComparison.Ordinal));
        Assert.DoesNotContain(result.Observations, o => o.Period == "2014");
        Assert.Equal(3, result.Observations.Count); // county, Alba Iulia, Aiud = 0
    }

    [Fact]
    public void Warns_about_a_locality_with_values_that_is_no_uat_and_keeps_it_in_the_county_check()
    {
        var result = Read("""
            Total, Alba, TOTAL, Anul 2024, Numar, 15
            Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar, 10
            Total, Alba, 99999 COMUNA INEXISTENTA, Anul 2024, Numar, 5
            """, [.. Listed, "99999 COMUNA INEXISTENTA"]);

        Assert.Contains(result.Problems, p => p is { Code: IssueCodes.GeoUnmatched, Warning: true });
        Assert.Contains(result.Observations, o => o is { GeoId: "RO_1213", Value: 0 }); // 10 + 5 = 15: the total matches
    }

    [Fact]
    public void Each_dataset_has_unique_indicators_taken_from_INS_totals()
    {
        var tempo = new TempoClient(null!);
        foreach (var builder in new[] { TempoLocalityBuilder.DwellingsCompleted(tempo), TempoLocalityBuilder.Tourism(tempo), TempoLocalityBuilder.SchoolPopulation(tempo) })
        {
            Assert.NotEmpty(builder.Spec.Indicators);
            Assert.Equal(builder.Spec.Indicators.Count, builder.Spec.Indicators.Select(i => i.Definition.Id).Distinct().Count());
            Assert.All(builder.Spec.Indicators, i => Assert.Empty(i.Definition.DerivedLevels));
        }
    }
}
