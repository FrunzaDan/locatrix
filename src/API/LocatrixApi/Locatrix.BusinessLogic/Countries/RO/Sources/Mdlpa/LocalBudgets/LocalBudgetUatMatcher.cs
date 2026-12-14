using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>Matches a budget row's UAT name to today's geography: by code, by name, by a cited rename, then loosely.</summary>
public static partial class LocalBudgetUatMatcher
{
    /// The UAT of a row: by its SIRUTA code (a UAT or, for Bucharest's sectors, a locality of one) within the sheet's
    /// county; otherwise by name within the county (<see cref="UatNameMatcher.Match"/>), then by a cited rename
    /// (<see cref="LocalBudgetRenames"/>), then by a listed misspelling (<see cref="LocalBudgetSpellings"/>), then by a
    /// unique loose match (<see cref="LooseMatch"/>). A row that matches no
    /// UAT of today (one that no longer exists, or a name that changed with no cited act) is reported with its revenue.
    /// </summary>
    public static GeoEntity? Row(GeographyReference geography, GeoEntity county, LocalBudgetRow row, List<string> namesDiffer, List<string> loose, IssueLog issues, string where, BudgetLayout layout)
    {
        var name = LocalBudgetBuilder.CleanName(row.Name);
        if (row.Siruta.Length > 0)
        {
            if (geography.MunicipalityOf(row.Siruta) is { } byCode && byCode.ParentId == county.Id)
            {
                var byName = geography.Matcher.MatchName(GeoLevels.Lau, name, county.Id);
                if (byName.Entity is { } other && other.Id != byCode.Id)
                {
                    // Codes shifted by a row (Ilfov 2012) or copied from another row (Covasna 2009–2012): the name, which
                    // names one UAT of the county exactly, is used.
                    issues.Warning(IssueCodes.GeoAmbiguous,
                        $"{where}, row {row.Line}: SIRUTA {row.Siruta} is {byCode.Name} but the name '{row.Name}' is {other.Name}; the name is used.", county.Id);
                    return other;
                }
                else if (byName.Entity is null && (byCode.Codes.Code(RomanianCodes.Siruta) == row.Siruta.Trim() || !NameNormalizer.Key(row.Name).StartsWith("SECTOR", StringComparison.Ordinal)))
                {
                    namesDiffer.Add($"'{row.Name.Trim()}' = {byCode.Name} ({row.Siruta})");
                }

                return byCode;
            }

            issues.Info(IssueCodes.GeoFuzzyMatch,
                $"{where}, row {row.Line}: SIRUTA code '{row.Siruta}' ('{row.Name}') is not a UAT or locality of {county.Name} in SIRUTA; matching by name.", county.Id);
        }

        var scratch = new IssueLog();
        var match = UatNameMatcher.Match(geography, county, name, scratch);
        foreach (var info in scratch.Issues.Where(i => i.Severity == IssueSeverity.Info))
        {
            issues.Info(info.Code, $"{where}: {info.Message}", info.Context);
        }

        if (match.Entity is null && match.Kind != MatchKind.Ambiguous && LocalBudgetRenames.Find(geography, county, name) is { } renamed)
        {
            issues.Info("geo.renamed",
                $"{where}, row {row.Line}: '{row.Name.Trim()}' is {renamed.Uat.Id} ({renamed.Uat.Name}), renamed by {renamed.Rename.Act}{(renamed.Rename.Remark is null ? "" : $"; {renamed.Rename.Remark}")} ({renamed.Rename.Url}).",
                county.Id);
            return renamed.Uat;
        }

        if (match.Entity is null && match.Kind != MatchKind.Ambiguous && LocalBudgetSpellings.Find(geography, county, name) is { } spelt)
        {
            issues.Info("geo.spelling",
                $"{where}, row {row.Line}: '{row.Name.Trim()}' is {spelt.Uat.Id} ({spelt.Uat.Name}): {spelt.Spelling.Reason}.",
                county.Id);
            return spelt.Uat;
        }

        if (match.Entity is null && match.Kind != MatchKind.Ambiguous && LooseMatch(geography, county, name) is { } similar)
        {
            loose.Add($"'{row.Name.Trim()}' = {similar.Name} ({similar.Id})");
            return similar;
        }

        if (match.Entity is null)
        {
            var revenue = layout.IndexOf(LocalBudgetLayouts.Revenue.Id);
            issues.Warning(match.Kind == MatchKind.Ambiguous ? IssueCodes.GeoAmbiguous : IssueCodes.GeoUnmatched,
                $"{where}, row {row.Line}: '{row.Name.Trim()}' (section {row.Section}, revenue {LocalBudgetSource.Format(row.Values[revenue])} lei) matches {(match.Kind == MatchKind.Ambiguous ? "more than one" : "no")} UAT of today's {county.Name}; it is left out of the UAT values and stays in the county and national totals.",
                county.Id);
        }

        return match.Entity;
    }

