using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>What a beneficiary of an MDLPA programme is: a UAT, a county council, or neither (an association, a partnership).</summary>
public enum MdlpaBeneficiaryKind
{
    Uat,
    CountyCouncil,
    Other,
}

/// <summary>
/// One objective of an allocation list (Anghel Saligny, PNDL I/II): its UAT as written, its type, the lei, the objective's
/// title as published ("" when the sheet has no title column) and the list's own id of it (Anghel Saligny's "ID"; null in
/// PNDL's lists).
/// </summary>
public sealed record MdlpaListRow(string Name, string Type, double Lei, string Title = "", string? Id = null);

/// <summary>
/// One county sheet of an allocation list: the county as the sheet names it, its objectives and the sheet's own total, and
/// the years its lei column names ("2022-2028" in "Sume alocate de la bugetul de stat 2022-2028 (lei)"), null when none.
/// </summary>
public sealed record MdlpaListSheet(string Sheet, string CountyLabel, IReadOnlyList<MdlpaListRow> Rows, double? Total, int Invalid, string? Years = null);

/// <summary>One payment of a payment list: beneficiary, county as written (or carried down), lei paid, payment date, request id.</summary>
public sealed record MdlpaPaymentRow(string Beneficiary, string CountyLabel, double Lei, DateOnly? Date, string? RequestId)
{
    /// <summary>The sum the request asked for, when the file also gives what was paid of it (<see cref="Lei"/>); else null.</summary>
    public double? Requested { get; init; }
}

/// <summary>
/// The payment rows of one sheet (a row under an explanation naming no county has an empty county), and the rows with money
/// that are not payments (subtotals, unnumbered rows).
/// </summary>
public sealed record MdlpaPaymentSheet(string Sheet, IReadOnlyList<MdlpaPaymentRow> Rows, int Unnumbered, double UnnumberedLei, int NoCounty, double NoCountyLei)
{
    /// <summary>Explanations that name no county known to the reader (their rows, with an empty county, are counted in <see cref="NoCounty"/>).</summary>
    public IReadOnlyList<string> UnknownExplanations { get; init; } = [];

    /// <summary>Requests of a sheet with a partial-payment column whose cell there holds no sum: what was paid is unknown.</summary>
    public int NoPartialSum { get; init; }

    /// <summary>The lei those requests asked for.</summary>
    public double NoPartialSumLei { get; init; }
}

/// <summary>
/// Readers of MDLPA's programme files on data.gov.ro (wave 15, ADR-0046): the allocation lists of Anghel Saligny and PNDL
/// I/II (one sheet per county) and the payment lists of Anghel Saligny (a row per transfer request, "Anexa 4"), PNDL and
/// PNRR (a row per payment: beneficiary, sum, explanation naming the county on the first row of each county, date).
/// Columns are found by their header, since every year's files differ. Public for tests on real rows.
/// </summary>
public static partial class MdlpaFiles
{
    private static readonly string[] BeneficiaryPrefixes =
        ["CONSILIUL LOCAL AL", "CONSILIUL LOCAL", "CONS LOCAL", "PRIMARIA MUNICIPIULUI", "PRIMARIA ORASULUI", "PRIMARIA COMUNEI",
            "PRIMARIA", "MUNICIPIU", "UAT", "U A T", "CL", "C L"];

    /// <summary>Romanian month names and their abbreviations as MDLPA writes them in file names and titles.</summary>
    private static readonly (string Name, int Month)[] Months =
    [
        ("IANUARIE", 1), ("IAN", 1), ("FEBRUARIE", 2), ("FEBR", 2), ("FEB", 2), ("MARTIE", 3), ("MAR", 3), ("APRILIE", 4),
        ("APR", 4), ("MAI", 5), ("IUNIE", 6), ("IUN", 6), ("IULIE", 7), ("IUL", 7), ("AUGUST", 8), ("AUG", 8),
        ("SEPTEMBRIE", 9), ("SEPT", 9), ("SEP", 9), ("OCTOMBRIE", 10), ("OCT", 10), ("NOIEMBRIE", 11), ("NOV", 11),
        ("DECEMBRIE", 12), ("DEC", 12),
    ];

