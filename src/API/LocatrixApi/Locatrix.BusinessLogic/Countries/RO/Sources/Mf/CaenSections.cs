namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// CAEN Rev.2 sections by division (the first two digits of a four-digit class), as the classification defines them:
/// CAEN Rev.2 is NACE Rev.2 (Regulation (EC) No 1893/2006, Annex I; in Romania INS Order 337/2007), whose 21 sections
/// A–U are ranges of divisions. MF writes a class without its leading zero ("111" = 0111). A class whose division is in
/// no section is not a CAEN Rev.2 class (reported). CAEN Rev.3 (NACE Rev.2.1, from 2025) has other sections and is not read here.
/// </summary>
public static class CaenSections
{
    /// <summary>The section letters A–U, in order.</summary>
    public static readonly IReadOnlyList<char> Letters = [.. "ABCDEFGHIJKLMNOPQRSTU"];

    /// <summary>Section letter → (first division, last division, English name as Eurostat gives it).</summary>
    public static readonly IReadOnlyDictionary<char, (int From, int To, string Name)> Ranges = new Dictionary<char, (int, int, string)>
    {
        ['A'] = (1, 3, "Agriculture, forestry and fishing"),
        ['B'] = (5, 9, "Mining and quarrying"),
        ['C'] = (10, 33, "Manufacturing"),
        ['D'] = (35, 35, "Electricity, gas, steam and air conditioning supply"),
        ['E'] = (36, 39, "Water supply; sewerage, waste management and remediation activities"),
        ['F'] = (41, 43, "Construction"),
        ['G'] = (45, 47, "Wholesale and retail trade; repair of motor vehicles and motorcycles"),
        ['H'] = (49, 53, "Transportation and storage"),
        ['I'] = (55, 56, "Accommodation and food service activities"),
        ['J'] = (58, 63, "Information and communication"),
        ['K'] = (64, 66, "Financial and insurance activities"),
        ['L'] = (68, 68, "Real estate activities"),
        ['M'] = (69, 75, "Professional, scientific and technical activities"),
        ['N'] = (77, 82, "Administrative and support service activities"),
        ['O'] = (84, 84, "Public administration and defence; compulsory social security"),
        ['P'] = (85, 85, "Education"),
        ['Q'] = (86, 88, "Human health and social work activities"),
        ['R'] = (90, 93, "Arts, entertainment and recreation"),
        ['S'] = (94, 96, "Other service activities"),
        ['T'] = (97, 98, "Activities of households as employers; undifferentiated goods- and services-producing activities of households for own use"),
        ['U'] = (99, 99, "Activities of extraterritorial organisations and bodies"),
    };

    /// <summary>The section of a class as MF writes it ("4941", "111"); null for no code, 0, or a division in no section.</summary>
    public static char? SectionOf(string caen)
    {
        ArgumentNullException.ThrowIfNull(caen);
        var text = caen.Trim();
        if (text.Length is 0 or > 4 || !text.All(char.IsAsciiDigit))
        {
            return null;
        }

        var division = int.Parse(text.PadLeft(4, '0').AsSpan(0, 2), System.Globalization.CultureInfo.InvariantCulture);
        foreach (var (letter, range) in Ranges)
        {
            if (division >= range.From && division <= range.To)
            {
                return letter;
            }
        }

        return null;
    }
}
