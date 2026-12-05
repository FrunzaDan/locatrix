using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Representation;

namespace Locatrix.BusinessLogic.Representation;

/// <summary>
/// The Romanian Senate (ADR-0048): the sitting legislature's senators per constituency from one page,
/// <c>FisaSenatori.aspx</c>, cached in the raw store. The page gives the sitting legislature only: the older ones need an
/// ASP.NET form post with the page's view state, which the raw store (GET and JSON posts) does not do, so they are
/// reported and not read. Senators are not named with an election party (the site gives the party now): the member's
/// party at election stays empty and the party now is the site's.
/// </summary>
public sealed class SenateRepresentationSource : IRepresentationSource
{
    /// <summary>The legislature the page lists, by the election year (the page's selected option is "2024-2028").</summary>
    public const string SittingLegislature = "2024";

    public string CountryCode => "RO";

    public string SourceId => SourceRegistry.SenatSenators.Id;

    public async Task<IReadOnlyList<Legislature>> FetchAsync(GeographyReference geography, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var file = await raw.GetAsync(SourceId, SenateParser.ListUrl, ct);
        var senators = SenateParser.Senators(Encoding.UTF8.GetString(file.ReadAllBytes()));
        var constituencies = new List<Constituency>();
        foreach (var group in senators.GroupBy(s => s.ConstituencyNumber).OrderBy(g => g.Key))
        {
            var name = group.First().ConstituencyName;
            var members = group
                .Select(s => new RepresentationMember(s.Name, "", s.Party, s.Group, SenateParser.MemberUrl(s.Id), null))
                .OrderBy(m => m.Name, StringComparer.Create(CultureInfo.GetCultureInfo("ro-RO"), ignoreCase: true))
                .ToList();
            var match = geography.Matcher.MatchName(Domain.Geography.GeoLevels.Nuts3, name);
            if (match.Entity is null)
            {
                if (group.Key == 43)
                {
                    issues.Info("representation.no_place", $"Senate constituency '{name}' is no place of the geography; its senators are listed without one.", $"senate/{name}");
                }
                else
                {
                    issues.Warning(IssueCodes.GeoUnmatched, $"Senate constituency '{name}' matches no county; its senators are listed without a place.", $"senate/{name}");
                }
            }

            constituencies.Add(new Constituency(group.Key, name, match.Entity?.Id, members));
        }

        issues.Info("representation.legislature",
            $"Senate {SittingLegislature}: {constituencies.Count} constituencies, {senators.Count} senators listed (the page states no total). Older legislatures are not read: they need a form post.", "senate/" + SittingLegislature);
        return [new Legislature(SittingLegislature, "senate", SittingLegislature, null, constituencies)];
    }
}
