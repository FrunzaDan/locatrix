using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Representation;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;

/// <summary>The deputies of one country as its chamber publishes them: what <see cref="RepresentationStep"/> publishes.</summary>
public interface IRepresentationSource
{
    string CountryCode { get; }

    /// <summary>The source registry id of the site read (its attribution and licence go into the file's credits).</summary>
    string SourceId { get; }

    /// <summary>Reads the legislatures, newest first. Throws when a constituency list cannot be read; a member page that cannot is reported.</summary>
    Task<IReadOnlyList<Legislature>> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct);
}

/// <summary>
/// The Romanian Chamber of Deputies (ADR-0048): per legislature the menu of constituencies, each constituency's page and,
/// for the two latest legislatures, each member's page (group and counters). One request a second, cached in the raw
/// store; a generic user agent (<c>DataAccess</c>). A constituency is matched to a county by its name, never by the
/// number order (the site's ids and numbers differ: Ilfov is number 25 and <c>cir=42</c>).
/// </summary>
public sealed class CdepRepresentationSource(TimeSpan? pause = null, TimeSpan? backoff = null) : IRepresentationSource
{
    /// <summary>Legislatures read, newest first (the election year, as the site's <c>leg</c>).</summary>
    public static readonly IReadOnlyList<int> Legislatures = [2024, 2020, 2016, 2012, 2008];

    /// <summary>The first legislature whose member pages are read for the group and the counters (the older ones are lists only).</summary>
    public const int MemberPagesFrom = 2020;

    /// <summary>
    /// Seconds between two requests that reached the site. The brief says one a second; the site's firewall asked for a
    /// captcha after about 400 requests at that pace (2026-12-04), so the reader goes at one every two seconds.
    /// </summary>
    private readonly TimeSpan _pause = pause ?? TimeSpan.FromSeconds(2);

    /// <summary>How long to wait after the firewall's captcha page before asking again, up to <see cref="Attempts"/> times.</summary>
    private readonly TimeSpan _backoff = backoff ?? TimeSpan.FromMinutes(3);

    private const int Attempts = 3;

    public string CountryCode => "RO";

    public string SourceId => SourceRegistry.CdepDeputies.Id;

    public async Task<IReadOnlyList<Legislature>> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var result = new List<Legislature>();
        foreach (var leg in Legislatures)
        {
            var menuHtml = await GetAsync(raw, CdepParser.MenuUrl(leg), issues, ct);
            var menu = CdepParser.Menu(menuHtml);
            if (menu.Count == 0)
            {
                throw new InvalidDataException($"The cdep.ro menu of legislature {leg} lists no constituency: the page layout changed.");
            }

            var constituencies = new List<(int Number, string Name, string? Place, List<RepresentationMember> Members)>();
            var known = new HashSet<int>();
            string? start = null;
            string? end = null;
            var memberPages = new Dictionary<int, CdepMemberPage?>();
            foreach (var link in menu)
            {
                var page = CdepParser.Constituency(await GetAsync(raw, CdepParser.ConstituencyUrl(link.Cir, leg), issues, ct));
                start ??= page.LegislatureStart;
                end ??= page.LegislatureEnd;
                if (page.Number is { } number && number != link.Number)
                {
                    issues.Warning("representation.number_mismatch",
                        $"The cdep.ro menu of {leg} numbers '{link.Name}' {link.Number}, its page {number}; the menu's number is kept.", $"{leg}/{link.Name}");
                }

                var place = Place(geography, link.Name, leg, issues);
                var members = new List<RepresentationMember>();
                foreach (var listed in page.Members)
                {
                    known.Add(listed.MemberId);
                    CdepMemberPage? member = null;
                    if (leg >= MemberPagesFrom && !memberPages.TryGetValue(listed.MemberId, out member))
                    {
                        try
                        {
                            member = CdepParser.Member(await GetAsync(raw, CdepParser.MemberUrl(listed.MemberId, leg), issues, ct));
                        }
                        catch (Exception ex) when (ex is HttpRequestException or SourceUnavailableException)
                        {
                            issues.Warning(IssueCodes.SourceHttpError,
                                $"The cdep.ro page of {listed.Name} ({leg}) could not be read ({ex.Message}); the member is listed without a group and counters.", $"{leg}/{page.Name}");
                        }

                        memberPages[listed.MemberId] = member;
                    }

                    if (leg >= MemberPagesFrom && member is { Counters: null })
                    {
                        issues.Info("representation.no_counters", $"The cdep.ro page of {listed.Name} ({leg}) states no counters.", $"{leg}/{page.Name}");
                    }

                    members.Add(new RepresentationMember(listed.Name, listed.PartyAtElection, listed.PartyNow, member?.Group, listed.Url, member?.Counters));
                }

                constituencies.Add((link.Number, link.Name, place, members));
            }

            await AddListedOnlyAsync(raw, leg, menuHtml, constituencies, known, memberPages, issues, ct);

            var built = constituencies.Select(c => new Constituency(c.Number, c.Name, c.Place, c.Members)).ToList();
            issues.Info("representation.legislature",
                $"Legislature {leg}: {built.Count} constituencies ({built.Count(c => c.PlaceId is not null)} placed in a county), {built.Sum(c => c.Members.Count)} deputies listed.", leg.ToString(System.Globalization.CultureInfo.InvariantCulture));
            result.Add(new Legislature(leg.ToString(System.Globalization.CultureInfo.InvariantCulture), "deputies", start!, end, built));
        }

