using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Situr;

/// <summary>What happened to a row of a SITUR list: placed on a UAT, or why it is on no place.</summary>
public enum SiturFate
{
    Placed,

    /// <summary>The county cell is blank.</summary>
    NoCounty,

    /// <summary>The county cell names no county.</summary>
    CountyUnmatched,

    /// <summary>The locality cells are blank.</summary>
    NoLocality,

    /// <summary>The locality names more than one UAT of the county (and no other cell settles it).</summary>
    LocalityAmbiguous,

    /// <summary>The locality names no UAT or locality of the county (the county may be wrong in the source).</summary>
    LocalityUnmatched,
}

/// <summary>Where a row went: its fate, its county and UAT when found, and the match (its kind says how).</summary>
public sealed record SiturPlace(SiturFate Fate, GeoEntity? County, GeoEntity? Uat, UatMatch? Match, string Label);

/// <summary>
/// Places SITUR rows on UATs (ADR-0076): the county by name, then the locality through the shared matcher
/// (<see cref="UatNameMatcher.Resolve"/>, ADR-0046) with SIRUTA's localities, trying the list's candidate names in order
/// (the UAT part of "Com. Albac, Sat Albac" first, then the village). Never guesses another county.
/// </summary>
public static partial class SiturPlacer
{
    /// <summary>The county a SITUR county cell names ("ALBA", "MUNICIPIUL BUCUREŞTI", "CARAŞ-SEVERIN"), or null.</summary>
    public static GeoEntity? MatchCounty(GeographyReference geography, string text)
    {
        ArgumentNullException.ThrowIfNull(geography);
        if (NameNormalizer.Key(text).Length == 0)
        {
            return null;
        }

        var match = geography.Matcher.MatchName(GeoLevels.Nuts3, text);
        if (match.Entity is null)
        {
            match = geography.Matcher.MatchName(GeoLevels.Nuts3, NameNormalizer.KeyWithoutPrefix(text));
        }

        return match.Entity;
    }

    /// <summary>
    /// Places one row: <paramref name="county"/> must name a county; the first of <paramref name="candidates"/> that the
    /// shared matcher resolves to a UAT of that county wins. An ambiguous candidate is passed over for the next one.
    /// </summary>
    public static SiturPlace Place(GeographyReference geography, UatLocalities? localities, string county, IReadOnlyList<string> candidates)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(candidates);
        var label = candidates.FirstOrDefault(c => c.Length > 0) ?? "";
        if (NameNormalizer.Key(county).Length == 0)
        {
            return new SiturPlace(SiturFate.NoCounty, null, null, null, label);
        }

        if (MatchCounty(geography, county) is not { } countyEntity)
        {
            return new SiturPlace(SiturFate.CountyUnmatched, null, null, null, county);
        }

        var names = candidates.Where(c => NameNormalizer.Key(c).Length > 0).Distinct(StringComparer.Ordinal).ToList();
        if (names.Count == 0)
        {
            return new SiturPlace(SiturFate.NoLocality, countyEntity, null, null, "");
        }

        UatMatch? ambiguous = null;
        foreach (var name in names)
        {
            var match = UatNameMatcher.Resolve(geography, countyEntity, name, localities);
            if (match.Uat is not null)
            {
                return new SiturPlace(SiturFate.Placed, countyEntity, match.Uat, match, name);
            }

            ambiguous ??= match.Kind == UatMatchKind.Ambiguous ? match : null;
        }

