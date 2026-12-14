namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>INS's correspondence read as sets: every CAEN Rev.2 class, and per CAEN Rev.3 class its CAEN Rev.2 classes.</summary>
public sealed record CaenCorrespondence(IReadOnlySet<string> Rev2Classes, IReadOnlyDictionary<string, IReadOnlySet<string>> Rev3ToRev2);

/// <summary>
/// CAEN Rev.2 sections for statements whose codes mix CAEN Rev.2 and Rev.3 (MF's 2025 statements: CAEN Rev.3, which is
/// NACE Rev.2.1 one to one, is in force from 1 January 2025 by INS Order 377/2024, and filers wrote either revision).
/// A four-digit code alone does not say its revision, so a code is read both ways: as a CAEN Rev.2 class (its section,
/// <see cref="CaenSections"/>) and as a CAEN Rev.3 class (the sections of the CAEN Rev.2 classes INS's correspondence
/// table gives for it, <see cref="CaenRev3Table"/>). The code has a section only when every reading that exists names
/// the same one; a code whose readings name two or more sections is ambiguous and a code in neither revision (or a Rev.3
/// class INS gives no Rev.2 class) has none. Nothing is spread: those filers count in no section, reported per code.
/// </summary>
/// <remarks>
/// Source <c>ins-caen</c>, licence: INS's conditions for re-use (https://insse.ro/cms/en/content/re-use-ess-statistics,
/// read 2026-12-14): "the Source of information has to be very precise quoted, with reference to the title of the survey
/// and to the year of the datasets" and "any distorsion from the original meaning of data is not allowed"; reuse for
/// commercial and non-commercial purposes under Law 109/2007 (now Law 179/2022), as for the other INS sources.
/// </remarks>
public static class CaenRev3
{
    /// <summary>The first year whose statements may carry CAEN Rev.3 codes.</summary>
    public const int FirstMixedYear = 2025;

    /// <summary>INS's page for CAEN, which links the table.</summary>
    public const string PageUrl = "https://insse.ro/cms/ro/caen";

    /// <summary>The correspondence table read (INS, September 2026 edition).</summary>
    public const string TableUrl = "https://insse.ro/cms/files/CAEN/Tabel-Corespondenta-CAEN-Rev.2-CAEN-Rev.3_septembrie-2026.xlsx";

    /// <summary>SHA-256 of the file at <see cref="TableUrl"/> when it was read.</summary>
    public const string TableSha256 = "19a1f2e67e9314efa72f14a8f65af9f45c74d39dcd49661556a76ee219c4b68e";

    private static readonly Lazy<CaenCorrespondence> Table = new(() => Parse(CaenRev3Table.Pairs));

    /// <summary>The correspondence of <see cref="CaenRev3Table"/>.</summary>
    public static CaenCorrespondence Correspondence => Table.Value;

    /// <summary>
    /// Reads <c>rev2:rev3</c> pairs separated by white space; <c>-</c> for no Rev.2 class, a trailing <c>*</c> (INS's
    /// intermediation classes) is dropped. Throws on anything that is not a four-digit class.
    /// </summary>
    public static CaenCorrespondence Parse(string pairs)
    {
        ArgumentNullException.ThrowIfNull(pairs);
        var rev2 = new HashSet<string>(StringComparer.Ordinal);
        var rev3 = new Dictionary<string, HashSet<string>>(StringComparer.Ordinal);
        foreach (var token in pairs.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
        {
            var parts = token.Split(':');
            if (parts.Length != 2)
            {
                throw new FormatException($"CAEN correspondence: '{token}' is not a rev2:rev3 pair.");
            }

            var from = parts[0];
            var to = Class(parts[1].TrimEnd('*'), token);
            if (!rev3.TryGetValue(to, out var classes))
            {
                rev3[to] = classes = new HashSet<string>(StringComparer.Ordinal);
            }

            if (from != "-")
            {
                rev2.Add(Class(from, token));
                classes.Add(from);
            }
        }

        return new CaenCorrespondence(rev2, rev3.ToDictionary(p => p.Key, p => (IReadOnlySet<string>)p.Value, StringComparer.Ordinal));
    }

    /// <summary>
    /// The CAEN Rev.2 section letters a code as MF writes it ("4791", "111") can mean, in order: one letter when the
    /// code has a section, two or more when it is ambiguous, none when it is no class of either revision.
    /// </summary>
    public static string SectionsOf(string caen, CaenCorrespondence table)
    {
        ArgumentNullException.ThrowIfNull(caen);
        ArgumentNullException.ThrowIfNull(table);
        var text = caen.Trim();
        if (text.Length is 0 or > 4 || !text.All(char.IsAsciiDigit))
        {
            return "";
        }

        var code = text.PadLeft(4, '0');
        var letters = new SortedSet<char>();
        if (table.Rev2Classes.Contains(code) && CaenSections.SectionOf(code) is { } own)
        {
            letters.Add(own);
        }

        if (table.Rev3ToRev2.TryGetValue(code, out var classes))
        {
            foreach (var rev2 in classes)
            {
                if (CaenSections.SectionOf(rev2) is { } letter)
                {
                    letters.Add(letter);
                }
            }
        }

        return string.Concat(letters);
    }

    private static string Class(string code, string token) =>
        code.Length == 4 && code.All(char.IsAsciiDigit) ? code : throw new FormatException($"CAEN correspondence: '{token}' has a code that is not four digits.");
}
