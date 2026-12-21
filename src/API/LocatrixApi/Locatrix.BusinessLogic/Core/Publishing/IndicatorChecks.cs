using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The checks a dataset's indicators pass before it is published: directions (ADR-0015), concepts and cited references
/// (ADR-0057). A failure throws, so the dataset fails and its previous version stays.
/// </summary>
public static class IndicatorChecks
{
    /// <summary>
    /// A direction says which side is better: on rates, per-person values and shares either side; on a total only
    /// <c>lower-is-better</c>, for a count of something bad (deaths, divorces, losses; ADR-0097): the web app then draws
    /// more of it red but still says higher or lower, since a bigger place has more. A total where more is good needs no
    /// direction: higher is green already. Then the concepts and the references.
    /// </summary>
    public static void Validate(DatasetDraft draft)
    {
        ArgumentNullException.ThrowIfNull(draft);
        foreach (var indicator in draft.Indicators.Where(i => i.Direction is not null))
        {
            if (indicator.Direction is not (IndicatorDirection.HigherIsBetter or IndicatorDirection.LowerIsBetter))
            {
                throw new InvalidDataException($"{draft.Id}/{indicator.Id}: unknown direction '{indicator.Direction}'.");
            }

            if (indicator.Aggregation != Aggregation.None && indicator.Direction != IndicatorDirection.LowerIsBetter)
            {
                throw new InvalidDataException(
                    $"{draft.Id}/{indicator.Id}: '{indicator.Direction}' needs a rate, per-person value or share (aggregation 'none'), not '{indicator.Aggregation}'; a total takes only 'lower-is-better' (ADR-0097).");
            }
        }

        ValidateConcepts(draft);
        foreach (var indicator in draft.Indicators.Where(i => i.Reference is not null))
        {
            ValidateReference(draft.Id, indicator);
        }
    }

    /// <summary>
    /// Concepts (ADR-0057): known ones only, at most one indicator per concept in a dataset. The web app divides by
    /// them, so a population is a count of persons and an area is in km², both summed up the levels and observed (a
    /// modelled value is never a denominator).
    /// </summary>
    public static void ValidateConcepts(DatasetDraft draft)
    {
        ArgumentNullException.ThrowIfNull(draft);
        foreach (var indicator in draft.Indicators.Where(i => i.Concept is not null))
        {
            var unit = indicator.Concept switch
            {
                IndicatorConcept.PopulationResident or IndicatorConcept.PopulationDomicile => "persons",
                IndicatorConcept.AreaKm2 => "km²",
                _ => throw new InvalidDataException($"{draft.Id}/{indicator.Id}: unknown concept '{indicator.Concept}'."),
            };
            string? problem =
                indicator.Unit != unit ? $"concept '{indicator.Concept}' needs unit '{unit}', not '{indicator.Unit}'"
                : indicator.Aggregation != Aggregation.Sum ? $"concept '{indicator.Concept}' needs aggregation 'sum'"
                : indicator.Kind == IndicatorKind.Modelled ? $"concept '{indicator.Concept}' cannot be modelled"
                : null;
            if (problem is not null)
            {
                throw new InvalidDataException($"{draft.Id}/{indicator.Id}: {problem}.");
            }
        }

        var repeated = draft.Indicators.Where(i => i.Concept is not null).GroupBy(i => i.Concept).FirstOrDefault(g => g.Count() > 1);
        if (repeated is not null)
        {
            throw new InvalidDataException($"{draft.Id}: concept '{repeated.Key}' on more than one indicator ({string.Join(", ", repeated.Select(i => i.Id))}).");
        }
    }

    /// <summary>
    /// A cited reference (ADR-0057) needs a direction (which side of it is better), aggregation none, a finite value,
    /// texts and an absolute https URL. A value in a percent unit lies in 0–100 (a target is never a share above the
    /// whole), and a year in force is a plausible calendar year: both catch a target typed in the wrong unit or field.
    /// </summary>
    public static void ValidateReference(string datasetId, IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        var reference = indicator.Reference!;
        string? problem =
            indicator.Direction is null ? "a cited reference needs a direction"
            : indicator.Aggregation != Aggregation.None ? "a cited reference needs aggregation 'none'"
            : !double.IsFinite(reference.Value) ? "the reference value is not a finite number"
            : string.IsNullOrWhiteSpace(reference.Label) || string.IsNullOrWhiteSpace(reference.Citation) ? "the reference needs a label and a citation"
            : !Uri.TryCreate(reference.Url, UriKind.Absolute, out var url) || url.Scheme != Uri.UriSchemeHttps || string.IsNullOrEmpty(url.Host)
                ? "the reference URL must be an absolute https URL"
            : IsPercentUnit(indicator.Unit) && reference.Value is < 0 or > 100 ? $"the reference {reference.Value} is not a percentage (0–100) like the unit '{indicator.Unit}'"
            : reference.InForceFrom is < 1900 or > 2100 ? $"the reference's year in force {reference.InForceFrom} is not a calendar year (1900–2100)"
            : null;
        if (problem is not null)
        {
            throw new InvalidDataException($"{datasetId}/{indicator.Id}: {problem}.");
        }
    }

    /// <summary>A share of a whole: "%", "percent", "% of GDP", "% of area".</summary>
    private static bool IsPercentUnit(string unit) =>
        unit is "%" or "percent" || unit.StartsWith("% ", StringComparison.Ordinal);
}
