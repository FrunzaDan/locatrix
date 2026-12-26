using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Products.Ratios;

/// <summary>
/// One indicator of a published dataset, or the sum of several indicators of it (<paramref name="Plus"/>): for each
/// period, the sum is published only for places that have <paramref name="IndicatorId"/> and every <paramref name="Plus"/>
/// indicator the dataset has in that period (a line a year's table does not list is not part of that year's sum);
/// places lacking one are reported, never summed from fewer parts.
/// </summary>
public sealed record InputIndicator(string DatasetId, string IndicatorId, IReadOnlyList<string>? Plus = null)
{
    /// <summary>Every indicator id added up: <see cref="IndicatorId"/> first, then <see cref="Plus"/>.</summary>
    public IReadOnlyList<string> Parts => [IndicatorId, .. Plus ?? []];

    /// <summary>"a", or "a + b + c" for a sum.</summary>
    public string Describe() => string.Join(" + ", Parts);
}

/// <summary>One term of a signed sum: an input added (<paramref name="Sign"/> 1) or subtracted (−1).</summary>
public sealed record RatioTerm(InputIndicator Input, int Sign = 1)
{
    /// <summary>"live_births", or "(a + b)" when the input is itself a sum of lines.</summary>
    public string Describe() => Input.Parts.Count > 1 ? $"({Input.Describe()})" : Input.Describe();
}

/// <summary>
/// A ratio's numerator or denominator: one input, or a signed sum of up to four inputs (ADR-0012 wave 13 amendment), all
/// taken at the same period. For each place and period every term must have a value; a place lacking one gets none.
/// </summary>
public sealed record RatioOperand(IReadOnlyList<RatioTerm> Terms)
{
    /// <summary>The most terms a signed sum may have (ADR-0012 amendment).</summary>
    public const int MaxTerms = 4;

    public RatioOperand(InputIndicator input)
        : this([new RatioTerm(input)])
    {
    }

    /// <summary>A plain input: one term, added.</summary>
    public bool IsSingle => Terms is [{ Sign: 1 }];

    /// <summary>Every dataset a term reads, in term order, each once.</summary>
    public IReadOnlyList<string> DatasetIds => [.. Terms.Select(t => t.Input.DatasetId).Distinct(StringComparer.Ordinal)];

    /// <summary>"a", "a + b" for lines of one dataset, "a − b" or "(a + b) − c" for a signed sum.</summary>
    public string Describe()
    {
        if (IsSingle)
        {
            return Terms[0].Input.Describe();
        }

        var text = new System.Text.StringBuilder(Terms[0].Sign < 0 ? "−" : "");
        text.Append(Terms[0].Describe());
        foreach (var term in Terms.Skip(1))
        {
            text.Append(term.Sign < 0 ? " − " : " + ").Append(term.Describe());
        }

        return text.ToString();
    }
}