    /// <summary>Tells a county council and an association or partnership from a UAT, by the list's type cell and the name.</summary>
    public static MdlpaBeneficiaryKind Classify(string name, string? type = null)
    {
        var t = NameNormalizer.Key(type);
        var k = NameNormalizer.Key(name);
        if (t is "ADI" or "A D I" or "PARTENERIAT" || k.StartsWith("ADI ", StringComparison.Ordinal) || k.StartsWith("A D I ", StringComparison.Ordinal)
            || k.StartsWith("PARTENERIAT", StringComparison.Ordinal) || k.Contains("ASOCIATIA", StringComparison.Ordinal) || k.Contains(" LIDER ", StringComparison.Ordinal)
            || k.Contains(" ADI ", StringComparison.Ordinal))
        {
            return MdlpaBeneficiaryKind.Other;
        }

        if (t is "JUDET" or "C J" || k == "JUDETUL" || k.StartsWith("JUDETUL ", StringComparison.Ordinal) || k.StartsWith("CJ ", StringComparison.Ordinal)
            || k.StartsWith("C J ", StringComparison.Ordinal) || k.Contains("CONSILIUL JUDETEAN", StringComparison.Ordinal))
        {
            return MdlpaBeneficiaryKind.CountyCouncil;
        }

        return MdlpaBeneficiaryKind.Uat;
    }

    /// <summary>
    /// The names to try for a beneficiary, best first: without "CL", "UAT", "Primăria", and for "CL PETREU( FOST CL ABRAMUT)"
    /// also the former name inside the brackets.
    /// </summary>
    public static IReadOnlyList<string> NameCandidates(string beneficiary)
    {
        ArgumentNullException.ThrowIfNull(beneficiary);
        var names = new List<string>();
        var open = beneficiary.IndexOf('(', StringComparison.Ordinal);
        var main = open > 0 ? beneficiary[..open] : beneficiary;
        names.Add(StripPrefix(main));
        if (open > 0)
        {
            var inner = beneficiary[(open + 1)..].TrimEnd(')', ' ');
            var key = NameNormalizer.Key(inner);
            foreach (var former in new[] { "FOSTA", "FOST", "FOSTUL" })
            {
                if (key.StartsWith(former + " ", StringComparison.Ordinal))
                {
                    key = key[(former.Length + 1)..];
                    break;
                }
            }

            names.Add(StripPrefix(key));
        }

        // The 1993 spelling reform wrote "â" for "î" inside words; the PNDL lists of 2018 still write "Tîrgu", "Sînmihaiu".
        var reformed = OldSpelling(beneficiary);
        if (!string.Equals(reformed, beneficiary, StringComparison.Ordinal))
        {
            names.AddRange(NameCandidates(reformed));
        }

        foreach (var name in names.ToList())
        {
            // "TG SECUIESC", "MUN.RM.VALCEA"; a commune named after a date that Excel turned into one ("1 Decembrie").
            var words = name.Split(' ');
            var expanded = string.Join(' ', words.Select(w => w switch { "TG" => "TARGU", "RM" => "RAMNICU", _ => w }));
            names.Add(NameNormalizer.KeyWithoutPrefix(expanded));
            if (DateOnly.TryParseExact(beneficiary.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date))
            {
                names.Add(string.Create(CultureInfo.InvariantCulture, $"{date.Day} {Months.First(m => m.Month == date.Month).Name}"));
            }
        }

        // Written without diacritics, an old "î" is a plain "I" ("CL VINATORI", "CILNIC", "RIU SADULUI"); and a modern "â"
        // where the register keeps "i" ("Bâra" for Bira). Tried last, each "I" between a consonant and a consonant or "U".
        names.AddRange(names.ToList().SelectMany(AsciiOldSpellings));
        names.Add(NameNormalizer.Key(beneficiary.Replace('â', 'i').Replace('Â', 'I')));
        return [.. names.Where(n => n.Length > 0).Distinct(StringComparer.Ordinal)];
    }

    /// <summary>"CILNIC" → "CALNIC"; "SINMIHAIU DE CIMPIE" → each choice of "I" read as "Â" (at most 5 places).</summary>
    public static IEnumerable<string> AsciiOldSpellings(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        const string vowels = "AEIOU";
        var places = Enumerable.Range(1, Math.Max(0, key.Length - 2))
            .Where(i => key[i] == 'I' && char.IsLetter(key[i - 1]) && !vowels.Contains(key[i - 1], StringComparison.Ordinal)
                && char.IsLetter(key[i + 1]) && (key[i + 1] == 'U' || !vowels.Contains(key[i + 1], StringComparison.Ordinal)))
            .Take(5)
            .ToList();
        for (var mask = 1; mask < 1 << places.Count; mask++)
        {
            var chars = key.ToCharArray();
            for (var bit = 0; bit < places.Count; bit++)
            {
                if ((mask & (1 << bit)) != 0)
                {
                    chars[places[bit]] = 'A';
                }
            }

            yield return new string(chars);
        }
    }

