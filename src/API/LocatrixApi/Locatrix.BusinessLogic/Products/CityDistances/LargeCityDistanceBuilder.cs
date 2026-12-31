using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Products.CityDistances;

/// <summary>
/// The straight-line distance of each lowest-level place from the nearest large city, and which city that is (ADR-0146).
/// The country pack says from how many residents a city is large (<see cref="LargeCityRule"/>); the cities are found in the
/// published census residents, and distances run between the published place centres (ADR-0105). A place without a centre
/// has no value and is reported.
/// </summary>
public sealed class LargeCityDistanceBuilder(ICountryPack pack) : ICountryFileBuilder
{
    /// <summary>The dataset's id without its country.</summary>
    public const string LocalId = "large-city-distance";

    public const string DistanceId = "large_city_distance_km";
    public const string NearestId = "nearest_large_city";

    /// <summary>Warning: places without a centre, and so without a distance.</summary>
    public const string NoCentreCode = "derived.no-centre";

    /// <summary>Warning: places whose residents are not known, which could therefore not be a large city.</summary>
    public const string NoResidentsCode = "derived.no-residents";

    /// <summary>Info: the large cities found and how many places lie nearest to each.</summary>
    public const string CitiesCode = "derived.large-cities";

    public string DatasetId { get; } = CountryIds.Of(pack.Code, LocalId);

    public IReadOnlyCollection<string> IndicatorIds => [DistanceId, NearestId];

    public IReadOnlyList<string> InputDatasetIds { get; } = pack.LargeCities is { } rule ? [rule.Residents.DatasetId] : [];

    public string FileStepId => PlaceCentresStep.StepId;

    public string FilePath => PlaceCentresStep.FileOf(pack.Code);

