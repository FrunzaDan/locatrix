using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>Rows that repeat another place's amounts (Research 19): Dolj's communes in the Ministry's 2022 workbook.</summary>
public class LocalBudgetCopiesTests
{
    private static readonly string[] Lines = ["revenue", "own_revenue", "income_tax_shares", "income_tax_equalisation", "expenditure"];

    // Real amounts of sheet "17" of Centralizator2022.xlsx (dpfbl.mdrap.ro, read 2026-12-06): the four towns, then the first eight communes.
    private static readonly (string Id, string Name, double[] Amounts)[] Dolj =
    [
        ("RO_70879", "Oraș Bechet", [7785818, 4709558, 1382948, 851554, 7839539]),
        ("RO_72007", "Oraș Dăbuleni", [26935672, 11098048, 2668652, 2793978, 24879851]),
        ("RO_70414", "Oraș Filiași", [37430913, 19378886, 7238640, 2941559, 37782213]),
        ("RO_70502", "Oraș Segarcea", [30358831, 13338050, 6911005, 319080, 31429634]),
        ("RO_70520", "Afumați", [9888817, 4709558, 1382948, 851554, 9363668]),
        ("RO_70566", "Almăj", [12810119, 11098048, 2668652, 2793978, 4130813]),
        ("RO_70637", "Amărăștii De Jos", [25131410, 19378886, 7238640, 2941559, 9636933]),
        ("RO_70673", "Amărăștii De Sus", [15989076, 13338050, 6911005, 319080, 3911574]),
        ("RO_70726", "Apele Vii", [6661442, 4709558, 1382948, 851554, 3515351]),
        ("RO_70744", "Argetoaia", [16226319, 11098048, 2668652, 2793978, 7719199]),
        ("RO_70897", "Bistreț", [28327696, 19378886, 7238640, 2941559, 13143293]),
        ("RO_70940", "Bârca", [21629336, 13338050, 6911005, 319080, 10611780]),
    ];

    private static readonly BudgetLayout Layout = LocalBudgetLayouts.ForYear("2022");

    private static double[] Row(params (string Line, double Value)[] amounts)
    {
        var v = new double[Layout.Columns.Count];
        foreach (var (line, value) in amounts)
        {
            v[Layout.IndexOf(line)] = value;
        }

        return v;
    }

    private static (Dictionary<string, IReadOnlyList<double>> Uats, Dictionary<string, IReadOnlyList<double>> Counties, IssueLog Issues) Withhold(string year)
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO411", "RO", GeoLevels.Nuts3, "Dolj", "RO", RomanianCodes.Of(siruta: "163", nuts: "RO411", countyCode: "16")),
            .. Dolj.Select(p => new GeoEntity(p.Id, "RO", GeoLevels.Lau, p.Name, "RO411", RomanianCodes.Of(siruta: p.Id[3..], lau: p.Id))),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var uats = Dolj.ToDictionary(p => p.Id, p => (IReadOnlyList<double>)Row([.. Lines.Zip(p.Amounts)]));
        var counties = new Dictionary<string, IReadOnlyList<double>> { ["RO411"] = Enumerable.Range(0, Layout.Columns.Count).Select(c => uats.Values.Sum(v => v[c])).ToList() };
        var issues = new IssueLog();
        LocalBudgetCopies.Withhold(year, Layout, uats, counties, geography, issues);
        return (uats, counties, issues);
    }

    private static string[] Missing(IReadOnlyList<double> values) => [.. Lines.Where(l => double.IsNaN(values[Layout.IndexOf(l)]))];

    [Fact]
    public void Dolj_2022_loses_the_copied_lines_and_the_total_made_of_them_and_keeps_the_towns_and_the_spending()
    {
        var (uats, counties, issues) = Withhold("2022");

        string[] copied = ["revenue", "own_revenue", "income_tax_shares", "income_tax_equalisation"];
        Assert.All(Dolj[..4], town => Assert.Empty(Missing(uats[town.Id])));
        Assert.All(Dolj[4..], commune => Assert.Equal(copied, Missing(uats[commune.Id])));
        Assert.All(Dolj, p => Assert.Equal(p.Amounts[4], uats[p.Id][Layout.IndexOf("expenditure")]));
        Assert.Equal(copied, Missing(counties["RO411"]));

        var issue = Assert.Single(issues.Issues);
        Assert.Equal((LocalBudgetCopies.Code, IssueSeverity.Warning), (issue.Code, issue.Severity));
        Assert.Contains("12 places repeat the same amounts", issue.Message, StringComparison.Ordinal);
        Assert.Contains("Not published for 8 of them", issue.Message, StringComparison.Ordinal);
        Assert.Contains("Oraș Filiași (RO_70414)", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_same_pattern_in_another_year_is_withheld_for_every_row_because_the_original_is_not_known()
    {
        var (uats, _, issues) = Withhold("2021");

        Assert.All(uats.Values, v => Assert.Contains("own_revenue", Missing(v)));
        Assert.Contains("Kept: none", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Amounts_shared_by_rule_are_not_copies()
    {
        // Three places with the same three grants (as in Olt 2012 and 2014), and two places with the same three amounts.
        var places = new Dictionary<string, IReadOnlyList<double>>
        {
            ["a"] = Row(("vat_equalisation", 579000), ("vat_roads", 25000), ("other_revenue_2016_2022", 4000), ("own_revenue", 1)),
            ["b"] = Row(("vat_equalisation", 579000), ("vat_roads", 25000), ("other_revenue_2016_2022", 4000), ("own_revenue", 2)),
            ["c"] = Row(("vat_equalisation", 579000), ("vat_roads", 25000), ("other_revenue_2016_2022", 4000), ("own_revenue", 3)),
            ["d"] = Row(("income_tax_equalisation", 490131), ("eu_amounts_2014_2020", 166439), ("other_revenue_2016_2022", 19901)),
            ["e"] = Row(("income_tax_equalisation", 490131), ("eu_amounts_2014_2020", 166439), ("other_revenue_2016_2022", 19901)),
        };

        Assert.Empty(LocalBudgetCopies.Find(Layout, places));

        // The same spending on staff in all three cannot be by rule.
        foreach (var id in new[] { "a", "b", "c" })
        {
            places[id] = Row(("vat_equalisation", 579000), ("vat_roads", 25000), ("personnel", 1812345));
        }

        var copied = LocalBudgetCopies.Find(Layout, places);
        Assert.Equal(["a", "b", "c"], copied.Keys.Order(StringComparer.Ordinal));
        Assert.All(copied.Values, columns => Assert.Equal(3, columns.Count));
    }
}