    /// <summary>"Tîrgu Mureş" → "Târgu Mureş": "î" inside a word (not first or last letter) as "â".</summary>
    public static string OldSpelling(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var chars = name.ToCharArray();
        for (var i = 1; i < chars.Length - 1; i++)
        {
            if (chars[i] is 'î' or 'Î' && char.IsLetter(chars[i - 1]) && char.IsLetter(chars[i + 1]))
            {
                chars[i] = chars[i] == 'î' ? 'â' : 'Â';
            }
        }

        return new string(chars);
    }

    private static string StripPrefix(string name)
    {
        var key = NameNormalizer.Key(name);
        foreach (var prefix in BeneficiaryPrefixes)
        {
            if (key.StartsWith(prefix + " ", StringComparison.Ordinal))
            {
                return key[(prefix.Length + 1)..].Trim();
            }
        }

        return key;
    }

    /// <summary>The Bucharest sector a name is ("Sector 3 București", "București Sector 1", "SECTORUL 1"), or null.</summary>
    public static int? Sector(string name)
    {
        var match = SectorRegex().Match(NameNormalizer.Key(name));
        return match.Success ? int.Parse(match.Groups["n"].Value, CultureInfo.InvariantCulture) : null;
    }

    /// <summary>
    /// The county a sheet title, a total row or an explanation names, as text for the county matcher: "JUDEȚUL ALBA" →
    /// "ALBA", "Total județ Brăila" → "BRAILA", "SECTOR 3 - BUCUREȘTI" → "BUCURESTI".
    /// </summary>
    public static string CountyLabel(string text)
    {
        var key = NameNormalizer.Key(text);
        if (key.Contains("BUCURESTI", StringComparison.Ordinal))
        {
            return "BUCURESTI";
        }

        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        while (words.Count > 0 && words[0] is "TOTAL" or "JUDETUL" or "JUDET" or "JUD")
        {
            words.RemoveAt(0);
        }

        return string.Join(' ', words);
    }

    /// <summary>
    /// The county an explanation names ("Transferuri cf. O.U.G. 28/2013 Alba", "TRANSFERURI PNRR CF. OUG 124/2021 Arges",
    /// "PNDL DOLJ(ob. Noi)"): the longest county key found as whole words, or null when it names none.
    /// </summary>
    public static string? CountyInText(string text, IEnumerable<string> countyKeys)
    {
        // "28/2013Vâlcea", "124/2021ARAD": a county name glued to the order's number.
        var key = " " + NameNormalizer.Key(DigitLetterRegex().Replace(text ?? "", " ")) + " ";
        var named = countyKeys.Where(c => key.Contains(" " + c + " ", StringComparison.Ordinal)).OrderByDescending(c => c.Length).FirstOrDefault();
        return named ?? (SectorRegex().IsMatch(key) && countyKeys.Contains("BUCURESTI") ? "BUCURESTI" : null);
    }

