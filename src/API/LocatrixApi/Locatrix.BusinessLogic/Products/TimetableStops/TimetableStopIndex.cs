using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Timetables;

namespace Locatrix.BusinessLogic.Products.TimetableStops;

/// <summary>
/// The levels of a stop index (<see cref="TimetableStopsArtifact"/>): each stop's place, then every place above it
/// through its parents, counted per kind (rail, city transit). A stop in no place, or in a place the geography does not
/// know, is not counted; how many is reported (<see cref="UnplacedCode"/>), never spread.
/// </summary>
public static class TimetableStopIndex
{
    /// <summary>Info or warning: stops that could not be counted in a place.</summary>
    public const string UnplacedCode = "timetable-stops.unplaced";

    /// <summary>
    /// Every level with its places that hold a stop: the lowest level first, then each level above as the parents give
    /// it (<see cref="ParentsOf"/>); places sorted by id. A place the geography does not know ends that walk up (a warning
    /// names it).
    /// </summary>
    /// <param name="rail">The place id of each rail station (null: placed nowhere).</param>
    /// <param name="transit">The place id of each city transit stop (null: placed nowhere).</param>
    /// <param name="entities">The geography's places.</param>
    public static IReadOnlyList<TimetableStopLevel> Levels(
        IEnumerable<string?> rail, IEnumerable<string?> transit, IReadOnlyList<GeoEntity> entities, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(rail);
        ArgumentNullException.ThrowIfNull(transit);
        ArgumentNullException.ThrowIfNull(entities);
        ArgumentNullException.ThrowIfNull(issues);
        var byId = entities.ToDictionary(e => e.Id, StringComparer.Ordinal);
        var parentsOf = ParentsOf(entities);
        var counts = new Dictionary<string, (string Level, int Rail, int Transit)>(StringComparer.Ordinal);
        var unknown = new SortedSet<string>(StringComparer.Ordinal);
        Count(rail, isRail: true, counts, unknown, byId, parentsOf);
        Count(transit, isRail: false, counts, unknown, byId, parentsOf);
        if (unknown.Count > 0)
        {
            issues.Warning(UnplacedCode, string.Create(CultureInfo.InvariantCulture,
                $"{unknown.Count} place id(s) of stops or their parents are not in the geography; those stops are not counted there: {string.Join(", ", unknown.Take(10))}{(unknown.Count > 10 ? ", …" : "")}."));
        }

        var rank = Ranks(counts, byId, parentsOf);
        return
        [
            .. counts.GroupBy(c => c.Value.Level, StringComparer.Ordinal)
                .OrderBy(g => rank[g.Key]).ThenBy(g => g.Key, StringComparer.Ordinal)
                .Select(g => new TimetableStopLevel(g.Key,
                    [.. g.OrderBy(c => c.Key, StringComparer.Ordinal).Select(c => new TimetableStopPlace(c.Key, c.Value.Rail, c.Value.Transit))])),
        ];
    }

    /// <summary>
    /// The places a place lies in, one step up: its <see cref="GeoEntity.ParentId"/> and the coarser places the geography
    /// lists in <see cref="GeoEntity.MemberOf"/> (a county's region), the way county counts are summed into regions.
    /// </summary>
    public static Func<GeoEntity, IEnumerable<string>> ParentsOf(IReadOnlyList<GeoEntity> entities)
    {
        ArgumentNullException.ThrowIfNull(entities);
        return place => (place.ParentId is { } parent ? [parent] : Array.Empty<string>())
            .Concat(place.MemberOf ?? []).Distinct(StringComparer.Ordinal);
    }

    /// <summary>Adds each stop to its place and once to every place above it.</summary>
    private static void Count(
        IEnumerable<string?> places, bool isRail, Dictionary<string, (string Level, int Rail, int Transit)> counts,
        SortedSet<string> unknown, Dictionary<string, GeoEntity> byId, Func<GeoEntity, IEnumerable<string>> parentsOf)
    {
        foreach (var start in places)
        {
            if (start is null)
            {
                continue;
            }

            var seen = new HashSet<string>(StringComparer.Ordinal) { start };
            var pending = new Queue<string>([start]);
            while (pending.TryDequeue(out var next))
            {
                if (!byId.TryGetValue(next, out var place))
                {
                    unknown.Add(next);
                    continue;
                }

                var (level, r, t) = counts.TryGetValue(place.Id, out var c) ? c : (place.Level, 0, 0);
                counts[place.Id] = (level, r + (isRail ? 1 : 0), t + (isRail ? 0 : 1));
                foreach (var parent in parentsOf(place).Where(seen.Add))
                {
                    pending.Enqueue(parent);
                }
            }
        }
    }

    /// <summary>
    /// Each level's height: 0 for a level no listed place lies under, else one more than the highest level of a listed
    /// place below it (the longest walk up, so a country comes after the regions it is also the parent of).
    /// </summary>
    private static Dictionary<string, int> Ranks(
        Dictionary<string, (string Level, int Rail, int Transit)> counts, Dictionary<string, GeoEntity> byId, Func<GeoEntity, IEnumerable<string>> parentsOf)
    {
        var rank = counts.Values.Select(c => c.Level).Distinct(StringComparer.Ordinal).ToDictionary(l => l, _ => 0, StringComparer.Ordinal);
        var edges = counts.Keys.SelectMany(id => parentsOf(byId[id]).Where(counts.ContainsKey).Select(p => (Below: counts[id].Level, Above: counts[p].Level)))
            .Where(e => e.Below != e.Above).Distinct().ToList();
        // At most one pass per level settles every rank (a cycle between levels stops there).
        for (var pass = 0; pass < rank.Count; pass++)
        {
            foreach (var (below, above) in edges)
            {
                rank[above] = Math.Max(rank[above], rank[below] + 1);
            }
        }

        return rank;
    }
}