        return result;
    }

    /// <summary>
    /// The alphabetical list of a legislature names every member who served. A constituency page lists only the members
    /// it shows (about 280 of 330 in 2016: the substitutes and the members who left are missing), so the members the list
    /// has and the pages do not are added to their constituency, and the national-minority members (the list gives them
    /// no constituency) form a constituency of their own, <see cref="MinoritiesName"/>, without a place. A member's own
    /// page gives the party elected for and the organisation of a minority.
    /// </summary>
    private async Task AddListedOnlyAsync(
        IRawStore raw, int leg, string menuHtml, List<(int Number, string Name, string? Place, List<RepresentationMember> Members)> constituencies,
        HashSet<int> known, Dictionary<int, CdepMemberPage?> memberPages, IssueLog issues, CancellationToken ct)
    {
        var legKey = leg.ToString(System.Globalization.CultureInfo.InvariantCulture);
        var minorities = new List<RepresentationMember>();
        var added = 0;
        foreach (var letter in CdepParser.Letters(menuHtml))
        {
            foreach (var row in CdepParser.Alphabetical(await GetAsync(raw, CdepParser.LetterUrl(letter, leg), issues, ct)))
            {
                if (!known.Add(row.MemberId))
                {
                    continue;
                }

                List<RepresentationMember>? target = null;
                if (row.ConstituencyName is null)
                {
                    target = minorities;
                }
                else
                {
                    var key = NameNormalizer.Key(row.ConstituencyName);
                    foreach (var c in constituencies.Where(c => NameNormalizer.Key(c.Name) == key))
                    {
                        target = c.Members;
                    }

                    if (target is null)
                    {
                        issues.Warning(IssueCodes.GeoUnmatched,
                            $"{row.Name} ({leg}) is listed in '{row.ConstituencyName}', a constituency the menu does not have; left out.", $"{legKey}/{row.ConstituencyName}");
                        continue;
                    }
                }

                CdepMemberPage? member = null;
                try
                {
                    if (!memberPages.TryGetValue(row.MemberId, out member))
                    {
                        member = CdepParser.Member(await GetAsync(raw, CdepParser.MemberUrl(row.MemberId, leg), issues, ct));
                        memberPages[row.MemberId] = member;
                    }
                }
                catch (Exception ex) when (ex is HttpRequestException or SourceUnavailableException)
                {
                    issues.Warning(IssueCodes.SourceHttpError,
                        $"The cdep.ro page of {row.Name} ({leg}) could not be read ({ex.Message}); the member is listed without a party, group and counters.", legKey);
                }

                var atElection = (row.ConstituencyName is null ? member?.Organisation : null) ?? member?.ElectionParty ?? "";
                var now = row.ConstituencyName is null || member?.LastParty is null || member.LastParty == atElection ? null : member.LastParty;
                var fromPage = leg >= MemberPagesFrom;
                target.Add(new RepresentationMember(row.Name, atElection, now, fromPage ? member?.Group : null, row.Url, fromPage ? member?.Counters : null));
                added++;
            }
        }

        if (minorities.Count > 0)
        {
            constituencies.Add((0, MinoritiesName, null, minorities));
        }

        issues.Info("representation.listed_only",
            $"Legislature {leg}: the alphabetical list has {added} members the constituency pages do not show ({minorities.Count} national-minority members, {added - minorities.Count} substitutes or members who left), added.", legKey);
    }

    /// <summary>What the national-minority members' constituency is called: they are elected nationally, and the site's lists and pages give them none ("la nivel național", the group "Minorități").</summary>
    public const string MinoritiesName = "Minorități naționale";

    /// <summary>The county of a constituency by its name; null (reported) when it names none: the diaspora is expected, anything else a warning.</summary>
    private static string? Place(GeographyReference geography, string name, int leg, IssueLog issues)
    {
        var match = geography.Matcher.MatchName(Domain.Geography.GeoLevels.Nuts3, name);
        if (match.Entity is not null)
        {
            return match.Entity.Id;
        }

        if (NameNormalizer.Key(name) == "DIASPORA")
        {
            issues.Info("representation.no_place", $"Constituency '{name}' ({leg}) is no place of the geography; its deputies are listed without one.", $"{leg}/{name}");
        }
        else
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"Constituency '{name}' ({leg}) matches no county; its deputies are listed without a place.", $"{leg}/{name}");
        }

        return null;
    }

    private async Task<string> GetAsync(IRawStore raw, string url, IssueLog issues, CancellationToken ct)
    {
        for (var attempt = 1; attempt <= Attempts; attempt++)
        {
            var file = await raw.GetAsync(SourceId, url, ct);
            if (!file.FromCache && _pause > TimeSpan.Zero)
            {
                await Task.Delay(_pause, ct);
            }

            var text = Encoding.UTF8.GetString(file.ReadAllBytes());
            if (!CdepParser.IsChallenge(text))
            {
                return text;
            }

            // Not the page: drop it from the cache (the store's file and its metadata) so no later build reads it.
            File.Delete(file.Path);
            File.Delete(Path.ChangeExtension(file.Path, ".json"));
            issues.Warning("representation.challenge",
                $"cdep.ro answered with its firewall's captcha page for {url} (attempt {attempt} of {Attempts}); not solved, not cached.");
            if (attempt < Attempts)
            {
                await Task.Delay(_backoff, ct);
            }
        }

        throw new InvalidDataException($"cdep.ro keeps answering with its firewall's captcha page (last for {url}); stopped. The pages read so far stay in the cache: run the step again later.");
    }
}
