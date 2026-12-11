using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Locatrix.Tests.Products.Links;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>Related lists (ADR-0084) are kept only when the named dataset publishes records for the named indicator.</summary>
public class RelatedItemsCheckTests
{
    private static readonly DatasetInfo Register = Listed(IndicatorPairsTests.Dataset("register", IndicatorPairsTests.Indicator("units")));

    private static DatasetInfo Listed(DatasetInfo dataset) =>
        dataset with { Items = new DatasetItems("datasets/register/items/", ["units"], 3, new Dictionary<string, IReadOnlyList<string>> { ["units"] = ["XF1"] }) };

    private static DatasetInfo Totals(string dataset, string indicator) =>
        IndicatorPairsTests.Dataset("totals", IndicatorPairsTests.Indicator("units_total") with
        {
            Table = new SourceTable("TUR101C"),
            Listing = new IndicatorListing(new RelatedItems(dataset, indicator)),
        });

    [Fact]
    public void Keeps_a_link_to_published_records()
    {
        var issues = new IssueLog();
        var result = RelatedItemsCheck.Apply([Register, Totals("register", "units")], issues);
        Assert.Equal(new RelatedItems("register", "units"), result[1].Indicators[0].Listing?.Related);
        Assert.Empty(issues.Issues);
    }

    [Theory]
    [InlineData("register", "beds")]
    [InlineData("missing", "units")]
    public void Drops_a_link_to_records_that_are_not_published_and_reports_it(string dataset, string indicator)
    {
        var issues = new IssueLog();
        var result = RelatedItemsCheck.Apply([Register, Totals(dataset, indicator)], issues);
        var listing = result[1].Indicators[0].Listing;
        Assert.NotNull(listing);
        Assert.Null(listing.Related);
        Assert.Equal("TUR101C", result[1].Indicators[0].Table?.Code);
        Assert.Equal(IssueCodes.ItemsRelatedMissing, Assert.Single(issues.Issues).Code);
    }
}
