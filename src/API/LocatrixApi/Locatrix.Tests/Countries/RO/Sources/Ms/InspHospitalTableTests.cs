using Locatrix.BusinessLogic.Countries.RO.Sources.Ms;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Ms;

public class InspHospitalTableTests
{
    // Real rows of INSP's "Spitale (unitati-paturi) 2020-2022" (spitale-unitati-paturi2020-2022.xlsx, read 2026-12-04): the
    // Ministry of Health's table for three years side by side, 13 columns per year; rows of the test geography's counties.
    private const string Table = """
         | |AN 2020| | | | | | | | | | | | |AN 2021| | | | | | | | | | | | |AN 2022| | | | | | | | | | | | |
         | |SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | | |SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | | |SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | |
         |  JUDETUL|UNITATI| | |PATURI| | | |Ministerul Sanatatii| |Administratia Locala| |Academia Romana| |UNITATI| | |PATURI| | | |Ministerul Sanatatii| |Administratia Locala| |Academia Romana| |UNITATI| | |PATURI| | | |Ministerul Sanatatii| |Administratia Locala| |Academia Romana|
         | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | |
         | | |urban|rural| |loc.|urban|rural|unitati|paturi|unit|paturi|unit|paturi| |urban|rural| |loc.|urban|rural|unitati|paturi|unit|paturi|unit|paturi| |urban|rural| |loc.|urban|rural|unitati|paturi|unit|paturi|unit|paturi
         |Total tara|331|300|31|116671|6.04|108034|8637|53|26364|277|89394|1|913|330|299|31|116598|6.07|107898|8700|53|26447|276|89238|1|913|329|298|31|117005|6.14|108418|8587|53|26407|275|89685|1|913
        1|Alba|9|9|0|2038|6.29|2038|0|0|0|9|2038|0|0|9|9|0|2049|6.38|2049|0|0|0|9|2049|0|0|9|9|0|2049|6.29|2049|0|0|0|9|2049|0|0
        11|Caras-S.|5|5|0|1743|6.47|1743|0|0|0|5|1743|0|0|5|5|0|1743|6.55|1743|0|0|0|5|1743|0|0|5|5|0|1743|7.08|1743|0|0|0|5|1743|0|0
        42|M.Bucuresti|42|42|0|16998|9.26|16998|0|22|10192|19|5893|1|913|42|42|0|16913|9.27|16913|0|22|10207|19|5793|1|913|42|42|0|16877|9.80|16877|0|22|10171|19|5793|1|913
        """;

    [Fact]
    public void Reads_each_year_block_as_a_ministry_table()
    {
        var context = CountyFixtures.Context();

        var blocks = HospitalBedsCountyBuilder.YearBlocks(CountyFixtures.Rows(Table));
        var observations = blocks.SelectMany(b => HospitalBedsCountyBuilder.ParseTable(b.Rows, b.Year, context)).ToList();

        Assert.Equal(["2020", "2021", "2022"], blocks.Select(b => b.Year));
        Assert.Equal(2038, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2020"));
        Assert.Equal(2049, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2021"));
        Assert.Equal(5, CountyFixtures.Value(observations, "hospitals", "RO422", "2022"));
        Assert.Equal(16877, CountyFixtures.Value(observations, "hospital_beds", "RO321", "2022"));
        Assert.Equal(330, CountyFixtures.Value(observations, "hospitals", "RO", "2021"));
        Assert.Equal(117005, CountyFixtures.Value(observations, "hospital_beds", "RO", "2022"));
        Assert.Equal(24, observations.Count);
    }
}
