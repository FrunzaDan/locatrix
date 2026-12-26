using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.Domain.Items;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

public class SalignyGasTests
{
    // The headings of MDLPA's list of gas projects (read 2026-12-26); projects and sums made up.
    private const string Sheet = """
        LISTA
        obiectivelor de investiții finanțate prin Programul național de investiții „Anghel Saligny”
        Nr. crt.|ID_nr|Județul|Categorie UAT|UAT|Denumire obiectiv de investiții|Sume alocate de la bugetul de stat 2022-2028 (lei)
        1|13815|ALBA|MUNICIPIU|AIUD|EXTINDERE REȚEA GAZE|100.5
        2|13816|ALBA|MUNICIPIU|AIUD|INFIINTARE REȚEA GAZE|200
        3|13817|ALBA|ADI - COMUNE|AIUD|REȚEA GAZE IN MAI MULTE COMUNE|1000
        4|13818|ALBA|COMUNA|NICAIERI|REȚEA GAZE|50
        5|13819|ALBA|MUNICIPIU|ALBA IULIA|REȚEA GAZE|
        """;

    [Fact]
    public void A_shared_project_counts_for_its_county_and_on_no_place()
    {
        var context = CountyFixtures.Context();
        var items = new List<ItemEntry>();

        var observations = SalignyGasBuilder.Read(CountyFixtures.Rows(Sheet), "2024", context, null, items);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2024");
        Assert.Equal((300.5, 2d), (Value("saligny_gas_allocated", "RO_1213"), Value("saligny_gas_projects", "RO_1213")));
        Assert.Equal((1350.5, 4d), (Value("saligny_gas_allocated", "RO121"), Value("saligny_gas_projects", "RO")));
        Assert.Null(Value("saligny_gas_projects", "RO_1017"));
        Assert.Equal(2, Assert.Single(items).Items.Count);
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("Project 5", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.shared_projects" && i.Message.StartsWith("1 projects", StringComparison.Ordinal));
    }
}
