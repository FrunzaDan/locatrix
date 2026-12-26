namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>
/// The county of a Romanian postal code, from its first two digits. Checked on 2026-12-26 against the 1,160 sites of the
/// environment agency's industrial list, which gives both: two sites of 1,160 differ, both with a wrong code.
/// </summary>
public static class PostalCounties
{
    private static readonly Dictionary<string, string> Names = new(StringComparer.Ordinal)
    {
        ["01"] = "București",
        ["02"] = "București",
        ["03"] = "București",
        ["04"] = "București",
        ["05"] = "București",
        ["06"] = "București",
        ["07"] = "Ilfov",
        ["08"] = "Giurgiu",
        ["10"] = "Prahova",
        ["11"] = "Argeș",
        ["12"] = "Buzău",
        ["13"] = "Dâmbovița",
        ["14"] = "Teleorman",
        ["20"] = "Dolj",
        ["21"] = "Gorj",
        ["22"] = "Mehedinți",
        ["23"] = "Olt",
        ["24"] = "Vâlcea",
        ["30"] = "Timiș",
        ["31"] = "Arad",
        ["32"] = "Caraș-Severin",
        ["33"] = "Hunedoara",
        ["40"] = "Cluj",
        ["41"] = "Bihor",
        ["42"] = "Bistrița-Năsăud",
        ["43"] = "Maramureș",
        ["44"] = "Satu Mare",
        ["45"] = "Sălaj",
        ["50"] = "Brașov",
        ["51"] = "Alba",
        ["52"] = "Covasna",
        ["53"] = "Harghita",
        ["54"] = "Mureș",
        ["55"] = "Sibiu",
        ["60"] = "Bacău",
        ["61"] = "Neamț",
        ["62"] = "Vrancea",
        ["70"] = "Iași",
        ["71"] = "Botoșani",
        ["72"] = "Suceava",
        ["73"] = "Vaslui",
        ["80"] = "Galați",
        ["81"] = "Brăila",
        ["82"] = "Tulcea",
        ["90"] = "Constanța",
        ["91"] = "Călărași",
        ["92"] = "Ialomița",
    };

    /// <summary>The county's name; null for a code that is not six digits (a leading zero lost by a spreadsheet is put back) or starts no county's.</summary>
    public static string? Of(string postalCode)
    {
        ArgumentNullException.ThrowIfNull(postalCode);
        var code = postalCode.Trim().PadLeft(6, '0');
        return code.Length == 6 && code.All(char.IsAsciiDigit) ? Names.GetValueOrDefault(code[..2]) : null;
    }
}
