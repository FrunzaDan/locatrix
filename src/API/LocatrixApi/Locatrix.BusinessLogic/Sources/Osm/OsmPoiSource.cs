using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>An OSM element reduced to a point, with the UAT (municipality) it lies in; null when it lies in none.</summary>
public sealed record LocatedPoi(OsmPoi Poi, GeoEntity? Uat);

/// <summary>The POIs of one extract, located in the UATs, shared by the OSM overlays and datasets of one build.</summary>
/// <param name="Country">The country of the extract, whose lowest-level polygons located the POIs.</param>
public sealed record OsmPoiSnapshot(
    RawFile File, OsmPbfHeader Header, IReadOnlyList<LocatedPoi> Pois, IReadOnlyList<OsmUnplaced> Unplaced, IReadOnlyList<BuildIssue> UatIssues,
    ICountryPack Country)
{
    /// <summary>The extract's address (<see cref="ICountryPack.OsmExtractUrl"/>): a source URL of every OSM artifact.</summary>
    public string ExtractUrl => File.Url;

    /// <summary>Where the polygons the POIs were located in come from (<see cref="ILowestLevelPolygons.SourceUrl"/>).</summary>
    public string PolygonsUrl => CountryPacks.LowestLevelPolygonsOf(Country).SourceUrl;

    /// <summary>"2026-12-01": the day of the data in the extract (the replication timestamp, UTC).</summary>
    public string SnapshotDate => Header.ReplicationTimestamp?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
        ?? throw new InvalidDataException("The OSM extract does not state the time of its data.");

    public string SnapshotTime => Header.ReplicationTimestamp!.Value.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);

    public IEnumerable<LocatedPoi> Where(Func<IReadOnlyDictionary<string, string>, bool> filter) => Pois.Where(p => filter(p.Poi.Tags));
}

/// <summary>
/// Reads Geofabrik's daily extract of OpenStreetMap for the country (<see cref="ICountryPack.OsmExtractUrl"/>; Romania's
/// today) once per extract and set of filters (three passes, about 15 s; kept on disk, <see cref="OsmStoredExtract"/>) for every OSM-based artifact (ADR-0018), and finds each point's UAT in
/// the country's full-resolution polygons (<see cref="ICountryPack.LowestLevelPolygons"/>). The extract carries no user
/// names or ids (Geofabrik's public files leave them out); only the tags the builders publish leave this class.
/// </summary>
/// <param name="packs">The country packs: the geography's code picks the extract and the polygons.</param>
/// <param name="cache">Keeps the elements found between builds; null: the extract is read every time.</param>
public sealed class OsmPoiSource(IEnumerable<ICountryPack> packs, IComputeCache? cache = null) : IDisposable
{
    public const string RawSource = "geofabrik";

    private readonly IReadOnlyList<ICountryPack> packs = [.. packs];

    private readonly SemaphoreSlim gate = new(1, 1);
    private (string Key, OsmPoiSnapshot Snapshot, IReadOnlyList<RawRequest> Requests)? cached;

    /// <summary>The tag filters of the <c>osm-count</c> spec files (ADR-0036); the layers built on them use the same filters.</summary>
    private static readonly Lazy<OsmTagFilter[]> SpecFilters = new(() =>
        [.. DatasetSpecs.Embedded.Of<OsmCountSpec>().SelectMany(s => s.Indicators).Select(i => i.Filter)]);

    /// <summary>The filters elements are taken by, besides the pharmacies' and stops' own; they are in the cache key.</summary>
    public IReadOnlyList<OsmTagFilter> Filters { get; init; } = SpecFilters.Value;

    /// <summary>
    /// Everything any OSM artifact reads: pharmacies, public-transport stops, platforms and stations, and the elements
    /// of every <c>osm-count</c> spec (hospitals, schools, fuel stations…).
    /// </summary>
    private bool Wanted(OsmTags tags)
    {
        if (OsmPharmacies.Matches(tags) || OsmTransportStops.Matches(tags))
        {
            return true;
        }

        foreach (var filter in Filters)
        {
            if (filter.Matches(tags))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>The snapshot for this run; whether the extract was read or came from the disk cache goes to <paramref name="issues"/>.</summary>
    public async Task<OsmPoiSnapshot> LoadAsync(IRawStore raw, GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(geography);
        var country = CountryPacks.Of(packs, geography.CountryCode);
        var extractUrl = country.OsmExtractUrl ?? throw new InvalidDataException($"{country.Name} has no OpenStreetMap extract.");
        var file = await raw.GetAsync(RawSource, extractUrl, ct);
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
            var result = ReducedCache.GetOrCompute(cache, OsmStoredExtract.CacheArea(geography.CountryCode), OsmStoredExtract.CacheKey(file.Sha256, Filters),
                () => OsmStoredExtract.Of(OsmPoiExtract.Extract(() => new BufferedStream(File.OpenRead(file.Path), 1 << 20), Wanted)), issues).ToResult();
            var uatIssues = new IssueLog();
            var polygons = await CountryPacks.LowestLevelPolygonsOf(country).LoadAsync(geography, uatIssues, ct);
            if (uatIssues.HasErrors)
            {
                throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
            }

            var locator = new LowestLevelLocator(polygons, geography);
            var located = result.Pois.Select(p => new LocatedPoi(p, locator.Find(p.Location))).ToList();
            var snapshot = new OsmPoiSnapshot(file, result.Header, located, result.Unplaced, uatIssues.Issues, country);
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
