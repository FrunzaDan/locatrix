using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// How far people live from the nearest hospital mapped in OpenStreetMap, per municipality
/// (UAT), county and the country (ADR-0036): the population-weighted mean straight-line distance from the centre of each
/// inhabited 1 km census-grid cell (2021) to the nearest one, and the share of residents beyond 5, 10 and 20 km.
/// Straight-line distance, never travel time. Residents of a cell crossing UAT borders are shared by area as in
/// <see cref="PopulationGridBuilder"/> (ADR-0022). Derived from OSM, so ODbL like the counts (ADR-0018). Where the official
/// count has a hospital the map lacks, the places it could bring much nearer get no value (<see cref="IFacilityRegister"/>,
/// ADR-0102). Pharmacies are not measured: too many are not on the map for any distance to be trusted (same ADR).
/// </summary>
/// <param name="countryCode">The pack it serves: its id and the count datasets it reads are that country's (<c>ro-…</c>, ADR-0063).</param>
/// <param name="registers">The official counts the mapped facilities are checked against; none: published unchecked.</param>
public sealed class OsmHealthDistanceBuilder(OsmPoiSource source, string countryCode, IReadOnlyList<IFacilityRegister>? registers = null) : IDatasetBuilder, ICountrySpecific
{
    /// <summary>The id without its country's prefix.</summary>
    public const string LocalId = "osm-health-distance";

    /// <summary>The thresholds of the "beyond" shares, km. Several, because no cited rule sets one (see the notes).</summary>
    public static readonly IReadOnlyList<int> ThresholdsKm = [5, 10, 20];

    /// <summary>
    /// How much longer than the truth a place's mean distance may be, because of facilities the map lacks, and still be
    /// published (km); beyond it the place gets no value (ADR-0102).
    /// </summary>
    public const int KmTooLongAllowed = 1;

    /// <summary>
    /// The facilities measured: the counts whose elements they are (the tags are declared there, once), by their ids
    /// without the country's prefix.
    /// </summary>
    public static readonly IReadOnlyList<Facility> Facilities =
    [
        new("hospital", "hospital", "hospitals", "osm-health-facilities", "hospitals"),
    ];

