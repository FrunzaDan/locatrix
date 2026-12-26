using Locatrix.BusinessLogic.Countries.RO.Sources.Afir;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Afir;

public class AfirProjectsTests
{
    // The header and value forms of proiectepndr2020.csv (read 2026-12-26), with codes of the test geography; the columns that
    // name people hold a word that must appear nowhere.
    private const string Sheet = """
        entityid|judet|localitate|siruta|ansesiune|sesiune|denumirebeneficiar|titluproiect|codproiect|statuscurent|valoare_cf|valoare_contractata|valoare_platita|latitude|longitude|zonamontana
        1|ALBA|AIUD|1213|2017|M6.1 - 01/17 - 03.05.2017|SECRET|SECRET|F1|Contractat|40000|40000|40000|46.3|23.7|NU
        2|ALBA|AIUD|1222|2017|M4.1.a - 01/17 - 03.05.2017|SECRET|SECRET|F2|Contractat|100000|90000.5|95000|46.3|23.7|NU
        3|ALBA|ALBA IULIA|1026|2015|M7.2 - 01/15-01.08.2015|SECRET|SECRET|F3|Contractat|900000|800000|0|46.0|23.5|NU
        4|ALBA|ALBA IULIA|1017|2015|M7.2 - 01/15-01.08.2015|SECRET|SECRET|F4|NeSelectat|900000|0|0|46.0|23.5|NU
        5|ALBA|NICAIERI|99|2019|M6.3 - 01/19 - 12.07.2019|SECRET|SECRET|F5|Contractat|15000|15000|15000|46.0|23.5|NU
        6|ALBA|AIUD|1213|2022|M20 - 01/22|SECRET|SECRET|F6|Contractat|10|10|10|46.3|23.7|NU
        """;

    [Fact]
    public void Adds_contracted_projects_up_per_uat_county_and_country_by_measure()
    {
        var context = CountyFixtures.Context();

        var observations = AfirProjectsBuilder.Read(CountyFixtures.Rows(Sheet), "2023", context);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2023");
        Assert.Equal(3, Value("rural_projects", "RO_1213"));
        Assert.Equal(1, Value("rural_projects", "RO_1017"));
        Assert.Equal(4, Value("rural_projects", "RO121"));
        Assert.Equal(40000 + 90000.5 + 10, Value("rural_contracted", "RO_1213"));
        Assert.Equal(40000 + 95000 + 10, Value("rural_paid", "RO_1213"));
        Assert.Equal(130000.5, Value("rural_contracted_farms", "RO_1213"));
        Assert.Equal(0, Value("rural_contracted_farms", "RO_1017"));
        Assert.Equal(800000, Value("rural_contracted_infrastructure", "RO"));
        Assert.Equal(930010.5, Value("rural_contracted", "RO"));
        Assert.Equal(6, context.RowsRead);
    }

    [Fact]
    public void Reports_what_it_leaves_out_and_never_repeats_a_beneficiary()
    {
        var context = CountyFixtures.Context();

        AfirProjectsBuilder.Read(CountyFixtures.Rows(Sheet), "2023", context);

        var issues = context.Issues.Issues;
        Assert.Contains(issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("SIRUTA 99 (15000 EUR)", StringComparison.Ordinal));
        Assert.Contains(issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("M20", StringComparison.Ordinal));
        Assert.Contains(issues, i => i.Code == "source.paid_over_contracted" && i.Message.StartsWith("1 ", StringComparison.Ordinal));
        Assert.Contains(issues, i => i.Code == "source.status" && i.Message.Contains("Contractat 5, NeSelectat 1", StringComparison.Ordinal));
        Assert.DoesNotContain(issues, i => i.Message.Contains("SECRET", StringComparison.Ordinal));
    }

    [Fact]
    public void A_missing_column_stops_the_step() =>
        Assert.Throws<InvalidDataException>(() => AfirProjectsBuilder.Read(
            CountyFixtures.Rows(Sheet.Replace("valoare_platita", "platit", StringComparison.Ordinal)), "2023", CountyFixtures.Context()));
}
