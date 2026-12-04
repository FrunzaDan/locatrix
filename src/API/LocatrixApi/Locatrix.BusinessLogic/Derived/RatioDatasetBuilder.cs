using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Derived;

/// <summary>A dataset as published by this or an earlier build, used as the input of a derived dataset.</summary>
public sealed record PublishedDataset(DatasetInfo Info, IReadOnlyList<Observation> Observations);

/// <summary>
/// Builds a dataset from other published datasets instead of from a source. Runs after every source dataset, so
/// its inputs are the versions published in the same build (or the previous version when an input is stale).
/// </summary>
public interface IDerivedDatasetBuilder
{
    string DatasetId { get; }

    /// <summary>Every indicator id the builder publishes (see <see cref="IDatasetBuilder.IndicatorIds"/>).</summary>
    IReadOnlyCollection<string> IndicatorIds { get; }

    IReadOnlyList<string> InputDatasetIds { get; }

    DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues);
}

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

/// <summary>
/// numerator ÷ denominator × <paramref name="Scale"/>, for each place and numerator period.
/// <paramref name="DenominatorPeriod"/> maps a numerator period to the denominator period to divide by (null: no
/// matching period); <paramref name="PeriodRule"/> says the same in words, for the dataset notes. <paramref name="Places"/>,
/// when given, keeps only the places (geo ids) whose numerator and denominator cover the same people.
/// <paramref name="CarriedFlags"/>: the numerator's flag codes that describe the ratio too, so its value carries them
/// with the numerator's catalog label (a count of 0 flagged "none mapped in OpenStreetMap" makes a ratio of 0 that means
/// the same, ADR-0027). Ratios carry no other flag (ADR-0009: inheriting flags in general is an open owner decision).
/// <paramref name="SnapshotDenominator"/>: the denominator is a snapshot with exactly one period (e.g. today's area of a
/// place); every numerator period <paramref name="DenominatorPeriod"/> accepts (returns non-null for) is divided by it.
/// </summary>
public sealed record RatioDefinition(
    IndicatorDefinition Indicator,
    InputIndicator Numerator,
    InputIndicator Denominator,
    double Scale,
    Func<string, string?> DenominatorPeriod,
    string PeriodRule,
    Func<string, bool>? Places = null,
    IReadOnlyCollection<string>? CarriedFlags = null,
    bool SnapshotDenominator = false);

public sealed record RatioDatasetSpec(
    string Id,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    string TemporalResolution,
    string UpdateFrequency,
    IReadOnlyList<RatioDefinition> Ratios);

/// <summary>
/// A dataset of ratios between published indicators (e.g. education units per 1,000 inhabitants). Every value is
/// computed from values already in the catalog; the formula, the period rule and both inputs (with their versions
/// and sources) are published with it. Places without a usable denominator get no value and are reported.
/// </summary>
public sealed class RatioDatasetBuilder(RatioDatasetSpec spec) : IDerivedDatasetBuilder
{
    public string DatasetId => spec.Id;

    public IReadOnlyCollection<string> IndicatorIds { get; } = [.. spec.Ratios.Select(r => r.Indicator.Id)];

