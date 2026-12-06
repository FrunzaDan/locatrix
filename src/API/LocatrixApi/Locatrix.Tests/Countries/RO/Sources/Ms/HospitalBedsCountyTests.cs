using Locatrix.BusinessLogic.Countries.RO.Sources.Ms;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Ms;

public class HospitalBedsCountyTests
{
    // Real rows of "SPITALE (UNITĂŢI- PATURI) la 31.XII.2024.xls" (Ministry of Health, read 2026-12-03) as the workbook
    // reader returns them: the header, the national row and three counties (trailing helper columns cut).
    private const string Table = """
        5. SPITALE (UNITĂŢI- PATURI) la 31.XII.2024| | | | | | | | | | | | | |
        Nr. Crt. |  JUDEŢUL|SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | |
         | |UNITĂŢI| | |PATURI| | | |Ministerul Sănătății| |Administraţia Locală| |Academia Română|
         | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | |
         | | |urban|rural| |loc.|urban|rural|unităţi|paturi|unit|paturi|unit|paturi
        Total Ţară| |329|298|31|116828|6.13|108225|8603|53|26484|275|89431|1|913
        1|Alba|9|9|0|2049|6.29112334470382|2049|0|0|0|9|2049|0|0
        11|Caraş-S.|5|5|0|1743|7.152676611198884|1743|0|0|0|5|1743|0|0
        42|M.Bucureşti|42|42|0|16931|9.833405351658513|16931|0|22|10205|19|5813|1|913
        """;

    [Fact]
    public void Reads_hospitals_and_beds_per_county_and_the_national_row()
    {
        var context = CountyFixtures.Context();

        var observations = HospitalBedsCountyBuilder.ParseTable(CountyFixtures.Rows(Table), "2024", context);

        Assert.Equal(9, CountyFixtures.Value(observations, "hospitals", "RO121", "2024"));
        Assert.Equal(2049, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2024"));
        Assert.Equal(1743, CountyFixtures.Value(observations, "hospital_beds", "RO422", "2024"));
        Assert.Equal(16931, CountyFixtures.Value(observations, "hospital_beds", "RO321", "2024"));
        Assert.Equal(116828, CountyFixtures.Value(observations, "hospital_beds", "RO", "2024"));
        Assert.Equal(8, observations.Count);
        Assert.Equal(2, context.Issues.Issues.Count(i => i.Code == IssueCodes.GeoFuzzyMatch));
        // Only three counties here, so the national row is not their sum: reported.
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.StartsWith("hospital_beds", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("SPITALE (UNITĂŢI- PATURI) la 31.XII.2024.xls", "2024")]
    [InlineData("https://data.gov.ro/dataset/x/download/spitale-uniti-paturi-la-31.xii.2024.xls", "2024")]
    [InlineData("INDICATORI SINTETICI (UNITĂŢI- PATURI,PERSONAL) PE ANII 1950, 1960", null)]
    public void Reads_the_year_from_the_resource_name(string name, string? expected) =>
        Assert.Equal(expected, HospitalBedsCountyBuilder.PeriodOf(name));
}
