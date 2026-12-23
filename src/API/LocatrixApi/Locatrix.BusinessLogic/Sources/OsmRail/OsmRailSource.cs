using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Sources.OsmRail;

/// <summary>
/// The railways of the country's OpenStreetMap extract (<see cref="ICountryPack.OsmExtractUrl"/>, the same stored file the
/// OSM datasets read), as a graph trains can be routed on. The extract is read once and the railways kept on disk
/// (<see cref="OsmRailNetwork"/>).
/// </summary>
/// <param name="cache">Keeps the railways between builds; null: the extract is read every time.</param>
public sealed class OsmRailSource(IEnumerable<ICountryPack> packs, IComputeCache? cache = null)
{
    /// <summary>
    /// What a metre of siding costs a route: a little more than the running line beside it. Stations stand on sidings too, so
    /// it only decides between tracks side by side.
    /// </summary>
    public const double SidingCost = 1.2;

    /// <summary>What a metre of yard or industrial track costs: a passenger train uses one only where there is no other way.</summary>
    public const double YardCost = 2;

    private readonly IReadOnlyList<ICountryPack> _packs = [.. packs];

    /// <summary>The address of the country's extract.</summary>
    public string ExtractUrl(string countryCode)
    {
        var country = CountryPacks.Of(_packs, countryCode);
        return country.OsmExtractUrl ?? throw new InvalidDataException($"{country.Name} has no OpenStreetMap extract.");
    }

    public async Task<OsmRailNetwork> LoadAsync(string countryCode, IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var file = await raw.GetAsync(OsmPoiSource.RawSource, ExtractUrl(countryCode), ct);
        return ReducedCache.GetOrCompute(cache, OsmRailNetwork.CacheArea(countryCode), OsmRailNetwork.CacheKey(file.Sha256),
            () => OsmRailNetwork.Extract(() => new BufferedStream(File.OpenRead(file.Path), 1 << 20)), issues);
    }

    /// <summary>The graph of the standard-gauge railways; narrow-gauge and tram-like lines carry no train of a national timetable.</summary>
    public static RailGraph MainGraph(OsmRailNetwork network) => new(network, CostOf);

    /// <summary>What a metre of a way costs a route; null for a way no train of the timetable can use.</summary>
    public static double? CostOf(OsmRailWay way)
    {
        ArgumentNullException.ThrowIfNull(way);
        return way switch
        {
            { Railway: not "rail" } or { Service: "disused" } => null,
            { Service: null or "crossover" } => 1,
            { Service: "siding" } => SidingCost,
            _ => YardCost,
        };
    }
}
