using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// Km of lines inside every UAT: each line (longitude/latitude) clipped by the full-resolution UAT polygons and measured on
/// the ellipsoid (<see cref="RoadLength"/>), added up by the group of the line (a river's status).
/// </summary>
/// <param name="Metres">UAT id → group → metres inside it.</param>
/// <param name="DrawnMetres">The whole length of all the lines.</param>
/// <param name="OutsideMetres">Line id → metres in no UAT (beyond the border), only lines with some.</param>
public sealed record LinesInPlaces(
    IReadOnlyDictionary<string, Dictionary<string, double>> Metres, double DrawnMetres, IReadOnlyDictionary<string, double> OutsideMetres)
{
    /// <summary>Less than this outside every UAT is the drawing's own inaccuracy at the border, not a part abroad.</summary>
    public const double OutsideReportMetres = 50;

    public static LinesInPlaces Measure(
        IEnumerable<(string Id, string Group, Geometry Line)> lines, IReadOnlyDictionary<string, Geometry> places, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(lines);
        ArgumentNullException.ThrowIfNull(places);
        var tree = new STRtree<(string Id, Geometry Polygon, IPreparedGeometry Prepared)>();
        foreach (var (id, polygon) in places)
        {
            tree.Insert(polygon.EnvelopeInternal, (id, polygon, PreparedGeometryFactory.Prepare(polygon)));
        }

        tree.Build();
        var metres = new Dictionary<string, Dictionary<string, double>>(StringComparer.Ordinal);
        var outside = new SortedDictionary<string, double>(StringComparer.Ordinal);
        var drawn = 0.0;
        foreach (var (id, group, whole) in lines)
        {
            ct.ThrowIfCancellationRequested();
            var left = 0.0;

            // Part by part: a river with its tributaries is one multi-line over many UATs, its parts are small.
            for (var i = 0; i < whole.NumGeometries; i++)
            {
                var line = whole.GetGeometryN(i);
                var total = RoadLength.Metres(line);
                drawn += total;
                left += total;
                foreach (var (place, polygon, prepared) in tree.Query(line.EnvelopeInternal))
                {
                    var length = !prepared.Intersects(line) ? 0
                        : prepared.ContainsProperly(line) ? total
                        : RoadLength.Metres(OverlayNGRobust.Overlay(line, polygon, SpatialFunction.Intersection));
                    if (length <= 0)
                    {
                        continue;
                    }

                    if (!metres.TryGetValue(place, out var groups))
                    {
                        metres[place] = groups = new Dictionary<string, double>(StringComparer.Ordinal);
                    }

                    groups[group] = groups.GetValueOrDefault(group) + length;
                    left -= length;
                }
            }

            if (left >= OutsideReportMetres)
            {
                outside[id] = left;
            }
        }

        return new LinesInPlaces(metres, drawn, outside);
    }

    /// <summary>
    /// A value for every UAT and indicator (0 where no line runs), then the counties' and the country's sums; km rounded to
    /// the metre. <paramref name="groupsOf"/>: indicator id → the groups it adds up.
    /// </summary>
    public List<Observation> Observations(IReadOnlyDictionary<string, IReadOnlyList<string>> groupsOf, BuildContext context, string period)
    {
        ArgumentNullException.ThrowIfNull(groupsOf);
        ArgumentNullException.ThrowIfNull(context);
        var observations = new List<Observation>();
        var sums = new SortedDictionary<(string Geo, string Indicator), double>();
        foreach (var uat in context.Geography.AtLevel(GeoLevels.Lau).OrderBy(u => u.Id, StringComparer.Ordinal))
        {
            var groups = Metres.GetValueOrDefault(uat.Id);
            foreach (var (indicator, of) in groupsOf)
            {
                var km = Km(of.Sum(g => groups?.GetValueOrDefault(g) ?? 0) / 1000);
                observations.Add(new Observation(indicator, uat.Id, period, km));
                foreach (var above in new[] { uat.ParentId, context.Geography.CountryCode }.OfType<string>())
                {
                    sums[(above, indicator)] = sums.GetValueOrDefault((above, indicator)) + km;
                }
            }
        }

        observations.AddRange(sums.Select(s => new Observation(s.Key.Indicator, s.Key.Geo, period, Km(s.Value))));
        return observations;
    }

    private static double Km(double km) => Math.Round(km, 3, MidpointRounding.AwayFromZero);
}
