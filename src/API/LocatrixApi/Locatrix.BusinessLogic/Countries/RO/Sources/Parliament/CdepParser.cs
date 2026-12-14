using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using Locatrix.Domain.Representation;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;

/// <summary>An entry of the chamber's constituency menu: the site's own id (<c>cir</c>), the number shown and the name.</summary>
public sealed record CdepConstituencyLink(int Cir, int Number, string Name);

/// <summary>A deputy as a constituency page lists them (no member page read yet).</summary>
/// <param name="MemberId">The site's id of the member (<c>idm</c>); only used to read the member page once.</param>
public sealed record CdepListedMember(int MemberId, string Name, string Url, string PartyAtElection, string? PartyNow);

/// <summary>One constituency page: its number (none on the diaspora's page) and name, the legislature's years and the members listed.</summary>
public sealed record CdepConstituencyPage(int? Number, string Name, string LegislatureStart, string? LegislatureEnd, IReadOnlyList<CdepListedMember> Members);

/// <summary>
/// What a member page gives besides what the list does: the parliamentary group now and the counters, the national-minority
/// organisation (members for a minority only), the party the member was elected for and the party at the end (the page's
/// "Formaţiunea politică" history; null when it states none).
/// </summary>
public sealed record CdepMemberPage(string? Group, MemberCounters? Counters, string? Organisation = null, string? ElectionParty = null, string? LastParty = null);

/// <summary>A row of the alphabetical list: a member of the legislature and the constituency the list gives (null: none, a national-minority member), with the group shown.</summary>
public sealed record CdepAlphabeticalRow(int MemberId, string Name, string Url, string? ConstituencyName, string? Group);

/// <summary>
/// Reads the Chamber of Deputies' pages (cdep.ro, ADR-0048). Only the fields the artifact keeps are read: the page also
/// carries a birth date, office addresses, a photo and committee seats, which are never looked at.
/// </summary>
public static partial class CdepParser
{
    public const string Site = "https://www.cdep.ro";

    public static string MenuUrl(int legislature) => $"{Site}/ords/pls/parlam/structura2015.ce?idl=1&leg={legislature}";

    public static string ConstituencyUrl(int cir, int legislature) => $"{Site}/ords/pls/parlam/structura2015.ce?idl=1&cir={cir}&leg={legislature}";

    public static string MemberUrl(int memberId, int legislature) => $"{Site}/ords/pls/parlam/structura2015.mp?idm={memberId}&cam=2&leg={legislature}";

