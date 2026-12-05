using System.Globalization;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO;

/// <summary>
/// The one place where a Romanian source's UAT name is matched to a UAT (ADR-0046): by name within its county, then
/// through <see cref="Renamed"/>. Every non-exact result is reported. Sources without SIRUTA codes (census tables, local
/// budgets, PNRR, MDLPA programmes, EU project lists, SEAP through the MF list) all go through here, so a spelling is
/// fixed once. The overload with <see cref="UatLocalities"/> (wave 15) also reads type prefixes and beneficiary forms
/// ("Comuna", "Oraș", "Municipiul", "CL", "Primăria", "UAT"), Bucharest's sectors, the old spelling with "î" for "â",
/// a/i swaps, a name with or without its article ("Sfântul"/"Sfântu"), "TG"/"RM", a name a spreadsheet turned into a
/// date ("2020-08-23" → 23 August), a former name in "(fost X)", other sources' aliases (<see cref="SourceAliases"/>),
/// and villages and other localities rolled up to their UAT through SIRUTA's parents ("Eforie Nord" → Eforie);
/// "Județul X" is never a UAT. It counts every result in a <see cref="UatMatchTally"/>.
/// </summary>
public static partial class UatNameMatcher
{
    /// <summary>
    /// Names that differ from the SIRUTA name of the same UAT (checked 2026-12-02 against SIRUTA 2026 and TEMPO's
    /// locality labels; census tables 1.03 and 7.12): county id and normalised name → UAT id and the reason, which is
    /// reported with the match.
    /// </summary>
    public static readonly IReadOnlyDictionary<(string County, string Key), (string UatId, string Reason)> Renamed =
        new Dictionary<(string, string), (string, string)>
        {
            [("RO121", "ANTREGALDE")] = ("RO_4981", "SIRUTA spells it Întregalde (4981)"),
            [("RO121", "RAMETEA")] = ("RO_6592", "SIRUTA spells it Rimetea; TEMPO labels it 6592 RAMETEA"),
            [("RO111", "ABRAMUT")] = ("RO_27169", "the commune was renamed Petreu after the census (Senate bill L684/2022); SIRUTA 27169 still holds the village Abrămuț (27178)"),
            [("RO113", "RASCA")] = ("RO_59238", "SIRUTA spells it Rișca; TEMPO labels it 59238 RASCA (table 7.12)"),
        };

    /// <summary>
    /// Names other sources write for a UAT (MDLPA's lists and AEP's results, each checked against SIRUTA 2026 on
    /// 2026-12-04), read only by the overload with <see cref="UatLocalities"/> so the four-argument
    /// <see cref="Match(GeographyReference, GeoEntity, string, IssueLog)"/> keeps its results: county id and normalised
    /// name → UAT id and the reason, reported with the match.
    /// </summary>
    public static readonly IReadOnlyDictionary<(string County, string Key), (string UatId, string Reason)> SourceAliases =
        new Dictionary<(string, string), (string, string)>
        {
            [("RO213", "ALEXANDRU IOAN CUZA")] = ("RO_95612", "SIRUTA abbreviates it Alexandru I.Cuza (95612)"),
            [("RO223", "MIHAI KOGALNICEANU")] = ("RO_62191", "SIRUTA names it Mihail Kogălniceanu (62191)"),
            [("RO226", "TAMBOIESTI")] = ("RO_178046", "SIRUTA spells it Tâmboești (178046)"),
            [("RO223", "23 AUG")] = ("RO_60598", "the month abbreviated; SIRUTA names it 23 August (60598)"),
            [("RO316", "BOLDESTI GRARDISTEA")] = ("RO_132379", "SIRUTA spells it Boldești-Gradiștea (132379)"),
            [("RO111", "CIUHOI")] = ("RO_28610", "Ciuhoi is a village of Sâniob in SIRUTA (28629 under 28610), the commune's name in AEP's results"),
            [("RO111", "LUNGASU DE JOS")] = ("RO_29902", "SIRUTA spells it Lugașu de Jos (29902)"),
            [("RO113", "UNGUARS")] = ("RO_59880", "AEP's 2012 parliament file misspells Unguraș (59880)"),
            [("RO317", "MOVRODIN")] = ("RO_153204", "SIRUTA spells it Mavrodin (153204)"),
        };