    /// <summary>
    /// Reads one sheet of an allocation list: the header row ("U.A.T." or "Denumirea unității administrativ-teritoriale",
    /// an optional "Tip U.A.T.", the objective's title "Denumire(a) obiectiv(ului) de investiții", Anghel Saligny's "ID" and
    /// the lei column "…aloca…", whose years are the list's), the county from the title above it or the "Total județ"
    /// row, every numbered row as an objective and the "TOTAL" row as the sheet's own total. Null when the sheet has no
    /// such header.
    /// </summary>
    public static MdlpaListSheet? ReadListSheet(string sheetName, IReadOnlyList<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var header = -1;
        int name = -1, type = -1, lei = -1, title = -1, id = -1;
        string? years = null;
        for (var r = 0; r < rows.Count && header < 0; r++)
        {
            var keys = rows[r].Select(NameNormalizer.Key).ToArray();
            var n = Array.FindIndex(keys, k => k is "U A T" or "UAT" || k.StartsWith("DENUMIREA UNITATII ADMINISTRATIV", StringComparison.Ordinal));
            var v = Array.FindIndex(keys, k => k.Contains("ALOCA", StringComparison.Ordinal));
            if (n >= 0 && v >= 0)
            {
                header = r;
                name = n;
                lei = v;
                type = Array.FindIndex(keys, k => k.StartsWith("TIP U A T", StringComparison.Ordinal) || k == "TIP UAT");
                title = Array.FindIndex(keys, k => k.StartsWith("DENUMIRE", StringComparison.Ordinal) && k.Contains("OBIECTIV", StringComparison.Ordinal));
                id = Array.FindIndex(keys, k => k is "ID" or "I D");
                var span = YearsRegex().Match(rows[r][v]);
                years = span.Success ? $"{span.Groups["from"].Value}-{span.Groups["to"].Value}" : null;
            }
        }

        if (header < 0)
        {
            return null;
        }

        var county = "";
        for (var r = 0; r < header && county.Length == 0; r++)
        {
            var first = rows[r].Select(c => c.Trim()).FirstOrDefault(c => c.Length > 0) ?? "";
            var key = NameNormalizer.Key(first);
            if (key.StartsWith("JUDET", StringComparison.Ordinal) || key.Contains("BUCURESTI", StringComparison.Ordinal))
            {
                county = CountyLabel(first);
            }
        }

        var objectives = new List<MdlpaListRow>();
        double? total = null;
        var invalid = 0;
        foreach (var cells in rows.Skip(header + 1))
        {
            string Cell(int i) => i >= 0 && i < cells.Length ? cells[i].Trim() : "";
            var lead = NameNormalizer.Key(Cell(0).Length > 0 ? Cell(0) : Cell(1));
            if (lead.StartsWith("TOTAL", StringComparison.Ordinal))
            {
                if (TryLei(Cell(lei), out var t))
                {
                    total = (total ?? 0) + t;
                }

                if (county.Length == 0)
                {
                    county = CountyLabel(Cell(0).Length > 0 ? Cell(0) : Cell(1));
                }

                continue;
            }

            if (!int.TryParse(Cell(0), NumberStyles.Integer, CultureInfo.InvariantCulture, out _) || Cell(name).Length == 0)
            {
                continue;
            }

            if (!TryLei(Cell(lei), out var amount))
            {
                invalid++;
                continue;
            }

            objectives.Add(new MdlpaListRow(Cell(name), Cell(type), amount, Cell(title), Cell(id) is { Length: > 0 } listId ? listId : null));
        }

        return new MdlpaListSheet(sheetName, county.Length > 0 ? county : CountyLabel(sheetName), objectives, total, invalid, years);
    }

    /// <summary>
    /// Reads one sheet of a payment list. Two layouts: Anghel Saligny's (columns "Județ", "UAT", "Nr. … Anexa 4 MDLPA" (the
    /// transfer request) and "Valoarea solicitată ptr decontare", the sum requested, which is the sum paid unless the sheet
    /// also has "Plăți parțiale", the part of it paid) and PNDL's and PNRR's ("Beneficiar",
    /// "Suma"/"SUMA PLĂTITĂ", "Explicaţii"/"OBIECTIV" naming the county on the first row of each county, "Data"). Only
    /// numbered rows are payments; rows with a sum but no number (subtotals such as "14 obiective PNDL I") are counted
    /// apart. Null when the sheet has neither header.
    /// </summary>
    public static MdlpaPaymentSheet? ReadPaymentSheet(string sheetName, IReadOnlyList<string[]> rows, IReadOnlyCollection<string> countyKeys)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(countyKeys);
        for (var r = 0; r < rows.Count; r++)
        {
            var keys = rows[r].Select(NameNormalizer.Key).ToArray();
            var uat = Array.IndexOf(keys, "UAT");
            var requested = Array.FindIndex(keys, k => k.Contains("SOLICITAT", StringComparison.Ordinal) && k.Contains("DECONT", StringComparison.Ordinal));
            if (uat >= 0 && requested >= 0)
            {
                var county = Array.FindIndex(keys, k => k is "JUDET" or "JUDETUL");
                var request = Array.FindIndex(keys, k => k.Contains("ANEXA 4 MDLPA", StringComparison.Ordinal));
                var partial = Array.FindIndex(keys, k => k.StartsWith("PLATI PARTIAL", StringComparison.Ordinal));
                return ReadSalignyPayments(sheetName, rows, r, county, uat, requested, request, partial);
            }

            var beneficiary = Array.IndexOf(keys, "BENEFICIAR");
            var sum = Array.FindIndex(keys, k => k.StartsWith("SUMA", StringComparison.Ordinal));
            if (beneficiary >= 0 && sum >= 0)
            {
                var explanation = Array.FindIndex(keys, k => k.StartsWith("EXPLICATI", StringComparison.Ordinal) || k == "OBIECTIV");
                var date = Array.FindIndex(keys, k => k.StartsWith("DATA", StringComparison.Ordinal));
                return ReadBeneficiaryPayments(sheetName, rows, r, beneficiary, sum, explanation, date, countyKeys);
            }
        }

