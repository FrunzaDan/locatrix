using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// Rows of a county sheet that repeat another place's amounts: in the 2022 workbook (Centralizator2022.xlsx, sheet 17) Dolj's 104
/// communes carry the own revenue and the two income-tax lines of the county's four towns, over and over, and a total revenue
/// added up from them. The copied lines and the totals made of them are withheld for those places, their county and so the
/// country (owner's rule: a value that is visibly not the place's is reported, not published). The pattern is looked for
/// in every year.
/// </summary>
public static class LocalBudgetCopies
{
    public const string Code = "value.copied_rows";

    /// <summary>
    /// How many places of a county must share how many amounts to the leu, one of them on a line of <see cref="Own"/>. Without that
    /// one, small places do share three amounts by rule: money for roads, equalisation and grants, the same for each (Olt 2008, 2012 and
    /// 2014, Mureș 2023), or round old lei (Caraș-Severin 1999).
    /// </summary>
    public const int MinPlaces = 3, MinLines = 3;

    /// <summary>Lines that come from the place's own taxpayers, staff and purchases, so no two places have the same amount but by copying.</summary>
    private static readonly HashSet<string> Own = new(StringComparer.Ordinal)
    {
        LocalBudgetLayouts.Revenue.Id, LocalBudgetLayouts.OwnRevenue.Id, "own_revenue_1999_2003", "income_tax_shares", "income_tax_shares_2000_2003", "income_tax_shares_2004_2005",
        LocalBudgetLayouts.Expenditure.Id, LocalBudgetLayouts.Personnel.Id, "goods_services", "materials_services_1999_2005",
    };

    /// <summary>
    /// The rows the others were copied from, checked by hand: Dolj 2022, the towns Bechet, Dăbuleni, Filiași and Segarcea, whose
    /// amounts follow their 2021 ones and whose total revenue is near their expenditure.
    /// </summary>
    private static readonly HashSet<(string Year, string Uat)> Originals = [("2022", "RO_70879"), ("2022", "RO_72007"), ("2022", "RO_70414"), ("2022", "RO_70502")];

    /// <summary>The indexes of the copied columns per place, among the places of one county. Public for tests.</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<int>> Find(BudgetLayout layout, IReadOnlyDictionary<string, IReadOnlyList<double>> places)
    {
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(places);
        var shared = new Dictionary<(string, string), int>();
        var own = new HashSet<(string, string)>();
        var groups = new List<(int Column, List<string> Places)>();
        for (var c = 0; c < layout.Columns.Count; c++)
        {
            if (layout.Columns[c].Group == BudgetGroup.NotBudget)
            {
                continue;
            }

            foreach (var group in places.Where(p => p.Value[c] != 0 && !double.IsNaN(p.Value[c])).GroupBy(p => p.Value[c], p => p.Key).Select(g => g.Order(StringComparer.Ordinal).ToList()).Where(g => g.Count >= MinPlaces))
            {
                groups.Add((c, group));
                for (var a = 0; a < group.Count; a++)
                {
                    for (var b = a + 1; b < group.Count; b++)
                    {
                        shared[(group[a], group[b])] = shared.GetValueOrDefault((group[a], group[b])) + 1;
                        if (Own.Contains(layout.Columns[c].Id))
                        {
                            own.Add((group[a], group[b]));
                        }
                    }
                }
            }
        }

        bool Alike(string a, string b) => (string.CompareOrdinal(a, b) < 0 ? (a, b) : (b, a)) is var pair && own.Contains(pair) && shared[pair] >= MinLines;
        return groups
            .SelectMany(g => g.Places.Where(p => g.Places.Count(o => o != p && Alike(o, p)) >= MinPlaces - 1).Select(p => (Place: p, g.Column)))
            .GroupBy(x => x.Place, x => x.Column, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => (IReadOnlyList<int>)[.. g.Order()], StringComparer.Ordinal);
    }

    /// <summary>
    /// Takes the copied lines, and the totals added up from them, out of the year's places and counties (no value; the national
    /// sum then has none either) and reports them, one warning per county.
    /// </summary>
    public static void Withhold(
        string year, BudgetLayout layout, Dictionary<string, IReadOnlyList<double>> uats, Dictionary<string, IReadOnlyList<double>> counties, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(uats);
        ArgumentNullException.ThrowIfNull(counties);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        foreach (var county in uats.GroupBy(u => geography.Matcher.ById(u.Key)?.ParentId ?? "", StringComparer.Ordinal).Where(g => counties.ContainsKey(g.Key)).OrderBy(g => g.Key, StringComparer.Ordinal).ToList())
        {
            var found = Find(layout, county.ToDictionary(u => u.Key, u => u.Value, StringComparer.Ordinal));
            var copies = found.Where(p => !Originals.Contains((year, p.Key))).OrderBy(p => p.Key, StringComparer.Ordinal).ToList();
            if (copies.Count == 0)
            {
                continue;
            }

            foreach (var (uat, columns) in copies)
            {
                uats[uat] = Without(layout, uats[uat], columns);
            }

            var all = copies.SelectMany(p => p.Value).Distinct().Order().ToList();
            counties[county.Key] = Without(layout, counties[county.Key], all);
            string Name(string id) => $"{geography.Matcher.ById(id)?.Name ?? id} ({id})";
            var kept = found.Keys.Where(p => Originals.Contains((year, p))).Order(StringComparer.Ordinal).Select(Name).ToList();
            var lines = Enumerable.Range(0, layout.Columns.Count).Where(c => WithTotals(layout, all).Contains(c)).Select(c => layout.Columns[c].Id);
            issues.Warning(Code,
                $"{year} {geography.Matcher.ById(county.Key)?.Name ?? county.Key}: {found.Count} places repeat the same amounts to the leu on {string.Join(", ", all.Select(c => layout.Columns[c].Id))}, so rows were copied in the Ministry's table. " +
                $"Not published for {copies.Count} of them, for the county and for the country: {string.Join(", ", lines)}. Kept: {(kept.Count > 0 ? string.Join(", ", kept) + ", the rows the others repeat" : "none, because which row is the original is not known")}. " +
                $"Withheld: {string.Join(", ", copies.Take(LocalBudgetBuilder.NamedPlaces).Select(p => Name(p.Key)))}{(copies.Count > LocalBudgetBuilder.NamedPlaces ? ", …" : "")}.", county.Key);
        }
    }

    /// <summary>The columns and the totals they are part of: a wrong part makes a wrong total. A part of own revenue is not added to total revenue again.</summary>
    private static HashSet<int> WithTotals(BudgetLayout layout, IReadOnlyList<int> columns)
    {
        var all = columns.ToHashSet();
        if (columns.Any(c => layout.Columns[c] is { Group: BudgetGroup.Revenue, Within: false }))
        {
            all.Add(layout.IndexOf(LocalBudgetLayouts.Revenue.Id));
        }

        if (columns.Any(c => layout.Columns[c].Group is BudgetGroup.Title or BudgetGroup.Chapter))
        {
            all.Add(layout.IndexOf(LocalBudgetLayouts.Expenditure.Id));
        }

        return all;
    }

    private static List<double> Without(BudgetLayout layout, IReadOnlyList<double> values, IReadOnlyList<int> columns)
    {
        var withheld = WithTotals(layout, columns);
        return [.. values.Select((v, c) => withheld.Contains(c) ? double.NaN : v)];
    }
}