/// <summary>
/// numerator ÷ denominator × <paramref name="Scale"/>, for each place and numerator period.
/// <paramref name="DenominatorPeriod"/> maps a numerator period to the denominator period to divide by (null: no
/// matching period); <paramref name="PeriodRule"/> says the same in words, for the dataset notes. <paramref name="Places"/>,
/// when given, keeps only the places (geo ids) whose numerator and denominator cover the same people.
/// <paramref name="CarriedFlags"/>: the numerator's flag codes that describe the ratio too, so its value carries them
/// with the numerator's catalog label (a count of 0 flagged "none mapped in OpenStreetMap" makes a ratio of 0 that means
/// the same, ADR-0027). A break in the series of the numerator or the denominator needs no naming: it always passes
/// (ADR-0106, <see cref="RatioFlags"/>). No other flag is carried; the build report names those left behind.
/// <paramref name="SnapshotDenominator"/>: the denominator is a snapshot with exactly one period (e.g. today's area of a
/// place); every numerator period <paramref name="DenominatorPeriod"/> accepts (returns non-null for) is divided by it.
/// <paramref name="AllowNegative"/>: a result below zero is published (a balance such as natural change); otherwise it is
/// reported and left out. <paramref name="DenominatorPlacesOnly"/>: only places the denominator has in some period are
/// divided (UATs over a county-only denominator are not computed nor reported). <paramref name="SmallGroup"/>: the
/// denominator counts people or firms, so a value over few of them is flagged and not ranked (ADR-0103).
/// <paramref name="MaxValue"/>: a result above it cannot be right (a share of residents above 100 %), so it is left out
/// and reported, never capped.
/// </summary>
public sealed record RatioDefinition(
    IndicatorDefinition Indicator,
    RatioOperand Numerator,
    RatioOperand Denominator,
    double Scale,
    Func<string, string?> DenominatorPeriod,
    string PeriodRule,
    Func<string, bool>? Places = null,
    IReadOnlyCollection<string>? CarriedFlags = null,
    bool SnapshotDenominator = false,
    bool AllowNegative = false,
    bool DenominatorPlacesOnly = false,
    RatioSmallGroup? SmallGroup = null,
    double? MaxValue = null);

/// <summary>How a ratio over people or firms treats small groups (ADR-0103).</summary>
/// <param name="UnrankedAt">Levels where no value is ranked, however large its group: rare events (deaths under 1 year).</param>
/// <param name="Label">The flag's words in this dataset; null: <see cref="SmallGroups.Label"/>.</param>
public sealed record RatioSmallGroup(IReadOnlyList<string> UnrankedAt, string? Label = null)
{
    /// <summary>The flag of a value over <paramref name="size"/> people or firms of a place at <paramref name="level"/>.</summary>
    public string? FlagOf(double size, string? level) =>
        level is not null && UnrankedAt.Contains(level, StringComparer.Ordinal) ? SmallGroups.Flag : SmallGroups.FlagOf(size);
}

public sealed record RatioDatasetSpec(
    string Id,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    string TemporalResolution,
    string UpdateFrequency,
    IReadOnlyList<RatioDefinition> Ratios,
    IReadOnlyList<string>? Notes = null);

/// <summary>
/// A dataset of ratios between published indicators (e.g. education units per 1,000 inhabitants). Every value is
/// computed from values already in the catalog; the formula, the period rule and both inputs (with their versions
/// and sources) are published with it. Places without a usable denominator get no value and are reported.
/// </summary>
public sealed class RatioDatasetBuilder(RatioDatasetSpec spec) : IDerivedDatasetBuilder
{
    public string DatasetId => spec.Id;

    public IReadOnlyCollection<string> IndicatorIds { get; } = [.. spec.Ratios.Select(r => r.Indicator.Id)];

    /// <summary>Every term's dataset of every ratio (dependents, ADR-0034; fingerprints, ADR-0038).</summary>
    public IReadOnlyList<string> InputDatasetIds { get; } = spec.Ratios
        .SelectMany(r => r.Numerator.DatasetIds.Concat(r.Denominator.DatasetIds))
        .Distinct(StringComparer.Ordinal)
        .ToList();

