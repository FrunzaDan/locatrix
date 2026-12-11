using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Products.Clusters;

/// <summary>
/// Queen contiguity (ADR-0086): two places are neighbours when their polygons share at least one point (a touching
/// corner counts, as does a small overlap of simplified boundaries). Candidates come from an STR-tree of the envelopes.
/// </summary>
public static class Contiguity
{
    /// <summary>
    /// Per place of <paramref name="ids"/> (same order), its neighbours' indexes ascending. A place with no polygon in
    /// <paramref name="polygons"/> has none; several polygons of one id count as one place; polygons of other ids are ignored.
    /// </summary>
    public static int[][] Queen(IReadOnlyList<string> ids, IReadOnlyList<(string Id, Geometry Geometry)> polygons)
    {
        ArgumentNullException.ThrowIfNull(ids);
        ArgumentNullException.ThrowIfNull(polygons);
        var indexOf = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < ids.Count; i++)
        {
            indexOf[ids[i]] = i;
        }

        var known = polygons.Where(p => indexOf.ContainsKey(p.Id)).Select(p => (Place: indexOf[p.Id], p.Geometry)).ToList();
        var tree = new STRtree<int>();
        for (var k = 0; k < known.Count; k++)
        {
            tree.Insert(known[k].Geometry.EnvelopeInternal, k);
        }

        tree.Build();
        var sets = ids.Select(_ => new SortedSet<int>()).ToArray();
        for (var k = 0; k < known.Count; k++)
        {
            foreach (var m in tree.Query(known[k].Geometry.EnvelopeInternal))
            {
                if (m <= k || known[m].Place == known[k].Place || !known[k].Geometry.Intersects(known[m].Geometry))
                {
                    continue;
                }

                sets[known[k].Place].Add(known[m].Place);
                sets[known[m].Place].Add(known[k].Place);
            }
        }

        return [.. sets.Select(s => s.ToArray())];
    }
}
