using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Geography;

public class LocalityToUatTests
{
    private readonly GeographyReference _geography = TestGeography.Create();

    [Theory]
    [InlineData("1017", "RO_1017")] // the UAT itself
    [InlineData("1035", "RO_1017")] // a village of Alba Iulia
    [InlineData("1222", "RO_1213")] // the town locality of Aiud
    [InlineData("179141", "RO_179132")] // Bucharest sector 1
    public void Maps_a_siruta_code_to_its_uat(string siruta, string expected) =>
        Assert.Equal(expected, _geography.MunicipalityOf(siruta)?.Id);

    [Fact]
    public void Returns_null_for_unknown_codes_and_for_county_codes()
    {
        Assert.Null(_geography.MunicipalityOf("999999"));
        Assert.Null(_geography.MunicipalityOf("10")); // county Alba
    }
}
