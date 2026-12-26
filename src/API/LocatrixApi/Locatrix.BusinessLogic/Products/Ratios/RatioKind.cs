using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Products.Ratios;

/// <summary>
/// The <c>ratio</c> spec files (ADR-0012): ratios of published indicators, read into a <see cref="RatioDatasetSpec"/> and
/// built by one <see cref="RatioDatasetBuilder"/> per file. A numerator or denominator is one input or a signed sum of
/// inputs; the formula shows every term. The inputs are checked against the pipeline's builders by
/// <see cref="RatioInputCheck"/>.
/// </summary>
public sealed class RatioKind : SpecKind<RatioSpecFile, RatioDatasetSpec>
{
    /// <summary>The <c>kind</c> member of these files.</summary>
    public const string Name = "ratio";

    public override string Kind => Name;

    protected override SpecFileResult Read(RatioSpecFile file, SpecFileChecker check)
    {
        check.Common(file.Id, file.Category, file.Tags);
        check.That(KnownResolutions.Contains(file.TemporalResolution),
            $"unknown temporalResolution '{file.TemporalResolution}'; known: {string.Join(", ", KnownResolutions.Order(StringComparer.Ordinal))}.");
        check.That(file.Ratios.Count > 0, "'ratios' is empty.");
        check.Unique(file.Ratios.Select(r => r.Id), "ratio id");
        var ratios = new List<RatioDefinition>();
        foreach (var r in file.Ratios)
        {
            check.That(double.IsFinite(r.Scale) && r.Scale > 0, $"ratio {r.Id}: 'scale' must be a positive number.");
            check.That(RatioPeriods.ByName.ContainsKey(r.Period),
                $"ratio {r.Id}: unknown period rule '{r.Period}'; known: {string.Join(", ", RatioPeriods.ByName.Keys)}.");
            check.That(r.FromYear is null or >= 1900 and <= 2100, $"ratio {r.Id}: 'fromYear' {r.FromYear} is not a plausible year.");
            check.That(r.ToYear is null or >= 1900 and <= 2100, $"ratio {r.Id}: 'toYear' {r.ToYear} is not a plausible year.");
            check.That(r.FromYear is null || r.ToYear is null || r.FromYear <= r.ToYear, $"ratio {r.Id}: 'fromYear' {r.FromYear} is after 'toYear' {r.ToYear}.");
            var numerator = Operand(check, r.Id, "numerator", r.Numerator);
            var denominator = Operand(check, r.Id, "denominator", r.Denominator);
            check.That(numerator.Terms.Concat(denominator.Terms).All(t => t.Sign > 0) || r.Formula.En.Contains('−', StringComparison.Ordinal),
                $"ratio {r.Id}: the formula must show every term, with '−' for the subtracted ones.");
            check.That(r.MaxValue is null || double.IsFinite(r.MaxValue.Value), $"ratio {r.Id}: 'maxValue' must be a number.");
            check.That(r.ExcludePlaces is null || (r.ExcludePlaces.Count > 0 && r.ExcludePlaces.All(p => !string.IsNullOrWhiteSpace(p))),
                $"ratio {r.Id}: 'excludePlaces' needs geo ids.");
            check.That(r.CarriedFlags is null || (r.CarriedFlags.Count > 0 && r.CarriedFlags.All(f => !string.IsNullOrWhiteSpace(f))),
                $"ratio {r.Id}: 'carriedFlags' needs flag codes.");
            var exclude = r.ExcludePlaces?.ToHashSet(StringComparer.Ordinal);
            ratios.Add(new RatioDefinition(
                check.Indicator(r.Id, r.Name, r.Description, r.Unit, Aggregation.None, r.Decimals, r.Formula, r.Direction) with { Kind = check.IndicatorKindOf(r.Id, r.Kind, r.Scenario), Scenario = r.Scenario, Sensitivity = check.SensitivityOf(r.Id, r.Sensitivity, r.Direction), MoneyBasis = check.MoneyBasisOf(r.Id, r.MoneyBasis), Concept = check.ConceptOf(r.Id, r.Concept), Reference = check.ReferenceOf(r.Id, r.Reference), Counts = CountsOf(check, r, numerator, denominator) },
                numerator,
                denominator,
                r.Scale,
                RatioPeriods.Resolve(r.Period, r.FromYear, r.ToYear),
                check.Text(r.PeriodRule, $"ratio {r.Id} periodRule"),
                exclude is null ? null : geo => !exclude.Contains(geo),
                r.CarriedFlags,
                r.SnapshotDenominator,
                r.AllowNegative,
                r.DenominatorPlacesOnly,
                SmallGroupOf(check, r),
                r.MaxValue));
        }

        check.That(file.Notes is null || file.Notes.Count > 0, "'notes' is empty.");
        var spec = new RatioDatasetSpec(
            file.Id, check.Text(file.Title, "title"), check.Text(file.Description, "description"), file.Category, file.Tags,
            file.TemporalResolution, check.Text(file.UpdateFrequency, "updateFrequency"), ratios,
            file.Notes?.Select((n, index) => check.Text(n, $"notes[{index}]")).ToList());
        return new SpecFileResult(file.Id, file.Category, spec, [.. spec.Ratios.Select(r => r.Indicator)], file.Checks);
    }

