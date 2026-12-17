using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Products.GapsSeries;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Products.Links;

namespace Locatrix.Tests.Products.GapsSeries;

/// <summary>
/// The weighted Gaps measures computed ahead (finishing leftovers 2026-12-14): the shared fixture's independent numbers,
/// which indicators are weighted, and which population and period weight each period, as the web app picks them.
/// </summary>
public class GapsWeightsTests
{
    [Fact]
    public void Weighted_measures_match_the_shared_fixture()
    {
        foreach (var c in Fixture().GetProperty("cases").EnumerateArray())
        {
            var name = c.GetProperty("name").GetString()!;
            var rows = c.GetProperty("values").EnumerateArray().ToList();
            var values = rows.Select((r, i) => (i, r[1].GetDouble())).ToList();
            var weights = rows.Select(r => r[2].ValueKind == JsonValueKind.Number ? r[2].GetDouble() : double.NaN).ToList();
            var left = new HashSet<int>();

            var got = GapsWeights.Measures(0, "2024", values, weights, left);

            var expected = c.GetProperty("expected");
            Assert.Equal(expected.GetProperty("n").GetInt32(), got.N);
            Assert.Equal(expected.GetProperty("withoutWeight").GetInt32(), got.WithoutWeight);
            Assert.Equal(got.WithoutWeight, left.Count);
            Close(name, "mean", Optional(expected, "mean"), got.Mean);
            Close(name, "cv", Optional(expected, "cv"), got.Cv);
            Close(name, "gini", Optional(expected, "gini"), got.Gini);
        }
    }

    [Theory]
    [InlineData("EUR per inhabitant", Aggregation.None, true)]
    [InlineData("% of households", Aggregation.None, true)]
    [InlineData("Percent", Aggregation.None, true)]
    [InlineData("persons", Aggregation.Sum, false)]
    [InlineData("per 1,000 inhabitants", Aggregation.Sum, false)]
    [InlineData("°C", Aggregation.None, false)]
    [InlineData("superpowers", Aggregation.None, false)]
    public void Only_rates_are_weighted(string unit, string aggregation, bool rate)
    {
        Assert.Equal(rate, GapsWeights.IsRate(IndicatorPairsTests.Indicator("x") with { Unit = unit, Aggregation = aggregation }));
        Assert.False(GapsWeights.IsRate(IndicatorPairsTests.Indicator("x") with { Unit = "per km²", Concept = IndicatorConcept.AreaKm2 }));
    }

    [Fact]
    public void Each_period_is_weighted_by_the_population_holding_most_years_then_resident_first()
    {
        var domicile = Population("pop-domicile", IndicatorConcept.PopulationDomicile, ["2023", "2024", "2025"]);
        var resident = Population("pop-resident", IndicatorConcept.PopulationResident, ["2024"]);
        var elsewhere = Population("pop-nuts3", IndicatorConcept.PopulationResident, ["2023", "2024", "2025"]) with { GeoLevels = ["nuts3"] };
        DatasetInfo[] datasets = [domicile, resident, elsewhere];

        // Domicile holds all three years: it weights them all, even 2024, which the resident population has too.
        var all = GapsWeights.Sources(datasets, "XF", "lau", ["2023", "2024", "2025"]);
        Assert.Equal(["pop-domicile", "pop-domicile", "pop-domicile"], all.Values.Select(s => s.Population.Dataset.Id));

        // One year that both hold: the resident population first; a year neither holds is left out.
        var one = GapsWeights.Sources(datasets, "XF", "lau", ["2022", "2024"]);
        Assert.Equal("pop-resident", one["2024"].Population.Dataset.Id);
        Assert.False(one.ContainsKey("2022"));

        // A published dataset before a partial one of the same concept and years.
        var partial = resident with { Id = "pop-partial", Status = DatasetStatus.Partial };
        Assert.Equal("pop-resident", GapsWeights.Sources([partial, resident], "XF", "lau", ["2024"])["2024"].Population.Dataset.Id);

        Assert.Empty(GapsWeights.Sources(datasets, "XF", "nuts2", ["2024"]));
    }

    [Fact]
    public void The_populations_period_is_the_same_period_else_the_latest_of_the_year()
    {
        var monthly = Population("pop-monthly", IndicatorConcept.PopulationResident, ["2025-01", "2025-07"]);

        Assert.Equal("2025-07", GapsWeights.Sources([monthly], "XF", "lau", ["2025"])["2025"].Period);
        Assert.Equal("2025-01", GapsWeights.Sources([monthly], "XF", "lau", ["2025-01"])["2025-01"].Period);
    }

    internal static DatasetInfo Population(string id, string concept, string[] periods) =>
        IndicatorPairsTests.Dataset(id, IndicatorPairsTests.Indicator("population") with { Unit = "persons", Aggregation = Aggregation.Sum, Concept = concept }) with
        {
            GeoLevels = ["lau"],
            Periods = periods,
        };

    private static double? Optional(JsonElement element, string member) =>
        element.TryGetProperty(member, out var value) && value.ValueKind == JsonValueKind.Number ? value.GetDouble() : null;

    private static void Close(string name, string what, double? expected, double? got)
    {
        Assert.True(expected.HasValue == got.HasValue, $"{name}: {what} expected {expected?.ToString(CultureInfo.InvariantCulture) ?? "none"}, got {got?.ToString(CultureInfo.InvariantCulture) ?? "none"}");
        if (expected is { } e && got is { } g)
        {
            Assert.True(Math.Abs(e - g) <= 1e-12 * Math.Max(1, Math.Abs(e)), $"{name}: {what} expected {e}, got {g}");
        }
    }

    private static JsonElement Fixture() =>
        JsonDocument.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "analytics", "gaps-weighted-fixture.json"))).RootElement;
}
