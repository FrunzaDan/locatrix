using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.Tests.Core.Specs;

/// <summary>
/// The kinds that replaced C# lists (ADR-0060): census tables, local-budget datasets and RO-ADAPT parameters. The
/// committed files load as the lists did, and a bad file stops the build naming itself.
/// </summary>
public class DataKindsTests
{
    private static readonly string[] Languages = ["ro"];

    private const string Census = "Countries/RO/Specs/society/ro-census-2021-religion.json";
    private const string Budget = "Countries/RO/Specs/public-money/ro-local-budget-county-council-revenue.json";
    private const string Climate = "Countries/RO/Specs/climate/ro-roadapt-temperature.json";

    [Fact]
    public void The_committed_files_give_the_eight_census_tables_ten_budgets_and_six_parameters()
    {
        Assert.Equal(8, KindSpecs.CensusTables.Count);
        Assert.Equal(3, KindSpecs.CensusIdentityTables.Count);
        Assert.Equal(10, KindSpecs.LocalBudgets.Count);
        Assert.Equal(6, KindSpecs.RoAdapt.Count);
        Assert.All(KindSpecs.RoAdapt, p => Assert.Equal("climate", p.Category));
        Assert.All(KindSpecs.LocalBudgets, s => Assert.Equal("public-money", s.Category));
    }

    [Fact]
    public void A_census_table_names_its_columns_by_id_and_keeps_their_order()
    {
        var religion = KindSpecs.Census("ro-census-2021-religion");
        Assert.Equal(24, religion.Columns);
        var identity = Assert.Single(religion.Identities);
        Assert.Equal(0, identity.Total);
        Assert.Equal(Enumerable.Range(1, 23), identity.Parts);
        Assert.All(religion.Indicators, i => Assert.Equal("persons", i.Unit));
    }

    [Fact]
    public void A_census_table_with_grouped_columns_checks_every_column_number()
    {
        const string grouped = "Countries/RO/Specs/labour/ro-census-2021-employment-by-activity.json";
        var spec = KindSpecs.Census("ro-census-2021-employment-by-activity");
        Assert.Equal(20, spec.Columns);
        Assert.Equal([2, 3, 4, 5], spec.ColumnsOf(1));

        Assert.Contains("every indicator names its own columns, from 1 to 6", Problem(grouped, Edit(grouped, o => o["columns"] = 6)), StringComparison.Ordinal);
        Assert.Contains("need the table's 'columns'", Problem(grouped, Edit(grouped, o => o.Remove("columns"))), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("layout", "diagonal", "unknown layout 'diagonal'")]
    [InlineData("headerWords", null, "'headerWords' needs at least one word")]
    public void A_census_table_with_a_bad_member_is_refused(string member, string? value, string message)
    {
        var json = Edit(Census, o => o[member] = value is null ? new JsonArray() : value);
        Assert.Contains(message, Problem(Census, json), StringComparison.Ordinal);
    }

    [Fact]
    public void A_census_table_refuses_a_part_of_or_an_identity_that_names_no_column()
    {
        var partOf = Edit(Census, o => o["indicators"]![1]!["partOf"] = "nowhere");
        Assert.Contains("'partOf' 'nowhere' is no indicator of the file", Problem(Census, partOf), StringComparison.Ordinal);
        var identity = Edit(Census, o => o["identities"]![0]!["parts"]!.AsArray().Add("nowhere"));
        Assert.Contains("must be indicators of the file", Problem(Census, identity), StringComparison.Ordinal);
    }

    [Fact]
    public void A_census_table_needs_the_other_language_next_to_every_text()
    {
        var json = Edit(Census, o => o["title"] = new JsonObject { ["en"] = "Census 2021: religion" });
        Assert.Contains("needs its 'ro' text", Problem(Census, json), StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("level", "region", "unknown level 'region'")]
    [InlineData("view", "everything", "unknown view 'everything'")]
    public void A_local_budget_with_an_unknown_level_or_view_is_refused(string member, string value, string message) =>
        Assert.Contains(message, Problem(Budget, Edit(Budget, o => o[member] = value)), StringComparison.Ordinal);

    [Fact]
    public void A_local_budget_level_needs_a_headline_dataset_to_report_its_checks_with()
    {
        var specs = KindSpecs.LocalBudgets.Where(s => s.View != LocalBudgetView.Headline).ToList();
        var error = Assert.Throws<InvalidDataException>(() => new LocalBudgetKind().AddBuilders(new ServiceCollection(), [.. specs]));
        Assert.Contains("no 'headline' dataset of its level", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_parameter_s_slug_must_be_the_end_of_its_id()
    {
        var json = Edit(Climate, o => o["slug"] = "precipitation");
        Assert.Contains("'slug' 'precipitation' must be the id without", Problem(Climate, json), StringComparison.Ordinal);
    }

    [Fact]
    public void A_parameter_s_band_needs_two_different_columns()
    {
        var json = Edit(Climate, o => o["high"]!["column"] = o["low"]!["column"]!.GetValue<string>());
        Assert.Contains("two different percentile columns", Problem(Climate, json), StringComparison.Ordinal);
    }

    private static string Edit(string path, Action<JsonObject> edit)
    {
        var node = JsonNode.Parse(DatasetSpecLoader.EmbeddedFiles().Single(f => f.Path == path).Json)!.AsObject();
        edit(node);
        return node.ToJsonString();
    }

    private static string Problem(string path, string json) =>
        Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([(path, json)], Languages)).Message;
}
