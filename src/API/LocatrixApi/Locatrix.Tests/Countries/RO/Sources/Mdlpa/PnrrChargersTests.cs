using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

public class PnrrChargersTests
{
    // Real rows of "Statii reincarcare vehicule electrice prin PNRR_C5 si C10.xlsx" (read 2026-12-04): title, header,
    // UAT rows, a county council, Bucharest (municipality, sectors, ministries) and the file's total rows (the totals are those of the
    // whole county, so with this sample's rows they differ and are reported).
    private const string Sheet = """
        Tabel stații de reîncărcare pe UAT-uri și județe|||
        ConcatBenefJud|Beneficiar|Județ|Statii
        AIUDALBA|AIUD|ALBA|10
        ALBA IULIAALBA|ALBA IULIA|ALBA|43
        Județul ALBA prin Consiliul Județean ALBAALBA|Județul ALBA prin Consiliul Județean ALBA|ALBA|2
        |ALBA Total||234
        BUCUREȘTIBUCUREȘTI|BUCUREȘTI|BUCUREȘTI|220
        SECTORUL 1BUCUREȘTI|SECTORUL 1|BUCUREȘTI|31
        SECTORUL 5BUCUREȘTI|SECTORUL 5|BUCUREȘTI|0
        Ministerul Afacerilor InterneBUCUREȘTI|Ministerul Afacerilor Interne|BUCUREȘTI|47
        |BUCUREȘTI Total||500
        |Grand Total||7673
        """;

    [Fact]
    public void Matches_uats_by_name_in_their_county_adds_bucharest_sectors_and_keeps_county_councils_apart()
    {
        var context = CountyFixtures.Context();

        var observations = PnrrChargersBuilder.ReadSheet(CountyFixtures.Rows(Sheet), "2024", context);

        Assert.Equal(43, CountyFixtures.Value(observations, "pnrr_ev_stations", "RO_1017", "2024"));
        Assert.Equal(10, CountyFixtures.Value(observations, "pnrr_ev_stations", "RO_1213", "2024"));
        Assert.Equal(251, CountyFixtures.Value(observations, "pnrr_ev_stations", "RO_179132", "2024"));
        Assert.Equal(53, CountyFixtures.Value(observations, "pnrr_ev_stations", "RO121", "2024"));
        Assert.Equal(2, CountyFixtures.Value(observations, "pnrr_ev_stations_county_council", "RO121", "2024"));
        Assert.Equal(304, CountyFixtures.Value(observations, "pnrr_ev_stations", "RO", "2024"));
        Assert.Equal(2, CountyFixtures.Value(observations, "pnrr_ev_stations_county_council", "RO", "2024"));
    }

    [Fact]
    public void Reports_a_beneficiary_that_is_no_uat_and_every_sum_that_differs_from_the_files_totals()
    {
        var context = CountyFixtures.Context();

        PnrrChargersBuilder.ReadSheet(CountyFixtures.Rows(Sheet), "2024", context);

        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("Ministerul Afacerilor Interne", StringComparison.Ordinal) && i.Message.Contains("47", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("Alba", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("grand total", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("București", StringComparison.Ordinal) && i.Message.Contains("298", StringComparison.Ordinal));
    }

    [Fact]
    public void Gives_a_record_per_beneficiary_with_stations_weighted_by_them__and_a_county_council_s_at_its_county()
    {
        var context = CountyFixtures.Context();
        var items = new List<ItemEntry>();

        var observations = PnrrChargersBuilder.ReadSheet(CountyFixtures.Rows(Sheet), "2024", context, items);

        // Bucharest: the municipality's row and sector 1's; sector 5 has 0 stations and no record.
        var bucharest = Assert.Single(items, e => e.Place == "RO_179132");
        Assert.Equal(["BUCUREȘTI", "SECTORUL 1"], bucharest.Items.Select(i => i.Name));
        Assert.Equal([220d, 31d], bucharest.Items.Select(i => i.Weight!.Value));
        Assert.Equal(4, items.Count);
        Assert.Equal(3, items.Count(e => e.Indicator == "pnrr_ev_stations"));
        var council = Assert.Single(items, e => e.Indicator == "pnrr_ev_stations_county_council");
        Assert.Equal("RO121", council.Place);
        Assert.Equal("Județul ALBA prin Consiliul Județean ALBA", Assert.Single(council.Items).Name);
        Assert.Equal(2, council.Items[0].Weight);

        var draft = new DatasetDraft("ro-pnrr-ev-chargers", "Test", "", Categories.PublicMoney, [], [], TemporalResolution.Snapshot, "",
            [PnrrChargersBuilder.Uat, PnrrChargersBuilder.CountyCouncil], [], DateTimeOffset.UnixEpoch, null, []);
        Assert.NotNull(ItemsWriter.Check(draft, observations, items, context.Geography, context.Issues));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == IssueCodes.ItemsMismatch);
    }

    [Theory]
    [InlineData("Județul ALBA prin Consiliul Județean ALBA", true)]
    [InlineData("ALBA IULIA", false)]
    public void Tells_county_councils_from_uats(string beneficiary, bool council) =>
        Assert.Equal(council, PnrrChargersBuilder.IsCountyCouncil(beneficiary));
}
