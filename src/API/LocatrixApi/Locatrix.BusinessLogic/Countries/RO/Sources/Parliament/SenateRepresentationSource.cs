using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Representation;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Parliament;

/// <summary>
/// The Romanian Senate (ADR-0048; older legislatures wave 17 S): every legislature from <see cref="FirstLegislature"/> that
/// senat.ro's <c>FisaSenatori.aspx</c> offers, each read session by session. The page opens on the sitting legislature's
/// current session; an older legislature is selected with an ASP.NET form post of the page's view state (the post-back
/// only refreshes the sessions), then each of its sessions is listed with a second post (<see cref="SenateParser"/>). Every
/// page is cached in the raw store (<see cref="IRawStore.PostFormAsync"/>); one request a second. A senator is every
/// member the site lists in any session of the legislature (a member who left keeps the place, as for the deputies),
/// in the constituency of the last session they are listed in. The site gives no party at election: the party is the one
/// it lists for the member's last session (the party now, or at the end of the mandate), the election's party stays empty.
/// </summary>
public sealed class SenateRepresentationSource(TimeSpan? pause = null) : IRepresentationSource
{
    /// <summary>The oldest legislature read (by its election year), as for the deputies.</summary>
    public const int FirstLegislature = 2008;

    /// <summary>One request a second to senat.ro (only requests that reached the site wait).</summary>
    private readonly TimeSpan _pause = pause ?? TimeSpan.FromSeconds(1);

    private static readonly StringComparer RomanianNames = StringComparer.Create(CultureInfo.GetCultureInfo("ro-RO"), ignoreCase: true);

    public string CountryCode => "RO";

    public string SourceId => SourceRegistry.SenatSenators.Id;

    public async Task<IReadOnlyList<Legislature>> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var listFile = await raw.GetAsync(SourceId, SenateParser.ListUrl, ct);
        await PaceAsync(listFile, ct);
        var list = new Page(Text(listFile), listFile);
        var sitting = SenateParser.Selected(list.Html, SenateParser.LegislatureField)
            ?? throw new InvalidDataException("The senat.ro page has no legislature list: the page layout changed.");
        var offered = SenateParser.Options(list.Html, SenateParser.LegislatureField)
            .Where(o => int.TryParse(o.StartYear, NumberStyles.None, CultureInfo.InvariantCulture, out var year) && year >= FirstLegislature)
            .OrderByDescending(o => o.StartYear, StringComparer.Ordinal)
            .ToList();
        if (offered.Count == 0 || sitting.StartYear is null)
        {
            throw new InvalidDataException("The senat.ro legislature list has no legislature from " + FirstLegislature + ": the page layout changed.");
        }

        var result = new List<Legislature>();
        foreach (var legislature in offered)
        {
            var isSitting = legislature.Value == sitting.Value;
            // The sitting legislature's sessions are on the page; another's come with the post-back that selects it.
            var form = isSitting ? list : await PostAsync(raw, list, SenateParser.LegislatureField,
                new Dictionary<string, string> { [SenateParser.LegislatureField] = legislature.Value },
                html => SenateParser.Selected(html, SenateParser.LegislatureField)?.Value == legislature.Value,
                $"legislature {legislature.Text}", ct);
            var sessions = SenateParser.Options(form.Html, SenateParser.SessionField);
            if (sessions.Count == 0 || sessions.Any(s => s.SessionNumber is null))
            {
                throw new InvalidDataException($"The senat.ro sessions of legislature {legislature.Text} cannot be read: the page layout changed.");
            }

            var listed = new List<(int Session, IReadOnlyList<SenateCard> Cards)>();
            foreach (var session in sessions.OrderBy(s => s.SessionNumber))
            {
                var page = isSitting && session.Value == SenateParser.Selected(list.Html, SenateParser.SessionField)?.Value
                    ? list
                    : await PostAsync(raw, form, SenateParser.SearchButton,
                        new Dictionary<string, string> { [SenateParser.LegislatureField] = legislature.Value, [SenateParser.SessionField] = session.Value },
                        html => SenateParser.Selected(html, SenateParser.LegislatureField)?.Value == legislature.Value &&
                                SenateParser.Selected(html, SenateParser.SessionField)?.Value == session.Value,
                        $"legislature {legislature.Text}, session {session.Text}", ct);
                listed.Add((session.SessionNumber!.Value, SenateParser.Senators(page.Html)));
            }

            result.Add(Build(geography, legislature, isSitting, listed, issues));
        }