    /// <summary>The words a source puts before a UAT's name: the plain type ("Comuna X") and its kind in SIRUTA.</summary>
    private static readonly Dictionary<string, string> TypeWords = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["COMUNA"] = "comună",
        ["COMUNEI"] = "comună",
        ["COM"] = "comună",
        ["ORASUL"] = "oraș",
        ["ORAS"] = "oraș",
        ["ORASULUI"] = "oraș",
        ["MUNICIPIUL"] = "municipiu",
        ["MUNICIPIULUI"] = "municipiu",
        ["MUNICIPIU"] = "municipiu",
        ["MUN"] = "municipiu",
        ["MUNICPIUL"] = "municipiu",
    };

    /// <summary>Abbreviations of a name's first word: "TG MURES" → "TARGU MURES", "RM VALCEA" → "RAMNICU VALCEA".</summary>
    private static readonly Dictionary<string, string> Abbreviations = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["TG"] = "TARGU",
        ["RM"] = "RAMNICU",
    };

    /// <summary>Romanian month names, for a name that a spreadsheet turned into a date ("23 August" → 2020-08-23).</summary>
    private static readonly string[] Months =
    [
        "Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie", "Iulie", "August", "Septembrie", "Octombrie",
        "Noiembrie", "Decembrie",
    ];

    /// <summary>Beneficiary forms before the type or the name: the town hall, the local council, "UAT".</summary>
    private static readonly string[][] FormWords =
    [
        ["U", "A", "T"], ["UAT"], ["PRIMARIA"], ["PRIMARIEI"], ["CONSILIUL", "LOCAL"], ["CONS", "LOCAL"], ["CL"],
    ];

    private static readonly ConditionalWeakTable<GeographyReference, NameIndex> Indexes = [];

    /// <summary>
    /// Matches a UAT name to a UAT of <paramref name="county"/>: by name, then through <see cref="Renamed"/> (reported).
    /// An unmatched or ambiguous name is reported as a warning and returned without an entity.
    /// </summary>
    public static GeoMatch Match(GeographyReference geography, GeoEntity county, string label, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(county);
        ArgumentNullException.ThrowIfNull(issues);
        var match = geography.Matcher.MatchName(GeoLevels.Lau, label, county.Id);
        if (match.Entity is null
            && Renamed.TryGetValue((county.Id, NameNormalizer.KeyWithoutPrefix(label)), out var renamed)
            && geography.Matcher.ById(renamed.UatId) is { } target && target.ParentId == county.Id)
        {
            issues.Info(IssueCodes.GeoFuzzyMatch, $"'{label}' ({county.Name}) is {target.Id} ({target.Name}): {renamed.Reason}.", county.Id);
            match = new GeoMatch(MatchKind.Exact, target, label);
        }

        if (match.Entity is null)
        {
            issues.Warning(match.Kind == MatchKind.Ambiguous ? IssueCodes.GeoAmbiguous : IssueCodes.GeoUnmatched,
                $"'{label}' ({county.Name}) matches {(match.Kind == MatchKind.Ambiguous ? "more than one UAT" : "no UAT")}; its values are left out (they stay in the county total).",
                county.Id);
        }

        return match;
    }

    /// <summary>
    /// Matches a UAT name as sources write it (with or without a type, a beneficiary form, the old "î" spelling, a village's
    /// or a Bucharest sector's name) to a UAT of <paramref name="county"/>, and counts the result in
    /// <paramref name="tally"/> with <paramref name="money"/>. Renamed, spelling and village matches are reported as
    /// information, ambiguous and unmatched names as warnings (with the money, when given). Without
    /// <paramref name="localities"/> villages are not tried.
    /// </summary>
    public static UatMatch Match(
        GeographyReference geography, GeoEntity county, string label, IssueLog issues, UatLocalities? localities,
        UatMatchTally? tally = null, double? money = null)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var match = Resolve(geography, county, label, localities);
        tally?.Add(match, money);
        var lei = money is { } m ? string.Create(CultureInfo.InvariantCulture, $", {m:N0} lei") : "";
        switch (match.Kind)
        {
            case UatMatchKind.Renamed or UatMatchKind.Spelling or UatMatchKind.Village:
                issues.Info(IssueCodes.GeoFuzzyMatch,
                    $"'{label}' ({county.Name}) is {match.Uat!.Id} ({match.Uat.Name}): {match.Detail}.", county.Id);
                break;
            case UatMatchKind.Ambiguous:
                issues.Warning(IssueCodes.GeoAmbiguous, $"'{label}' ({county.Name}{lei}) matches more than one UAT ({match.Detail}); left out.", county.Id);
                break;
            case UatMatchKind.Unmatched:
                issues.Warning(IssueCodes.GeoUnmatched, $"'{label}' ({county.Name}{lei}) matches no UAT of the county; left out.", county.Id);
                break;
        }

        return match;
    }

    /// <summary>
    /// The UAT a label names, without reporting: sector → a county ("Județul X": unmatched) → exact name (type words
    /// dropped, "TG"/"RM" spelled out, a spreadsheet date read back, a bracketed former name tried last) → the cited
    /// <see cref="Renamed"/> list, <see cref="SourceAliases"/> and the country's aliases → the old "î" spelling, a letter A/I
    /// swapped or the article (unique in the county) → a village or other locality of exactly one UAT (SIRUTA's
    /// parents). Public for tests.
    /// </summary>
    public static UatMatch Resolve(GeographyReference geography, GeoEntity county, string label, UatLocalities? localities)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(county);
        ArgumentNullException.ThrowIfNull(label);
        var text = label;
        string? formerName = null;
        if (FormerNameRegex().Match(text) is { Success: true } former)
        {
            formerName = former.Groups["old"].Value.Trim();
            text = text.Remove(former.Index, former.Length);
        }

        var date = false;
        text = ExcelDateRegex().Replace(text, m =>
        {
            var month = int.Parse(m.Groups["m"].Value, CultureInfo.InvariantCulture);
            var day = int.Parse(m.Groups["d"].Value, CultureInfo.InvariantCulture);
            if (month is < 1 or > 12 || day is < 1 or > 31)
            {
                return m.Value;
            }

            date = true;
            return string.Create(CultureInfo.InvariantCulture, $"{day} {Months[month - 1]}");
        });

        var match = ResolveName(geography, county, label, text, localities);
        if (date && match.Kind is UatMatchKind.Exact or UatMatchKind.Prefix)
        {
            match = match with { Kind = UatMatchKind.Spelling, Detail = $"a spreadsheet date read back to the name ({text.Trim()})" };
        }

        if (match.Uat is null && !string.IsNullOrEmpty(formerName)
            && ResolveName(geography, county, label, formerName, localities) is { Uat: not null } old)
        {
            match = old with { Kind = UatMatchKind.Renamed, Detail = $"the former name the source gives (\"fost {formerName}\"): {old.Detail ?? old.Kind.ToString().ToLowerInvariant()}" };
        }

        return match;
    }

    private static UatMatch ResolveName(GeographyReference geography, GeoEntity county, string label, string text, UatLocalities? localities)
    {
        var index = Indexes.GetValue(geography, g => new NameIndex(g));
        var key = NameNormalizer.Key(text);
        if (SectorRegex().Match(key) is { Success: true } sector)
        {
            return ResolveSector(index, county, label, int.Parse(sector.Groups["n"].Value, CultureInfo.InvariantCulture), localities);
        }

        if (IsCountyCouncil(text))
        {
            // "Județul X" names the county (or its council), never a UAT, even when a UAT of the county has the name X.
            return new UatMatch(UatMatchKind.Unmatched, null, label, "a county, not a UAT");
        }

        var (core, type, form) = StripForms(key);
        if (core.Length == 0)
        {
            return new UatMatch(UatMatchKind.Unmatched, null, label);
        }

        var exactKind = form ? UatMatchKind.Prefix : UatMatchKind.Exact;
        var named = index.Named(county.Id, core);
        if (named.Count > 1 && type is not null)
        {
            named = [.. named.Where(u => u.Kind == type)];
        }

        if (named.Count == 1)
        {
            return new UatMatch(exactKind, named[0], label);
        }

        if (named.Count > 1)
        {
            return new UatMatch(UatMatchKind.Ambiguous, null, label, string.Join(", ", named.Select(u => u.Id)));
        }

        if ((Renamed.TryGetValue((county.Id, core), out var renamed) || SourceAliases.TryGetValue((county.Id, core), out renamed))
            && geography.Matcher.ById(renamed.UatId) is { } target && target.ParentId == county.Id)
        {
            return new UatMatch(UatMatchKind.Renamed, target, label, renamed.Reason);
        }

        var other = geography.Matcher.MatchName(GeoLevels.Lau, core, county.Id);
        if (other.Entity is not null)
        {
            return new UatMatch(other.Kind == MatchKind.Alias ? UatMatchKind.Renamed : UatMatchKind.Spelling, other.Entity, label,
                other.Kind == MatchKind.Alias ? "a known spelling of the name" : "a letter lost in the source's encoding");
        }

        foreach (var (spelling, reason) in new[]
        {
            (LooseKey(core), "the old spelling with î for â"),
            (FoldedKey(core), "the letters a and i swapped (â/î spellings)"),
            (ArticleKey(core), "the name with or without its article or final vowel (Sfântul/Sfântu, Lipov/Lipovu), a/i either way"),
        })
        {
            var loose = index.Spelled(county.Id, spelling);
            if (loose.Count == 1)
            {
                return new UatMatch(UatMatchKind.Spelling, loose[0], label, reason);
            }
        }

        if (localities is not null)
        {
            var uats = localities.UatsWithLocality(county.Id, core);
            if (uats.Count == 0)
            {
                uats = localities.UatsWithLocality(county.Id, LooseKey(core));
            }

            if (uats.Count == 1 && geography.Matcher.ById(uats[0]) is { } uat)
            {
                return new UatMatch(UatMatchKind.Village, uat, label, "a village or locality of the UAT in SIRUTA");
            }

            if (uats.Count > 1)
            {
                return new UatMatch(UatMatchKind.Ambiguous, null, label, $"a locality of {string.Join(", ", uats)}");
            }
        }

        return new UatMatch(UatMatchKind.Unmatched, null, label);
    }

    /// <summary>True for a county council as sources write it ("Județul Alba", "Consiliul Județean Alba", "CJ Alba").</summary>
    public static bool IsCountyCouncil(string label)
    {
        var key = NameNormalizer.Key(label);
        return key.StartsWith("JUDETUL ", StringComparison.Ordinal) || key.StartsWith("CONSILIUL JUDETEAN", StringComparison.Ordinal)
            || key.StartsWith("CJ ", StringComparison.Ordinal) || key.Contains("PRIN CONSILIUL JUDETEAN", StringComparison.Ordinal);
    }

    /// <summary>
    /// Drops the beneficiary forms and the type word before a name and a trailing ", județul X": "PRIMARIA COMUNEI
    /// CIUGUD" → ("CIUGUD", comună, form). Public for tests.
    /// </summary>
    public static (string Core, string? Type, bool Form) StripForms(string key)
    {
        ArgumentNullException.ThrowIfNull(key);
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        var judet = words.FindIndex(1, w => w is "JUDETUL" or "JUD" or "JUDET");
        if (judet > 0 && words.Count > 1)
        {
            words.RemoveRange(judet, words.Count - judet);
        }

        string? type = null;
        var form = false;
        var changed = true;
        while (changed && words.Count > 1)
        {
            changed = false;
            foreach (var formWords in FormWords)
            {
                if (words.Count > formWords.Length && words.Take(formWords.Length).SequenceEqual(formWords))
                {
                    words.RemoveRange(0, formWords.Length);
                    form = changed = true;
                }
            }

            if (words.Count > 1 && TypeWords.TryGetValue(words[0], out var kind))
            {
                type ??= kind;
                form |= words[0] is "COMUNEI" or "ORASULUI" or "MUNICIPIULUI";
                words.RemoveAt(0);
                changed = true;
            }

            if (form && words.Count > 1 && words[0] is "AL" or "A")
            {
                words.RemoveAt(0);
                changed = true;
            }
        }

        if (words.Count > 1 && Abbreviations.TryGetValue(words[0], out var full))
        {
            words[0] = full;
        }

        return (string.Join(' ', words), type, form);
    }

    /// <summary>The key with the old spelling's "î" in place of "â" ("CÂMPENI" → "CIMPENI"); sources without diacritics write it so.</summary>
    public static string LooseKey(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        return NameNormalizer.KeyWithoutPrefix(name.Replace('\u00e2', '\u00ee').Replace('\u00c2', '\u00ce'));
    }

    /// <summary>The key with every A and I as one letter, for â/î/a/i written either way ("BARCA" = "BÂRCA" = "BIRCA").</summary>
    public static string FoldedKey(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var key = NameNormalizer.KeyWithoutPrefix(name);
        var sb = new StringBuilder(key.Length);
        foreach (var ch in key)
        {
            sb.Append(ch is 'A' or 'I' ? '*' : ch);
        }

        return sb.ToString();
    }

    /// <summary>
    /// The folded key (<see cref="FoldedKey"/>) with each word's definite article or final vowel dropped: "-ELE" → "-E",
    /// "-UL"/"-U" and final "I"s dropped ("SFANTUL GHEORGHE" = "SFÂNTU GHEORGHE", "ROSIORII" = "ROȘIORI", "LIPOV" =
    /// "LIPOVU"). Used only when the result is unique in the county.
    /// </summary>
    public static string ArticleKey(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var words = NameNormalizer.KeyWithoutPrefix(name).Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w =>
        {
            if (w.Length <= 3)
            {
                return w;
            }

            if (w.EndsWith("ELE", StringComparison.Ordinal))
            {
                return w[..^2];
            }

            w = w.EndsWith("UL", StringComparison.Ordinal) ? w[..^2] : w.EndsWith('U') ? w[..^1] : w;
            var trimmed = w.TrimEnd('I');
            return trimmed.Length > 3 ? trimmed : w;
        });
        return FoldedKey(string.Join(' ', words));
    }

    private static UatMatch ResolveSector(NameIndex index, GeoEntity county, string label, int sector, UatLocalities? localities)
    {
        var uats = index.UatsOf(county.Id);
        if (uats.Count == 1)
        {
            return new UatMatch(UatMatchKind.Sector, uats[0], label, $"sector {sector}");
        }

        var parents = localities?.UatsWithLocalityEnding(county.Id, $"SECTORUL {sector}") ?? [];
        return parents.Count == 1 && index.ById(parents[0]) is { } uat
            ? new UatMatch(UatMatchKind.Sector, uat, label, $"sector {sector}")
            : new UatMatch(UatMatchKind.Unmatched, null, label);
    }

    [GeneratedRegex(@"(^|\s)SECTOR(UL|ULUI)?\s?(?<n>[1-6])(\s|$)", RegexOptions.CultureInvariant)]
    private static partial Regex SectorRegex();

    /// <summary>A former name the source gives in brackets: "CL Y (FOST CL X)".</summary>
    [GeneratedRegex(@"\(\s*fost(a|ul|a\s+comuna)?\s+(?<old>[^)]*)\)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex FormerNameRegex();

    /// <summary>An ISO date a spreadsheet made of a name such as "23 August" or "1 Decembrie": "2020-08-23[ 00:00:00]".</summary>
    [GeneratedRegex(@"\b\d{4}-(?<m>\d{2})-(?<d>\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?\b", RegexOptions.CultureInvariant)]
    private static partial Regex ExcelDateRegex();

    /// <summary>The UATs of a geography by county and name key, by loose and folded keys too; built once per geography.</summary>
    private sealed class NameIndex
    {
        private readonly Dictionary<(string County, string Key), List<GeoEntity>> _byName = [];
        private readonly Dictionary<(string County, string Key), List<GeoEntity>> _bySpelling = [];
        private readonly Dictionary<string, List<GeoEntity>> _byCounty = new(StringComparer.Ordinal);
        private readonly Dictionary<string, GeoEntity> _byId = new(StringComparer.Ordinal);

        public NameIndex(GeographyReference geography)
        {
            foreach (var uat in geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId is not null))
            {
                _byId[uat.Id] = uat;
                Add(_byCounty, uat.ParentId!, uat);
                var (core, _, _) = StripForms(NameNormalizer.Key(uat.Name));
                Add(_byName, (uat.ParentId!, core), uat);
                var bare = BareName(uat.Name);
                Add(_bySpelling, (uat.ParentId!, LooseKey(bare)), uat);
                if (FoldedKey(bare) != LooseKey(bare))
                {
                    Add(_bySpelling, (uat.ParentId!, FoldedKey(bare)), uat);
                }

                if (ArticleKey(bare) != FoldedKey(bare))
                {
                    Add(_bySpelling, (uat.ParentId!, ArticleKey(bare)), uat);
                }
            }
        }

        public List<GeoEntity> Named(string county, string key) => _byName.GetValueOrDefault((county, key)) ?? [];

        public List<GeoEntity> Spelled(string county, string key) =>
            (_bySpelling.GetValueOrDefault((county, key)) ?? []).Distinct().ToList();

        public List<GeoEntity> UatsOf(string county) => _byCounty.GetValueOrDefault(county) ?? [];

        public GeoEntity? ById(string id) => _byId.GetValueOrDefault(id);

        /// <summary>A SIRUTA display name without its type word, diacritics kept ("Orașul Câmpeni" → "Câmpeni").</summary>
        private static string BareName(string name)
        {
            var space = name.IndexOf(' ', StringComparison.Ordinal);
            return space > 0 && TypeWords.ContainsKey(NameNormalizer.Key(name[..space])) ? name[(space + 1)..] : name;
        }

        private static void Add<TKey>(Dictionary<TKey, List<GeoEntity>> map, TKey key, GeoEntity uat)
            where TKey : notnull
        {
            if (!map.TryGetValue(key, out var list))
            {
                map[key] = list = [];
            }

            list.Add(uat);
        }
    }
}

