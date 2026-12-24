using System.Text;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;
using Locatrix.Domain.Items;

namespace Locatrix.Tests.Products.Content;

/// <summary>The counts whose things a map layer shows (ADR-0120): held against the layer's points, record by record.</summary>
public partial class ContentStepTests
{
    private const string TwoPoints =
        """{"features": [{"properties": {"id": "n1", "uat": "XF_1", "kind": "fuel"}}, {"properties": {"id": "n2", "uat": "XF_2", "kind": "fuel"}}]}""";

    [Fact]
    public void A_count_whose_records_are_all_on_its_layer_is_published()
    {
        var (figures, issues) = CountLayers(TwoPoints, "\"group\": \"fuel\"", ("XF_1", "n1"), ("XF_2", "n2"));

        Assert.Empty(issues);
        var figure = Assert.Single(figures);
        Assert.Equal(["xf-points"], figure.Layers!);
        Assert.Equal("fuel", figure.Group);
    }

    [Theory]
    [InlineData("n1", "n9", null, "1 of the 2 records of xf-shops/shops are not on the map and it has no 'partial' text")]
    [InlineData("n8", "n9", null, "only 0 of the 2 records of xf-shops/shops are on the map")]
    [InlineData("n2", "n1", null, "2 records of xf-shops/shops lie in another place on the map")]
    [InlineData("n1", "n2", "\"group\": \"charging\"", "2 records of xf-shops/shops are not of the kind 'charging' on the map")]
    public void A_count_its_layer_does_not_show_is_left_out_and_reported(string first, string second, string? member, string problem)
    {
        var (figures, issues) = CountLayers(TwoPoints, member, ("XF_1", first), ("XF_2", second));

        Assert.Empty(figures);
        var issue = Assert.Single(issues);
        Assert.Equal(ContentStep.CountLayerCode, issue.Code);
        Assert.Contains(problem, issue.Message, StringComparison.Ordinal);
    }

    /// <summary>Most of the schools have a position: the link is kept because the figure says why the others are missing.</summary>
    [Fact]
    public void A_count_mostly_on_its_layer_needs_words_for_the_rest()
    {
        var (figures, issues) = CountLayers(
            TwoPoints, "\"texts\": {\"partial\": {\"en\": \"Some have no position.\", \"ro\": \"Unele nu au poziție.\"}}", ("XF_1", "n1"), ("XF_2", "n2"), ("XF_2", "n9"));

        Assert.Empty(issues);
        Assert.Equal("Some have no position.", Assert.Single(figures).Texts!["partial"]["en"]);
    }

    /// <summary>"5 private schools" must not open a map of every school.</summary>
    [Fact]
    public void A_count_whose_layer_shows_more_than_it_counted_is_left_out_and_reported()
    {
        var (figures, issues) = CountLayers(TwoPoints, null, ("XF_1", "n1"));

        Assert.Empty(figures);
        Assert.Contains("1 points of the map are not among the records of xf-shops/shops", Assert.Single(issues).Message, StringComparison.Ordinal);
    }

    /// <summary>What no count could hold is no fault of the pair: a point outside every place, another kind, a year not counted yet.</summary>
    [Theory]
    [InlineData("\"kind\": \"fuel\"")]
    [InlineData("\"uat\": \"XF_2\", \"kind\": \"charging\"")]
    [InlineData("\"uat\": \"XF_2\", \"kind\": \"fuel\", \"date\": \"1999-01-02\"")]
    public void A_point_no_count_could_hold_does_not_break_the_pair(string other)
    {
        var points = $"{{\"features\": [{{\"properties\": {{\"id\": \"n1\", \"uat\": \"XF_1\", \"kind\": \"fuel\"}}}}, {{\"properties\": {{\"id\": \"n2\", {other}}}}}]}}";

        var (figures, issues) = CountLayers(points, "\"group\": \"fuel\"", ("XF_1", "n1"));

        Assert.Empty(issues);
        Assert.Single(figures);
    }

    [Fact]
    public void A_count_without_records_or_a_layer_without_its_file_is_left_out()
    {
        Assert.Contains("publishes no records to check", Assert.Single(CountLayers(TwoPoints, null).Issues).Message, StringComparison.Ordinal);
        Assert.Contains("has no file of points", Assert.Single(CountLayers(null, null, ("XF_1", "n1")).Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_new_version_of_a_counts_layer_reruns_the_step()
    {
        var step = CountStep(new Store(), null);

        Assert.NotEqual(
            step.Fingerprint([], [Points("1")]).Geography,
            step.Fingerprint([], [Points("2")]).Geography);
    }

    private static (IReadOnlyList<ContentFigure> Figures, IReadOnlyList<Locatrix.Domain.Build.BuildIssue> Issues) CountLayers(
        string? points, string? member, params (string Place, string Ref)[] records)
    {
        var store = new Store();
        if (points is not null)
        {
            store.Files["overlays/xf-points.geojson"] = Encoding.UTF8.GetBytes(points);
        }

        var entries = records.Select(r => $"{{\"indicator\": \"shops\", \"place\": \"{r.Place}\", \"period\": \"2026\", \"items\": [{{\"ref\": \"{r.Ref}\"}}]}}");
        store.Files["datasets/xf-shops/items/shops.XF.json"] = Encoding.UTF8.GetBytes($"{{\"entries\": [{string.Join(",", entries)}]}}");
        var dataset = Dataset("xf-shops", "shops") with
        {
            Items = new DatasetItems("datasets/xf-shops/items/", ["shops"], records.Length, new Dictionary<string, IReadOnlyList<string>> { ["shops"] = ["XF"] }),
        };

        var result = CountStep(store, member).Run([dataset], BuildTime, [Points("1")]);

        return (Assert.Single(Read<CountryContentArtifact>(store, "content/XF.json").Views!).Figures, result.Issues);
    }

    private static OverlayInfo Points(string version) => Overlay("xf-points") with
    {
        Path = "overlays/xf-points.geojson",
        Version = version,
        Tiles = null,
        Style = new OverlayStyle(ColorBy: "kind"),
        Time = new OverlayTime("date", OverlayTimeResolution.Year),
    };

    private static ContentStep CountStep(Store store, string? member) => new(
        store,
        [new Pack()],
        [
            new("XF", "Countries/XF/Content/views/count-layers.json",
                "{\"figures\": [{\"id\": \"shops\", \"refs\": [{\"datasetId\": \"xf-shops\", \"indicatorId\": \"shops\"}], \"layers\": [\"xf-points\"]"
                + (member is null ? "" : $", {member}") + "}]}"),
        ]);
}