    public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues)
    {
        foreach (var id in InputDatasetIds)
        {
            if (!inputs.TryGetValue(id, out var input))
            {
                throw new InvalidDataException($"Input dataset {id} is not published; nothing to compute from.");
            }

            switch (input.Info.Status)
            {
                case DatasetStatus.Stale:
                    issues.Warning("derived.input-stale", $"Input {id} failed to build this time; its previous version {input.Info.Version} is used.", id);
                    break;
                case DatasetStatus.Partial:
                    issues.Info("derived.input-partial", $"Input {id} is partial; see its update report for the gaps.", id);
                    break;
            }
        }

        var observations = new List<Observation>();
        foreach (var ratio in spec.Ratios)
        {
            var breaks = ratio.Numerator.DatasetIds.Concat(ratio.Denominator.DatasetIds)
                .SelectMany(id => RatioFlags.Breaks(inputs[id].Info)).ToHashSet(StringComparer.Ordinal);
            observations.AddRange(Compute(
                ratio,
                Operand(inputs, ratio.Numerator, ratio.CarriedFlags, breaks, period => ratio.DenominatorPeriod(period) is not null, ratio.Indicator.Name, issues),
                Operand(inputs, ratio.Denominator, null, breaks, null, ratio.Indicator.Name, issues),
                issues, inputs[ratio.Denominator.DatasetIds[0]].LevelOf, breaks));
        }

        var used = InputDatasetIds.Select(id => inputs[id].Info).ToList();
        var carried = spec.Ratios
            .SelectMany(r => r.Numerator.DatasetIds.SelectMany(id => inputs[id].Info.Flags ?? [])
                .Where(f => r.CarriedFlags?.Contains(f.Code, StringComparer.Ordinal) == true))
            .DistinctBy(f => f.Code, StringComparer.Ordinal)
            .ToList();
        ReportFlagsNotCarried(inputs, issues);
        var smallLabel = spec.Ratios.Select(r => r.SmallGroup?.Label).OfType<string>().FirstOrDefault();
        var flags = observations.Select(o => o.Flag).OfType<string>().Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal)
            .Select(f => RatioFlags.Describe(f, used, smallLabel ?? SmallGroups.Label)).ToList();
        var small = flags.Exists(f => f.SmallGroup == true);
        var passedBreaks = flags.SelectMany(f => FlagCodes.Parts(f.Code)).Distinct(StringComparer.Ordinal)
            .Where(code => carried.TrueForAll(c => c.Code != code))
            .Select(code => RatioFlags.Describe(code, used, smallLabel ?? SmallGroups.Label)).Where(f => f.SeriesBreak == true).ToList();

        var notes = spec.Ratios
            .SelectMany(r => new[] { $"{r.Indicator.Name}: {r.Indicator.Formula}", r.PeriodRule })
            .Concat(spec.Notes ?? [])
            .Concat(small && smallLabel is null ? [SmallGroups.Note] : [])
            .Concat(
            [
                "County and national values divide the county and national totals of both inputs (a ratio of sums, not an average of ratios).",
                "Computed by Clar from: " + string.Join("; ", used.Select(d => $"{d.Id} (version {d.Version})")) + ".",
            ])
            .ToList();

        var draft = new DatasetDraft(
            spec.Id, spec.Title, spec.Description, spec.Category, spec.Tags,
            used.SelectMany(d => d.SourceIds).Distinct(StringComparer.Ordinal).ToList(),
            spec.TemporalResolution, spec.UpdateFrequency,
            spec.Ratios.Select(r => r.Indicator).ToList(),
            used.SelectMany(d => d.Provenance.SourceUrls).Distinct(StringComparer.Ordinal).ToList(),
            used.Max(d => d.Provenance.RetrievedAt),
            used.Select(d => d.Provenance.SourceUpdatedAt).Where(d => d is not null).Max(StringComparer.Ordinal),
            [
                .. notes,
                .. carried.Select(f => $"Values whose numerator carries the flag '{f.Code}' ({f.Label ?? "not described"}) carry it too."),
                .. passedBreaks.Select(f => $"When the method changes in a series used in the calculation, the computed values are marked too: '{f.Code}' ({f.Label ?? "not described"})."),
            ],
            FlagLabels: flags.Where(f => f.Label is not null).ToDictionary(f => f.Code, f => f.Label!, StringComparer.Ordinal),
            Licence: InheritedLicence(used),
            SeriesBreakFlags: [.. flags.Where(f => f.SeriesBreak == true).Select(f => f.Code)],
            CoverageGapFlags: [.. flags.Where(f => f.CoverageGap == true).Select(f => f.Code)],
            SmallGroupFlags: small ? [.. flags.Where(f => f.SmallGroup == true).Select(f => f.Code)] : null);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Says which input flags the ratios do not carry (only breaks in the series and
    /// <see cref="RatioDefinition.CarriedFlags"/> are), so a flag never disappears without a trace in the build report.
    /// </summary>
    private void ReportFlagsNotCarried(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues)
    {
        foreach (var ratio in spec.Ratios)
        {
            var terms = ratio.Numerator.Terms.Select(t => (t.Input, Carries: ratio.CarriedFlags))
                .Concat(ratio.Denominator.Terms.Select(t => (t.Input, Carries: (IReadOnlyCollection<string>?)null)))
                .DistinctBy(t => (t.Input.DatasetId, t.Carries is null));
            foreach (var (input, carries) in terms)
            {
                var dropped = (inputs[input.DatasetId].Info.Flags ?? [])
                    .Where(f => f.SeriesBreak != true && carries?.Contains(f.Code, StringComparer.Ordinal) != true)
                    .Select(f => $"'{f.Code}' ({f.Count})")
                    .ToList();
                if (dropped.Count > 0)
                {
                    issues.Info("derived.flags-not-carried",
                        $"{ratio.Indicator.Name}: the flags {string.Join(", ", dropped)} of input {input.DatasetId} are not carried to the ratio; see that dataset for them.",
                        input.DatasetId);
                }
            }
        }
    }

    /// <summary>
    /// A ratio computed from a dataset with its own (share-alike) licence is a derivative of it and keeps that licence
    /// (ADR-0018). Inputs under two different own licences cannot be combined.
    /// </summary>
    public static Licence? InheritedLicence(IReadOnlyList<DatasetInfo> inputs)
    {
        var licences = inputs.Select(d => d.Licence).OfType<Licence>().DistinctBy(l => l.Id).ToList();
        return licences.Count switch
        {
            0 => null,
            1 => licences[0],
            _ => throw new InvalidDataException($"Inputs carry different licences ({string.Join(", ", licences.Select(l => l.Id))}); they cannot be combined."),
        };
    }

    /// <summary>Computes one ratio for every place and period of the numerator; gaps are reported, never filled.</summary>
    /// <param name="levelOf">A place's level, for <see cref="RatioSmallGroup.UnrankedAt"/>.</param>
    /// <param name="breaks">
    /// The flag codes that mark a break in an input's series: they pass to the ratio. A denominator's break passes to the
    /// place's first value divided by that period (not to all four quarters of a year); a snapshot's never does, since every
    /// value is divided by the same number.
    /// </param>
    public static List<Observation> Compute(
        RatioDefinition ratio, IReadOnlyList<Observation> numerator, IReadOnlyList<Observation> denominator, IssueLog issues,
        Func<string, string?>? levelOf = null, IReadOnlySet<string>? breaks = null)
    {
        breaks ??= new HashSet<string>(StringComparer.Ordinal);
        var denominators = denominator.ToDictionary(o => (o.GeoId, o.Period));
        var snapshot = ratio.SnapshotDenominator ? SnapshotPeriod(ratio, denominator) : null;
        var result = new List<Observation>();
        var noPeriod = new SortedSet<string>(StringComparer.Ordinal);
        var missing = new List<string>();
        var zero = new List<string>();
        var negative = new List<string>();
        var negativeKept = 0;
        var bothZero = 0;
        var above = new List<string>();

        var denominatorPlaces = ratio.DenominatorPlacesOnly ? denominator.Select(o => o.GeoId).ToHashSet(StringComparer.Ordinal) : null;
        // Where a break of the denominator starts: the place's first period divided by it.
        var denominatorBreaks = numerator
            .Where(n => !ratio.SnapshotDenominator && ratio.DenominatorPeriod(n.Period) is { } p && denominators.TryGetValue((n.GeoId, p), out var by) && HasBreak(by.Flag, breaks))
            .GroupBy(n => (n.GeoId, Period: ratio.DenominatorPeriod(n.Period)!))
            .ToDictionary(g => (g.Key.GeoId, g.Select(n => n.Period).Min(StringComparer.Ordinal)!), g => denominators[g.Key].Flag);
        foreach (var n in numerator.Where(o => (ratio.Places is null || ratio.Places(o.GeoId)) && (denominatorPlaces is null || denominatorPlaces.Contains(o.GeoId))))
        {
            var period = ratio.DenominatorPeriod(n.Period);
            if (period is null)
            {
                noPeriod.Add(n.Period);
                continue;
            }

            period = snapshot ?? period;

            if (!denominators.TryGetValue((n.GeoId, period), out var divisor))
            {
                missing.Add($"{n.GeoId} ({period})");
                continue;
            }

            var d = divisor.Value;
            if (d <= 0)
            {
                zero.Add($"{n.GeoId} ({period})");
                bothZero += n.Value == 0 ? 1 : 0;
                continue;
            }

            var value = Math.Round(n.Value / d * ratio.Scale, 4, MidpointRounding.AwayFromZero);
            if (value < 0)
            {
                if (!ratio.AllowNegative)
                {
                    negative.Add($"{n.GeoId} ({n.Period}: {value.ToString(System.Globalization.CultureInfo.InvariantCulture)})");
                    continue;
                }

                negativeKept++;
            }

            if (value > ratio.MaxValue)
            {
                above.Add($"{n.GeoId} ({n.Period}: {value.ToString(System.Globalization.CultureInfo.InvariantCulture)})");
                continue;
            }

            var flag = FlagCodes.Join(breaks,
                Passing(n.Flag, ratio.CarriedFlags, breaks),
                denominatorBreaks.GetValueOrDefault((n.GeoId, n.Period)),
                ratio.SmallGroup?.FlagOf(d, levelOf?.Invoke(n.GeoId)));
            result.Add(new Observation(ratio.Indicator.Id, n.GeoId, n.Period, value, flag));
        }

        var name = ratio.Indicator.Name;
        if (noPeriod.Count > 0)
        {
            issues.Warning("derived.no-period", $"{name}: no denominator period for {string.Join(", ", noPeriod)}; not computed.");
        }

        if (missing.Count > 0)
        {
            issues.Warning("derived.missing-denominator",
                $"{name}: {missing.Count} places have no {ratio.Denominator.Describe()} value for the matching period, so no ratio is published for them: {Sample(missing)}");
        }

        if (zero.Count > 0)
        {
            var alsoZero = bothZero > 0 ? $" ({bothZero} of them have a numerator of 0 too)" : "";
            issues.Warning("derived.zero-denominator", $"{name}: {zero.Count} places have a denominator of 0{alsoZero}; not computed: {Sample(zero)}");
        }

        if (negative.Count > 0)
        {
            issues.Warning("derived.negative",
                $"{name}: {negative.Count} values are below zero, which this ratio does not allow, so they are left out: {Sample(negative)}");
        }

        if (above.Count > 0)
        {
            // Every one is named: a withheld value can be read nowhere else.
            issues.Warning("derived.above-maximum",
                $"{name}: {above.Count} values are above {ratio.MaxValue?.ToString(System.Globalization.CultureInfo.InvariantCulture)}, which this ratio does not allow, so they are left out: {string.Join(", ", above)}");
        }

        if (negativeKept > 0)
        {
            issues.Info("derived.negative-kept", $"{name}: {negativeKept} values are below zero; the spec allows them (a balance).");
        }

        ReportBreaksWithoutValue(ratio, numerator, denominator, result, breaks, issues);
        var smallCount = result.Count(o => FlagCodes.Has(o.Flag, SmallGroups.Flag));
        if (smallCount > 0)
        {
            issues.Info("derived.small-group", $"{name}: {smallCount} values rest on fewer than {SmallGroups.Least} people or firms, or are of a level where it is never ranked: published with the flag '{SmallGroups.Flag}', not ranked (ADR-0103).");
        }

        issues.Info("derived.summary", $"{name}: {result.Count} values computed from {numerator.Count} numerator values.");
        return result;
    }

    /// <summary>
    /// An input's flag as far as it passes to the value: a break in the series with every code beside it, or else the codes
    /// the ratio carries ("e+too_few" passes as "too_few" when only that is carried).
    /// </summary>
    private static string? Passing(string? flag, IReadOnlyCollection<string>? carried, IReadOnlySet<string> breaks) =>
        flag is null || HasBreak(flag, breaks) ? flag
        : FlagCodes.Join(breaks, FlagCodes.Parts(flag).Where(code => carried?.Contains(code, StringComparer.Ordinal) == true));

    private static bool HasBreak(string? flag, IReadOnlySet<string> breaks) => flag is not null && FlagCodes.Parts(flag).Any(breaks.Contains);

    /// <summary>
    /// Warns of an input's break that no value can show: the ratio has values before and after it but none in its period, so
    /// a change across it would look like one within a single method.
    /// </summary>
    private static void ReportBreaksWithoutValue(
        RatioDefinition ratio, IReadOnlyList<Observation> numerator, IReadOnlyList<Observation> denominator, List<Observation> result,
        IReadOnlySet<string> breaks, IssueLog issues)
    {
        var periods = result.Select(o => o.Period).Distinct(StringComparer.Ordinal).ToList();
        IEnumerable<string> Lost(IEnumerable<Observation> input, Func<string, string?> inputPeriod)
        {
            var used = periods.Select(inputPeriod).OfType<string>().ToList();
            return input.Where(o => HasBreak(o.Flag, breaks)).Select(o => o.Period).Distinct(StringComparer.Ordinal)
                .Where(b => !used.Contains(b, StringComparer.Ordinal)
                    && used.Exists(p => string.CompareOrdinal(p, b) < 0) && used.Exists(p => string.CompareOrdinal(p, b) > 0));
        }

        var lost = Lost(numerator, p => p).Concat(ratio.SnapshotDenominator ? [] : Lost(denominator, ratio.DenominatorPeriod))
            .Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToList();
        if (lost.Count > 0)
        {
            issues.Warning("derived.break-without-value",
                $"{ratio.Indicator.Name}: an input's series breaks in {string.Join(", ", lost)}, where the ratio has no value to carry the flag; values before and after it cannot be compared.");
        }
    }

    /// <summary>The one period of a snapshot denominator; a denominator with none or several cannot be one.</summary>
    private static string SnapshotPeriod(RatioDefinition ratio, IReadOnlyList<Observation> denominator)
    {
        var periods = denominator.Select(o => o.Period).Distinct(StringComparer.Ordinal).ToList();
        return periods.Count == 1
            ? periods[0]
            : throw new InvalidDataException(
                $"{ratio.Indicator.Name}: the denominator {ratio.Denominator.Describe()} should be a snapshot with one period; it has {periods.Count}.");
    }

    /// <summary>
    /// The values of a numerator or denominator: a plain input's own observations (with their flags), or the signed sum
    /// of its terms (see <see cref="Combine"/>). <paramref name="breaks"/>: the codes that mark a break in an input.
    /// </summary>
    private static List<Observation> Operand(
        IReadOnlyDictionary<string, PublishedDataset> inputs, RatioOperand operand, IReadOnlyCollection<string>? carriedFlags,
        IReadOnlySet<string> breaks, Func<string, bool>? usedPeriods, string ratioName, IssueLog issues)
    {
        var terms = operand.Terms.Select(t => Indicator(inputs, t.Input, breaks, ratioName, issues)).ToList();
        return operand.IsSingle ? terms[0] : Combine(operand, terms, carriedFlags, ratioName, issues, usedPeriods, breaks);
    }

    /// <summary>
    /// Adds up the terms of a signed sum (each term's values in <paramref name="terms"/>, in term order) per place and
    /// period. A period only some terms have gets no value (reported once per term); a place lacking a term in a period
    /// every term has gets no value and is counted in the report, never summed from fewer terms. The sum carries the
    /// first of its terms' flags that <paramref name="carriedFlags"/> lists and every break of a term
    /// (<paramref name="breaks"/>), else none. <paramref name="usedPeriods"/>, when
    /// given, names the periods the ratio divides (its period rule): a place lacking a term in another period is not
    /// reported, since that period gets no value anyway (the ratio reports it once as having no denominator period).
    /// </summary>
    public static List<Observation> Combine(
        RatioOperand operand, IReadOnlyList<IReadOnlyList<Observation>> terms, IReadOnlyCollection<string>? carriedFlags, string ratioName, IssueLog issues,
        Func<string, bool>? usedPeriods = null, IReadOnlySet<string>? breaks = null)
    {
        breaks ??= new HashSet<string>(StringComparer.Ordinal);
        ArgumentNullException.ThrowIfNull(operand);
        ArgumentNullException.ThrowIfNull(terms);
        if (terms.Count != operand.Terms.Count)
        {
            throw new ArgumentException($"{operand.Terms.Count} terms need {operand.Terms.Count} value lists; got {terms.Count}.", nameof(terms));
        }

        var described = operand.Describe();
        var byTerm = terms
            .Select(values => values.GroupBy(o => (o.GeoId, o.Period)).ToDictionary(g => g.Key, g => g.First()))
            .ToList();
        var periodsByTerm = terms.Select(values => values.Select(o => o.Period).ToHashSet(StringComparer.Ordinal)).ToList();
        var allPeriods = periodsByTerm.SelectMany(p => p).ToHashSet(StringComparer.Ordinal);
        for (var i = 0; i < terms.Count; i++)
        {
            var lacking = allPeriods.Where(p => !periodsByTerm[i].Contains(p)).Order(StringComparer.Ordinal).ToList();
            if (lacking.Count > 0)
            {
                issues.Info("derived.term-no-period",
                    $"{ratioName}: {operand.Terms[i].Describe()} ({operand.Terms[i].Input.DatasetId}) has no values for {Periods(lacking)}, so {described} has none there.");
            }
        }

        var result = new List<Observation>();
        var incomplete = new List<string>();
        var common = allPeriods.Where(p => periodsByTerm.All(t => t.Contains(p))).ToHashSet(StringComparer.Ordinal);
        var keys = byTerm.SelectMany(t => t.Keys).Where(k => common.Contains(k.Period)).Distinct()
            .OrderBy(k => k.Period, StringComparer.Ordinal).ThenBy(k => k.GeoId, StringComparer.Ordinal);
        foreach (var key in keys)
        {
            var lacking = Enumerable.Range(0, terms.Count).Where(i => !byTerm[i].ContainsKey(key)).ToList();
            if (lacking.Count > 0)
            {
                if (usedPeriods?.Invoke(key.Period) == false)
                {
                    continue;
                }

                incomplete.Add($"{key.GeoId} ({key.Period}: no {string.Join(", ", lacking.Select(i => operand.Terms[i].Describe()))})");
                continue;
            }

            var values = Enumerable.Range(0, terms.Count).Select(i => byTerm[i][key]).ToList();
            var sum = values.Select((o, i) => operand.Terms[i].Sign * o.Value).Sum();
            var carried = values.Where(o => !HasBreak(o.Flag, breaks)).Select(o => Passing(o.Flag, carriedFlags, breaks)).FirstOrDefault(f => f is not null);
            var flag = FlagCodes.Join(breaks, [.. values.Select(o => o.Flag).Where(f => HasBreak(f, breaks)), carried]);
            result.Add(new Observation(described, key.GeoId, key.Period, Math.Round(sum, 6, MidpointRounding.AwayFromZero), flag));
        }

        if (incomplete.Count > 0)
        {
            issues.Warning("derived.missing-term",
                $"{ratioName}: {incomplete.Count} places lack a term of {described} in a period every term has, so no value is published for them: {Sample(incomplete)}");
        }

        return result;
    }

    /// <summary>"2015", "1992–2020, 2022–2026": runs of consecutive years shortened, other periods listed.</summary>
    private static string Periods(List<string> periods)
    {
        var parts = new List<string>();
        var i = 0;
        while (i < periods.Count)
        {
            var j = i;
            while (j + 1 < periods.Count && periods[j].Length == 4 && periods[j + 1].Length == 4
                   && int.TryParse(periods[j], System.Globalization.CultureInfo.InvariantCulture, out var a)
                   && int.TryParse(periods[j + 1], System.Globalization.CultureInfo.InvariantCulture, out var b) && b == a + 1)
            {
                j++;
            }

            parts.Add(j > i ? $"{periods[i]}–{periods[j]}" : periods[i]);
            i = j + 1;
        }

        return string.Join(", ", parts);
    }

    private static List<Observation> Indicator(
        IReadOnlyDictionary<string, PublishedDataset> inputs, InputIndicator input, IReadOnlySet<string> breaks, string ratioName, IssueLog issues)
    {
        var dataset = inputs[input.DatasetId];
        if (input.Parts.FirstOrDefault(p => dataset.Info.Indicators.All(i => i.Id != p)) is { } unknown)
        {
            throw new InvalidDataException($"Indicator {unknown} is not in dataset {input.DatasetId}.");
        }

        var parts = input.Parts.ToHashSet(StringComparer.Ordinal);
        var observations = dataset.Observations.Where(o => parts.Contains(o.IndicatorId)).ToList();
        return input.Plus is { Count: > 0 } ? Sum(input, observations, ratioName, issues, breaks) : observations;
    }

    /// <summary>
    /// Adds up the parts of <paramref name="input"/> per place and period (see <see cref="InputIndicator"/>): a period
    /// without the first part has no sum; a place without one of the parts the period has is reported, not summed. A sum
    /// carries the breaks of its parts (<paramref name="breaks"/>), no other flag.
    /// </summary>
    public static List<Observation> Sum(
        InputIndicator input, IReadOnlyList<Observation> observations, string ratioName, IssueLog issues, IReadOnlySet<string>? breaks = null)
    {
        breaks ??= new HashSet<string>(StringComparer.Ordinal);
        var result = new List<Observation>();
        var incomplete = new List<string>();
        foreach (var period in observations.GroupBy(o => o.Period, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var present = period.Select(o => o.IndicatorId).ToHashSet(StringComparer.Ordinal);
            if (!present.Contains(input.IndicatorId))
            {
                continue;
            }

            foreach (var place in period.GroupBy(o => o.GeoId, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
            {
                var values = place.GroupBy(o => o.IndicatorId, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Sum(o => o.Value), StringComparer.Ordinal);
                if (present.Any(p => !values.ContainsKey(p)))
                {
                    incomplete.Add($"{place.Key} ({period.Key}: no {string.Join(", ", present.Where(p => !values.ContainsKey(p)).Order(StringComparer.Ordinal))})");
                    continue;
                }

                result.Add(new Observation(input.Describe(), place.Key, period.Key, Math.Round(values.Values.Sum(), 2, MidpointRounding.AwayFromZero),
                    FlagCodes.Join(breaks, place.Select(o => o.Flag).Where(f => HasBreak(f, breaks)))));
            }
        }

        if (incomplete.Count > 0)
        {
            issues.Warning("derived.missing-part",
                $"{ratioName}: {incomplete.Count} places lack a part of {input.Describe()} ({input.DatasetId}) that the year has, so no sum and no ratio is published for them: {Sample(incomplete)}");
        }

        return result;
    }

    private static string Sample(List<string> items) =>
        string.Join(", ", items.Take(10)) + (items.Count > 10 ? ", …" : "");
}
