using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;

/// <summary>
/// A senator as one card of the Senate's page lists them: the site's id, the official name, the constituency's number and
/// name, the parliamentary group the card under the groups shows, and the parties the cards under the parties show (a
/// senator can be under two parties in one session: one left, one joined). No party ("" or "-") is no entry.
/// </summary>
public sealed record SenateCard(string Id, string Name, int ConstituencyNumber, string ConstituencyName, string? Group, IReadOnlyList<string> Parties)
{
    /// <summary>The first party listed, or null.</summary>
    public string? Party => Parties.Count > 0 ? Parties[0] : null;
}

/// <summary>One option of a select on the page: its value, its text and whether the page has it selected.</summary>
public sealed partial record SenateOption(string Value, string Text, bool Selected)
{
    /// <summary>A legislature's first year ("2020" of "2020-2024"), or null for another text.</summary>
    public string? StartYear => LegislatureYears().Match(Text) is { Success: true } m ? m.Groups["start"].Value : null;

    /// <summary>A legislature's last year ("2024" of "2020-2024"), or null for another text.</summary>
    public string? EndYear => LegislatureYears().Match(Text) is { Success: true } m ? m.Groups["end"].Value : null;

    /// <summary>A session's number ("100" of "100: 21/12/2020 - 31/12/2020"), or null for another text.</summary>
    public int? SessionNumber => SessionText().Match(Text) is { Success: true } m ? int.Parse(m.Groups["n"].Value, CultureInfo.InvariantCulture) : null;

