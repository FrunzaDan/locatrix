using System.Globalization;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;

/// <summary>The notes both VMG datasets publish, and month ranges for the build report.</summary>
public static class AnpisTexts
{
    public static IReadOnlyList<string> Notes { get; } =
    [
        "Source: ANPIS's monthly report on social assistance (minimum guaranteed income), data.gov.ro package \"vmg\", 72 files from January 2018 to December 2023. Counties are matched by name.",
        "A beneficiary is a family or a single person entitled to the minimum guaranteed income; money is in lei at current prices, as paid (not adjusted for inflation).",
        "ANPIS writes a population next to each county; it is not published here. Values per 1,000 inhabitants are in the dataset \"Minimum income beneficiaries per 1,000 residents\", computed from the resident population.",
        "Left out, with the reason in the update report: November 2018 (the file holds another benefit, the child-raising allowance), April 2019 (the file repeats April 2018) and, for April–July 2018, the last two columns (the rows have one value more than the header names).",
        "The national value is the sum of all counties (published only when every county has a value), checked against ANPIS's TOTAL row in the months that have one.",
    ];

    /// <summary>Monthly periods as runs of consecutive months: "2018-01 – 2018-10, 2018-12".</summary>
    public static string MonthRanges(IEnumerable<string> periods)
    {
        var months = periods
            .Select(p => DateOnly.ParseExact(p + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture))
            .Distinct().Order().ToList();
        var runs = new List<string>();
        for (var i = 0; i < months.Count;)
        {
            var j = i;
            while (j + 1 < months.Count && months[j + 1] == months[j].AddMonths(1))
            {
                j++;
            }

            var first = Periods.Monthly(months[i].Year, months[i].Month);
            runs.Add(j == i ? first : $"{first} – {Periods.Monthly(months[j].Year, months[j].Month)}");
            i = j + 1;
        }

        return string.Join(", ", runs);
    }
}
