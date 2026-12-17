using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>A misspelt UAT name in an MDLPA programme list: the name as the list writes it, the SIRUTA code it can only mean, and why.</summary>
public sealed record MdlpaSpelling(string Written, string Siruta, string Reason);

/// <summary>
/// Misspellings in MDLPA's PNDL and PNRR payment lists that match no UAT of today and that <see cref="Geography.UatNameMatcher"/>
/// does not resolve, each mapped to the one UAT of the row's county it can only mean, checked against SIRUTA 2026
/// (finishing leftovers, 2026-12-14; the approach of <c>LocalBudgetSpellings</c>). Only a clear misspelling with one
/// possible UAT in the county is listed; a name under the wrong county's block, a short form two UATs could have, or a
/// partnership stays on no place (the module README lists them for the owner). Read by <see cref="MdlpaLedger"/> for
/// every MDLPA list, only when the name matches nothing else, only within the county of the target UAT, and every use
/// is reported (info <c>geo.spelling</c>).
/// </summary>
public static class MdlpaPaymentSpellings
{
    public static IReadOnlyList<MdlpaSpelling> All { get; } =
    [
        new("BOLDESTI SCAIENI", "131069", "a letter added; SIRUTA names the town Boldești-Scăeni (131069, Prahova)"),
        new("CIUMEGIU", "28665", "a letter lost; SIRUTA names the commune Ciumeghiu (28665, Bihor)"),
        new("MUGHEORGHENI", "83561", "the type word cut to Mu and glued to the name; SIRUTA names the municipality Gheorgheni (83561, Harghita)"),
        new("GHIORGHIENI", "83561", "letters changed; SIRUTA names the municipality Gheorgheni (83561, Harghita)"),
        new("DRCSENEI", "152797", "a vowel lost; SIRUTA names the commune Drăcșenei (152797, Teleorman)"),
        new("DRACSANEI", "152797", "a letter changed; SIRUTA names the commune Drăcșenei (152797, Teleorman)"),
        new("COGEALAG", "61372", "a letter changed; SIRUTA names the commune Cogealac (61372, Constanța)"),
        new("VORNICEI", "39836", "a letter lost; SIRUTA names the commune Vorniceni (39836, Botoșani)"),
        new("POIENILE DE SUBMUNTE", "108473", "two words joined; SIRUTA names the commune Poienile de sub Munte (108473, Maramureș)"),
        new("GEARMATA", "157246", "a letter changed; SIRUTA names the commune Giarmata (157246, Timiș)"),
        new("RASCAIETI", "179926", "a letter added; SIRUTA names the commune Răscăeți (179926, Dâmbovița)"),
        new("INBANESTI", "117550", "a letter added; SIRUTA names the commune Ibănești (117550, Mureș)"),
        new("HASMAD", "11236", "a letter changed; SIRUTA names the commune Hășmaș (11236, Arad)"),
        new("CICEU MIHAESTI", "179953", "a letter lost; SIRUTA names the commune Ciceu-Mihăiești (179953, Bistrița-Năsăud)"),
        new("CAMPU LUNG MOLDOVENESC", "146502", "the name split in two; SIRUTA names the municipality Câmpulung Moldovenesc (146502, Suceava)"),
        new("MIHAIESTI", "127536", "a letter added; SIRUTA names the commune Mihăești (127536, Olt), the only one of the county"),
        new("NMATCA", "76692", "a letter added before the name; SIRUTA names the commune Matca (76692, Galați)"),
        new("GHIDICENI", "76406", "a letter changed; SIRUTA names the commune Ghidigeni (76406, Galați)"),
        new("CAPREMI", "79497", "a letter changed; SIRUTA names the commune Căpreni (79497, Gorj)"),
        new("BATURCI", "136919", "a letter changed; SIRUTA names the commune Bătarci (136919, Satu Mare)"),
        new("VALEA LUPUI", "100353", "letters lost; SIRUTA names the commune Valea Lupului (100353, Iași)"),
        new("FDRAGANESTI", "125132", "a letter added before the name; SIRUTA names the commune Drăgănești (125132, Neamț)"),
        new("BAIA SPERI", "106684", "two letters swapped; SIRUTA names the town Baia Sprie (106684, Maramureș)"),
        new("NOGOSESTI SIRET", "98168", "a letter changed; SIRUTA names the commune Mogoșești-Siret (98168, Iași)"),
        new("SARCHIOJD", "135315", "a letter lost; SIRUTA names the commune Starchiojd (135315, Prahova)"),
        new("BEREVOIESTI", "14405", "a letter added; SIRUTA names the commune Berevoești (14405, Argeș)"),
        new("LUOSANU", "93931", "a letter changed; SIRUTA names the commune Lupșanu (93931, Călărași)"),
        new("LOPODEA NOUA", "5210", "a letter changed; SIRUTA names the commune Lopadea Nouă (5210, Alba)"),
        new("DRAGIOS VODA", "93539", "a letter added; SIRUTA names the commune Dragoș Vodă (93539, Călărași)"),
        new("HAMCERCA", "160476", "a letter lost; SIRUTA names the commune Hamcearca (160476, Tulcea)"),
        new("L SALONTA", "26975", "a stray letter before the name (the end of CL); SIRUTA names the municipality Salonta (26975, Bihor)"),
        new("MEREJU", "176944", "a letter changed; SIRUTA names the commune Nereju (176944, Vrancea)"),
        new("CIOVANI", "167268", "a letter changed; SIRUTA names the commune Ciocani (167268, Vaslui)"),
        new("23AUGUST", "60598", "the space lost; SIRUTA names the commune 23 August (60598, Constanța)"),
        new("43700", "60598", "a spreadsheet date number: day 43700 is 2019-08-23, the commune 23 August turned into a date; SIRUTA 60598, Constanța"),
        new("TURNU SEVERIN", "109773", "the name without Drobeta; SIRUTA names the municipality Drobeta-Turnu Severin (109773, Mehedinți)"),
        new("NAMALOASA", "76763", "a letter changed; SIRUTA names the commune Nămoloasa (76763, Galați)"),
    ];

    private static readonly IReadOnlyList<(string Key, MdlpaSpelling Spelling)> ByKey =
        All.Select(s => (NameNormalizer.KeyWithoutPrefix(s.Written), s)).ToList();

    /// <summary>Today's UAT a misspelt name stands for in <paramref name="county"/>, with the spelling, or null.</summary>
    /// <param name="name">A name candidate of the beneficiary (<see cref="MdlpaFiles.NameCandidates"/>).</param>
    public static (GeoEntity Uat, MdlpaSpelling Spelling)? Find(GeographyReference geography, GeoEntity county, string name)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(county);
        var key = NameNormalizer.KeyWithoutPrefix(name);
        foreach (var (written, spelling) in ByKey)
        {
            if (written == key && geography.MunicipalityOf(spelling.Siruta) is { } uat && uat.ParentId == county.Id)
            {
                return (uat, spelling);
            }
        }

        return null;
    }
}