/// <summary>How a UAT name was matched (ADR-0046); every kind but <see cref="Exact"/> and <see cref="Prefix"/> is reported.</summary>
public enum UatMatchKind
{
    /// <summary>The name, with or without its type word ("Comuna", "Oraș", "Municipiul").</summary>
    Exact,

    /// <summary>A cited rename or a known spelling of the country's alias list.</summary>
    Renamed,

    /// <summary>The name after a beneficiary form ("Primăria", "CL", "UAT", "Consiliul Local al Comunei").</summary>
    Prefix,

    /// <summary>The old "î" spelling or a/i swapped (unique in the county), or a letter lost in the encoding.</summary>
    Spelling,

    /// <summary>A village or other locality of exactly one UAT (SIRUTA's level-3 rows and their parents).</summary>
    Village,

    /// <summary>A Bucharest sector, which is a locality of the municipality.</summary>
    Sector,

    /// <summary>More than one UAT of the county has the name; left out.</summary>
    Ambiguous,

    /// <summary>No UAT of the county has the name; left out.</summary>
    Unmatched,
}

/// <summary>A matched or unmatched UAT name: the kind, the UAT (null when left out), the label and why.</summary>
public sealed record UatMatch(UatMatchKind Kind, GeoEntity? Uat, string Label, string? Detail = null)
{
    public bool IsMatch => Uat is not null;
}