    public string DatasetId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    /// <summary>The country's id of a facility's count dataset (<c>ro-osm-health-facilities</c>).</summary>
    private string CountDataset(Facility facility) => CountryIds.Of(countryCode, facility.CountDataset);

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    /// <summary>
    /// A kind of facility: indicator prefix, English words, and the osm-count dataset (its id without the country's
    /// prefix) and indicator it is taken from.
    /// </summary>
    public sealed record Facility(string Prefix, string One, string Other, string CountDataset, string CountIndicator);

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } = [.. Facilities.SelectMany(IndicatorsOf)];

    private static IEnumerable<IndicatorDefinition> IndicatorsOf(Facility f)
    {
        yield return new IndicatorDefinition(
            $"{f.Prefix}_distance_km", $"Mean straight-line distance to the nearest {f.One}",
            $"Straight-line distance, not travel time: the average over residents (census grid 2021) of the distance from the centre of their 1 km grid cell to the nearest {f.One} mapped in OpenStreetMap.",
            "km", Aggregation.None, 1, OsmCountBuilder.DerivedLevels,
            $"Σ (residents of a 1 km cell × straight-line km from its centre to the nearest {f.One}) ÷ Σ residents",
            IndicatorDirection.LowerIsBetter);
        foreach (var km in ThresholdsKm)
        {
            yield return new IndicatorDefinition(
                $"{f.Prefix}_beyond_{km}km_share", $"Residents more than {km} km in a straight line from a {f.One}",
                $"Share of residents (census grid 2021) whose 1 km grid cell's centre lies more than {km} km in a straight line from the nearest {f.One} mapped in OpenStreetMap. Straight-line distance, not travel time.",
                "% of residents", Aggregation.None, 1, OsmCountBuilder.DerivedLevels,
                $"residents of 1 km cells more than {km} km from the nearest {f.One} ÷ residents × 100",
                IndicatorDirection.LowerIsBetter);
        }
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var grid = await CensusGridSource.LoadAsync(context.Raw, context.Country.Code, context.Issues, ct);
        var snapshot = await source.LoadAsync(context.Raw, context.Geography, context.Issues, ct);
        context.RowsRead = grid.RowsRead;

        // The facilities inside the country, as the counts take them (same filter, same merging of nested elements).
        var trees = new List<STRtree<Point>>();
        var mapped = new List<HashSet<string>>();
        foreach (var facility in Facilities)
        {
            var spec = DatasetSpecs.Embedded.Spec<OsmCountSpec>(CountDataset(facility));
            var (points, _) = OsmCountBuilder.Count(snapshot, spec.Indicator(facility.CountIndicator), spec.MergeNested, context.Issues, reportBoundaries: trees.Count == 0);
            if (points.Count == 0)
            {
                throw new InvalidDataException($"No {facility.Other} inside the country in the OpenStreetMap extract: no distance can be measured.");
            }

            context.Issues.Info("osm.summary", $"{OsmLayers.CountText(points.Count)} {facility.Other} (as counted in {CountDataset(facility)}) are the targets.", snapshot.ExtractUrl);
            trees.Add(Index(points.Select(p => p.Poi.Location)));
            mapped.Add(points.Where(p => p.Uat is not null).Select(p => p.Uat!.Id).ToHashSet(StringComparer.Ordinal));
        }

        var uatIssues = new IssueLog();
        var lowestLevel = CountryPacks.LowestLevelPolygonsOf(context.Country);
        var polygons = await lowestLevel.LoadAsync(context.Geography, uatIssues, ct);
        if (uatIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
        }

        // Every UAT with a polygon gets sums (a county needs all of its UATs); the polygons are let go once cut.
        var sums = polygons.Keys.ToDictionary(id => id, _ => new Sums(Facilities.Count), StringComparer.Ordinal);
        var projected = polygons.ToDictionary(p => p.Key, p => Laea3035.Project(p.Value), StringComparer.Ordinal);
        polygons.Clear();
        var inhabited = grid.Cells.Where(c => c.Population > 0).ToDictionary(c => (c.Easting, c.Northing));
        var pieces = PopulationGridBuilder.Pieces(projected, inhabited);
        var (unmapped, checkedAgainst) = await UnmappedAsync(context, mapped, projected, ct);
        projected.Clear();

        // One distance per cell and facility, from the cell's centre (all its residents are taken to live there).
        var distances = inhabited.Values.ToDictionary(c => c, c => trees.Select(t => NearestKm(t, c)).ToArray());
        var least = distances.ToDictionary(d => d.Key, d => d.Value.Select((km, f) => LeastKm(unmapped[f], d.Key, km)).ToArray());
        var byCell = pieces.GroupBy(p => p.Cell).ToDictionary(g => g.Key, g => g.Sum(p => p.Area));
        foreach (var (uat, cell, area) in pieces.OrderBy(p => p.Uat, StringComparer.Ordinal).ThenBy(p => p.Cell.Northing).ThenBy(p => p.Cell.Easting))
        {
            sums[uat].Add(cell.Population * area / byCell[cell], distances[cell], least[cell]);
        }

        var outside = inhabited.Values.Where(c => !byCell.ContainsKey(c)).OrderBy(c => c.Northing).ThenBy(c => c.Easting).ToList();
        if (outside.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched,
                $"{outside.Count} inhabited cells ({outside.Sum(c => (long)c.Population):N0} residents) touch no UAT polygon and are not counted: {string.Join(", ", outside.Take(10).Select(c => $"N{c.Northing}E{c.Easting} ({c.Population})"))}.");
        }

        context.Issues.Info("value.total",
            $"{inhabited.Count:N0} inhabited 1 km cells measured from their centres; {pieces.GroupBy(p => p.Cell).Count(g => g.Count() > 1):N0} of them cross a UAT border and share their residents by area.");

        var period = snapshot.Header.ReplicationTimestamp!.Value.Year.ToString(CultureInfo.InvariantCulture);
        var observations = Observations(sums, context.Geography, period, context.Issues);
        var draft = new DatasetDraft(
            DatasetId,
            "Straight-line distance to the nearest hospital (OpenStreetMap, census grid)",
            "How far residents live, in a straight line, from the nearest hospital mapped in OpenStreetMap, for every municipality (UAT), county and the country: the population-weighted mean distance from the 2021 census grid's 1 km cells and the share of residents beyond 5, 10 and 20 km. Straight-line distance, not travel time. Computed by Clar; a database derived from OpenStreetMap, licensed under the Open Database License: © OpenStreetMap contributors.",
            Categories.Health,
            ["health", "hospitals", "distance", "accessibility", "openstreetmap", "grid", "uat"],
            [SourceRegistry.OpenStreetMap.Id, SourceRegistry.GiscoCensusGrid.Id, .. lowestLevel.SourceIds, .. checkedAgainst.Select(c => c.SourceId).Distinct(StringComparer.Ordinal)],
            TemporalResolution.Snapshot,
            "When the OpenStreetMap extract is refreshed (Geofabrik publishes it daily)",
            Indicators,
            [snapshot.ExtractUrl, CensusGridSource.Url(context.Country.Code), lowestLevel.SourceUrl, .. checkedAgainst.SelectMany(c => c.SourceUrls)],
            snapshot.File.RetrievedAt,
            snapshot.SnapshotTime,
            [
                .. OsmLayers.SourceNotes(snapshot),
                $"The period {period} is the year of the extract ({snapshot.SnapshotDate}).",
                "Straight-line distance, not travel time: from the centre of each inhabited 1 km census-grid cell to the nearest hospital, measured in the grid's equal-area projection (ETRS89-LAEA, EPSG:3035), within about 0.5 % of the distance on the ground. Roads, rivers, relief, opening hours and the services a hospital offers are not taken into account.",
                $"Residents: the 2021 census population grid ({context.Country.StatisticsOffice}, published by Eurostat GISCO, CC BY 4.0; reference date 1 December 2021). All of a cell's residents are taken to live at its centre, so a distance under about 0.5 km means the same cell. A cell crossing UAT borders shares its residents between the UATs in proportion to its area in each, as in “Population grid: where people live in each municipality”.",
                $"Hospitals are the elements counted as hospitals in “Hospitals, clinics and doctors' practices mapped in OpenStreetMap per municipality (UAT)” (amenity=hospital or healthcare=hospital, nested elements merged). Only those inside the country's UATs are used: a hospital across the border is not, so places near the border can read farther than they are.",
                .. checkedAgainst.Select(c => $"OpenStreetMap is mapped by volunteers and lacks some hospitals. {c.Authority} counts a hospital in municipalities where the map has none ({c.Period}), and one of those could be nearer than the nearest mapped hospital. Where that could make a place's average distance more than {KmTooLongAllowed} km shorter, the place has no value; the update report lists these places. Every other average is therefore at most {KmTooLongAllowed} km too long for this reason."),
                "A hospital missing from the map makes a distance longer than it is, never shorter, and an element tagged as a hospital may be a specialised or private one.",
                $"Shares beyond 5, 10 and 20 km are all published because no {context.Country.Adjective} or EU rule was found that sets a maximum straight-line distance to a hospital; none of the three is a norm.",
                "County and national values are weighted by residents over all the cells of their UATs (not averages of the UAT values).",
            ],
            Licence: OsmLayers.Licence);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Per facility, the polygons (EPSG:3035) of the places where the country's official count has one and the map has
    /// none, and the counts used. A facility without a register is not checked.
    /// </summary>
    private async Task<(List<IReadOnlyList<Geometry>> Unmapped, List<FacilityPlaces> Counts)> UnmappedAsync(
        BuildContext context, List<HashSet<string>> mapped, Dictionary<string, Geometry> projected, CancellationToken ct)
    {
        var unmapped = new List<IReadOnlyList<Geometry>>();
        var counts = new List<FacilityPlaces>();
        for (var f = 0; f < Facilities.Count; f++)
        {
            var register = registers?.FirstOrDefault(r => r.Facility == Facilities[f].Prefix && r.CountryCode == context.Country.Code);
            if (register is null)
            {
                unmapped.Add([]);
                continue;
            }

            var places = await register.LoadAsync(context, ct);
            var missing = places.GeoIds.Where(id => !mapped[f].Contains(id) && projected.ContainsKey(id)).Order(StringComparer.Ordinal).ToList();
            context.Issues.Info("osm.unmapped_facility",
                $"{places.Authority} counts {Facilities[f].Other} in {places.GeoIds.Count} UATs ({places.Period}); in {missing.Count} of them OpenStreetMap has none: {string.Join(", ", missing.Select(id => Named(context.Geography, id)))}.");
            unmapped.Add([.. missing.Select(id => projected[id])]);
            counts.Add(places);
        }

        return (unmapped, counts);
    }

    /// <summary>
    /// The shortest distance the centre of <paramref name="cell"/> can be from a facility: <paramref name="nearestKm"/>, the
    /// nearest mapped one, or less where one of the <paramref name="unmapped"/> places reaches closer. The facility such a
    /// place has may stand anywhere inside it, so its nearest edge is the least; nothing is assumed about where it is.
    /// </summary>
    public static double LeastKm(IReadOnlyList<Geometry> unmapped, GridCell cell, double nearestKm)
    {
        ArgumentNullException.ThrowIfNull(unmapped);
        ArgumentNullException.ThrowIfNull(cell);
        var centre = new Point(cell.Easting + (GridCell.Size / 2.0), cell.Northing + (GridCell.Size / 2.0));
        var metres = nearestKm * 1000;
        return unmapped.Where(p => p.EnvelopeInternal.Distance(centre.EnvelopeInternal) < metres).Select(p => p.Distance(centre)).Append(metres).Min() / 1000;
    }

    private static string Named(GeographyReference geography, string id) => $"{geography.Matcher.ById(id)?.Name ?? id} ({id})";

    /// <summary>The facilities' points in EPSG:3035 metres, indexed for nearest-neighbour search.</summary>
    public static STRtree<Point> Index(IEnumerable<Point> lonLat)
    {
        var tree = new STRtree<Point>();
        foreach (var p in lonLat)
        {
            var (e, n) = Laea3035.Forward(p.X, p.Y);
            var projected = new Point(e, n);
            tree.Insert(projected.EnvelopeInternal, projected);
        }

        tree.Build();
        return tree;
    }

    /// <summary>Straight-line km in EPSG:3035 from the centre of <paramref name="cell"/> to the nearest point of the tree.</summary>
    public static double NearestKm(STRtree<Point> tree, GridCell cell)
    {
        var centre = new Point(cell.Easting + (GridCell.Size / 2.0), cell.Northing + (GridCell.Size / 2.0));
        var nearest = tree.NearestNeighbour(centre.EnvelopeInternal, centre, PointDistance.Instance);
        return centre.Distance(nearest) / 1000;
    }

    /// <summary>
    /// Values per UAT with residents, then per county and for the country from the summed residents of their UATs. A
    /// county gets values only when every one of its UATs has a polygon; the country only when every county has them.
    /// A place whose mean could be more than <see cref="KmTooLongAllowed"/> km too long gets none, and is reported.
    /// </summary>
    public static List<Observation> Observations(IReadOnlyDictionary<string, Sums> uats, GeographyReference geography, string period, IssueLog issues)
    {
        var observations = new List<Observation>();
        var withheld = Facilities.Select(_ => new List<string>()).ToList();
        void Add(string geoId, Sums s)
        {
            if (s.Residents <= 0)
            {
                return;
            }

            for (var f = 0; f < Facilities.Count; f++)
            {
                var tooLong = (s.Distance[f] - s.Least[f]) / s.Residents;
                if (tooLong > KmTooLongAllowed)
                {
                    withheld[f].Add($"{Named(geography, geoId)} {tooLong.ToString("F1", CultureInfo.InvariantCulture)}");
                    continue;
                }

                if (geoId == geography.CountryCode && tooLong > 0)
                {
                    issues.Info("osm.distance_bound", $"The national mean distance to a {Facilities[f].One} can be at most {tooLong.ToString("F2", CultureInfo.InvariantCulture)} km too long because of {Facilities[f].Other} OpenStreetMap lacks.");
                }

                var prefix = Facilities[f].Prefix;
                observations.Add(new Observation($"{prefix}_distance_km", geoId, period, Math.Round(s.Distance[f] / s.Residents, 3, MidpointRounding.AwayFromZero)));
                for (var t = 0; t < ThresholdsKm.Count; t++)
                {
                    observations.Add(new Observation($"{prefix}_beyond_{ThresholdsKm[t]}km_share", geoId, period,
                        Math.Round(s.Beyond[f, t] / s.Residents * 100, 3, MidpointRounding.AwayFromZero)));
                }
            }
        }

        var lau = geography.AtLevel(GeoLevels.Lau).ToList();
        var noResidents = lau.Where(u => !uats.TryGetValue(u.Id, out var s) || s.Residents <= 0).Select(u => u.Id).Order(StringComparer.Ordinal).ToList();
        if (noResidents.Count > 0)
        {
            issues.Info(IssueCodes.SourceMissingPeriod,
                $"{noResidents.Count} UATs have no residents in the census grid (or no polygon): no distance values for them: {string.Join(", ", noResidents.Take(10))}{(noResidents.Count > 10 ? ", …" : "")}.");
        }

        foreach (var (id, s) in uats.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(id, s);
        }

        var counties = new List<Sums>();
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3).OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            var members = lau.Where(u => u.ParentId == county.Id).ToList();
            var measured = members.Where(u => uats.ContainsKey(u.Id)).Select(u => uats[u.Id]).ToList();
            if (members.Count == 0 || measured.Count != members.Count)
            {
                issues.Warning(IssueCodes.SourceMissingPeriod, $"County {county.Id} has {measured.Count} of {members.Count} UAT polygons; no county values.");
                continue;
            }

            var sum = new Sums(Facilities.Count);
            measured.ForEach(sum.Add);
            counties.Add(sum);
            Add(county.Id, sum);
        }

        if (counties.Count == geography.AtLevel(GeoLevels.Nuts3).Count())
        {
            var country = new Sums(Facilities.Count);
            counties.ForEach(country.Add);
            Add(geography.CountryCode, country);
        }

        for (var f = 0; f < Facilities.Count; f++)
        {
            if (withheld[f].Count > 0)
            {
                issues.Warning("osm.distance_withheld",
                    $"No {Facilities[f].One} distance is published for {withheld[f].Count} places: their mean could be more than {KmTooLongAllowed} km too long because of a {Facilities[f].One} OpenStreetMap lacks (km after each name): {string.Join(", ", withheld[f])}.");
            }
        }

        return observations;
    }

    /// <summary>Residents and residents × km (and residents beyond each threshold) per facility, summed over cell pieces.</summary>
    public sealed class Sums(int facilities)
    {
        public double Residents { get; private set; }

        public double[] Distance { get; } = new double[facilities];

        public double[,] Beyond { get; } = new double[facilities, ThresholdsKm.Count];

        /// <summary>Residents × the least km possible (<see cref="LeastKm"/>).</summary>
        public double[] Least { get; } = new double[facilities];

        public void Add(double residents, IReadOnlyList<double> km, IReadOnlyList<double> leastKm)
        {
            Residents += residents;
            for (var f = 0; f < km.Count; f++)
            {
                Distance[f] += residents * km[f];
                Least[f] += residents * leastKm[f];
                for (var t = 0; t < ThresholdsKm.Count; t++)
                {
                    Beyond[f, t] += km[f] > ThresholdsKm[t] ? residents : 0;
                }
            }
        }

        public void Add(Sums other)
        {
            Residents += other.Residents;
            for (var f = 0; f < Distance.Length; f++)
            {
                Distance[f] += other.Distance[f];
                Least[f] += other.Least[f];
                for (var t = 0; t < ThresholdsKm.Count; t++)
                {
                    Beyond[f, t] += other.Beyond[f, t];
                }
            }
        }
    }

    /// <summary>Euclidean distance between two indexed points (the STR-tree's item distance).</summary>
    private sealed class PointDistance : IItemDistance<Envelope, Point>
    {
        public static readonly PointDistance Instance = new();

        public double Distance(IBoundable<Envelope, Point> item1, IBoundable<Envelope, Point> item2) => item1.Item.Distance(item2.Item);
    }
}
