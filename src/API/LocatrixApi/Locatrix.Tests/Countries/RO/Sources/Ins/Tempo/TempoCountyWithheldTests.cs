using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

public class TempoCountyWithheldTests
{
    [Fact]
    public void Withheld_places_lose_their_values_of_that_year_only_and_are_named()
    {
        var issues = new IssueLog();

        var result = TempoCountyBuilder.Withhold(
            [new Observation("families", "RO221", "2025", 1874), new Observation("families", "RO221", "2024", 3987), new Observation("families", "RO224", "2025", 8868)],
            [new TempoWithheld(["RO221"], 2025, "Looks swapped.")], issues);

        Assert.Equal([("RO221", "2024"), ("RO224", "2025")], result.Select(o => (o.GeoId, o.Period)));
        Assert.Contains("families RO221 2025 1874", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_span_of_years_is_withheld_from_its_first_to_its_last()
    {
        var issues = new IssueLog();

        var result = TempoCountyBuilder.Withhold(
            [new("life", "RO415", "2010", 75), new("life", "RO415", "2011", 76), new("life", "RO415", "2025", 82), new("life", "RO415", "2026", 77)], [new TempoWithheld(["RO415"], 2011, "Too few deaths.", 2025)], issues);

        Assert.Equal([75, 77], result.Select(o => o.Value));
        Assert.StartsWith("2 values left out", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }
}