    /// <summary>
    /// The one UAT of the county an older spelling or abbreviation can only mean, or null: the spelling before the 1993
    /// rule that writes "â" for "î" inside words ("BIRSA" = Bârsa, "SINTANA" = Sântana), and names whose words are each the
    /// start of the other's words ("OC. MURES" = Ocna Mureș, "GALDA" = Galda de Jos, "PIANU DE SUS" = Pianu), "ie" after a
    /// vowel for today's "e", and the abbreviations "TG", "RM", "VF", "DR TR". A name that
    /// fits more than one UAT matches none. Every such match is reported.
    /// </summary>
    public static GeoEntity? LooseMatch(GeographyReference geography, GeoEntity county, string name)
    {
        var expanded = Expand(NameNormalizer.KeyWithoutPrefix(name));
        var variants = Spellings(expanded).Concat(Spellings(VowelIe().Replace(expanded, "E"))).Distinct(StringComparer.Ordinal).ToList();
        var uats = geography.AtLevel(GeoLevels.Lau).Where(e => e.ParentId == county.Id).ToList();
        var exact = uats.Where(u => variants.Contains(NameNormalizer.KeyWithoutPrefix(u.Name))).ToList();
        if (exact.Count == 1)
        {
            return exact[0];
        }

        var prefix = uats.Where(u => variants.Any(v => WordsAlign(v, NameNormalizer.KeyWithoutPrefix(u.Name)))).ToList();
        return exact.Count == 0 && prefix.Count == 1 ? prefix[0] : null;
    }

    /// <summary>The usual abbreviations written out: "TG" Târgu, "RM" Râmnicu, "DR TR" Drobeta-Turnu, "VF" Vârfu.</summary>
    private static string Expand(string key)
    {
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        if (words.Count > 2 && words[0] == "DR" && words[1] == "TR")
        {
            words.RemoveAt(1);
            words[0] = "DROBETA TURNU";
        }

        return string.Join(' ', words.Select(w => w switch
        {
            "TG" => "TARGU",
            "RM" => "RAMNICU",
            "VF" => "VARFU",
            _ => w,
        }));
    }

    /// <summary>"ie" after a vowel, written "e" today: "BUZOIESTI" = Buzoești, "MALDAIENI" = Măldăeni.</summary>
    [GeneratedRegex("(?<=[AEIOU])IE")]
    private static partial Regex VowelIe();

    /// <summary>The name with every "I" inside a word read as "I" or "A" (old "î" for today's "â").</summary>
    private static IEnumerable<string> Spellings(string key)
    {
        var inner = Enumerable.Range(1, Math.Max(0, key.Length - 2)).Where(i => key[i] == 'I' && key[i - 1] != ' ' && key[i + 1] != ' ').Take(6).ToList();
        for (var mask = 0; mask < 1 << inner.Count; mask++)
        {
            var chars = key.ToCharArray();
            for (var b = 0; b < inner.Count; b++)
            {
                if ((mask & (1 << b)) != 0)
                {
                    chars[inner[b]] = 'A';
                }
            }

            yield return new string(chars);
        }
    }

    /// <summary>
    /// "OC MURES" and "OCNA MURES", "IRATOS" and "IRATOSU", "GALDA" and "GALDA DE JOS": word by word the same, or one with a
    /// Romanian article ending the other lacks (-u, -l, -ul, -a, -lui, -ului, plural -i), or a first word abbreviated to at most three
    /// letters in a name of several words, or a later word of the row's name cut short ("TOPOLOVATU M" = Topolovățu Mare,
    /// "CEHU S" = Cehu Silvaniei); one name may add "de jos" / "de sus".
    /// </summary>
    private static bool WordsAlign(string a, string b)
    {
        var x = a.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var y = b.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var common = Math.Min(x.Length, y.Length);
        if (common == 0 || x.Skip(common).Concat(y.Skip(common)).Any(w => w is not ("DE" or "JOS" or "SUS")))
        {
            return false;
        }

        return Enumerable.Range(0, common).All(i => TokenFits(x[i], y[i], i == 0 && Math.Max(x.Length, y.Length) > 1 && common > 1)
            || (i > 0 && y[i].StartsWith(x[i], StringComparison.Ordinal)));
    }

    private static bool TokenFits(string a, string b, bool mayAbbreviate)
    {
        if (a == b)
        {
            return true;
        }

        var (shorter, longer) = a.Length <= b.Length ? (a, b) : (b, a);
        if (!longer.StartsWith(shorter, StringComparison.Ordinal))
        {
            return false;
        }

        return longer[shorter.Length..] is "U" or "L" or "UL" or "A" or "LUI" or "ULUI" or "I" || (mayAbbreviate && shorter.Length <= 3);
    }
}
