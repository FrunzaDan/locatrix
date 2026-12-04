using System.Globalization;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>An OSM element reduced to a point, with the UAT (municipality) it lies in; null when it lies in none.</summary>
public sealed record LocatedPoi(OsmPoi Poi, GeoEntity? Uat);

/// <summary>The POIs of one extract, located in the UATs, shared by the OSM overlays and datasets of one build.</summary>
public sealed record OsmPoiSnapshot(
    RawFile File, OsmPbfHeader Header, IReadOnlyList<LocatedPoi> Pois, IReadOnlyList<OsmUnplaced> Unplaced, IReadOnlyList<BuildIssue> UatIssues)
{
    /// <summary>"2026-12-01": the day of the data in the extract (the replication timestamp, UTC).</summary>
    public string SnapshotDate => Header.ReplicationTimestamp?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        ?? throw new InvalidDataException("The OSM extract does not state the time of its data.");

    public string SnapshotTime => Header.ReplicationTimestamp!.Value.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);

    public IEnumerable<LocatedPoi> Where(Func<IReadOnlyDictionary<string, string>, bool> filter) => Pois.Where(p => filter(p.Poi.Tags));
}

/// <summary>
/// Reads Geofabrik's daily Romania extract of OpenStreetMap once per build (three passes, about 25 s) for every
/// OSM-based artifact (ADR-0018), and finds each point's UAT in ANCPI's full-resolution polygons. The extract carries no
/// user names or ids (Geofabrik's public files leave them out); only the tags the builders publish leave this class.
/// </summary>
public sealed class OsmPoiSource(UatBoundaryBuilder uats) : IDisposable
{
    public const string ExtractUrl = "https://download.geofabrik.de/europe/romania-latest.osm.pbf";
    public const string RawSource = "geofabrik";

    private readonly SemaphoreSlim gate = new(1, 1);
    private (string Key, OsmPoiSnapshot Snapshot, IReadOnlyList<RawRequest> Requests)? cached;

    /// <summary>The tag filters of the <c>osm-count</c> spec files (ADR-0036); the layers built on them use the same filters.</summary>
    private static readonly Lazy<OsmTagFilter[]> SpecFilters = new(() =>
        [.. Specs.DatasetSpecs.Embedded.OsmCounts.SelectMany(s => s.Indicators).Select(i => i.Filter)]);

    /// <summary>
    /// Everything any OSM artifact reads: pharmacies, public-transport stops, platforms and stations, and the elements
    /// of every <c>osm-count</c> spec (hospitals, schools, fuel stations…).
    /// </summary>
    public static bool Wanted(OsmTags tags)
    {
        if (OsmPharmacies.Matches(tags) || OsmTransportStops.Matches(tags))
        {
            return true;
        }

        foreach (var filter in SpecFilters.Value)
        {
            if (filter.Matches(tags))
            {
                return true;
            }
        }

        return false;
    }

    public async Task<OsmPoiSnapshot> LoadAsync(IRawStore raw, GeographyReference geography, CancellationToken ct)
    {
        var file = await raw.GetAsync(RawSource, ExtractUrl, ct);
        var key = $"{file.Sha256}|{geography.Edition}";
        await gate.WaitAsync(ct);
        try
        {
            if (cached is { } hit && hit.Key == key)
            {
                // The UAT polygon requests were made by the step that filled the cache: this step's fingerprint needs them too (ADR-0038).
                RawRequestLog.Current?.AddShared(hit.Requests);
                return hit.Snapshot;
            }

            var mark = RawRequestLog.Current?.Count ?? 0;
            var result = OsmPoiExtract.Extract(() => new BufferedStream(File.OpenRead(file.Path), 1 << 20), Wanted);
            var uatIssues = new IssueLog();
            var polygons = await uats.LoadAsync(geography, uatIssues, ct);
            if (uatIssues.HasErrors)
            {
                throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
            }

            var locator = new UatLocator(polygons, geography);
            var located = result.Pois.Select(p => new LocatedPoi(p, locator.Find(p.Location))).ToList();
            var snapshot = new OsmPoiSnapshot(file, result.Header, located, result.Unplaced, uatIssues.Issues);
            cached = (key, snapshot, RawRequestLog.Current?.Since(mark) ?? []);
            return snapshot;
        }
        finally
        {
            gate.Release();
        }
    }

    public void Dispose() => gate.Dispose();
}

/// <summary>Point-in-polygon over the UAT polygons (STR-tree of prepared geometries).</summary>
public sealed class UatLocator
{
    private readonly STRtree<(GeoEntity Uat, IPreparedGeometry Polygon)> index = new();

    public UatLocator(IReadOnlyDictionary<string, Geometry> polygons, GeographyReference geography)
    {
        foreach (var (id, polygon) in polygons.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            if (geography.Matcher.ById(id) is { } uat)
            {
                index.Insert(polygon.EnvelopeInternal, (uat, PreparedGeometryFactory.Prepare(polygon)));
            }
        }

        index.Build();
    }

    /// <summary>The UAT whose polygon covers the point (the lowest id on a shared border); null outside every UAT.</summary>
    public GeoEntity? Find(Point point) => index.Query(point.EnvelopeInternal)
        .Where(c => c.Polygon.Covers(point))
        .Select(c => c.Uat)
        .OrderBy(u => u.Id, StringComparer.Ordinal)
        .FirstOrDefault();
}
