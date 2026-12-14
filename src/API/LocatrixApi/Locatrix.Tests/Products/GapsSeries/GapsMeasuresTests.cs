using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Products.GapsSeries;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.GapsSeries;

/// <summary>
/// The Gaps measures of one period against the shared fixture (<c>Fixtures/analytics/gaps-fixture.json</c>), which the
/// web app's <c>inequality.spec.ts</c> reads too: the two sides cannot drift.
/// </summary>
public class GapsMeasuresTests
{
    [Fact]
    public void Every_fixture_case_gives_the_expected_measures()
    {
        var cases = Fixture().GetProperty("cases").EnumerateArray().ToList();
        Assert.True(cases.Count >= 8);
        foreach (var c in cases)
        {
            var name = c.GetProperty("name").GetString()!;
            var values = c.GetProperty("values").EnumerateArray().Select(v => (v[0].GetString()!, v[1].GetDouble())).ToList();
            var expected = c.GetProperty("expected");
            var got = GapsMeasures.Summarise("2024", values);

            Assert.Equal("2024", got.Period);
            Assert.Equal(expected.GetProperty("n").GetInt32(), got.N);
            Close(name, "mean", Optional(expected, "mean"), got.Mean);
            Close(name, "sd", Optional(expected, "sd"), got.Sd);
            Close(name, "gini", Optional(expected, "gini"), got.Gini);
            Fifth(name, "bottom", expected, got.Bottom);
            Fifth(name, "top", expected, got.Top);
            Assert.Equal(expected.TryGetProperty("negatives", out var negatives) ? negatives.GetInt32() : null, got.Negatives);
            Assert.Null(got.BreakFlag);
        }
    }

    [Fact]
    public void Gini_needs_two_finite_non_negative_values_and_a_sum_above_zero()
    {
        Assert.Null(GapsMeasures.Gini([5]));
        Assert.Null(GapsMeasures.Gini([0, 0]));
        Assert.Null(GapsMeasures.Gini([1, -1, 3]));
        Assert.Null(GapsMeasures.Gini([1, double.PositiveInfinity]));
        Assert.Equal(0, GapsMeasures.Gini([4, 4, 4])!.Value, 12);
        Assert.Equal(0.5, GapsMeasures.Gini([0, 10])!.Value, 12);
    }

    private static void Fifth(string name, string member, JsonElement expected, GapsFifth? got)
    {
        if (!expected.TryGetProperty(member, out var fifth))
        {
            Assert.Null(got);
            return;
        }

        Assert.NotNull(got);
        Assert.Equal(fifth.GetProperty("count").GetInt32(), got.Count);
        Close(name, $"{member}.mean", fifth.GetProperty("mean").GetDouble(), got.Mean);
        Close(name, $"{member}.median", fifth.GetProperty("median").GetDouble(), got.Median);
    }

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
        JsonDocument.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "analytics", "gaps-fixture.json"))).RootElement;
}
