using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Observations;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// What is known about the values of some places in some years only, declared in a spec file (<c>placeFlags</c>, ADR-0129,
/// ADR-0130): the source's own note (Bucharest's public transport vehicles include Ilfov's in 2000–2016) or a defect the
/// source does not mark (too few deaths in one county). The values are unchanged; each carries the flag
/// <see cref="Code"/> with its <see cref="Label"/>, so it is read with the caution where it is shown.
/// </summary>
/// <param name="Indicators">The indicators concerned; null: every one of the file.</param>
/// <param name="PlacesWithin">Whether the places whose parent is one of <see cref="Places"/> carry the flag too (a county's municipalities).</param>
public sealed record PlaceFlag(
    IReadOnlyList<string> Places, IReadOnlyList<YearSpan> Years, string Code, string Label, IReadOnlyList<string>? Indicators = null, bool PlacesWithin = false);

/// <summary>Years from <see cref="From"/> to <see cref="To"/>, both included.</summary>
public sealed record YearSpan(int From, int To)
{
    public bool Has(int year) => year >= From && year <= To;
}

/// <summary>Reads the <c>placeFlags</c> of a spec file and sets them on the values, for every kind that takes them.</summary>
public static class PlaceFlags
{
    /// <summary>Checks the flags (their years, codes, labels and indicators) and reads them; null when the file has none.</summary>
    /// <param name="breakCodes">The codes of the file's series breaks: one flag code has one meaning.</param>
    public static List<PlaceFlag>? Read(SpecFileChecker check, IReadOnlyList<PlaceFlagSpecFile>? flags, IEnumerable<string> breakCodes, IEnumerable<string> indicatorIds)
    {
        ArgumentNullException.ThrowIfNull(check);
        if (flags is null)
        {
            return null;
        }

        check.That(flags.Count > 0, "'placeFlags' is empty.");
        check.Unique(flags.Select(f => f.Code), "'placeFlags' code");
        var breaks = breakCodes.ToHashSet(StringComparer.Ordinal);
        var known = indicatorIds.ToHashSet(StringComparer.Ordinal);
        foreach (var flag in flags)
        {
            check.That(CodeRegex().IsMatch(flag.Code), $"'placeFlags' code '{flag.Code}' must be lower_snake_case.");
            check.That(!breaks.Contains(flag.Code), $"'placeFlags' code '{flag.Code}' is also the code of a series break; one flag code has one meaning.");
            check.That(flag.Places.Count > 0 && flag.Places.All(p => !string.IsNullOrWhiteSpace(p)), $"'placeFlags' {flag.Code}: 'places' needs place ids.");
            check.Unique(flag.Places, $"'placeFlags' {flag.Code}: place");
            check.That(flag.Years.Count > 0 && flag.Years.All(y => y.From >= 1900 && y.From <= y.To && y.To <= 2100), $"'placeFlags' {flag.Code}: 'years' needs spans with 'from' no later than 'to'.");
            check.That(flag.Indicators is null || flag.Indicators.Count > 0, $"'placeFlags' {flag.Code}: 'indicators' is empty.");
            check.Unique(flag.Indicators ?? [], $"'placeFlags' {flag.Code}: indicator");
            foreach (var unknown in (flag.Indicators ?? []).Where(i => !known.Contains(i)))
            {
                check.Fail($"'placeFlags' {flag.Code}: '{unknown}' is not an indicator of the file.");
            }
        }

        return [.. flags.Select(f => new PlaceFlag(f.Places, [.. f.Years.Select(y => new YearSpan(y.From, y.To))], f.Code, check.Text(f.Label, $"placeFlags {f.Code} label"), f.Indicators, f.PlacesWithin))];
    }

    /// <param name="Labels">The labels given, with those of the flags set and of the codes joined.</param>
    /// <param name="SeriesBreaks">The break codes given, with the joined codes that hold one.</param>
    public sealed record Flagged(List<Observation> Observations, Dictionary<string, string> Labels, List<string> SeriesBreaks);

    /// <summary>
    /// Flags the values of the indicators, places and years each <see cref="PlaceFlag"/> names and reports how many carry
    /// it. A value that already has a flag (a series break, the source's "estimated") gets both, joined
    /// (<see cref="FlagCodes"/>). A flag no value carries is a warning.
    /// </summary>
    /// <param name="labels">The labels of the flags the values already have.</param>
    /// <param name="seriesBreaks">Which of those codes mark a break in the series.</param>
    /// <param name="parentOf">The parent of a place, for <see cref="PlaceFlag.PlacesWithin"/>.</param>
    public static Flagged Apply(
        IReadOnlyList<Observation> observations, IReadOnlyList<PlaceFlag>? flags, IReadOnlyDictionary<string, string> labels,
        IReadOnlyCollection<string> seriesBreaks, Func<string, string?> parentOf, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(labels);
        ArgumentNullException.ThrowIfNull(seriesBreaks);
        ArgumentNullException.ThrowIfNull(parentOf);
        ArgumentNullException.ThrowIfNull(issues);
        var result = observations.ToList();
        var allLabels = new Dictionary<string, string>(labels, StringComparer.Ordinal);
        var breaks = seriesBreaks.ToHashSet(StringComparer.Ordinal);
        foreach (var flag in flags ?? [])
        {
            var places = flag.Places.ToHashSet(StringComparer.Ordinal);
            bool Applies(Observation o) =>
                (flag.Indicators is null || flag.Indicators.Contains(o.IndicatorId, StringComparer.Ordinal))
                && (places.Contains(o.GeoId) || (flag.PlacesWithin && parentOf(o.GeoId) is { } parent && places.Contains(parent)))
                && int.Parse(o.Period, CultureInfo.InvariantCulture) is var year && flag.Years.Any(y => y.Has(year));

            allLabels[flag.Code] = flag.Label;
            var (flagged, joined) = (0, 0);
            for (var i = 0; i < result.Count; i++)
            {
                if (!Applies(result[i]))
                {
                    continue;
                }

                flagged++;
                var code = flag.Code;
                if (result[i].Flag is { } own)
                {
                    joined++;
                    code = FlagCodes.Join(breaks, own, flag.Code)!;
                    if (allLabels.TryGetValue(own, out var ownLabel))
                    {
                        allLabels[code] = $"{ownLabel}, {flag.Label}";
                    }

                    if (breaks.Contains(own))
                    {
                        breaks.Add(code);
                    }
                }

                result[i] = result[i] with { Flag = code };
            }

            var years = string.Join(", ", flag.Years.Select(y => $"{y.From}–{y.To}"));
            var message = $"{flagged} values{(flag.Indicators is null ? "" : $" of {string.Join(", ", flag.Indicators)}")} of {string.Join(", ", flag.Places)}{(flag.PlacesWithin ? " and the places within" : "")} in {years} carry the flag '{flag.Code}' ({flag.Label})."
                + (joined > 0 ? $" {joined} of them keep the flag they already have beside it." : "");
            if (flagged == 0)
            {
                issues.Warning("value.place_flag", message);
            }
            else
            {
                issues.Info("value.place_flag", message);
            }
        }

        return new Flagged(result, allLabels, [.. breaks]);
    }
}