    /// <summary>
    /// The small-group rule of a ratio over people or firms (ADR-0103). A value carries one flag, so it cannot carry the
    /// numerator's too.
    /// </summary>
    private static RatioSmallGroup? SmallGroupOf(SpecFileChecker check, RatioIndicatorSpecFile r)
    {
        if (r.SmallGroup is not { } small)
        {
            return null;
        }

        check.That(r.CarriedFlags is null, $"ratio {r.Id}: a value carries one flag; give 'smallGroup' or 'carriedFlags', not both.");
        check.That(small.UnrankedAt is null || small.UnrankedAt.Count > 0, $"ratio {r.Id}: 'smallGroup.unrankedAt' is empty.");
        check.That(small.UnrankedAt is null || small.Label is not null, $"ratio {r.Id}: 'smallGroup.unrankedAt' needs a 'label' that says why.");
        return new RatioSmallGroup(small.UnrankedAt ?? [], small.Label is { } label ? check.Text(label, $"ratio {r.Id} smallGroup label") : null);
    }

    /// <summary>The two counts the web app writes ("3 of 11"): both plain inputs, of the value's own period.</summary>
    private static IndicatorCounts? CountsOf(SpecFileChecker check, RatioIndicatorSpecFile r, RatioOperand numerator, RatioOperand denominator)
    {
        if (r.SmallGroup is not { Counts: true } small)
        {
            return null;
        }

        var plain = numerator.IsSingle && denominator.IsSingle && numerator.Terms[0].Input.Plus is null && denominator.Terms[0].Input.Plus is null;
        check.That(plain && r.Period == "same-year", $"ratio {r.Id}: 'smallGroup.counts' needs one numerator, one denominator and the period rule 'same-year'.");
        var (count, of) = (numerator.Terms[0].Input, denominator.Terms[0].Input);
        return new IndicatorCounts(new CountRef(count.DatasetId, count.IndicatorId), new CountRef(of.DatasetId, of.IndicatorId), r.Scale,
            small.Unit is { } unit ? check.Text(unit, $"ratio {r.Id} smallGroup unit") : null);
    }

    protected override void AddBuilders(IServiceCollection services, IReadOnlyList<RatioDatasetSpec> specs)
    {
        foreach (var spec in specs)
        {
            services.AddSingleton<IDerivedDatasetBuilder>(new RatioDatasetBuilder(spec));
        }
    }

    /// <summary>A numerator or denominator: one input, or a signed sum of 2–4 inputs (ADR-0012 wave 13 amendment).</summary>
    private static RatioOperand Operand(SpecFileChecker check, string ratio, string role, RatioInputSpecFile operand)
    {
        if (operand.Sum is not { } sum)
        {
            return new RatioOperand(Input(check, ratio, role, operand));
        }

        check.That(operand.Dataset is null && operand.Indicator is null && operand.Plus is null,
            $"ratio {ratio}: {role} has a 'sum' and a 'dataset', 'indicator' or 'plus'; give one input or a sum of inputs, not both.");
        check.That(sum.Count is >= 2 and <= RatioOperand.MaxTerms, $"ratio {ratio}: {role} 'sum' needs 2–{RatioOperand.MaxTerms} terms; it has {sum.Count}.");
        var terms = new List<RatioTerm>();
        for (var i = 0; i < sum.Count; i++)
        {
            var where = $"{role} term {i + 1}";
            check.That(sum[i].Input.Sum is null, $"ratio {ratio}: {where} is a sum; a term is one input.");
            check.That(sum[i].Sign is 1 or -1, $"ratio {ratio}: {where} has sign {sum[i].Sign}; a sign is 1 or -1.");
            terms.Add(new RatioTerm(Input(check, ratio, where, sum[i].Input), sum[i].Sign));
        }

        check.Unique(terms.SelectMany(t => t.Input.Parts.Select(p => $"{t.Input.DatasetId}/{p}")), $"{role} term of ratio {ratio}");
        return new RatioOperand(terms);
    }

    private static InputIndicator Input(SpecFileChecker check, string ratio, string role, RatioInputSpecFile input)
    {
        check.That(input.Dataset is not null && input.Indicator is not null, $"ratio {ratio}: {role} needs a 'dataset' and an 'indicator' (or a 'sum' of inputs).");
        check.That(DatasetIdRegex().IsMatch(input.Dataset!), $"ratio {ratio}: {role} dataset '{input.Dataset}' is not a dataset id.");
        check.That(CodeRegex().IsMatch(input.Indicator!), $"ratio {ratio}: {role} indicator '{input.Indicator}' must be lower_snake_case.");
        if (input.Plus is { } plus)
        {
            check.That(plus.Count > 0 && plus.All(p => CodeRegex().IsMatch(p)), $"ratio {ratio}: {role} 'plus' needs lower_snake_case indicator ids.");
            check.Unique([input.Indicator!, .. plus], $"{role} part of ratio {ratio}");
        }

        return new InputIndicator(input.Dataset!, input.Indicator!, input.Plus);
    }
}

