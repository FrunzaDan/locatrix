using Locatrix.BusinessLogic.Countries.RO.Sources.EurostatLau;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.EurostatLau;

public class FunctionalUrbanAreasTests
{
    // The header and the cells of the sheet "RO" of EU-27-LAU-2025-NUTS-2024.xlsx (read 2026-12-26); Aiud and Alba Iulia are
    // in no area there, so Aiud's cells are changed to those of a commune around Sibiu.
    private const string Header = "PERIOD|NUTS3|LAU CODE|EU LAU CODE|LAU NAME NATIONAL|LAU NAME LATIN|CHANGE|POPULATION|TOTAL AREA (m2)|DEGURBA|COASTAL AREA|CITY ID|CITY NAME|FUA ID|FUA_NAME\n";
    private const string Bucharest = "2024|RO321|179132|RO_179132|Municipiul Bucureşti|Municipiul Bucureşti|N|1719268|240000000|1|0|RO001C|București|RO001F|București\n";

    [Fact]
    public void Reads_the_city_its_commuting_zone_and_no_area_as_an_answer()
    {
        var context = CountyFixtures.Context();

        var observations = FunctionalUrbanAreasBuilder.Read(CountyFixtures.Rows(Header + Bucharest + """
            2024|RO121|1017|RO_1017|Municipiul Alba Iulia|Municipiul Alba Iulia|N|64227|103000000|2|0
            2024|RO121|1213|RO_1213|Municipiul Aiud|Municipiul Aiud|N|21307|142000000|2|0|||RO009F|Sibiu
            2024|RO121|999999|RO_999999|Nowhere|Nowhere|N|1|1|3|0||||
            """), context);

        (double?, double?) Of(string geo) => (CountyFixtures.Value(observations, "urban_area_role", geo, "2024"), CountyFixtures.Value(observations, "urban_area", geo, "2024"));
        Assert.Equal((1d, 1d), Of("RO_179132"));
        Assert.Equal((2d, 9d), Of("RO_1213"));
        Assert.Equal((3d, 0d), Of("RO_1017"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("999999", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("2024|RO121|1017|RO_1017|x|x|N|1|1|2|0|||RO038F|Alba Iulia")]
    [InlineData("2024|RO121|1017|RO_1017|x|x|N|1|1|2|0|||RO009F|Alt nume")]
    [InlineData("2024|RO121|1017|RO_1017|x|x|N|1|1|2|0|RO009C|Sibiu|RO001F|București")]
    [InlineData("|RO121|1017|RO_1017|x|x|N|1|1|2|0||||")]
    public void Stops_at_an_area_it_does_not_know_or_a_row_that_contradicts_itself(string row) =>
        Assert.Throws<InvalidDataException>(() => FunctionalUrbanAreasBuilder.Read(CountyFixtures.Rows(Header + Bucharest + row), CountyFixtures.Context()));

    [Fact]
    public void Names_each_area_once()
    {
        Assert.Equal(32, FunctionalUrbanAreasBuilder.Areas.Count);
        Assert.Equal(32, FunctionalUrbanAreasBuilder.Areas.Select(a => a.Code).Distinct().Count());
        Assert.DoesNotContain(FunctionalUrbanAreasBuilder.Areas, a => a.Code == FunctionalUrbanAreasBuilder.InNone);
    }
}