        return ambiguous is not null
            ? new SiturPlace(SiturFate.LocalityAmbiguous, countyEntity, null, ambiguous, string.Join(" / ", names))
            : new SiturPlace(SiturFate.LocalityUnmatched, countyEntity, null, null, string.Join(" / ", names));
    }

    /// <summary>
    /// The names to try for a locality written as SITUR writes it: "Com. Albac, Sat Albac", "Mun. Constanţa, Loc. Mamaia",
    /// "Mun. Bucureşti, Sector 1", "Oraş Abrud" or a bare name. The UAT part first, then the whole text (a sector), then each
    /// later part without its "Sat"/"Loc." word, then <paramref name="component"/> (the "Localitate componentă" column).
    /// </summary>
    public static IReadOnlyList<string> LocalityCandidates(string locality, string? component = null)
    {
        ArgumentNullException.ThrowIfNull(locality);
        var parts = locality.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        var list = new List<string>();
        if (parts.Length > 0)
        {
            list.Add(WithoutLocalityWord(parts[0]));
        }

        if (parts.Length > 1)
        {
            list.Add(locality.Trim());
            list.AddRange(parts.Skip(1).Select(WithoutLocalityWord));
        }

        if (!string.IsNullOrWhiteSpace(component))
        {
            list.Add(WithoutLocalityWord(component.Trim()));
        }

        // "BRAN - POARTA": a name and a part of it joined by a spaced dash; each piece last, so a whole name that matches wins.
        foreach (var piece in list.ToList().SelectMany(c => SpacedDashRegex().Split(c)).Select(p => WithoutLocalityWord(p.Trim())))
        {
            list.Add(piece);
        }

        return [.. list.Where(c => c.Length > 0).Distinct(StringComparer.Ordinal)];
    }

    /// <summary>
    /// The county and the names to try in an information centre's address: "ALBA, Mun. Alba Iulia, Strada …" or
    /// "CONSTANŢA, Mun. Mangalia, Loc. Neptun, Aleea …": the first part is the county, the next the UAT, then a
    /// "Loc."/"Sat" part when there is one.
    /// </summary>
    public static (string County, IReadOnlyList<string> Candidates) CentreAddress(string address)
    {
        ArgumentNullException.ThrowIfNull(address);
        var parts = address.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0)
        {
            return ("", []);
        }

        var candidates = new List<string>();
        if (parts.Length > 1)
        {
            candidates.Add(WithoutLocalityWord(parts[1]));
        }

        if (parts.Length > 2 && LocalityWordRegex().IsMatch(parts[2]))
        {
            candidates.Add(WithoutLocalityWord(parts[2]));
        }

        return (parts[0], [.. candidates.Where(c => c.Length > 0)]);
    }

    /// <summary>
    /// The names to try for a resort as the list names it: a UAT the text names ("Zona turistică a comunei Borș",
    /// "Zona Peștera-Padina, comuna Moroeni", "Zona Băile Banffy (municipiul Toplița)") first, then the name without
    /// "Zona …" and brackets, then each part of a hyphenated name ("Neptun-Olimp", "Zona Parâng-Petroșani").
    /// </summary>
    public static IReadOnlyList<string> ResortCandidates(string name)
    {
        ArgumentNullException.ThrowIfNull(name);
        var list = new List<string>();
        foreach (Match m in NamedUatRegex().Matches(name))
        {
            list.Add(m.Groups["name"].Value.Trim());
        }

        var bare = BracketRegex().Replace(name, " ");
        bare = ZoneRegex().Replace(bare, "").Trim();
        bare = NamedUatRegex().Replace(bare, "").Trim().TrimEnd(',', '-', ' ').Trim();
        if (bare.Length > 0)
        {
            list.Add(bare);
            list.AddRange(bare.Split('-', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries));
        }

        foreach (Match m in BracketRegex().Matches(name))
        {
            list.Add(m.Groups["inner"].Value.Trim());
        }

        return [.. list.Where(c => NameNormalizer.Key(c).Length > 0).Distinct(StringComparer.Ordinal)];
    }

    private static string WithoutLocalityWord(string part) => LocalityWordRegex().Replace(part, "").Trim();

    /// <summary>"Sat ", "Loc. ", "Localitatea " before a village's or a town's locality's name.</summary>
    [GeneratedRegex(@"^\s*(sat(ul)?|loc\.?|localitatea)\s+", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex LocalityWordRegex();

    /// <summary>"a comunei X", "a orașului X", ", comuna X", "orașul X", "(municipiul X)": the UAT a resort's text names.</summary>
    [GeneratedRegex(@"(?:\ba\s+)?\b(?:comunei|ora[șşs]ului|municipiului|comuna|ora[șşs]ul|municipiul)\s+(?<name>[^,()]+)", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex NamedUatRegex();

    /// <summary>A dash with a space on both sides ("BRAN - POARTA"); a plain hyphen ("Câmpulung-Muscel") is part of a name.</summary>
    [GeneratedRegex(@"\s+[-–]\s+", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex SpacedDashRegex();

    [GeneratedRegex(@"\((?<inner>[^)]*)\)", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex BracketRegex();

    [GeneratedRegex(@"^\s*zona(\s+turistic[ăa])?(\s+de\s+agrement)?\s*", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex ZoneRegex();
}

/// <summary>
/// What happened to the rows of one SITUR list (ADR-0076: the match report is the measure of quality): rows placed per
/// match kind, rows on no place per reason and county with the most frequent texts, written to the build report.
/// </summary>
public sealed class SiturLedger(string list)
{
    private readonly Dictionary<SiturFate, int> _byFate = [];
    private readonly Dictionary<(SiturFate Fate, string County), int> _unplacedByCounty = [];
    private readonly Dictionary<(SiturFate Fate, string Text), int> _samples = [];
    private readonly Dictionary<string, int> _fuzzy = new(StringComparer.Ordinal);
    private readonly UatMatchTally _tally = new();

    public string List { get; } = list;

    public int Rows => _byFate.Values.Sum();

    public int Count(SiturFate fate) => _byFate.GetValueOrDefault(fate);

    public int Unplaced => Rows - Count(SiturFate.Placed);

    /// <summary>The rows on no place per county name ("(no county)" for a blank or unknown county), for tests and the report.</summary>
    public IReadOnlyDictionary<string, int> UnplacedByCounty =>
        _unplacedByCounty.GroupBy(p => p.Key.County, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Sum(p => p.Value), StringComparer.Ordinal);

    public void Add(SiturPlace place)
    {
        ArgumentNullException.ThrowIfNull(place);
        _byFate[place.Fate] = _byFate.GetValueOrDefault(place.Fate) + 1;
        if (place.Match is { } match)
        {
            _tally.Add(match);
        }

        if (place.Fate == SiturFate.Placed)
        {
            if (place.Match is { Kind: not (UatMatchKind.Exact or UatMatchKind.Prefix or UatMatchKind.Sector) } m)
            {
                var text = $"'{place.Label}' ({place.County!.Name}) is {m.Uat!.Id} ({m.Uat.Name}): {m.Detail}";
                _fuzzy[text] = _fuzzy.GetValueOrDefault(text) + 1;
            }

            return;
        }

        var county = place.County?.Name ?? "(no county)";
        _unplacedByCounty[(place.Fate, county)] = _unplacedByCounty.GetValueOrDefault((place.Fate, county)) + 1;
        var sample = place.Fate switch
        {
            SiturFate.NoCounty => "blank county",
            SiturFate.CountyUnmatched => $"county '{place.Label}'",
            SiturFate.NoLocality => $"{county}: blank locality",
            _ => $"{county}: '{place.Label}'",
        };
        _samples[(place.Fate, sample)] = _samples.GetValueOrDefault((place.Fate, sample)) + 1;
    }

    /// <summary>
    /// One information issue with the list's rows by fate and match kind, the non-exact matches as information, and one
    /// warning per reason rows are on no place, with the counts per county and the most frequent texts.
    /// </summary>
    public void Report(IssueLog issues, string? url)
    {
        ArgumentNullException.ThrowIfNull(issues);
        static string N(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
        issues.Info("situr.placement",
            $"SITUR {List}: {N(Rows)} rows, {N(Count(SiturFate.Placed))} placed on a UAT, {N(Unplaced)} on no place"
            + (_tally.Total > 0 ? $"; names matched as {_tally.Summary(withMoney: false)}" : "") + ".", url);
        if (_fuzzy.Count > 0)
        {
            issues.Info(IssueCodes.GeoFuzzyMatch,
                $"SITUR {List}: {N(_fuzzy.Values.Sum())} rows placed through a village, a spelling or a former name ({N(_fuzzy.Count)} texts): "
                + string.Join("; ", _fuzzy.OrderByDescending(f => f.Value).ThenBy(f => f.Key, StringComparer.Ordinal).Take(40).Select(f => $"{f.Key} x{f.Value}"))
                + (_fuzzy.Count > 40 ? "; …" : "") + ".", url);
        }

        foreach (var fate in Enum.GetValues<SiturFate>().Where(f => f != SiturFate.Placed && Count(f) > 0))
        {
            var counties = _unplacedByCounty.Where(p => p.Key.Fate == fate)
                .OrderByDescending(p => p.Value).ThenBy(p => p.Key.County, StringComparer.Ordinal)
                .Select(p => $"{p.Key.County} {N(p.Value)}");
            var samples = _samples.Where(s => s.Key.Fate == fate)
                .OrderByDescending(s => s.Value).ThenBy(s => s.Key.Text, StringComparer.Ordinal).Take(25)
                .Select(s => $"{s.Key.Text} x{s.Value}");
            issues.Warning(IssueCodes.GeoUnmatched,
                $"SITUR {List}: {N(Count(fate))} rows {Describe(fate)} are on no place and are not counted in any value (never spread). "
                + $"Per county: {string.Join(", ", counties)}. Texts: {string.Join("; ", samples)}.", url);
        }
    }

    private static string Describe(SiturFate fate) => fate switch
    {
        SiturFate.NoCounty => "with a blank county",
        SiturFate.CountyUnmatched => "whose county names no county",
        SiturFate.NoLocality => "with a blank locality",
        SiturFate.LocalityAmbiguous => "whose locality names more than one UAT of the county",
        SiturFate.LocalityUnmatched => "whose locality names no UAT or locality of the county",
        _ => fate.ToString(),
    };
}
