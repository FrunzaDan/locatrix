using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace Locatrix.BusinessLogic.Representation;

/// <summary>
/// A senator as one card of the Senate's page lists them: the site's id, the official name, the constituency's number and
/// name, and the parliamentary group or the party the card shows (a card shows one of the two).
/// </summary>
public sealed record SenateCard(string Id, string Name, int ConstituencyNumber, string ConstituencyName, string? Group, string? Party);

/// <summary>
/// Reads the Senate's list of senators (senat.ro, ADR-0048): <c>FisaSenatori.aspx</c> lists every senator of the sitting
/// legislature twice, once under the parliamentary groups and once under the parties. Only the name, the constituency,
/// the group and the party are read: each card also shows a date of birth, which is never looked at.
/// </summary>
public static partial class SenateParser
{
    public const string Site = "https://www.senat.ro";

    /// <summary>The page that lists every senator of the sitting legislature (no county selected).</summary>
    public static string ListUrl => $"{Site}/FisaSenatori.aspx";

    public static string MemberUrl(string id) => $"{Site}/FisaSenator.aspx?ParlamentarID={id}";

    [GeneratedRegex(@"<div class=""new-card-without-pics"">(?<card>.*?)</div>", RegexOptions.CultureInvariant | RegexOptions.Singleline, 2000)]
    private static partial Regex Card();

    [GeneratedRegex(@"FisaSenator\.aspx\?ParlamentarID=(?<id>[0-9a-fA-F-]{36})'>(?<name>[^<]+)</a>", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex Link();

    [GeneratedRegex(@"<p>Circumscrip\S* electoral\S* nr\.(?<number>\d+)\s+(?<name>[^<]+?)\s*</p>", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex Constituency();

    [GeneratedRegex(@"<p>(?<group>Grupul parlamentar[^<]*)</p>", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex GroupLine();

    [GeneratedRegex(@"<p>Partid:\s*(?<party>[^<]+)</p>", RegexOptions.CultureInvariant, 1000)]
    private static partial Regex PartyLine();

    /// <summary>
    /// The senators of the page, one per id, with the group from the card under the groups and the party from the card
    /// under the parties. Throws when the page has no card, so a changed layout is a failure and never an empty chamber.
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
            var id = link.Groups["id"].Value.ToLowerInvariant();
            cards[id] = cards.TryGetValue(id, out var seen)
                ? seen with { Group = seen.Group ?? group, Party = seen.Party ?? party }
                : new SenateCard(id, Clean(link.Groups["name"].Value), int.Parse(constituency.Groups["number"].Value, CultureInfo.InvariantCulture), Clean(constituency.Groups["name"].Value), group, party);
        }

        return cards.Count == 0 ? throw new InvalidDataException("The senat.ro page lists no senator: the page layout changed.") : [.. cards.Values];
    }

    /// <summary>Source names use cedilla letters (ş ţ); the published text uses the correct comma-below ones, and straight quotes are kept.</summary>
    public static string Clean(string text) =>
        Regex.Replace(WebUtility.HtmlDecode(text).Replace('Ş', 'Ș').Replace('ş', 'ș').Replace('Ţ', 'Ț').Replace('ţ', 'ț').Replace(' ', ' '), @"\s+", " ", RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)).Trim();
}
