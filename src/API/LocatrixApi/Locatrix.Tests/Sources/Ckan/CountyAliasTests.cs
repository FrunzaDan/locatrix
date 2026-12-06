using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Sources.Ckan;

public class CountyAliasTests
{
    [Theory]
    [InlineData("DIMBOVITA", "RO313")] // DRPCIV
    [InlineData("VILCEA", "RO415")] // DRPCIV
    [InlineData("BISTRITA", "RO112")] // CNAS
    [InlineData("CARAS", "RO422")] // CNAS
    [InlineData("Bistriţa-N.", "RO112")] // Ministry of Health
    [InlineData("Caraş-S.", "RO422")] // Ministry of Health
    [InlineData("M.Bucureşti", "RO321")] // Ministry of Health
    [InlineData("Satu-Mare", "RO115")] // Ministry of Health, no alias needed
    public void Resolves_the_county_spellings_of_the_three_sources(string name, string expected)
    {
        GeoEntity[] counties =
        [
            new("RO313", "RO", GeoLevels.Nuts3, "Dâmbovița", "RO", RomanianCodes.Of(nuts: "RO313")),
            new("RO415", "RO", GeoLevels.Nuts3, "Vâlcea", "RO", RomanianCodes.Of(nuts: "RO415")),
            new("RO112", "RO", GeoLevels.Nuts3, "Bistrița-Năsăud", "RO", RomanianCodes.Of(nuts: "RO112")),
            new("RO422", "RO", GeoLevels.Nuts3, "Caraș-Severin", "RO", RomanianCodes.Of(nuts: "RO422")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(nuts: "RO321")),
            new("RO115", "RO", GeoLevels.Nuts3, "Satu Mare", "RO", RomanianCodes.Of(nuts: "RO115")),
        ];

        var match = new GeoMatcher(counties, RomanianGeoAliases.Create()).MatchName(GeoLevels.Nuts3, name);

        Assert.Equal(expected, match.Entity?.Id);
    }
}