    // NonBacktracking matches in time linear in the page, so these need no match timeout: a timeout only measures wall
    // time and fires on a CPU-starved machine (parallel builds).
    [GeneratedRegex(@"structura2015\.ce\?idl=1&(?:amp;)?(?:cir=(?<cir>\d+)&(?:amp;)?leg=\d+|leg=\d+&(?:amp;)?cir=(?<cir>\d+))""[^>]*>(?:&nbsp;|\s)*(?<number>\d+)\.\s*(?<name>[^<]+?)\s*</a>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex MenuLink();

    [GeneratedRegex(@"Circumscrip\S* electoral\S*\s*(?:nr\.(\d+)\s*-\s*)?([^<]+?)\s*</h1>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Heading();

    [GeneratedRegex(@"<h3>Legislatura (\d{4})-(\d{4}|prezent)</h3>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Years();

    // The row patterns keep the default engine (NonBacktracking has no lookarounds) with a generous timeout: the timeout
    // measures wall time, and only a page far beyond cdep.ro's size should reach it on a CPU-starved machine.
    [GeneratedRegex(@"<tr[^>]*>(?<row>(?:(?!</tr>).)*?structura2015\.mp\?idm=(?<idm>\d+)&(?:amp;)?cam=2&(?:amp;)?leg=\d+.*?)(?=</tr>|<tr)", RegexOptions.CultureInvariant | RegexOptions.Singleline, 30_000)]
    private static partial Regex MemberRow();

    [GeneratedRegex(@"<a href=""(?<href>[^""]*structura2015\.mp\?idm=\d+&(?:amp;)?cam=2&(?:amp;)?leg=\d+)"">(?<name>[^<]+)</a>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex MemberLink();

    [GeneratedRegex(@"structura2015\.fp\?[^""]*"">(?<party>[^<]+)</a>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PartyLink();

    [GeneratedRegex(@"structura2015\.gp\?[^""]*"">(?<group>[^<]+)(?:<br\s*/?>)?</a>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex GroupLink();

    [GeneratedRegex(@"<h4>Activitatea parlamentar\S* \S+ cifre:?</h4>\s*<p>(?<block>.*?)</p>", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex CountersBlock();

    [GeneratedRegex(@"<h4>Grupul parlamentar:?</h4>(?<block>.*?)</div>", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex GroupBlock();

    [GeneratedRegex("<[^>]*>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Tags();

    [GeneratedRegex(@"structura2015\.de\?par=(?<par>[A-Z]+)&(?:amp;)?leg=", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex LetterLink();

    [GeneratedRegex(@"<tr[^>]*>(?<row>(?:(?!</tr>).)*?structura2015\.mp\?idm=(?<idm>\d+)&(?:amp;)?cam=2&(?:amp;)?leg=\d+.*?)</tr>", RegexOptions.CultureInvariant | RegexOptions.Singleline, 30_000)]
    private static partial Regex AlphabeticalRowPattern();

    [GeneratedRegex(@"structura2015\.ce\?cir=\d*&(?:amp;)?leg=\d+""[^>]*>\s*\d+\s*/\s*(?<name>[^<]+?)\s*</a>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex RowConstituency();

    [GeneratedRegex(@"<h4>Organiza\S* minorit\S* na\S*:</h4>(?<block>.*?)</div>", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex OrganisationBlock();

    [GeneratedRegex(@"<h4>Formaţiunea politic\S*:?</h4>(?<block>.*?)</div>", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex PartyBlock();

    [GeneratedRegex(@"<a href=""[^""]*structura2015\.fp\?[^""]*"">(?<party>[^<]+)</a>(?<after>[^<]*)", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PartyEntry();

    [GeneratedRegex(@"cuv\S*:\s*la\s+(\d+)", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Speeches();

    [GeneratedRegex(@"Propuneri legislative ini\S*:\s*(\d+)(?:\s*,\s*din care\s+(\d+)\s+promulgat)?", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Bills();

    [GeneratedRegex(@"interpel\S*:\s*(\d+)", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Questions();

    [GeneratedRegex(@"iuni:\s*(\d+)", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Motions();

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Whitespace();

    /// <summary>
    /// Whether the site answered with its firewall's captcha page ("Firewall Captcha", "Security check") instead of the
    /// page asked for. Seen on 2026-12-04 after about 400 requests at one a second. It is never solved or worked
    /// around: the page is dropped from the cache, the reader waits and tries again, and a second refusal stops the step.
    /// </summary>
    public static bool IsChallenge(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        return html.Contains("Firewall Captcha", StringComparison.OrdinalIgnoreCase)
            || (html.Contains("Captcha", StringComparison.OrdinalIgnoreCase) && html.Contains("Security check", StringComparison.OrdinalIgnoreCase));
    }

    /// <summary>The letter pages of the alphabetical list a page links (the site's own codes, "AA".."AZ"), in order.</summary>
    public static IReadOnlyList<string> Letters(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        return [.. LetterLink().Matches(html).Select(m => m.Groups["par"].Value).Distinct(StringComparer.Ordinal)];
    }

    public static string LetterUrl(string letter, int legislature) => $"{Site}/ords/pls/parlam/structura2015.de?par={letter}&leg={legislature}&cam=2&idl=1";

    /// <summary>
    /// One letter page of the alphabetical list of a legislature: every member who served, with the constituency's name
    /// ("43 / DIASPORA" gives "DIASPORA"; none for a national-minority member) and the group shown. Dates of the rows are not read.
    /// </summary>
    public static IReadOnlyList<CdepAlphabeticalRow> Alphabetical(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        var rows = new List<CdepAlphabeticalRow>();
        foreach (Match row in AlphabeticalRowPattern().Matches(html))
        {
            var text = row.Groups["row"].Value;
            var link = MemberLink().Match(text);
            if (!link.Success)
            {
                continue;
            }

            var constituency = RowConstituency().Match(text);
            var group = GroupLink().Match(text);
            rows.Add(new CdepAlphabeticalRow(
                int.Parse(row.Groups["idm"].Value, CultureInfo.InvariantCulture), Name(link.Groups["name"].Value), Site + WebUtility.HtmlDecode(link.Groups["href"].Value),
                constituency.Success ? Clean(constituency.Groups["name"].Value) : null, group.Success ? Clean(group.Groups["group"].Value) : null));
        }

        return rows;
    }

    /// <summary>The constituencies a legislature's menu lists, in the site's order (the site's ids are not the numbers).</summary>
    public static IReadOnlyList<CdepConstituencyLink> Menu(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        return [.. MenuLink().Matches(html).Select(m => new CdepConstituencyLink(
            int.Parse(m.Groups["cir"].Value, CultureInfo.InvariantCulture), int.Parse(m.Groups["number"].Value, CultureInfo.InvariantCulture), Clean(m.Groups["name"].Value)))
            .DistinctBy(l => l.Cir)];
    }

    /// <summary>
    /// A constituency page: heading, the legislature's years and the table's rows. Throws when the page has none of
    /// them, so a changed layout is a failure and never an empty constituency.
    /// </summary>
    public static CdepConstituencyPage Constituency(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        var heading = Heading().Match(html);
        var years = Years().Match(html);
        if (!heading.Success || !years.Success)
        {
            throw new InvalidDataException("A cdep.ro constituency page has no heading or no legislature years: the page layout changed.");
        }

        var members = new List<CdepListedMember>();
        foreach (Match row in MemberRow().Matches(html))
        {
            var text = row.Groups["row"].Value;
            var link = MemberLink().Match(text);
            var parties = PartyLink().Matches(text).Select(m => Clean(m.Groups["party"].Value)).ToList();
            if (!link.Success || parties.Count == 0)
            {
                throw new InvalidDataException($"A row of the cdep.ro constituency {heading.Groups[2].Value} has no member link or party: the page layout changed.");
            }

            var now = parties.Count > 1 && parties[1] != parties[0] ? parties[1] : null;
            members.Add(new CdepListedMember(
                int.Parse(row.Groups["idm"].Value, CultureInfo.InvariantCulture), Name(link.Groups["name"].Value),
                Site + WebUtility.HtmlDecode(link.Groups["href"].Value), parties[0], now));
        }

        return new CdepConstituencyPage(
            heading.Groups[1].Success ? int.Parse(heading.Groups[1].Value, CultureInfo.InvariantCulture) : null, Clean(heading.Groups[2].Value),
            years.Groups[1].Value, years.Groups[2].Value == "prezent" ? null : years.Groups[2].Value, members);
    }

    /// <summary>
    /// A member page: the last parliamentary group listed (the one now, or at the end of the mandate) and the counters of
    /// "Activitatea parlamentară în cifre" (each null when the page does not state it; the whole null when it has no such
    /// block). Nothing else of the page is read.
    /// </summary>
    public static CdepMemberPage Member(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        var group = GroupBlock().Match(html) is { Success: true } g
            ? GroupLink().Matches(g.Groups["block"].Value).Select(m => Clean(m.Groups["group"].Value)).LastOrDefault()
            : null;
        MemberCounters? counters = null;
        if (CountersBlock().Match(html) is { Success: true } block)
        {
            var text = WebUtility.HtmlDecode(Tags().Replace(block.Groups["block"].Value.Replace("<br>", "\n", StringComparison.OrdinalIgnoreCase), " "));
            var bills = Bills().Match(text);
            counters = new MemberCounters(
                Number(Speeches().Match(text), 1), Number(bills, 1), Number(bills, 2), Number(Questions().Match(text), 1), Number(Motions().Match(text), 1));
            if (counters == new MemberCounters(null, null, null, null, null))
            {
                counters = null;
            }
        }

        string? organisation = null;
        if (OrganisationBlock().Match(html) is { Success: true } o && PartyEntry().Match(o.Groups["block"].Value) is { Success: true } org)
        {
            organisation = Clean(org.Groups["party"].Value);
        }

        string? electionParty = null;
        string? lastParty = null;
        if (PartyBlock().Match(html) is { Success: true } p)
        {
            var entries = PartyEntry().Matches(p.Groups["block"].Value).Select(m => (Party: Clean(m.Groups["party"].Value), Dated: m.Groups["after"].Value.Contains("din", StringComparison.Ordinal))).ToList();
            entries = [.. entries.Where(e => !e.Party.StartsWith("Fără adez", StringComparison.Ordinal))];
            lastParty = entries.Count > 0 ? entries[^1].Party : null;
            electionParty = entries.Count > 0 && !entries[0].Dated ? entries[0].Party : null;
        }

        return new CdepMemberPage(group, counters, organisation, electionParty, lastParty);
    }

    /// <summary>Source names use cedilla letters (ş ţ); the published text uses the correct comma-below ones.</summary>
    public static string Clean(string text) =>
        WebUtility.HtmlDecode(text).Replace('Ş', 'Ș').Replace('ş', 'ș').Replace('Ţ', 'Ț').Replace('ţ', 'ț').Replace(' ', ' ').Trim();

    private static string Name(string text) => Whitespace().Replace(Clean(text), " ");

    private static int? Number(Match match, int group) =>
        match.Success && match.Groups[group].Success ? int.Parse(match.Groups[group].Value, CultureInfo.InvariantCulture) : null;
}