/// <summary>
/// Counts of a builder's matches by kind, with the money of each kind when given, written to the build report as one
/// summary issue (ADR-0046: a builder publishes how many rows and lei it placed).
/// </summary>
public sealed class UatMatchTally
{
    private readonly Dictionary<UatMatchKind, (int Count, double Money)> _byKind = [];

    public void Add(UatMatch match, double? money = null)
    {
        ArgumentNullException.ThrowIfNull(match);
        var (count, sum) = _byKind.GetValueOrDefault(match.Kind);
        _byKind[match.Kind] = (count + 1, sum + (money ?? 0));
    }

    public int Count(UatMatchKind kind) => _byKind.GetValueOrDefault(kind).Count;

    public double Money(UatMatchKind kind) => _byKind.GetValueOrDefault(kind).Money;

    public int Total => _byKind.Values.Sum(v => v.Count);

    /// <summary>"3,105 exact, 2 renamed, …, 3 unmatched (12,345 lei)": every kind with a count, in enum order.</summary>
    public string Summary(bool withMoney)
    {
        var parts = Enum.GetValues<UatMatchKind>().Where(k => Count(k) > 0).Select(k =>
            withMoney
                ? string.Create(CultureInfo.InvariantCulture, $"{Count(k):N0} {k.ToString().ToLowerInvariant()} ({Money(k):N0} lei)")
                : string.Create(CultureInfo.InvariantCulture, $"{Count(k):N0} {k.ToString().ToLowerInvariant()}"));
        return string.Join(", ", parts);
    }

