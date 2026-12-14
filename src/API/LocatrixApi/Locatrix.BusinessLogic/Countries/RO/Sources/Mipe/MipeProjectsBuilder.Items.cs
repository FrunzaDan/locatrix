using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;

/// <summary>
/// The records behind the project counts (ADR-0083): one per project placed on a UAT, named by its title, with its
/// programme, status, EU funds and dates, and its SMIS code. Never the beneficiary's name (owner, 2026-12-11): a company's
/// project (the list's beneficiary type: private, SME, "BP", an enterprise) has no title, since such titles name the firm
/// more often than not; any other title that names a beneficiary or partner (other than the UAT the project is placed on,
/// which the page shows anyway) or holds a company or sole-trader form (SRL, SC X, SA, PFA, I.I.) is left out too.
/// </summary>
public sealed partial class MipeProjectsBuilder
{
    /// <summary>Legal-form words, as name keys: a title holding one names a company or a sole trader.</summary>
    private static readonly string[] LegalForms =
    [
        "SRL", "S R L", "PFA", "P F A", "I I", "I F", "S A", "S C", "SNC", "INTREPRINDERE INDIVIDUALA", "INTREPRINDEREA INDIVIDUALA",
        "INTREPRINDERE FAMILIALA", "INTREPRINDEREA FAMILIALA", "PERSOANA FIZICA",
    ];

    /// <summary>Words that are part of how a list writes a beneficiary, not of its name.</summary>
    private static readonly HashSet<string> NotName = new(StringComparer.Ordinal)
    {
        "SC", "SRL", "SA", "PFA", "II", "IF", "SNC", "D", "CUI", "CIF", "L", "LIDER", "PARTENER", "PARTENERI", "PARTENERIATUL", "DINTRE", "P", "N", "A",
    };

    /// <summary>The words a UAT beneficiary is written with before its name ("Municipiul Sebeș", "UAT Comuna Sadu").</summary>
    private static readonly string[] PublicPrefixes =
    [
        "UNITATEA ADMINISTRATIV TERITORIALA", "U A T", "UAT", "PRIMARIA", "CONSILIUL LOCAL", "MUNICIPIULUI", "ORASULUI", "COMUNEI", "MUNICIPIUL",
        "ORASUL", "COMUNA", "MUN", "OR", "COM",
    ];