        return null;
    }

    private static MdlpaPaymentSheet ReadSalignyPayments(string sheetName, IReadOnlyList<string[]> rows, int header, int county, int uat, int requested, int request, int partial)
    {
        var payments = new List<MdlpaPaymentRow>();
        int unnumbered = 0, noCounty = 0, noPartial = 0;
        double unnumberedLei = 0, noCountyLei = 0, noPartialLei = 0;
        foreach (var cells in rows.Skip(header + 1))
        {
            string Cell(int i) => i >= 0 && i < cells.Length ? cells[i].Trim() : "";
            if (!TryLei(Cell(requested), out var lei))
            {
                continue;
            }

            if (Cell(uat).Length == 0 || !int.TryParse(Cell(0), NumberStyles.Integer, CultureInfo.InvariantCulture, out _))
            {
                unnumbered++;
                unnumberedLei += lei;
                continue;
            }

            if (Cell(county).Length == 0)
            {
                noCounty++;
                noCountyLei += lei;
                continue;
            }

            // With a partial-payment column, only that part of the request was paid; an unreadable cell is no payment known.
            double? asked = null;
            if (partial >= 0)
            {
                if (!TryLei(Cell(partial), out var paid))
                {
                    noPartial++;
                    noPartialLei += lei;
                    continue;
                }

                (asked, lei) = (lei, paid);
            }

            var id = Cell(request);
            var slash = id.IndexOf('/', StringComparison.Ordinal);
            payments.Add(new MdlpaPaymentRow(Cell(uat), Cell(county), lei, null, id.Length == 0 ? null : (slash > 0 ? id[..slash] : id).Trim()) { Requested = asked });
        }

        return new MdlpaPaymentSheet(sheetName, payments, unnumbered, unnumberedLei, noCounty, noCountyLei) { NoPartialSum = noPartial, NoPartialSumLei = noPartialLei };
    }

    private static MdlpaPaymentSheet ReadBeneficiaryPayments(string sheetName, IReadOnlyList<string[]> rows, int header, int beneficiary, int sum, int explanation, int date, IReadOnlyCollection<string> countyKeys)
    {
        var payments = new List<MdlpaPaymentRow>();
        int unnumbered = 0, noCounty = 0;
        double unnumberedLei = 0, noCountyLei = 0;
        string? county = null;
        var unknown = new List<string>();
        foreach (var cells in rows.Skip(header + 1))
        {
            string Cell(int i) => i >= 0 && i < cells.Length ? cells[i].Trim() : "";
            if (Cell(explanation).Length > 0)
            {
                // A new explanation starts a new county block; one that names no county known leaves the block's rows unplaced.
                county = CountyInText(Cell(explanation), countyKeys);
                if (county is null && !unknown.Contains(Cell(explanation)))
                {
                    unknown.Add(Cell(explanation));
                }
            }

            if (!TryLei(Cell(sum), out var lei) || Cell(beneficiary).Length == 0)
            {
                continue;
            }

            if (!int.TryParse(Cell(0), NumberStyles.Integer, CultureInfo.InvariantCulture, out _))
            {
                unnumbered++;
                unnumberedLei += lei;
                continue;
            }

            if (county is null)
            {
                // Kept with an empty county: the builder places it only if one UAT in the country has the name.
                noCounty++;
                noCountyLei += lei;
            }

            payments.Add(new MdlpaPaymentRow(Cell(beneficiary), county ?? "", lei, ParseDate(Cell(date)), null));
        }

        return new MdlpaPaymentSheet(sheetName, payments, unnumbered, unnumberedLei, noCounty, noCountyLei) { UnknownExplanations = unknown };
    }

    /// <summary>A date cell: "2019-12-13" (a date cell) or "13.12.2019" (text).</summary>
    public static DateOnly? ParseDate(string text)
    {
        text = text.Trim();
        return DateOnly.TryParseExact(text, ["yyyy-MM-dd", "dd.MM.yyyy", "d.M.yyyy", "dd/MM/yyyy"], CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;
    }

    /// <summary>A sum in lei: invariant numbers as the reader writes them, or Romanian text ("1.234,56").</summary>
    public static bool TryLei(string text, out double lei)
    {
        text = text.Trim();
        if (Numbers.TryParseFinite(text, out lei))
        {
            return true;
        }

        var ro = text.Replace(".", "", StringComparison.Ordinal).Replace(',', '.');
        return Numbers.TryParseFinite(ro, out lei) && text.Contains(',', StringComparison.Ordinal);
    }

    /// <summary>
    /// The year and month a payment file is for, from its file name ("7-decembrie-2022.xlsx", "06.11.2023.xls", "25_01.xlsx",
    /// "23-decembrie.xlsx"), its package's title ("Plati PNDL decembrie 2019") and the date it was uploaded. The month comes
    /// from the file name, else the title. The year is the file name's if it is not after the upload, else the title's
    /// (MDLPA's "martie 2024" package holds files named "…martie-2025"), else the last year whose month is not after the
    /// upload. Null when no month is found.
    /// </summary>
    public static (int Year, int Month, string? Note)? FileMonth(string fileName, string packageTitle, DateOnly? uploaded)
    {
        var file = DateIn(NameNormalizer.Key(Path.GetFileNameWithoutExtension(fileName)));
        var title = DateIn(NameNormalizer.Key(packageTitle));
        var month = file.Month ?? title.Month;
        if (month is not { } m)
        {
            return null;
        }

        bool NotAfterUpload(int year) => uploaded is not { } u || year < u.Year || (year == u.Year && m <= u.Month);
        if (file.Year is { } fy && NotAfterUpload(fy))
        {
            return (fy, m, null);
        }

        string? note = file.Year is { } bad ? $"'{fileName}' names {bad}, after its upload ({uploaded:yyyy-MM-dd})" : null;
        if (title.Year is { } ty && title.Month is not null)
        {
            return (ty, m, note is null ? null : $"{note}; the package title's year {ty} is used");
        }

        if (uploaded is { } up)
        {
            var year = m <= up.Month ? up.Year : up.Year - 1;
            return (year, m, note is null ? null : $"{note}; {year} is used");
        }

        return title.Year is { } y ? (y, m, note) : null;
    }

    private static (int? Year, int? Month) DateIn(string key)
    {
        var numeric = NumericDateRegex().Match(key);
        if (numeric.Success)
        {
            var mm = int.Parse(numeric.Groups["m"].Value, CultureInfo.InvariantCulture);
            if (mm is >= 1 and <= 12)
            {
                return (numeric.Groups["y"].Success ? int.Parse(numeric.Groups["y"].Value, CultureInfo.InvariantCulture) : null, mm);
            }
        }

        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        for (var i = 0; i < words.Length; i++)
        {
            foreach (var (name, number) in Months)
            {
                if (words[i] == name)
                {
                    int? year = i + 1 < words.Length && words[i + 1].Length == 4 && int.TryParse(words[i + 1], NumberStyles.Integer, CultureInfo.InvariantCulture, out var y) && y is > 2000 and < 2100 ? y : null;
                    return (year, number);
                }
            }
        }

        return (null, null);
    }

    [GeneratedRegex(@"(?<=\d)(?=\p{L})", RegexOptions.CultureInvariant)]
    private static partial Regex DigitLetterRegex();

    [GeneratedRegex(@"(?:^|\s)SECTOR(?:UL)?\s+(?<n>[1-6])(?:\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex SectorRegex();

    [GeneratedRegex(@"^(?:\D*\s)?(?<d>\d{1,2})\s(?<m>\d{1,2})(?:\s(?<y>20\d\d))?(?:\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex NumericDateRegex();

    [GeneratedRegex(@"(?<from>(?:19|20)\d\d)\s*[-–]\s*(?<to>(?:19|20)\d\d)", RegexOptions.CultureInvariant)]
    private static partial Regex YearsRegex();
}