        return result;
    }

    /// <summary>
    /// One legislature from its sessions' lists: every member listed in any session, with the constituency, the group and
    /// the party of the last session they are listed in. A member listed under two parties in that session keeps the one
    /// their earlier sessions do not show (the one joined); when that does not settle it, both are kept and it is reported.
    /// </summary>
    public static Legislature Build(GeographyReference geography, SenateOption legislature, bool sitting, IReadOnlyList<(int Session, IReadOnlyList<SenateCard> Cards)> listed, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(legislature);
        ArgumentNullException.ThrowIfNull(listed);
        ArgumentNullException.ThrowIfNull(issues);
        var id = legislature.StartYear ?? throw new InvalidDataException($"'{legislature.Text}' is not a legislature's years.");
        var ordered = listed.OrderBy(l => l.Session).ToList();
        var members = new List<(SenateCard Card, string? PartyNow)>();
        foreach (var history in ordered.SelectMany(l => l.Cards.Select(c => (l.Session, Card: c))).GroupBy(x => x.Card.Id, StringComparer.Ordinal))
        {
            var lastSession = history.Max(h => h.Session);
            var last = history.First(h => h.Session == lastSession).Card;
            var earlier = history.Where(h => h.Session < lastSession).SelectMany(h => h.Card.Parties).ToHashSet(StringComparer.Ordinal);
            var joined = last.Parties.Where(p => !earlier.Contains(p)).ToList();
            var party = last.Parties.Count <= 1 ? last.Party : joined.Count == 1 ? joined[0] : string.Join(" / ", last.Parties);
            if (last.Parties.Count > 1 && joined.Count != 1)
            {
                issues.Info("representation.two_parties", $"Senate {id}: {last.Name} is listed under {last.Parties.Count} parties in their last session; all are shown.", $"senate/{id}/{last.Id}");
            }

            if (history.Select(h => h.Card.ConstituencyNumber).Distinct().Count() > 1)
            {
                issues.Info("representation.constituency_changed", $"Senate {id}: {last.Name} is listed in more than one constituency; the last session's ({last.ConstituencyName}) is kept.", $"senate/{id}/{last.Id}");
            }

            members.Add((last, party));
        }

        var constituencies = new List<Constituency>();
        foreach (var group in members.GroupBy(m => m.Card.ConstituencyNumber).OrderBy(g => g.Key))
        {
            var name = group.First().Card.ConstituencyName;
            var match = geography.Matcher.MatchName(Domain.Geography.GeoLevels.Nuts3, name);
            if (match.Entity is null)
            {
                if (group.Key == 43)
                {
                    issues.Info("representation.no_place", $"Senate constituency '{name}' ({id}) is no place of the geography; its senators are listed without one.", $"senate/{id}/{name}");
                }
                else
                {
                    issues.Warning(IssueCodes.GeoUnmatched, $"Senate constituency '{name}' ({id}) matches no county; its senators are listed without a place.", $"senate/{id}/{name}");
                }
            }

            constituencies.Add(new Constituency(group.Key, name, match.Entity?.Id, [.. group
                .Select(m => new RepresentationMember(m.Card.Name, "", m.PartyNow, m.Card.Group, SenateParser.MemberUrl(m.Card.Id), null))
                .OrderBy(m => m.Name, RomanianNames)]));
        }

        issues.Info("representation.legislature",
            $"Senate {legislature.Text}: {members.Count} senators listed over {ordered.Count} sessions ({ordered[0].Cards.Count} in the first, {ordered[^1].Cards.Count} in the last), " +
            $"{constituencies.Count} constituencies; the site states no total and no party at election (the party is the member's last session's).", "senate/" + id);
        return new Legislature(id, "senate", id, sitting ? null : legislature.EndYear, constituencies);
    }

    /// <summary>
    /// Posts the page's form for a post-back of <paramref name="target"/> and checks the answer is the list with the asked
    /// selection. An answer that is not is dropped from the cache with the page whose view state was posted, so the next
    /// build starts from a fresh page; so is that page when the site refuses its view state (HTTP 500).
    /// </summary>
    private async Task<Page> PostAsync(IRawStore raw, Page from, string target, Dictionary<string, string> values, Func<string, bool> answered, string what, CancellationToken ct)
    {
        RawFile file;
        try
        {
            file = await raw.PostFormAsync(SourceId, SenateParser.ListUrl, SenateParser.PostBack(from.Html, target, values), ct);
        }
        catch (SourceUnavailableException ex) when (from.File.FromCache)
        {
            Forget(from.File);
            throw new InvalidDataException($"senat.ro refused the cached page's view state for {what} (HTTP {ex.StatusCode}); the page is dropped from the cache: run the step again.", ex);
        }

        await PaceAsync(file, ct);
        var html = Text(file);
        if (!answered(html))
        {
            Forget(file);
            Forget(from.File);
            throw new InvalidDataException($"senat.ro did not answer with the list of {what}; the answer and the page posted are dropped from the cache: run the step again.");
        }

        return new Page(html, file);
    }

    private async Task PaceAsync(RawFile file, CancellationToken ct)
    {
        if (!file.FromCache && _pause > TimeSpan.Zero)
        {
            await Task.Delay(_pause, ct);
        }
    }

    private static string Text(RawFile file) => Encoding.UTF8.GetString(file.ReadAllBytes());

    /// <summary>Drops a cached answer (the store's file and its metadata) so no later build reads it.</summary>
    private static void Forget(RawFile file)
    {
        File.Delete(file.Path);
        File.Delete(Path.ChangeExtension(file.Path, ".json"));
    }

    private sealed record Page(string Html, RawFile File);
}
