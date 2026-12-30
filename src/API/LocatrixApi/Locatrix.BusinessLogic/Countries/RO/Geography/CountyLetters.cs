namespace Locatrix.BusinessLogic.Countries.RO.Geography;

/// <summary>The one or two letters of a county, as on number plates and in the codes of some registers ("RO/GJ/006" → Gorj).</summary>
public static class CountyLetters
{
    private static readonly Dictionary<string, string> Names = new(StringComparer.Ordinal)
    {
        ["AB"] = "Alba",
        ["AR"] = "Arad",
        ["AG"] = "Argeș",
        ["BC"] = "Bacău",
        ["BH"] = "Bihor",
        ["BN"] = "Bistrița-Năsăud",
        ["BT"] = "Botoșani",
        ["BR"] = "Brăila",
        ["BV"] = "Brașov",
        ["B"] = "București",
        ["BZ"] = "Buzău",
        ["CL"] = "Călărași",
        ["CS"] = "Caraș-Severin",
        ["CJ"] = "Cluj",
        ["CT"] = "Constanța",
        ["CV"] = "Covasna",
        ["DB"] = "Dâmbovița",
        ["DJ"] = "Dolj",
        ["GL"] = "Galați",
        ["GR"] = "Giurgiu",
        ["GJ"] = "Gorj",
        ["HR"] = "Harghita",
        ["HD"] = "Hunedoara",
        ["IL"] = "Ialomița",
        ["IS"] = "Iași",
        ["IF"] = "Ilfov",
        ["MM"] = "Maramureș",
        ["MH"] = "Mehedinți",
        ["MS"] = "Mureș",
        ["NT"] = "Neamț",
        ["OT"] = "Olt",
        ["PH"] = "Prahova",
        ["SJ"] = "Sălaj",
        ["SM"] = "Satu Mare",
        ["SB"] = "Sibiu",
        ["SV"] = "Suceava",
        ["TR"] = "Teleorman",
        ["TM"] = "Timiș",
        ["TL"] = "Tulcea",
        ["VL"] = "Vâlcea",
        ["VS"] = "Vaslui",
        ["VN"] = "Vrancea",
    };

    public static int Count => Names.Count;

    public static string? NameOf(string letters) => Names.GetValueOrDefault(letters ?? "");
}
