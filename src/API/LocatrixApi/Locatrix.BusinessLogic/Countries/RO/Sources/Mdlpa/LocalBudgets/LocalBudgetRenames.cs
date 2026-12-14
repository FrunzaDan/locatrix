using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>
/// A name an old budget table gives a UAT that has since been renamed by law: the name as the table writes it, today's
/// SIRUTA code of the same UAT, and the act that renamed it (number, date, Monitorul Oficial, legislatie.just.ro link).
/// </summary>
public sealed record BudgetRename(string OldName, string Siruta, string Act, string Url, string? Remark = null);

/// <summary>
/// Old UAT names in MDLPA's 1999–2013 budget tables that differ from today's SIRUTA names because the UAT was renamed,
/// each row cited to the law that renamed it (checked on legislatie.just.ro 2026-12-03). Only renames with a cited act are
/// listed: misspellings, abbreviations and short forms of today's names (e.g. "NEGRESTI" for Negrești-Oaș) are not renames
/// (a few misspellings are listed in <see cref="LocalBudgetSpellings"/>; the rest stay reported as unmatched). A row is used only when its name matches no UAT of today, and only within the county of
/// the target UAT; every use is reported (info <c>geo.renamed</c>).
/// </summary>
public static class LocalBudgetRenames
{
    private const string Law35Of1996 = "Law 35/1996 amending Law 2/1968 (Monitorul Oficial nr. 102 of 20 May 1996), art. 4 and annex 1";
    private const string Law35Url = "https://legislatie.just.ro/Public/DetaliiDocument/8157";

    public static IReadOnlyList<BudgetRename> All { get; } =
    [
        new("PESCARI", "53489", Law35Of1996 + ": commune Pescari (Caraș-Severin) renamed Coronini", Law35Url),
        new("CORONINI-PESCARI", "53489", Law35Of1996 + ": commune Pescari (Caraș-Severin) renamed Coronini", Law35Url,
            "the 2013 table names the commune by both names"),
        new("BOSIA", "96003", Law35Of1996 + ": commune Bosia (Iași) renamed Ungheni", Law35Url),
        new("IESELNITA", "112245", Law35Of1996 + ": commune Ieșelnița (Mehedinți) renamed Eșelnița", Law35Url),
        new("SILISTEA NOUA", "154282", Law35Of1996 + ": commune Siliștea Nouă (Teleorman) renamed Siliștea-Gumești", Law35Url),
        new("VITANESTI (Purani)", "153776", Law35Of1996 + ": commune Purani (Teleorman) renamed Vitănești", Law35Url,
            "the 1999 table gives the new name with the old one in brackets; Purani is a commune of its own today, so the 1999 row covers both"),
        new("UNIREA", "91731", "Law 614/2001 on renaming the commune Unirea, Hunedoara County (Monitorul Oficial nr. 716 of 9 November 2001), art. 1: renamed General Berthelot",
            "https://legislatie.just.ro/Public/DetaliiDocument/32119"),
        new("VIISOARA", "124938", "Law 544/2002 on renaming the commune Viișoara, Neamț County, to Alexandru cel Bun (Monitorul Oficial nr. 726 of 4 October 2002)",
            "https://legislatie.just.ro/Public/DetaliiDocument/38726"),
        new("HORODNIC", "149101", "Law 209/2003 founding the commune Horodnic de Sus by reorganising the commune Horodnic, Suceava County (Monitorul Oficial nr. 351 of 22 May 2003), art. 2: Horodnic renamed Horodnic de Jos",
            "https://legislatie.just.ro/Public/DetaliiDocument/43874",
            "reorganised: the village Horodnic de Sus became a commune of its own in 2003, so rows before 2003 cover both"),
        new("BASARABI", "62360", "Law 370/2007 on renaming the town Basarabi, Constanța County, to Murfatlar (Monitorul Oficial nr. 898 of 28 December 2007)",
            "https://legislatie.just.ro/Public/DetaliiDocument/88242"),
        new("BRAZII", "101243", "Law 150/2011 on renaming the commune Brazii, Ialomița County, to Rădulești (Monitorul Oficial nr. 482 of 7 July 2011)",
            "https://legislatie.just.ro/Public/DetaliiDocument/129893"),
        new("CIUHOI", "28610", "Law 214/2012 on renaming the commune Ciuhoi, Bihor County, and its seat (Monitorul Oficial nr. 777 of 19 November 2012): renamed Sâniob",
            "https://legislatie.just.ro/Public/DetaliiDocument/142897"),
    ];

    private static readonly IReadOnlyList<(string Key, BudgetRename Rename)> ByKey =
        All.Select(r => (LocalBudgetBuilder.CleanName(r.OldName), r)).ToList();

    /// <summary>
    /// Today's UAT an old name stands for in <paramref name="county"/>, with the cited rename, or null. <paramref name="name"/>
    /// is the row name as <see cref="LocalBudgetBuilder.CleanName"/> returns it.
    /// </summary>
    public static (GeoEntity Uat, BudgetRename Rename)? Find(GeographyReference geography, GeoEntity county, string name)
    {
        foreach (var (key, rename) in ByKey)
        {
            if (key == name && geography.MunicipalityOf(rename.Siruta) is { } uat && uat.ParentId == county.Id)
            {
                return (uat, rename);
            }
        }

        return null;
    }
}
