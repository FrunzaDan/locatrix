using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Common;

/// <summary>Small, hand-written geography fixture using real codes from SIRUTA 2026-S1.</summary>
internal static class TestGeography
{
    public static GeographyReference Create()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
            new("RO422", "RO", GeoLevels.Nuts3, "Caraș-Severin", "RO", RomanianCodes.Of(siruta: "519", nuts: "RO422", countyCode: "11")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO_1017", "RO", GeoLevels.Lau, "Municipiul Alba Iulia", "RO121", RomanianCodes.Of(siruta: "1017", lau: "RO_1017")),
            new("RO_1213", "RO", GeoLevels.Lau, "Municipiul Aiud", "RO121", RomanianCodes.Of(siruta: "1213", lau: "RO_1213")),
            new("RO_179132", "RO", GeoLevels.Lau, "Municipiul București", "RO321", RomanianCodes.Of(siruta: "179132", lau: "RO_179132")),
        ];

        // Real SIRUTA 2026-S1 locality → UAT links: Alba Iulia and Bărăbanț (Alba Iulia), Aiud, two Bucharest sectors.
        var localityParents = new Dictionary<string, string>
        {
            ["1026"] = "1017",
            ["1035"] = "1017",
            ["1222"] = "1213",
            ["179141"] = "179132",
            ["179150"] = "179132",
        };

        return new GeographyReference("RO", "TEST", "test://siruta", entities, localityParents, RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }
}
