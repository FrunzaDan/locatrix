using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

public class WastewaterInvestmentTests
{
    // The columns read of "UWWTD Art.17  FLAAgglomeration 2022" (2026-12-26): the first two rows as they are, the codes of the others
    // changed to the places of the test geography.
    private const string Sheet = """
        flarepCode|aggCode|aggName|flaggStatus|flaggExpecDateCompletion|flaggInv
        RO09|ROAG_102552|1 DECEMBRIE|NC|2026-12-31|10.818243
        RO09|ROAG_5229|AIUD-LOPADEA NOUA|NC|2024-12-31|6.320295
        RO09|ROAG_1017|ALBA IULIA|NC|2024-12-31|2.5
        RO09|ROAG_1017_01|MICESTI|NC|2027-12-31|0
        RO09|ROAG_1213|ALBA IULIA|NC|2027-12-31|4
        RO09|ROAG_179132|BUCURESTI|C|2022-12-31|325.337174
        RO09|ROAG_1213_01|AIUD|NC|2027-12-31|
        RO09|ROAG_1017|ALBA IULIA|NC|2024-12-31|2.5
        """;

    [Fact]
    public void Adds_the_cost_of_the_areas_that_do_not_comply_and_places_only_what_is_clear()
    {
        var context = CountyFixtures.Context();

        var observations = WastewaterInvestmentBuilder.Read(CountyFixtures.Rows(Sheet), context);

        (double?, double?) Of(string geo) => (CountyFixtures.Value(observations, "wastewater_investment_need_meur", geo, "2022"),
            CountyFixtures.Value(observations, "wastewater_agglomerations_not_compliant", geo, "2022"));
        // A cost of zero is the report's own figure: the area counts.
        Assert.Equal((2.5, 2d), Of("RO_1017"));
        // The code is Aiud's, the name Alba Iulia's: on the county, on neither town.
        Assert.Equal((null, null), Of("RO_1213"));
        Assert.Equal((6.5, 3d), Of("RO121"));
        // Codes outside the test geography count for the country only.
        Assert.Equal((23.638538, 5d), Of("RO"));
        Assert.Equal((null, null), Of("RO_179132"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoAmbiguous && i.Message.Contains("ROAG_1213 ", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("ROAG_1213_01", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("twice", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.agglomerations" && i.Message.Contains("2 a planned end before 2025", StringComparison.Ordinal)
            && i.Message.Contains("1 that comply (325.3 million EUR)", StringComparison.Ordinal));
    }

    [Fact]
    public void No_area_is_both_placed_by_hand_and_left_on_its_county() =>
        Assert.Empty(WastewaterInvestmentBuilder.Elsewhere.Keys.Intersect(WastewaterInvestmentBuilder.CountyOnly.Keys));
}