    // NonBacktracking matches in time linear in the text, so these need no match timeout: a timeout only measures wall
    // time and fires on a CPU-starved machine (parallel builds).
    [GeneratedRegex(@"^(?<start>\d{4})\s*-\s*(?<end>\d{4})$", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex LegislatureYears();

    [GeneratedRegex(@"^(?<n>\d+):", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex SessionText();
}

/// <summary>
/// Reads the Senate's list of senators (senat.ro, ADR-0048): <c>FisaSenatori.aspx</c> lists the senators of a legislature's
/// session twice, once under the parliamentary groups and once under the parties; the page opens on the sitting
/// legislature's current session, and an ASP.NET form post with the page's view state selects another legislature
/// (<see cref="LegislatureField"/>, a post-back that only refreshes the sessions) and then a session
/// (<see cref="SearchButton"/>). Only the name, the constituency, the group and the party are read: each card also shows a
/// date of birth, which is never looked at.
/// </summary>
public static partial class SenateParser
{
    public const string Site = "https://www.senat.ro";

    /// <summary>The select of the legislature (its options' values are the site's ids, their texts "2020-2024").</summary>
    public const string LegislatureField = "ctl00$B_Center$ddLegislatura";

    /// <summary>The select of the session within the legislature ("100: 21/12/2020 - 31/12/2020").</summary>
    public const string SessionField = "ctl00$B_Center$ddSesiune";

    /// <summary>The "Filtrează" (filter) link button: lists the senators of the selected legislature and session.</summary>
    public const string SearchButton = "ctl00$B_Center$cmdSearch";

    /// <summary>The page that lists every senator of the sitting legislature (no county selected).</summary>
    public static string ListUrl => $"{Site}/FisaSenatori.aspx";

    public static string MemberUrl(string id) => $"{Site}/FisaSenator.aspx?ParlamentarID={id}";

    // NonBacktracking matches in time linear in the page, so these need no match timeout: a timeout only measures wall
    // time and fires on a CPU-starved machine (parallel builds).
    [GeneratedRegex(@"<div class=""new-card-without-pics"">(?<card>.*?)</div>", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex Card();

    [GeneratedRegex(@"FisaSenator\.aspx\?ParlamentarID=(?<id>[0-9a-fA-F-]{36})'>(?<name>[^<]+)</a>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Link();

    [GeneratedRegex(@"<p>Circumscrip\S* electoral\S* nr\.(?<number>\d+)\s+(?<name>[^<]+?)\s*</p>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Constituency();

    [GeneratedRegex(@"<p>(?<group>Grupul parlamentar[^<]*)</p>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex GroupLine();

    [GeneratedRegex(@"<p>Partid:(?<party>[^<]*)</p>", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex PartyLine();

    [GeneratedRegex(@"<form\b[^>]*\bid=""aspnetForm""[^>]*>(?<body>.*?)</form>", RegexOptions.CultureInvariant | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex Form();

    [GeneratedRegex(@"<input\b(?<attrs>[^>]*)>", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex Input();

    [GeneratedRegex(@"<select\b(?<attrs>[^>]*)>(?<options>.*?)</select>", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex Select();

    [GeneratedRegex(@"<textarea\b(?<attrs>[^>]*)>(?<text>.*?)</textarea>", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex TextArea();

    [GeneratedRegex(@"<option\b(?<attrs>[^>]*)>(?<text>.*?)</option>", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.Singleline | RegexOptions.NonBacktracking)]
    private static partial Regex Option();

    [GeneratedRegex(@"(?<name>[A-Za-z_:][-A-Za-z0-9_:.]*)(?:\s*=\s*(?:""(?<v>[^""]*)""|'(?<v>[^']*)'|(?<v>[^\s""'>]+)))?", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Attribute();

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex Whitespace();

    /// <summary>
    /// The senators of the page, one per id, with the group from the card under the groups and the parties from the cards
    /// under the parties, in the page's order. Throws when the page has no card, so a changed layout is a failure and
    /// never an empty chamber.
    /// </summary>
    public static IReadOnlyList<SenateCard> Senators(string html)
    {
        ArgumentNullException.ThrowIfNull(html);
        var cards = new Dictionary<string, SenateCard>(StringComparer.OrdinalIgnoreCase);
        foreach (Match match in Card().Matches(html))
        {
            var text = match.Groups["card"].Value;
            var link = Link().Match(text);
            var constituency = Constituency().Match(text);
            if (!link.Success || !constituency.Success)
            {
                throw new InvalidDataException("A senat.ro senator card has no link or constituency: the page layout changed.");
            }

            var group = GroupLine().Match(text) is { Success: true } g ? Clean(g.Groups["group"].Value) : null;
            var party = PartyLine().Match(text) is { Success: true } p ? Clean(p.Groups["party"].Value) : null;
            IReadOnlyList<string> parties = party is null or "" or "-" ? [] : [party];
            var id = link.Groups["id"].Value.ToLowerInvariant();
            cards[id] = cards.TryGetValue(id, out var seen)
                ? seen with { Group = seen.Group ?? group, Parties = [.. seen.Parties.Concat(parties).Distinct(StringComparer.Ordinal)] }
                : new SenateCard(id, Clean(link.Groups["name"].Value), int.Parse(constituency.Groups["number"].Value, CultureInfo.InvariantCulture), Clean(constituency.Groups["name"].Value), group, parties);
        }

        return cards.Count == 0 ? throw new InvalidDataException("The senat.ro page lists no senator: the page layout changed.") : [.. cards.Values];
    }

    /// <summary>The options of a select of the page's form, in the page's order (empty when the page has no such select).</summary>
    public static IReadOnlyList<SenateOption> Options(string html, string selectName)
    {
        ArgumentNullException.ThrowIfNull(html);
        foreach (Match select in Select().Matches(FormBody(html)))
        {
            if (Attributes(select.Groups["attrs"].Value).GetValueOrDefault("name") == selectName)
            {
                return OptionsOf(select.Groups["options"].Value);
            }
        }

        return [];
    }

    /// <summary>The option a select of the page has selected (the first one when none is marked, as a browser does), or null.</summary>
    public static SenateOption? Selected(string html, string selectName) => SelectedOf(Options(html, selectName));

    /// <summary>
    /// The fields a browser posts when <paramref name="eventTarget"/> raises a post-back on the page (ASP.NET's
    /// <c>__doPostBack</c>), with <paramref name="values"/> in place of the page's own: the hidden and text inputs, the
    /// checked boxes, each select's selected option (the first when none is marked). A disabled control, a select without
    /// options (the server rejects an empty value it never offered), a button and an image are not sent.
    /// </summary>
    public static IReadOnlyList<KeyValuePair<string, string>> PostBack(string html, string eventTarget, IReadOnlyDictionary<string, string> values)
    {
        ArgumentNullException.ThrowIfNull(html);
        ArgumentNullException.ThrowIfNull(values);
        var form = FormBody(html);
        if (form.Length == 0)
        {
            throw new InvalidDataException("The senat.ro page has no form: the page layout changed.");
        }

        var fields = new List<KeyValuePair<string, string>>();
        foreach (Match input in Input().Matches(form))
        {
            var attrs = Attributes(input.Groups["attrs"].Value);
            if (attrs.GetValueOrDefault("name") is not { Length: > 0 } name || attrs.ContainsKey("disabled"))
            {
                continue;
            }

            var value = attrs.GetValueOrDefault("value") ?? "";
            switch ((attrs.GetValueOrDefault("type") ?? "text").ToLowerInvariant())
            {
                case "checkbox" or "radio" when attrs.ContainsKey("checked"):
                    fields.Add(new(name, attrs.ContainsKey("value") ? value : "on"));
                    break;
                case "checkbox" or "radio" or "image" or "submit" or "button" or "reset" or "file":
                    break;
                default:
                    fields.Add(new(name, value));
                    break;
            }
        }

        foreach (Match select in Select().Matches(form))
        {
            var attrs = Attributes(select.Groups["attrs"].Value);
            if (attrs.GetValueOrDefault("name") is { Length: > 0 } name && !attrs.ContainsKey("disabled") && SelectedOf(OptionsOf(select.Groups["options"].Value)) is { } option)
            {
                fields.Add(new(name, option.Value));
            }
        }

        foreach (Match area in TextArea().Matches(form))
        {
            var attrs = Attributes(area.Groups["attrs"].Value);
            if (attrs.GetValueOrDefault("name") is { Length: > 0 } name && !attrs.ContainsKey("disabled"))
            {
                fields.Add(new(name, WebUtility.HtmlDecode(area.Groups["text"].Value)));
            }
        }

        var all = new Dictionary<string, string>(values, StringComparer.Ordinal) { ["__EVENTTARGET"] = eventTarget, ["__EVENTARGUMENT"] = "" };
        var result = fields.Where(f => !all.ContainsKey(f.Key)).ToList();
        result.InsertRange(0, all.Where(v => v.Key.StartsWith("__", StringComparison.Ordinal)).OrderBy(v => v.Key, StringComparer.Ordinal));
        result.AddRange(all.Where(v => !v.Key.StartsWith("__", StringComparison.Ordinal)).OrderBy(v => v.Key, StringComparer.Ordinal));
        return result;
    }

    /// <summary>Source names use cedilla letters (ş ţ); the published text uses the correct comma-below ones, and straight quotes are kept.</summary>
    public static string Clean(string text) =>
        Whitespace().Replace(WebUtility.HtmlDecode(text).Replace('Ş', 'Ș').Replace('ş', 'ș').Replace('Ţ', 'Ț').Replace('ţ', 'ț').Replace(' ', ' '), " ").Trim();

    private static IReadOnlyList<SenateOption> OptionsOf(string optionsHtml) =>
        [.. Option().Matches(optionsHtml).Select(o =>
        {
            var attrs = Attributes(o.Groups["attrs"].Value);
            var text = WebUtility.HtmlDecode(o.Groups["text"].Value).Trim();
            return new SenateOption(attrs.GetValueOrDefault("value") ?? text, text, attrs.ContainsKey("selected"));
        })];

    private static SenateOption? SelectedOf(IReadOnlyList<SenateOption> options) => options.FirstOrDefault(o => o.Selected) ?? (options.Count > 0 ? options[0] : null);

    private static string FormBody(string html) => Form().Match(html) is { Success: true } m ? m.Groups["body"].Value : "";

    private static Dictionary<string, string> Attributes(string attrs)
    {
        var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (Match a in Attribute().Matches(attrs))
        {
            result.TryAdd(a.Groups["name"].Value, WebUtility.HtmlDecode(a.Groups["v"].Value));
        }

        return result;
    }
}
