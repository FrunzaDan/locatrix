using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>What INS says in its notes, set on the values it concerns: series breaks and the flags of single places.</summary>
public sealed partial class TempoLocalityBuilder
{
    /// <summary>
    /// Every value of the break's year (any place; one indicator, or any when <paramref name="indicatorId"/> is null) with the
    /// break's flag; the values are unchanged.
    /// </summary>
    public static List<Observation> FlagSeriesBreak(IEnumerable<Observation> observations, SeriesBreak seriesBreak, string? indicatorId = null)
    {
        var period = Periods.Annual(seriesBreak.Year);
        return observations.Select(o => o.Period == period && (indicatorId is null || o.IndicatorId == indicatorId) ? o with { Flag = seriesBreak.Code } : o).ToList();
    }

    /// <summary>
    /// Flags the breaks of the whole dataset (<paramref name="breaks"/>) and those of single indicators, reports how many
    /// values carry each, and returns the values with each code's label. Where INS gives a single indicator no value at all in
    /// the year of its break, the next year with values carries the flag: health centres have none in 2022 and 2023, and
    /// without it 2021 to 2024 would read as one method.
    /// </summary>
    public static (List<Observation> Observations, Dictionary<string, string> Labels) FlagSeriesBreaks(
        List<Observation> observations, IReadOnlyList<SeriesBreak>? breaks, IReadOnlyList<TempoIndicator> indicators, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(issues);
        var all = (breaks ?? []).Select(b => (Break: b, Indicator: (string?)null))
            .Concat(indicators.SelectMany(i => (i.SeriesBreaks ?? []).Select(b => (Break: b, Indicator: (string?)i.Definition.Id)))).ToList();
        foreach (var (stated, indicator) in all)
        {
            var seriesBreak = stated;
            if (indicator is not null)
            {
                var years = observations.Where(o => o.IndicatorId == indicator).Select(o => int.Parse(o.Period, CultureInfo.InvariantCulture)).ToHashSet();
                var first = years.Where(y => y >= stated.Year).DefaultIfEmpty(stated.Year).Min();
                if (first != stated.Year)
                {
                    seriesBreak = stated with { Year = first };
                    issues.Info("value.series_break_moved", $"{indicator} has no value in {stated.Year}, when its series breaks ('{stated.Code}'): the values of {first}, the next year with any, carry the flag.");
                }
            }

            observations = FlagSeriesBreak(observations, seriesBreak, indicator);
            var period = Periods.Annual(seriesBreak.Year);
            issues.Info("value.series_break",
                $"{observations.Count(o => o.Flag == seriesBreak.Code && o.Period == period && (indicator is null || o.IndicatorId == indicator))} values of {seriesBreak.Year}{(indicator is null ? "" : $" of {indicator}")} carry the flag '{seriesBreak.Code}' ({seriesBreak.Label}).");
        }

        return (observations, all.DistinctBy(b => b.Break.Code, StringComparer.Ordinal).ToDictionary(b => b.Break.Code, b => b.Break.Label, StringComparer.Ordinal));
    }

    /// <summary>
    /// Flags the values of the places and years each <see cref="PlaceFlag"/> names and reports how many carry it. A value
    /// that already has a flag (a series break) keeps it, and a flag no value carries is a warning: both are reported.
    /// </summary>
    public static List<Observation> FlagPlaces(List<Observation> observations, IReadOnlyList<PlaceFlag>? flags, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        foreach (var flag in flags ?? [])
        {
            bool Applies(Observation o) => flag.Places.Contains(o.GeoId, StringComparer.Ordinal) && int.Parse(o.Period, CultureInfo.InvariantCulture) is var year && flag.Years.Any(y => y.Has(year));
            var kept = observations.Count(o => Applies(o) && o.Flag is not null);
            observations = observations.Select(o => Applies(o) && o.Flag is null ? o with { Flag = flag.Code } : o).ToList();
            var flagged = observations.Count(o => o.Flag == flag.Code);
            var years = string.Join(", ", flag.Years.Select(y => $"{y.From}–{y.To}"));
            var message = $"{flagged} values of {string.Join(", ", flag.Places)} in {years} carry the flag '{flag.Code}' ({flag.Label})."
                + (kept > 0 ? $" {kept} more keep the flag they already have." : "");
            if (flagged == 0)
            {
                issues.Warning("value.place_flag", message);
            }
            else
            {
                issues.Info("value.place_flag", message);
            }
        }

        return observations;
    }
}
