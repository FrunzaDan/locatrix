using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.LinearReferencing;
using NetTopologySuite.Operation.Buffer;
using NetTopologySuite.Operation.Distance;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cestrin;

/// <summary>
/// <c>ro-road-programme-km</c> (ADR-0076): km of CESTRIN's road construction programme in every UAT, county and the
/// country, by stage and by stage and road class, as a snapshot: each section's line clipped by the full-resolution UAT
/// polygons and measured on the ellipsoid (<see cref="RoadLength"/>). Every UAT gets a value (0 where no section runs);
/// county and national values are the sums. Km outside every UAT and sections drawn over each other are reported.
/// No direction: a length of road is an amount, neither better nor worse.
/// </summary>
public sealed class RoadProgrammeKmBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string Id = "ro-road-programme-km";

    public const int Decimals = 1;

    /// <summary>Sections nearer than this are taken as drawn over each other (overlap check only).</summary>
    public const double OverlapMetres = 15;

    /// <summary>Spacing of the points the overlap check walks along each line.</summary>
    public const double OverlapStepMetres = 50;

    /// <summary>Overlaps reported from this length.</summary>
    public const double OverlapReportKm = 0.5;

    /// <summary>A section's km outside every UAT reported from this length.</summary>
    public const double OutsideReportKm = 0.05;

    /// <summary>The combinations published in every build, also when no section has them (ratio inputs).</summary>
    public static readonly IReadOnlyList<(string Stage, string Class)> AlwaysPublished =
        [(RoadProgrammeSource.InUse, RoadProgrammeSource.Motorway), (RoadProgrammeSource.InUse, RoadProgrammeSource.Expressway)];

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IReadOnlyDictionary<string, string> StagePhrases = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        [RoadProgrammeSource.InUse] = "in use",
        [RoadProgrammeSource.BeingBuilt] = "being built",
        [RoadProgrammeSource.InTender] = "in tender for the works",
        [RoadProgrammeSource.BeingPrepared] = "being prepared",
        [RoadProgrammeSource.LocalAuthorities] = "with local authorities",
        [RoadProgrammeSource.Rehabilitation] = "in rehabilitation or modernisation",
        [RoadProgrammeSource.OtherStage] = "in another category",
    };

    public static readonly IReadOnlyDictionary<string, string> ClassNames = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        [RoadProgrammeSource.Motorway] = "Motorways",
        [RoadProgrammeSource.Expressway] = "Expressways",
        [RoadProgrammeSource.HighSpeedRoad] = "High-speed roads",
        [RoadProgrammeSource.Bypass] = "Bypasses",
        [RoadProgrammeSource.NationalRoad] = "National roads",
        [RoadProgrammeSource.ConnectingRoad] = "Connecting and radial roads",
        [RoadProgrammeSource.OtherClass] = "Other roads",
    };

    public string DatasetId => Id;

    public IReadOnlyCollection<string> IndicatorIds =>
        [.. RoadProgrammeSource.Stages.SelectMany(s => RoadProgrammeSource.Classes.Select(c => IndicatorId(s, c)).Prepend(IndicatorId(s, null)))];

    /// <summary>Every value at least 0; UATs add up to their county and counties to the country.</summary>
    public DatasetChecks Checks => new(Id,
        [
            new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [.. IndicatorIds], null, IssueSeverity.Error),
            new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Error),
        ],
        [new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error)],
        [], [],
        IndicatorIds.ToDictionary(i => i, _ => Decimals, StringComparer.Ordinal));

    /// <summary>"in_use_km" for a stage, "in_use_motorway_km" for a stage and class.</summary>
    public static string IndicatorId(string stage, string? roadClass) =>
        (roadClass is null ? stage : $"{stage}_{roadClass}").Replace('-', '_') + "_km";

    public static IndicatorDefinition Indicator(string stage, string? roadClass)
    {
        var phrase = StagePhrases[stage];
        var name = roadClass is null ? $"Programme roads {phrase}" : $"{ClassNames[roadClass]} {phrase}";
        var what = roadClass is null ? "all sections of the road construction programme" : $"the {ClassNames[roadClass].ToLowerInvariant()} of the road construction programme";
        return new IndicatorDefinition(
            IndicatorId(stage, roadClass), name,
            $"Km of {what} {phrase} inside the place (CESTRIN for CNAIR): each section's line clipped by the place's boundary and measured on the ellipsoid; county and national values are sums.",
            "km", Aggregation.Sum, Decimals, Derived);
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var programme = await RoadProgrammeSource.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = programme.Rows;
        var polygonIssues = new IssueLog();
        var lowest = CountryPacks.LowestLevelPolygonsOf(context.Country);
        var polygons = await lowest.LoadAsync(context.Geography, polygonIssues, ct);
        if (polygonIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", polygonIssues.Issues.Select(i => i.Message)));
        }

        var uats = context.Geography.AtLevel(GeoLevels.Lau).Select(u => u.Id).ToHashSet(StringComparer.Ordinal);
        var known = polygons.Where(p => uats.Contains(p.Key)).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal);
        var missing = uats.Where(u => !known.ContainsKey(u)).Order(StringComparer.Ordinal).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"{missing.Count} UATs have no polygon ({string.Join(", ", missing.Take(10))}); km per place would be incomplete.");
        }

        var clip = Clip(programme.Sections, known);
        ReportOutside(programme.Sections, clip, context.Issues);
        ReportOverlaps(programme.Sections, Overlaps(programme.Sections), context.Issues);

        var period = programme.RetrievedAt.Year.ToString("D4", CultureInfo.InvariantCulture);
        var indicators = Published(programme.Sections);
        var observations = Observations(clip.Metres, indicators, context.Geography, period);
        var inside = clip.Metres.Values.SelectMany(v => v.Values).Sum() / 1000;
        context.Issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture,
            $"{programme.Sections.Count} sections, {clip.TotalMetres.Values.Sum() / 1000:0.0} km drawn, {inside:0.0} km inside the UATs, in {clip.Metres.Count} UATs; {indicators.Count} indicators."),
            RoadProgrammeSource.LayerUrl);

        var edited = programme.LastEdit?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var draft = new DatasetDraft(
            Id,
            "Road construction programme: km per place by stage and road class",
            "Km of the national road company's construction programme (CESTRIN for CNAIR) inside every municipality, town and commune (UAT), county and the country: motorways, expressways, bypasses and national roads in use, being built, in tender, being prepared, with local authorities and in rehabilitation. Computed by Clar from CESTRIN's lines and ANCPI's UAT boundaries.",
            Categories.Transport,
            ["roads", "motorways", "expressways", "bypasses", "road construction", "infrastructure", "uat", "county"],
            [RoadProgrammeSource.SourceId, .. lowest.SourceIds],
            TemporalResolution.Snapshot,
            "At every data update (CESTRIN edits the programme continuously)",
            indicators,
            [RoadProgrammeSource.ItemUrl, RoadProgrammeSource.LayerUrl, lowest.SourceUrl],
            programme.RetrievedAt,
            edited,
            Notes(programme.RetrievedAt));
        return new DatasetBuildOutput(draft, observations);
    }

    public static IReadOnlyList<string> Notes(DateTimeOffset retrievedAt) =>
    [
        $"A snapshot of the programme as downloaded on {retrievedAt.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)}: the period is that year. CESTRIN edits the programme continuously and states no date per section; the layer's last edit is shown as the source's update.",
        "Each section's line, as CESTRIN draws it, is clipped by the full-resolution UAT polygons of ANCPI and measured on the GRS 80 ellipsoid; a section crossing several places counts in each for the part inside it. County and national values are the sums of their UATs; km outside every UAT (beyond the border) are left out and listed in the update report.",
        "The stage is read from the programme category (in use, being built, in tender for the works, being prepared, with local authorities, rehabilitation or modernisation) and the road class from the road rank, as the overlay \"Road construction programme\" explains. Lines of projects not yet built are often schematic: their km show where a route is planned, not a measured road.",
        "Km are measured on the drawn lines, not taken from the published lengths. Where two sections of the same stage are drawn over each other (within 15 m; CESTRIN keeps older whole-road lines beside newer per-section lines), the road counts once in that stage; both are listed in the update report.",
        "More or fewer km of road is neither better nor worse here.",
    ];

    /// <summary>The indicators of this build: every stage's total (the other stage only when used) and every stage and class a section has, plus <see cref="AlwaysPublished"/>.</summary>
    public static List<IndicatorDefinition> Published(IReadOnlyList<RoadSection> sections)
    {
        ArgumentNullException.ThrowIfNull(sections);
        var used = sections.Select(s => (s.Stage, s.RoadClass)).Concat(AlwaysPublished).ToHashSet();
        var list = new List<IndicatorDefinition>();
        foreach (var stage in RoadProgrammeSource.Stages)
        {
            if (stage == RoadProgrammeSource.OtherStage && !used.Any(u => u.Stage == stage))
            {
                continue;
            }

            list.Add(Indicator(stage, null));
            list.AddRange(RoadProgrammeSource.Classes.Where(c => used.Contains((stage, c))).Select(c => Indicator(stage, c)));
        }

        return list;
    }

    /// <summary>The metres of each section inside each place, by stage and class, and each section's whole drawn length.</summary>
    /// <param name="CountedOnceMetres">Each section's metres left out because another section of the same stage is drawn there (<see cref="CountOnce"/>).</param>
    public sealed record ClipResult(
        IReadOnlyDictionary<string, Dictionary<(string Stage, string Class), double>> Metres,
        IReadOnlyDictionary<int, double> InsideMetres,
        IReadOnlyDictionary<int, double> TotalMetres,
        IReadOnlyDictionary<int, double> CountedOnceMetres);

    /// <summary>
    /// Each section's line, less the parts already counted for its stage (<see cref="CountOnce"/>), clipped by every place
    /// polygon it crosses (longitude/latitude) and measured with <see cref="RoadLength"/>.
    /// </summary>
    public static ClipResult Clip(IReadOnlyList<RoadSection> sections, IReadOnlyDictionary<string, Geometry> places) =>
        Clip(sections, places, s => (s.Stage, s.RoadClass));

    /// <summary><see cref="Clip(IReadOnlyList{RoadSection}, IReadOnlyDictionary{string, Geometry})"/> with the metres grouped by <paramref name="key"/> (the overlap rule still works within a stage).</summary>
    public static ClipResult Clip(
        IReadOnlyList<RoadSection> sections, IReadOnlyDictionary<string, Geometry> places, Func<RoadSection, (string, string)> key)
    {
        ArgumentNullException.ThrowIfNull(key);
        ArgumentNullException.ThrowIfNull(sections);
        ArgumentNullException.ThrowIfNull(places);
        var tree = new STRtree<(string Id, Geometry Polygon, IPreparedGeometry Prepared)>();
        foreach (var (id, polygon) in places)
        {
            tree.Insert(polygon.EnvelopeInternal, (id, polygon, PreparedGeometryFactory.Prepare(polygon)));
        }

        tree.Build();
        var metres = new Dictionary<string, Dictionary<(string, string), double>>(StringComparer.Ordinal);
        var inside = new Dictionary<int, double>();
        var total = new Dictionary<int, double>();
        var (measured, once) = CountOnce(sections);
        foreach (var s in sections)
        {
            total[s.ObjectId] = RoadLength.Metres(s.Geometry);
            inside[s.ObjectId] = 0;
            var line = measured[s.ObjectId];
            if (line.IsEmpty)
            {
                continue;
            }

            foreach (var (id, polygon, prepared) in tree.Query(line.EnvelopeInternal))
            {
                if (!prepared.Intersects(line))
                {
                    continue;
                }

                var length = RoadLength.Metres(prepared.ContainsProperly(line)
                    ? line
                    : OverlayNGRobust.Overlay(line, polygon, SpatialFunction.Intersection));
                if (length <= 0)
                {
                    continue;
                }

                if (!metres.TryGetValue(id, out var byKey))
                {
                    metres[id] = byKey = [];
                }

                var group = key(s);
                byKey[group] = byKey.GetValueOrDefault(group) + length;
                inside[s.ObjectId] += length;
            }
        }

        return new ClipResult(metres, inside, total, once);
    }

    /// <summary>
    /// The line of each section to measure: within a stage, a part drawn within <see cref="OverlapMetres"/> of a section
    /// already taken (by road class, then the newest object id first) is left out, so a road drawn twice counts once in
    /// its stage (flat line ends: sections meeting end to end lose nothing). Measured on EPSG:3035, returned in
    /// longitude/latitude; also the metres each section loses.
    /// </summary>
    public static (Dictionary<int, Geometry> Lines, Dictionary<int, double> CountedOnceMetres) CountOnce(IReadOnlyList<RoadSection> sections)
    {
        ArgumentNullException.ThrowIfNull(sections);
        var lines = new Dictionary<int, Geometry>();
        var removed = new Dictionary<int, double>();
        var flat = new BufferParameters { EndCapStyle = EndCapStyle.Flat };
        foreach (var stage in sections.GroupBy(s => s.Stage))
        {
            var taken = new List<Geometry>();
            foreach (var s in stage.OrderBy(s => ClassOrder(s.RoadClass)).ThenByDescending(s => s.ObjectId))
            {
                var projected = Laea3035.Project(s.Geometry);
                var near = taken.Where(b => b.EnvelopeInternal.Intersects(projected.EnvelopeInternal) && b.Intersects(projected)).ToList();
                if (near.Count == 0)
                {
                    lines[s.ObjectId] = s.Geometry;
                    removed[s.ObjectId] = 0;
                }
                else
                {
                    var rest = ToLonLat(OverlayNGRobust.Overlay(projected, OverlayNGRobust.Union(near), SpatialFunction.Difference));
                    lines[s.ObjectId] = rest;
                    removed[s.ObjectId] = Math.Max(0, RoadLength.Metres(s.Geometry) - RoadLength.Metres(rest));
                }

                var buffer = projected.Buffer(OverlapMetres, flat);
                taken.Add(buffer);
            }
        }

        return (lines, removed);
    }

    private static int ClassOrder(string roadClass) =>
        RoadProgrammeSource.Classes.Select((c, i) => (c, i)).First(x => x.c == roadClass).i;

    /// <summary>A copy of an EPSG:3035 geometry in longitude/latitude.</summary>
    public static Geometry ToLonLat(Geometry projected)
    {
        ArgumentNullException.ThrowIfNull(projected);
        var copy = projected.Copy();
        copy.Apply(new InverseFilter());
        copy.GeometryChanged();
        return copy;
    }

    private sealed class InverseFilter : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq)
        {
            for (var i = 0; i < seq.Count; i++)
            {
                var (lon, lat) = Laea3035.Inverse(seq.GetX(i), seq.GetY(i));
                seq.SetX(i, lon);
                seq.SetY(i, lat);
            }
        }
    }

    /// <summary>
    /// A value for every UAT of the geography and every indicator (0 where no section runs), then each county's sum and the
    /// country's; km rounded to the metre.
    /// </summary>
    public static List<Observation> Observations(
        IReadOnlyDictionary<string, Dictionary<(string Stage, string Class), double>> metres, IReadOnlyList<IndicatorDefinition> indicators,
        GeographyReference geography, string period)
    {
        ArgumentNullException.ThrowIfNull(metres);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(geography);
        var ids = indicators.Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
        var observations = new List<Observation>();
        var countyKm = new Dictionary<(string County, string Indicator), double>();
        foreach (var uat in geography.AtLevel(GeoLevels.Lau).OrderBy(u => u.Id, StringComparer.Ordinal))
        {
            var byKey = metres.GetValueOrDefault(uat.Id) ?? [];
            var values = new Dictionary<string, double>(StringComparer.Ordinal);
            foreach (var ((stage, roadClass), m) in byKey)
            {
                Add(values, IndicatorId(stage, null), m / 1000);
                Add(values, IndicatorId(stage, roadClass), m / 1000);
            }

            foreach (var id in ids.Order(StringComparer.Ordinal))
            {
                var km = Math.Round(values.GetValueOrDefault(id), 3, MidpointRounding.AwayFromZero);
                observations.Add(new Observation(id, uat.Id, period, km));
                if (uat.ParentId is { } county)
                {
                    Add(countyKm, (county, id), km);
                }
            }
        }

        foreach (var ((county, id), km) in countyKm.OrderBy(c => c.Key.County, StringComparer.Ordinal).ThenBy(c => c.Key.Indicator, StringComparer.Ordinal))
        {
            observations.Add(new Observation(id, county, period, Math.Round(km, 3, MidpointRounding.AwayFromZero)));
        }

        foreach (var id in ids.Order(StringComparer.Ordinal))
        {
            var sum = countyKm.Where(c => c.Key.Indicator == id).Sum(c => Math.Round(c.Value, 3, MidpointRounding.AwayFromZero));
            observations.Add(new Observation(id, geography.CountryCode, period, Math.Round(sum, 3, MidpointRounding.AwayFromZero)));
        }

        return observations;
    }

    private static void Add<TKey>(Dictionary<TKey, double> map, TKey key, double value)
        where TKey : notnull =>
        map[key] = map.GetValueOrDefault(key) + value;

    /// <summary>Sections with km outside every UAT (beyond the border or in a gap between polygons), or more km inside than drawn (polygons overlapping).</summary>
    public static void ReportOutside(IReadOnlyList<RoadSection> sections, ClipResult clip, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(sections);
        ArgumentNullException.ThrowIfNull(clip);
        ArgumentNullException.ThrowIfNull(issues);
        var outside = sections
            .Select(s => (Section: s, Km: (clip.TotalMetres[s.ObjectId] - clip.InsideMetres[s.ObjectId] - clip.CountedOnceMetres[s.ObjectId]) / 1000))
            .ToList();
        var far = outside.Where(o => o.Km >= OutsideReportKm).ToList();
        if (far.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                    $"{far.Count} road programme sections run partly outside every UAT ({far.Sum(o => o.Km):0.00} km left out of the km per place): {string.Join("; ", far.Select(o => $"{o.Section.ObjectId} ({o.Section.Road ?? o.Section.Category}, {o.Section.Stage}): {o.Km:0.00} of {clip.TotalMetres[o.Section.ObjectId] / 1000:0.00} km"))}"),
                RoadProgrammeSource.LayerUrl);
        }

        var once = sections.Where(s => clip.CountedOnceMetres[s.ObjectId] >= OutsideReportKm * 1000).ToList();
        if (once.Count > 0)
        {
            issues.Info("value.counted_once", string.Create(CultureInfo.InvariantCulture,
                    $"{once.Count} road programme sections are drawn partly over another section of the same stage; those parts ({sections.Sum(s => clip.CountedOnceMetres[s.ObjectId]) / 1000:0.00} km in all) count once, for the other section: {string.Join("; ", once.Select(s => $"{s.ObjectId} ({s.Road ?? s.Category}, {s.Stage}): {clip.CountedOnceMetres[s.ObjectId] / 1000:0.00} of {clip.TotalMetres[s.ObjectId] / 1000:0.00} km"))}"),
                RoadProgrammeSource.LayerUrl);
        }

        var twice = outside.Where(o => o.Km < -OutsideReportKm).ToList();
        if (twice.Count > 0)
        {
            issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture,
                    $"{twice.Count} road programme sections measure more inside the UATs than drawn (UAT polygons overlap): {string.Join("; ", twice.Select(o => $"{o.Section.ObjectId}: {-o.Km:0.00} km"))}"),
                RoadProgrammeSource.LayerUrl);
        }
    }

    /// <summary>One section drawn over another for about <paramref name="Km"/> km (measured along <paramref name="First"/>).</summary>
    public sealed record Overlap(int First, int Second, double Km);

    /// <summary>
    /// Pairs of sections drawn within <see cref="OverlapMetres"/> of each other over at least <see cref="OverlapReportKm"/>:
    /// points every <see cref="OverlapStepMetres"/> along each line (on EPSG:3035, enough for a check) near the other line.
    /// </summary>
    public static List<Overlap> Overlaps(IReadOnlyList<RoadSection> sections)
    {
        ArgumentNullException.ThrowIfNull(sections);
        var projected = sections.Select(s => (s.ObjectId, Line: Laea3035.Project(s.Geometry))).ToList();
        var tree = new STRtree<int>();
        for (var i = 0; i < projected.Count; i++)
        {
            tree.Insert(projected[i].Line.EnvelopeInternal, i);
        }

        tree.Build();
        var distances = new Dictionary<int, IndexedFacetDistance>();
        var near = new Dictionary<(int, int), int>();
        for (var i = 0; i < projected.Count; i++)
        {
            var line = projected[i].Line;
            for (var part = 0; part < line.NumGeometries; part++)
            {
                var indexed = new LengthIndexedLine(line.GetGeometryN(part));
                var length = line.GetGeometryN(part).Length;
                for (var at = OverlapStepMetres / 2; at < length; at += OverlapStepMetres)
                {
                    var c = indexed.ExtractPoint(at);
                    var box = new Envelope(c.X - OverlapMetres, c.X + OverlapMetres, c.Y - OverlapMetres, c.Y + OverlapMetres);
                    foreach (var j in tree.Query(box))
                    {
                        if (j <= i)
                        {
                            continue;
                        }

                        if (!distances.TryGetValue(j, out var distance))
                        {
                            distances[j] = distance = new IndexedFacetDistance(projected[j].Line);
                        }

                        if (distance.Distance(new Point(c)) <= OverlapMetres)
                        {
                            near[(i, j)] = near.GetValueOrDefault((i, j)) + 1;
                        }
                    }
                }
            }
        }

        return [.. near
            .Select(p => new Overlap(projected[p.Key.Item1].ObjectId, projected[p.Key.Item2].ObjectId, p.Value * OverlapStepMetres / 1000))
            .Where(o => o.Km >= OverlapReportKm)
            .OrderByDescending(o => o.Km)];
    }

    public static void ReportOverlaps(IReadOnlyList<RoadSection> sections, IReadOnlyList<Overlap> overlaps, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(sections);
        ArgumentNullException.ThrowIfNull(overlaps);
        ArgumentNullException.ThrowIfNull(issues);
        if (overlaps.Count == 0)
        {
            return;
        }

        var byId = sections.ToDictionary(s => s.ObjectId);
        var same = overlaps.Where(o => byId[o.First].Stage == byId[o.Second].Stage).ToList();
        issues.Warning("geo.overlap", string.Create(CultureInfo.InvariantCulture,
                $"{overlaps.Count} pairs of road programme sections are drawn over each other for {OverlapReportKm} km or more ({same.Count} pairs in the same stage, about {same.Sum(o => o.Km):0.0} km, counted once in that stage's km; the overlay shows both as drawn): {string.Join("; ", overlaps.Select(o => $"{o.First} ({byId[o.First].Stage}) and {o.Second} ({byId[o.Second].Stage}): about {o.Km:0.0} km"))}"),
            RoadProgrammeSource.LayerUrl);
    }
}