    /// <summary>Writes the tally as one information issue <c>geo.match_tally</c>: "<paramref name="what"/>: …".</summary>
    public void Report(IssueLog issues, string what, bool withMoney, string? context = null)
    {
        ArgumentNullException.ThrowIfNull(issues);
        issues.Info("geo.match_tally", $"{what}: {Total:N0} names matched as {Summary(withMoney)}.", context);
    }
}

/// <summary>
/// SIRUTA's localities (level 3: villages, a town's or city's localities, Bucharest's sectors) by county and name key →
/// the UATs they belong to, for rolling a locality named by a source up to its UAT. Localities are never published.
/// </summary>
public sealed class UatLocalities
{
    private readonly Dictionary<(string County, string Key), List<string>> _uatIds = [];

    private UatLocalities()
    {
    }

    /// <summary>The number of localities indexed.</summary>
    public int Count { get; private set; }

    /// <summary>The index of the SIRUTA rows of <paramref name="geography"/>'s UATs (each locality's parent is its UAT).</summary>
    public static UatLocalities FromSiruta(IReadOnlyList<SirutaRecord> records, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(records);
        ArgumentNullException.ThrowIfNull(geography);
        var index = new UatLocalities();
        foreach (var r in records.Where(r => r.Level == 3))
        {
            if (geography.Matcher.ByLocalCode(r.ParentSiruta) is not { Level: GeoLevels.Lau, ParentId: { } county } uat)
            {
                continue;
            }

            index.Count++;
            index.Add(county, NameNormalizer.KeyWithoutPrefix(r.Name), uat.Id);
            index.Add(county, LooseKeyOf(r.Name), uat.Id);
        }

        return index;
    }