    [GeneratedRegex(@"\s(?:și|şi|si|SI|ȘI|ŞI|Si|Și|Şi)\s", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex AndRegex();

    /// <summary>In a name key: "SC" before a word of two or more letters (not "sc. A", a block's staircase), or "SRL" glued to a name ("MIXTSRL").</summary>
    [GeneratedRegex(@"(?:^| )(?:SC [A-Z0-9]{2,}|[A-Z0-9]+SRL)(?: |$)", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex CompanyKeyRegex();

    /// <summary>"SA" or "S.A." written in capitals as a word of the title (case-sensitive: "sa", "să" are words of the language).</summary>
    // The default engine (NonBacktracking has no lookarounds) without a match timeout: a timeout measures wall time and
    // fires on a CPU-starved machine; this pattern has no nested quantifiers, so matching stays linear in the text.
    [GeneratedRegex(@"(?<![\p{L}\p{N}])S\.?A\.?(?![\p{L}\p{N}])", RegexOptions.CultureInvariant)]
    private static partial Regex JointStockRegex();

    /// <summary>
    /// True when a list's beneficiary type is a company or a person in business: "BP", "IMM", "SRL", "privat",
    /// "microîntreprindere", "întreprindere mică/mijlocie/mare", "persoană fizică"; a non-profit ("organism neguvernamental
    /// nonprofit (persoană juridică de drept privat …)"), a public body or an empty cell is not. Public for tests.
    /// </summary>
    public static bool IsCompany(string beneficiaryType)
    {
        var key = NameNormalizer.Key(beneficiaryType);
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (key.Contains("NEGUVERNAMENTAL", StringComparison.Ordinal) || key.Contains("NONPROFIT", StringComparison.Ordinal))
        {
            return false;
        }

        return words.Any(w => w is "BP" or "IMM" or "SRL" or "SA" or "PFA" or "PRIVAT" or "PRIVATA" || w.EndsWith("INTREPRINDERE", StringComparison.Ordinal))
            || key.Contains("PERSOANA FIZICA", StringComparison.Ordinal);
    }

    /// <summary>A date cell as the workbook reader writes it (invariant culture: month first, with a time).</summary>
    [GeneratedRegex(@"^(?<m>\d{2})/(?<d>\d{2})/(?<y>\d{4}) \d{2}:\d{2}:\d{2}$", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex InvariantDate();

    /// <summary>A date written as text, the Romanian way: day first ("01.08.2017", "30/06/2019").</summary>
    [GeneratedRegex(@"^(?<d>\d{1,2})[./](?<m>\d{1,2})[./](?<y>\d{4})$", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex DayFirstDate();

    /// <summary>
    /// The title to show, or null when it names a beneficiary or partner of <paramref name="beneficiaries"/> (other than
    /// <paramref name="placeName"/>, the UAT the project is placed on) or holds a company or sole-trader form. Public for tests.
    /// </summary>
    public static string? ShownTitle(string title, string beneficiaries, string? placeName)
    {
        ArgumentNullException.ThrowIfNull(title);
        ArgumentNullException.ThrowIfNull(beneficiaries);
        var key = " " + NameNormalizer.Key(title) + " ";
        if (key.Trim().Length == 0 || LegalForms.Any(f => key.Contains(" " + f + " ", StringComparison.Ordinal)) || CompanyKeyRegex().IsMatch(key.Trim()))
        {
            return null;
        }

        // "SA" in capitals ends a company's name: at the end, before punctuation or before a word in lower case ("Carpati SA
        // prin …"); before a word in capitals it is "să" written without diacritics ("VREAU SA INVAT").
        foreach (Match m in JointStockRegex().Matches(title))
        {
            var after = title[(m.Index + m.Length)..].TrimStart();
            if (after.Length == 0 || !char.IsLetterOrDigit(after[0]) || char.IsLower(after[0]))
            {
                return null;
            }
        }

        var place = placeName is null ? "" : NameNormalizer.KeyWithoutPrefix(placeName);
        // Each beneficiary and partner apart: lists separate them with ";", ",", "/" or "Parteneriatul dintre X și Y".
        foreach (var part in AndRegex().Split(beneficiaries).SelectMany(p => p.Split([';', ',', '/', ':', '\n', '(', ')'], StringSplitOptions.RemoveEmptyEntries)))
        {
            var words = NameNormalizer.Key(part).Split(' ', StringSplitOptions.RemoveEmptyEntries)
                .Where(w => !NotName.Contains(w) && !w.All(char.IsAsciiDigit));
            var name = string.Join(' ', words);
            var bare = PublicPrefixes.Aggregate(name, (n, p) => n.StartsWith(p + " ", StringComparison.Ordinal) ? n[(p.Length + 1)..] : n);
            if (name.Length < 4 || bare == place)
            {
                continue;
            }

            if (key.Contains(" " + name + " ", StringComparison.Ordinal) || (bare.Length >= 4 && bare != name && key.Contains(" " + bare + " ", StringComparison.Ordinal)))
            {
                return null;
            }
        }

        return title.Trim();
    }

    /// <summary>
    /// A list's date as ISO 8601: "08/04/2017 00:00:00" read from a date cell (month first), "01.08.2017" or "30/06/2019"
    /// written as text (day first); any other text as written.
    /// </summary>
    public static string DateText(string text)
    {
        var value = (text ?? "").Trim();
        var match = InvariantDate().Match(value);
        if (!match.Success)
        {
            match = DayFirstDate().Match(value);
        }

        if (!match.Success)
        {
            return value;
        }

        var (y, m, d) = (int.Parse(match.Groups["y"].Value, CultureInfo.InvariantCulture), int.Parse(match.Groups["m"].Value, CultureInfo.InvariantCulture), int.Parse(match.Groups["d"].Value, CultureInfo.InvariantCulture));
        return m is >= 1 and <= 12 && d >= 1 && d <= DateTime.DaysInMonth(y, m) ? new DateOnly(y, m, d).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : value;
    }

    /// <summary>One placed project's record: title (unless it names a beneficiary), programme, status, EU funds, dates, SMIS code. Public for tests.</summary>
    public static CountedItem Item(string programme, ProjectRow row, GeoEntity uat)
    {
        ArgumentNullException.ThrowIfNull(row);
        ArgumentNullException.ThrowIfNull(uat);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            [ItemFields.Programme] = programme,
            [ItemFields.AmountLei] = Math.Round(row.EuFunds, 2).ToString("0.##", CultureInfo.InvariantCulture),
        };
        if (row.Status.Trim() is { Length: > 0 } status)
        {
            fields[ItemFields.Status] = status;
        }

        var (start, end) = (DateText(row.Start), DateText(row.End));
        if (start.Length > 0 || end.Length > 0)
        {
            fields[ItemFields.Period] = $"{start} – {end}".Trim(' ', '–');
        }

        return new CountedItem(IsCompany(row.BeneficiaryType) ? null : ShownTitle(row.Title, row.Beneficiary, uat.Name), fields, Ref: row.Smis);
    }
}
