using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Common;

/// <summary>Small, hand-written geography fixture using real codes from SIRUTA 2026-S1.</summary>
internal static class TestGeography
{
    public static GeographyReference Create()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, new GeoCodes(Nuts: "RO")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", new GeoCodes(Siruta: "10", Nuts: "RO121", CountyCode: "1")),
            new("RO422", "RO", GeoLevels.Nuts3, "Caraș-Severin", "RO", new GeoCodes(Siruta: "519", Nuts: "RO422", CountyCode: "11")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", new GeoCodes(Siruta: "403", Nuts: "RO321", CountyCode: "40")),
            new("RO_1017", "RO", GeoLevels.Lau, "Municipiul Alba Iulia", "RO121", new GeoCodes(Siruta: "1017", Lau: "RO_1017")),
            new("RO_1213", "RO", GeoLevels.Lau, "Municipiul Aiud", "RO121", new GeoCodes(Siruta: "1213", Lau: "RO_1213")),
            new("RO_179132", "RO", GeoLevels.Lau, "Municipiul București", "RO321", new GeoCodes(Siruta: "179132", Lau: "RO_179132")),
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

        return new GeographyReference("RO", "TEST", "test://siruta", entities, localityParents, RomanianGeoAliases.Create());
    }
}
