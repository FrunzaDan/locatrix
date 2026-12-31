using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>The rule that a large part of a total cannot vanish while the total stays (ADR-0145): its missing row is no 0.</summary>
public sealed partial class TempoLocalityBuilder
{
    public const string VanishedNote =
        "A part of a place's total that was large and vanishes from TEMPO's table while the total stays (household gas out of all gas, for example) has no value here, not 0: its row seems to be missing. The update report names each case.";

    /// <summary>The build report's code for a 0 that is not written (<see cref="VanishedPart"/>).</summary>
    public const string VanishedCode = "value.zero_not_believed";

    /// <summary>A part under this value is small enough to go to 0 from one year to the next (a unit that closes).</summary>
    public const double LargePart = 100;

    /// <summary>
    /// The last value given for a part of a total when a 0 in <paramref name="year"/> is not believable, else null: the part was
    /// at least <see cref="LargePart"/> and a quarter of its total then, and the total is still at least half of what it was. Household gas of
    /// Tulcea: 8,855 of 31,463 thousand m³ in 2021, no row in 2022 beside a total of 25,659. Where the total fell with the part, 0 stands.
    /// </summary>
    /// <param name="values">The values given: (indicator, place, year) → value.</param>
    private static (int Year, double Value)? VanishedPart(
        Dictionary<(string Indicator, string Geo, int Year), double> values, string? totalIndicator, string indicator, string uat, int year, int fromYear)
    {
        if (totalIndicator is null || totalIndicator == indicator || !values.TryGetValue((totalIndicator, uat, year), out var totalNow))
        {
            return null;
        }

        for (var last = year - 1; last >= fromYear; last--)
        {
            if (values.TryGetValue((indicator, uat, last), out var part))
            {
                return part >= LargePart && values.TryGetValue((totalIndicator, uat, last), out var totalThen) && part >= totalThen / 4 && totalNow >= totalThen / 2
                    ? (last, part)
                    : null;
            }
        }

        return null;
    }

    /// <summary>The indicator of the option "Total" of a matrix, when the spec reads it beside others.</summary>
    private static string? TotalOf(Dictionary<string, string> indicatorByOption) =>
        indicatorByOption.Count > 1 ? indicatorByOption.FirstOrDefault(o => NameNormalizer.Key(o.Key) == "TOTAL").Value : null;
}