/// <summary>A dataset of ratios between published indicators (ADR-0012).</summary>
/// <param name="Notes">Published after the ratios' formulas and period rules (both periods and the caveats of a ratio that needs them).</param>
public sealed record RatioSpecFile(
    string Kind,
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Category,
    IReadOnlyList<string> Tags,
    string TemporalResolution,
    LocalisedText UpdateFrequency,
    IReadOnlyList<RatioIndicatorSpecFile> Ratios,
    IReadOnlyList<LocalisedText>? Notes = null,
    SpecChecksFile? Checks = null,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>numerator ÷ denominator × scale; never summed up the levels (aggregation none).</summary>
/// <param name="Period">A rule of <see cref="RatioPeriods.ByName"/>.</param>
/// <param name="FromYear">Numerator periods of earlier years get no value (reported once).</param>
/// <param name="ExcludePlaces">Geo ids left out (numerator and denominator do not cover the same people there).</param>
/// <param name="CarriedFlags">Numerator flag codes the ratio carries (ADR-0027).</param>
/// <param name="SnapshotDenominator">The denominator has exactly one period, used for every numerator period.</param>
/// <param name="DenominatorPlacesOnly">
/// Only the places the denominator has (in any period) are divided: a numerator with UATs over a county-only denominator
/// gives county values, and the UATs are not reported as missing. A place the denominator has lacking one period still is.
/// </param>
/// <param name="ToYear">Numerator periods of later years get no value (reported once).</param>
/// <param name="AllowNegative">A result below zero is published (a balance); otherwise it is reported and left out.</param>
/// <param name="MaxValue">A result above it is reported and left out (a share above 100 %).</param>
/// <param name="SmallGroup">The denominator counts people or firms: a value over few of them is flagged and not ranked (ADR-0103).</param>
public sealed record RatioIndicatorSpecFile(
    string Id,
    LocalisedText Name,
    LocalisedText Description,
    LocalisedText Unit,
    int Decimals,
    LocalisedText Formula,
    RatioInputSpecFile Numerator,
    RatioInputSpecFile Denominator,
    double Scale,
    string Period,
    LocalisedText PeriodRule,
    string? Direction = null,
    int? FromYear = null,
    IReadOnlyList<string>? ExcludePlaces = null,
    IReadOnlyList<string>? CarriedFlags = null,
    bool SnapshotDenominator = false,
    string? Kind = null,
    string? Scenario = null,
    int? ToYear = null,
    bool AllowNegative = false,
    string? Sensitivity = null,
    string? MoneyBasis = null,
    bool DenominatorPlacesOnly = false,
    string? Concept = null,
    CitedReferenceSpecFile? Reference = null,
    SmallGroupSpecFile? SmallGroup = null,
    double? MaxValue = null);

/// <summary>What a ratio over people or firms does with small groups (ADR-0103); an empty object: only the flag.</summary>
/// <param name="Counts">The catalog names the two counts, so the web app writes "3 of 11".</param>
/// <param name="Unit">What the denominator counts, where its indicator's unit says less ("live births" instead of persons).</param>
/// <param name="UnrankedAt">Levels where no value is ranked (rare events); needs <paramref name="Label"/>.</param>
/// <param name="Label">The flag's words instead of the usual ones.</param>
public sealed record SmallGroupSpecFile(
    bool Counts = false, LocalisedText? Unit = null, IReadOnlyList<string>? UnrankedAt = null, LocalisedText? Label = null);

/// <summary>
/// A numerator or denominator: one input (<see cref="Dataset"/> and <see cref="Indicator"/>, optionally <see cref="Plus"/>),
/// or a signed sum of 2–4 inputs (<see cref="Sum"/>, ADR-0012 wave 13 amendment); never both.
/// </summary>
/// <param name="Plus">Further indicators of the same dataset added to <see cref="Indicator"/> (ADR-0012 amendment).</param>
/// <param name="Sum">Terms added or subtracted, each one input of any dataset, all at the same period.</param>
public sealed record RatioInputSpecFile(
    string? Dataset = null, string? Indicator = null, IReadOnlyList<string>? Plus = null, IReadOnlyList<RatioTermSpecFile>? Sum = null);

/// <summary>One term of a signed sum: an input (dataset and indicator, optionally plus) and its sign, 1 (default) or −1.</summary>
public sealed record RatioTermSpecFile(RatioInputSpecFile Input, int Sign = 1);