    public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues) =>
        throw new NotSupportedException($"{DatasetId} also reads {FilePath}.");

    public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, byte[] file, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(inputs);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var rule = pack.LargeCities ?? throw new InvalidDataException($"{pack.Name} does not say what a large city is.");
        var census = inputs.TryGetValue(rule.Residents.DatasetId, out var found)
            ? found : throw new InvalidDataException($"Input dataset {rule.Residents.DatasetId} is not published; nothing to compute from.");
        if (census.Info.Status == DatasetStatus.Stale)
        {
            issues.Warning("derived.input-stale", $"Input {census.Info.Id} failed to build this time; its previous version {census.Info.Version} is used.", census.Info.Id);
        }

        var centres = JsonSerializer.Deserialize<PlaceCentresArtifact>(file, PublishedJson.Compact)
            ?? throw new InvalidDataException($"{FilePath} is empty.");
        ContractVersion.Check(centres.SchemaVersion, FilePath);
        var residents = census.Observations.Where(o => o.IndicatorId == rule.Residents.IndicatorId && o.Period == rule.Period)
            .ToDictionary(o => o.GeoId, o => o.Value, StringComparer.Ordinal);
        var places = geography.AtLevel(centres.Level).OrderBy(p => p.Id, StringComparer.Ordinal).ToList();
        Report(NoResidentsCode, places.Where(p => !residents.ContainsKey(p.Id)),
            $"have no residents in {census.Info.Id} for {rule.Period}, so they could not be counted as a large city", issues);
        var cities = LargeCities.Find(places, residents, centres.Centres, rule.AtLeast);

        var observations = new List<Observation>();
        var nearestTo = cities.ToDictionary(c => c.Code, _ => 0);
        foreach (var place in places)
        {
            if (centres.Centres.TryGetValue(place.Id, out var at))
            {
                var (city, km) = LargeCities.Nearest(at[0], at[1], cities);
                nearestTo[city.Code]++;
                observations.Add(new Observation(DistanceId, place.Id, rule.Period, Math.Round(km, 1, MidpointRounding.AwayFromZero)));
                observations.Add(new Observation(NearestId, place.Id, rule.Period, city.Code));
            }
        }

        Report(NoCentreCode, places.Where(p => !centres.Centres.ContainsKey(p.Id)), $"have no centre in {FilePath}, so no distance is published for them", issues);
        issues.Info(CitiesCode, string.Create(CultureInfo.InvariantCulture,
            $"{cities.Count} cities with at least {rule.AtLeast:N0} residents in {rule.Period}: {string.Join("; ", cities.Select(c => string.Create(CultureInfo.InvariantCulture, $"{c.Name} {c.Residents:N0} (nearest to {nearestTo[c.Code]:N0} places, itself included)")))}."));
        return new DatasetBuildOutput(Draft(rule, cities, census.Info, centres), observations);
    }

    private DatasetDraft Draft(LargeCityRule rule, IReadOnlyList<LargeCity> cities, DatasetInfo census, PlaceCentresArtifact centres)
    {
        var atLeast = rule.AtLeast.ToString("N0", CultureInfo.InvariantCulture);
        var grid = centres.Credits?.Sources ?? throw new InvalidDataException($"{FilePath} names no source; its values cannot be published without one.");
        return new DatasetDraft(
            DatasetId,
            "Distance from the nearest large city",
            $"How far each municipality is, in a straight line, from the nearest city with at least {atLeast} residents, and which city that is. Computed by {PublishedCredits.AppName} from the census: where people live on the 1 km² population grid, and how many live in each municipality.",
            Categories.Demographics, ["distance", "cities", "large city", "census", "uat"],
            [.. grid.Select(s => s.Id).Concat(census.SourceIds).Distinct(StringComparer.Ordinal)],
            TemporalResolution.Snapshot, "Every 10 years (census)",
            Indicators(cities),
            [.. grid.Select(s => s.Url).Concat(census.Provenance.SourceUrls).Distinct(StringComparer.Ordinal)],
            census.Provenance.RetrievedAt, census.Provenance.SourceUpdatedAt,
            [
                $"A large city has at least {atLeast} residents at the {rule.Period} census. There are {cities.Count.ToString(CultureInfo.InvariantCulture)}, the largest first: {string.Join(", ", cities.Select(c => c.Name))}.",
                "The limit is a choice. Smaller cities are not counted, so a place far from every large city can lie right beside a mid-sized one.",
                "The distance runs in a straight line between two points: for each place, the inhabited 1 km² square its residents live closest to on average. Roads, rivers and mountains are not taken into account, so the way by road is longer.",
                "A large city has the distance 0 and is its own nearest city, even when another large city is close by.",
                $"Computed by {PublishedCredits.AppName} from: {census.Id} (version {census.Version}); {PlaceCentresStep.StepId} (version {centres.Version}).",
            ],
            Licence: census.Licence);
    }

    /// <summary>The two indicators; the second's categories are the cities found. Neither has a better side.</summary>
    public static IReadOnlyList<IndicatorDefinition> Indicators(IReadOnlyList<LargeCity> cities)
    {
        ArgumentNullException.ThrowIfNull(cities);
        return
        [
            new IndicatorDefinition(DistanceId, "Distance from the nearest large city",
                "How many kilometres there are, in a straight line, from where the place's residents live to where those of the nearest large city live. A large city itself has 0.",
                "km", Aggregation.None, 1, []) with
            { Formula = "great-circle distance between the point the place's residents live closest to and the same point of the nearest large city" },
            new IndicatorDefinition(NearestId, "Nearest large city",
                "Which large city is nearest in a straight line. It is not always the one people go to for work, school or a hospital. A large city itself has its own name.",
                "category", Aggregation.None, 0, []) with
            { Categories = [.. cities.Select(c => new ValueCategory(c.Code, c.Name))] },
        ];
    }

    private static void Report(string code, IEnumerable<GeoEntity> places, string what, IssueLog issues)
    {
        var ids = places.Select(p => p.Id).ToList();
        if (ids.Count > 0)
        {
            issues.Warning(code, string.Create(CultureInfo.InvariantCulture, $"{ids.Count} places {what}: {string.Join(", ", ids.Take(20))}{(ids.Count > 20 ? ", …" : "")}."));
        }
    }
}