    /// <summary>
    /// Reads the SIRUTA file the geography was loaded from (<see cref="GeographyReference.SourceUrl"/>, from the raw cache
    /// the geography step filled) and indexes its localities, as <see cref="RomanianGeographyLoader"/> reads its UATs.
    /// </summary>
    public static async Task<UatLocalities> LoadAsync(IRawStore raw, GeographyReference geography, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(geography);
        var file = await raw.GetAsync("data-gov-ro", geography.SourceUrl, ct);
        return FromSiruta(SirutaRegister.Parse(file.ReadAllBytes()), geography);
    }

    /// <summary>The ids of the UATs of <paramref name="county"/> with a locality of that key, each once.</summary>
    public IReadOnlyList<string> UatsWithLocality(string county, string key) =>
        _uatIds.GetValueOrDefault((county, key))?.Distinct(StringComparer.Ordinal).ToList() ?? [];

    /// <summary>The ids of the UATs of <paramref name="county"/> with a locality whose key ends with <paramref name="suffix"/>.</summary>
    public IReadOnlyList<string> UatsWithLocalityEnding(string county, string suffix) =>
        _uatIds.Where(p => p.Key.County == county && p.Key.Key.EndsWith(" " + suffix, StringComparison.Ordinal))
            .SelectMany(p => p.Value).Distinct(StringComparer.Ordinal).ToList();

    private static string LooseKeyOf(string name) => UatNameMatcher.LooseKey(name);

    private void Add(string county, string key, string uatId)
    {
        if (key.Length == 0)
        {
            return;
        }

        if (!_uatIds.TryGetValue((county, key), out var list))
        {
            _uatIds[(county, key)] = list = [];
        }

        list.Add(uatId);
    }
}
