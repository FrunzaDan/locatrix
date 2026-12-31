using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>Years a matrix does not give as one plain "Anul …" column: added up from months, or continued in another matrix.</summary>
public sealed partial class TempoCountyBuilder
{
    /// <summary>The month options ("Luna ianuarie 2011") of the years that have all twelve; the others are reported and left out.</summary>
    public static IReadOnlyList<TempoOption> MonthsOfWholeYears(TempoDimension periods, string code, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(periods);
        ArgumentNullException.ThrowIfNull(issues);
        var byYear = periods.Options
            .Where(o => NameNormalizer.Key(o.Label).StartsWith("LUNA ", StringComparison.Ordinal))
            .GroupBy(o => TempoLocalityBuilder.ParseYear(o.Label))
            .ToList();
        foreach (var part in byYear.Where(y => y.Count() != 12))
        {
            issues.Info("source.partial_year", $"{code}: {part.Key} has {part.Count()} of 12 months; the year is not published.", code);
        }

        return [.. byYear.Where(y => y.Count() == 12).SelectMany(y => y)];
    }

    /// <summary>
    /// Pivot rows of months (category, place, "Luna …", unit, value) added up to rows of years. A month without a row
    /// counts as nothing: TEMPO leaves zeros out, and the year is compared with the national total afterwards. A row that
    /// cannot be read is passed on as it is, so that <see cref="ReadTable"/> reports it.
    /// </summary>
    public static List<string[]> YearsOfMonths(IReadOnlyList<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var result = new List<string[]>();
        var sums = new Dictionary<(string Category, string Place, int Year), (string Unit, decimal Sum)>();
        foreach (var row in rows)
        {
            if (row.Length != 5 || !Numbers.TryParseFinite(row[4].Trim(), out var number))
            {
                result.Add(row);
                continue;
            }

            // Added as decimals: twelve months of doubles leave a rounding trace.
            var value = (decimal)number;

            var key = (row[0], row[1], TempoLocalityBuilder.ParseYear(row[2]));
            sums[key] = (row[3], sums.GetValueOrDefault(key).Sum + value);
        }

        result.AddRange(sums.Select(s => new[]
        {
            s.Key.Category, s.Key.Place, string.Create(CultureInfo.InvariantCulture, $"Anul {s.Key.Year}"), s.Value.Unit, s.Value.Sum.ToString(CultureInfo.InvariantCulture),
        }));
        return result;
    }

    /// <summary>
    /// The values of an earlier matrix as far as the next one does not replace them: every year before
    /// <paramref name="fromYear"/>. The years both give are compared first, and what differs is reported.
    /// </summary>
    public static List<Observation> Continue(
        IReadOnlyList<Observation> earlier, IReadOnlyList<Observation> next, IReadOnlySet<string> indicatorIds, int fromYear, string code, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(earlier);
        ArgumentNullException.ThrowIfNull(next);
        ArgumentNullException.ThrowIfNull(indicatorIds);
        ArgumentNullException.ThrowIfNull(issues);
        bool Replaced(Observation o) => indicatorIds.Contains(o.IndicatorId) && int.Parse(o.Period, CultureInfo.InvariantCulture) >= fromYear;
        var now = next.ToDictionary(o => (o.IndicatorId, o.GeoId, o.Period), o => o.Value);
        var both = earlier.Where(o => Replaced(o) && now.ContainsKey((o.IndicatorId, o.GeoId, o.Period))).ToList();
        var differ = both.Where(o => now[(o.IndicatorId, o.GeoId, o.Period)] != o.Value).ToList();
        var examples = string.Join(", ", differ.Take(5).Select(o => $"{o.IndicatorId} {o.GeoId} {o.Period} {Format(o.Value)} → {Format(now[(o.IndicatorId, o.GeoId, o.Period)])}"));
        var message = $"{code} continues the earlier matrix from {fromYear}: {both.Count} values are in both, {differ.Count} differ{(differ.Count > 0 ? $" ({examples})" : "")}; {code}'s are published.";
        if (differ.Count > 0)
        {
            issues.Warning("source.continued", message, code);
        }
        else
        {
            issues.Info("source.continued", message, code);
        }

        return [.. earlier.Where(o => !Replaced(o))];
    }

    /// <summary>
    /// The values without the averages over nothing: an indicator with <see cref="TempoIndicator.PerUnitOf"/> has no value where that one is 0
    /// (INS writes a yield of 0 for a crop nobody sowed).
    /// </summary>
    public static List<Observation> WithoutUnits(IReadOnlyList<Observation> observations, IReadOnlyList<TempoIndicator> indicators, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(issues);
        var unitOf = indicators.Where(i => i.PerUnitOf is not null).ToDictionary(i => i.Definition.Id, i => i.PerUnitOf!, StringComparer.Ordinal);
        var none = observations.Where(o => o.Value == 0).Select(o => (o.IndicatorId, o.GeoId, o.Period)).ToHashSet();
        bool OverNothing(Observation o) => unitOf.TryGetValue(o.IndicatorId, out var unit) && none.Contains((unit, o.GeoId, o.Period));
        var left = observations.Where(OverNothing).ToList();
        if (left.Count > 0)
        {
            issues.Info("value.over_nothing", $"{left.Count} averages have no value because what they are measured over is 0 (a yield without an area): {string.Join(", ", left.Take(10).Select(o => $"{o.IndicatorId} {o.GeoId} {o.Period}"))}{(left.Count > 10 ? ", …" : "")}.");
        }

        return [.. observations.Where(o => !OverNothing(o))];
    }

    /// <summary>The values without those the spec withholds; each one left out is named, and an entry that matches nothing is reported.</summary>
    public static List<Observation> Withhold(IReadOnlyList<Observation> observations, IReadOnlyList<TempoWithheld>? withheld, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(issues);
        var result = observations.ToList();
        foreach (var w in withheld ?? [])
        {
            var period = w.ToYear is { } to ? string.Create(CultureInfo.InvariantCulture, $"{w.Year}–{to}") : w.Year.ToString(CultureInfo.InvariantCulture);
            var periods = Enumerable.Range(w.Year, (w.ToYear ?? w.Year) - w.Year + 1).Select(y => y.ToString(CultureInfo.InvariantCulture)).ToHashSet(StringComparer.Ordinal);
            var found = result.Where(o => periods.Contains(o.Period) && w.Places.Contains(o.GeoId, StringComparer.Ordinal) && w.Indicators?.Contains(o.IndicatorId, StringComparer.Ordinal) != false).ToList();
            if (found.Count == 0)
            {
                issues.Warning("source.value_withheld", $"Nothing to withhold for {string.Join(", ", w.Places)} in {period}: check the spec against the source.", period);
                continue;
            }

            result = [.. result.Except(found)];
            issues.Warning("source.value_withheld",
                $"{found.Count} values left out: {string.Join(", ", found.Select(o => $"{o.IndicatorId} {o.GeoId} {o.Period} {Format(o.Value)}"))}. {w.Note}", period);
        }

        return result;
    }

    /// <summary>The unit option to read: the one the spec names, else the first.</summary>
    private static int UnitOf(string code, CountyLayout layout, string? option) =>
        option is null
            ? layout.Unit.Options[0].Id
            : layout.Unit.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == NameNormalizer.Key(option))?.Id
              ?? throw new InvalidDataException($"{code}: unit '{option}' not found in '{layout.Unit.Label.Trim()}' ({string.Join(", ", layout.Unit.Options.Select(o => o.Label.Trim()))}).");
}
