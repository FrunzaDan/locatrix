using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// Romania's code schemes (ADR-0063), in the order the published files list a place's codes: SIRUTA (the national
/// register's code of a county, UAT or locality, the local code), then the shared NUTS, LAU, county number and OCHA P-code.
/// </summary>
public static class RomanianCodes
{
    /// <summary>The SIRUTA code (INS's register of territorial units): Romania's local code scheme.</summary>
    public const string Siruta = "siruta";

    /// <summary>The schemes, in published order.</summary>
    public static IReadOnlyList<string> Schemes { get; } =
        [Siruta, GeoCodeSchemes.Nuts, GeoCodeSchemes.Lau, GeoCodeSchemes.CountyCode, GeoCodeSchemes.OchaPcode];

    /// <summary>A place's codes in published order, only those with a value.</summary>
    public static IReadOnlyList<GeoCode> Of(
        string? siruta = null, string? nuts = null, string? lau = null, string? countyCode = null, string? ochaPcode = null) =>
        GeoCodes.Of(Schemes,
            (Siruta, siruta), (GeoCodeSchemes.Nuts, nuts), (GeoCodeSchemes.Lau, lau),
            (GeoCodeSchemes.CountyCode, countyCode), (GeoCodeSchemes.OchaPcode, ochaPcode));
}
