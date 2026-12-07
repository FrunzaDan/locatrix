using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Twins;

/// <summary>
/// Which of a pack's basis entries the twins step uses (ADR-0066): published, observed values that describe a place's
/// position without judging anyone. Never a sensitive indicator (census identity, justice, elections, ADR-0048), a
/// modelled one (a projection is not a start) or category codes; at most <see cref="TwinsStep.MaxBasis"/> entries.
/// </summary>
public static class TwinBasisRules
{
    /// <summary>Why an indicator cannot be a basis entry, or null when it can.</summary>
    public static string? Refusal(IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        if (indicator.Sensitivity is { } sensitivity)
        {
            return $"a sensitive indicator ({sensitivity})";
        }

        if (indicator.Kind == IndicatorKind.Modelled)
        {
            return "a modelled indicator";
        }

        return indicator.Categories is { Count: > 0 } ? "a categorical indicator" : null;
    }

    /// <summary>
    /// The basis entries the step uses, in the pack's order, with their datasets; every other one is a warning: refused
    /// (<see cref="TwinsStep.RefusedCode"/>) or not published (<see cref="TwinsStep.MissingCode"/>). A basis without a
    /// population indicator (ADR-0057 concept) is a warning too: the ADR's basis starts with it.
    /// </summary>
    public static IReadOnlyList<(IndicatorRef Indicator, DatasetInfo Dataset)> Accepted(
        string countryCode, TwinBasisLevel basis, IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(basis);
        ArgumentNullException.ThrowIfNull(datasets);
        ArgumentNullException.ThrowIfNull(issues);
        var context = $"{countryCode}/{basis.Level}";
        var accepted = new List<(IndicatorRef, DatasetInfo)>();
        foreach (var reference in basis.Indicators)
        {
            var name = $"{reference.DatasetId}/{reference.IndicatorId}";
            var dataset = datasets.FirstOrDefault(d => d.Id == reference.DatasetId && d.CountryCode == countryCode && d.Status != DatasetStatus.Failed);
            var indicator = dataset?.Indicators.FirstOrDefault(i => i.Id == reference.IndicatorId);
            if (dataset is null || indicator is null || !dataset.GeoLevels.Contains(basis.Level))
            {
                issues.Warning(TwinsStep.MissingCode, $"{context}: {name} is not published at {basis.Level} in this build: left out of the basis.", context);
                continue;
            }

            if (Refusal(indicator) is { } why)
            {
                issues.Warning(TwinsStep.RefusedCode, $"{context}: {name} is {why} and never a twins basis (ADR-0066): left out.", context);
                continue;
            }

            if (accepted.Count == TwinsStep.MaxBasis)
            {
                issues.Warning(TwinsStep.RefusedCode, $"{context}: {name} is over the basis cap of {TwinsStep.MaxBasis} indicators: left out.", context);
                continue;
            }

            accepted.Add((reference, dataset));
        }

        if (!accepted.Any(a => a.Item2.Indicators.First(i => i.Id == a.Item1.IndicatorId).Concept is IndicatorConcept.PopulationResident or IndicatorConcept.PopulationDomicile))
        {
            issues.Warning(TwinsStep.RefusedCode, $"{context}: no basis indicator is a population (ADR-0057 concept): the places are compared without their size.", context);
        }

        return accepted;
    }
}
