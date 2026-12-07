using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;

namespace Locatrix.BusinessLogic.Products.Ratios;

/// <summary>
/// Checks every ratio spec's inputs when the pipeline is put together, before any download (ADR-0031 amendment): each
/// numerator and denominator (each term of a signed sum, and each <c>plus</c> line) names a dataset some builder of the pipeline builds and an
/// indicator that builder can publish (<see cref="IDatasetBuilder.IndicatorIds"/>). A bad input throws
/// <see cref="InvalidDataException"/> naming the spec file, like any other spec problem, so the CLI stops with exit 2.
/// Whether a build actually publishes the indicator (a budget line the tables lack) is still found when the ratio runs.
/// Run through <see cref="RatiosModule.CheckInputs"/> (<c>IPipelineModule.CheckInputs</c>).
/// </summary>
public static class RatioInputCheck
{
    /// <param name="specs">The loaded spec files (their paths name the problem).</param>
    /// <param name="buildable">Dataset id → the indicator ids its builder can publish.</param>
    public static void Check(DatasetSpecs specs, IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable)
    {
        ArgumentNullException.ThrowIfNull(specs);
        ArgumentNullException.ThrowIfNull(buildable);
        var files = specs.Files.ToDictionary(f => f.DatasetId, f => f.Path, StringComparer.Ordinal);
        foreach (var spec in specs.Of<RatioDatasetSpec>())
        {
            var file = files[spec.Id];
            foreach (var ratio in spec.Ratios)
            {
                Operand(file, ratio.Indicator.Id, "numerator", ratio.Numerator, buildable);
                Operand(file, ratio.Indicator.Id, "denominator", ratio.Denominator, buildable);
            }
        }
    }

    /// <summary>Every term of a signed sum is checked; a bad one is named by its place in the sum.</summary>
    private static void Operand(
        string file, string ratio, string role, RatioOperand operand, IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable)
    {
        for (var i = 0; i < operand.Terms.Count; i++)
        {
            Input(file, ratio, operand.IsSingle ? role : $"{role} term {i + 1}", operand.Terms[i].Input, buildable);
        }
    }

    private static void Input(
        string file, string ratio, string role, InputIndicator input, IReadOnlyDictionary<string, IReadOnlyCollection<string>> buildable)
    {
        if (!buildable.TryGetValue(input.DatasetId, out var indicators))
        {
            throw DatasetSpecLoader.Problem(file, $"ratio {ratio}: {role} dataset '{input.DatasetId}' is not built by the pipeline (no builder or spec file has this id).");
        }

        var missing = input.Parts.Where(p => !indicators.Contains(p, StringComparer.Ordinal)).ToList();
        if (missing.Count > 0)
        {
            throw DatasetSpecLoader.Problem(file,
                $"ratio {ratio}: {role} indicator{(missing.Count == 1 ? "" : "s")} {string.Join(", ", missing.Select(m => $"'{m}'"))} not in dataset '{input.DatasetId}' (it has: {Listed(indicators)}).");
        }
    }

    /// <summary>The dataset's indicator ids, at most 12 of them, so a long budget view stays readable.</summary>
    private static string Listed(IReadOnlyCollection<string> indicators)
    {
        var sorted = indicators.Order(StringComparer.Ordinal).ToList();
        return sorted.Count <= 12 ? string.Join(", ", sorted) : string.Join(", ", sorted.Take(12)) + $" and {sorted.Count - 12} more";
    }
}