    public IReadOnlyList<string> InputDatasetIds { get; } = spec.Ratios
        .SelectMany(r => new[] { r.Numerator.DatasetId, r.Denominator.DatasetId })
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
                    issues.Info("derived.input-partial", $"Input {id} is partial; see its build report for the gaps.", id);
                    break;
            }
        }

        var observations = new List<Observation>();
        foreach (var ratio in spec.Ratios)
        {
            observations.AddRange(Compute(
                ratio, Indicator(inputs, ratio.Numerator, ratio.Indicator.Name, issues), Indicator(inputs, ratio.Denominator, ratio.Indicator.Name, issues), issues));
        }

        var used = InputDatasetIds.Select(id => inputs[id].Info).ToList();
        var carried = spec.Ratios
            .SelectMany(r => (inputs[r.Numerator.DatasetId].Info.Flags ?? [])
                .Where(f => r.CarriedFlags?.Contains(f.Code, StringComparer.Ordinal) == true))
            .DistinctBy(f => f.Code, StringComparer.Ordinal)
            .ToList();
        ReportFlagsNotCarried(inputs, issues);
        var notes = spec.Ratios
            .SelectMany(r => new[] { $"{r.Indicator.Name}: {r.Indicator.Formula}", r.PeriodRule })
            .Concat(
            [
                "County and national values divide the county and national totals of both inputs (a ratio of sums, not an average of ratios).",
                "Computed by Locatrix from: " + string.Join("; ", used.Select(d => $"{d.Id} (version {d.Version})")) + ".",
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
            [.. notes, .. carried.Select(f => $"Values whose numerator carries the flag '{f.Code}' ({f.Label ?? "not described"}) carry it too.")],
            FlagLabels: carried.Where(f => f.Label is not null).ToDictionary(f => f.Code, f => f.Label!, StringComparer.Ordinal),
            Licence: InheritedLicence(used),
            SeriesBreakFlags: [.. carried.Where(f => f.SeriesBreak == true).Select(f => f.Code)],
            CoverageGapFlags: [.. carried.Where(f => f.CoverageGap == true).Select(f => f.Code)]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Says which input flags the ratios do not carry (only <see cref="RatioDefinition.CarriedFlags"/> are), so a
    /// flag never disappears without a trace in the build report.
    /// </summary>
    private void ReportFlagsNotCarried(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues)
    {
        foreach (var ratio in spec.Ratios)
        {
            foreach (var (input, carries) in new[] { (ratio.Numerator, ratio.CarriedFlags), (ratio.Denominator, null) })
            {
                var dropped = (inputs[input.DatasetId].Info.Flags ?? [])
                    .Where(f => carries?.Contains(f.Code, StringComparer.Ordinal) != true)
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
    public static List<Observation> Compute(
        RatioDefinition ratio, IReadOnlyList<Observation> numerator, IReadOnlyList<Observation> denominator, IssueLog issues)
    {
        var denominators = denominator.ToDictionary(o => (o.GeoId, o.Period), o => o.Value);
        var snapshot = ratio.SnapshotDenominator ? SnapshotPeriod(ratio, denominator) : null;
        var result = new List<Observation>();
        var noPeriod = new SortedSet<string>(StringComparer.Ordinal);
        var missing = new List<string>();
        var zero = new List<string>();

        foreach (var n in numerator.Where(o => ratio.Places is null || ratio.Places(o.GeoId)))
        {
            var period = ratio.DenominatorPeriod(n.Period);
            if (period is null)
            {
                noPeriod.Add(n.Period);
                continue;
            }

            period = snapshot ?? period;

            if (!denominators.TryGetValue((n.GeoId, period), out var d))
            {
                missing.Add($"{n.GeoId} ({period})");
                continue;
            }

            if (d <= 0)
            {
                zero.Add($"{n.GeoId} ({period})");
                continue;
            }

            var flag = n.Flag is { } code && ratio.CarriedFlags?.Contains(code, StringComparer.Ordinal) == true ? code : null;
            result.Add(new Observation(ratio.Indicator.Id, n.GeoId, n.Period, Math.Round(n.Value / d * ratio.Scale, 4, MidpointRounding.AwayFromZero), flag));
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
            issues.Warning("derived.zero-denominator", $"{name}: {zero.Count} places have a denominator of 0; not computed: {Sample(zero)}");
        }

        issues.Info("derived.summary", $"{name}: {result.Count} values computed from {numerator.Count} numerator values.");
        return result;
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

    private static List<Observation> Indicator(IReadOnlyDictionary<string, PublishedDataset> inputs, InputIndicator input, string ratioName, IssueLog issues)
    {
        var dataset = inputs[input.DatasetId];
        if (input.Parts.FirstOrDefault(p => dataset.Info.Indicators.All(i => i.Id != p)) is { } unknown)
        {
            throw new InvalidDataException($"Indicator {unknown} is not in dataset {input.DatasetId}.");
        }

        var parts = input.Parts.ToHashSet(StringComparer.Ordinal);
        var observations = dataset.Observations.Where(o => parts.Contains(o.IndicatorId)).ToList();
        return input.Plus is { Count: > 0 } ? Sum(input, observations, ratioName, issues) : observations;
    }

    /// <summary>
    /// Adds up the parts of <paramref name="input"/> per place and period (see <see cref="InputIndicator"/>): a period
    /// without the first part has no sum; a place without one of the parts the period has is reported, not summed. Sums
    /// carry no flag.
    /// </summary>
    public static List<Observation> Sum(InputIndicator input, IReadOnlyList<Observation> observations, string ratioName, IssueLog issues)
    {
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

                result.Add(new Observation(input.Describe(), place.Key, period.Key, Math.Round(values.Values.Sum(), 2, MidpointRounding.AwayFromZero)));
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
