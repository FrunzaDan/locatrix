using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>
/// Railway stations with scheduled passenger trains and train calls per weekday per municipality (UAT), from the same
/// timetables and positions as the <c>ro-rail-stations</c> overlay (<see cref="RailStations"/>); county and national values
/// are sums of the UATs. The timetables cover the whole network of the operators read, so a UAT with no station gets 0.
/// One period: the timetable year ("2026-2027").
/// </summary>
public sealed class RailPerUatBuilder(LowestLevelPlacing placing) : IDatasetBuilder, IRomaniaSpecific
{
    public static readonly IndicatorDefinition Stations = new(
        "rail_stations", "Railway stations with passenger trains",
        "Railway stations and halts in the municipality where at least one passenger train of the timetable year is scheduled to stop (or starts or ends).",
        "stations", Aggregation.Sum, 0, OsmCountBuilder.DerivedLevels);

    public static readonly IndicatorDefinition CallsPerWeekday = new(
        "rail_train_calls_weekday", "Train calls per weekday",
        "Passenger trains stopping at the municipality's stations on an average Monday–Friday of the timetable year, summed over its stations (a train stopping at two of them counts twice).",
        "train calls", Aggregation.Sum, 1, OsmCountBuilder.DerivedLevels);

    public string DatasetId => "ro-rail-service";

    public IReadOnlyCollection<string> IndicatorIds => [Stations.Id, CallsPerWeekday.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var network = await RailStations.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = network.Summary.TrainsRead;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var placed = network.Stations
            .Where(s => s.Point is not null)
            .Select(s => (Station: s, Uat: locator.Find(factory.CreatePoint(new Coordinate(s.Point!.Longitude, s.Point.Latitude)))?.Id))
            .ToList();
        var outside = placed.Where(p => p.Uat is null).ToList();
        if (outside.Count > 0)
        {
            context.Issues.Info("geo.outside",
                $"{outside.Count} of {placed.Count} placed stations lie outside every UAT polygon (abroad) and are in no count: {string.Join("; ", outside.Select(o => o.Station.Name))}.",
                RailStations.StopsUrl);
        }

        var inUats = placed.Where(p => p.Uat is not null).Select(p => (p.Uat!, p.Station)).ToList();
        var observations = PerUat(inUats, context.Geography, network.Period);
        var items = Items(inUats, network.Period);
        observations.AddRange(LevelSums.Derive(observations, context.Geography, context.Issues, context.Country.StatisticsOffice));

        var draft = new DatasetDraft(
            DatasetId,
            "Railway stations and train calls per municipality",
            "Railway stations with scheduled passenger trains and the trains stopping there on an average weekday, per municipality (UAT), from the timetables of the railway operators published by Informatică Feroviară on data.gov.ro.",
            Categories.Transport,
            ["transport", "rail", "railway stations", "trains", "timetable", "uat"],
            [.. network.SourceIds, SourceRegistry.AncpiUat.Id, SirutaRegister.Source.Id],
            TemporalResolution.Snapshot,
            "Yearly (each December's new timetable)",
            [Stations, CallsPerWeekday],
            network.SourceUrls,
            network.RetrievedAt,
            network.SourceUpdatedAt,
            [
                .. RailStationsOverlayBuilder.Notes(network),
                string.Create(CultureInfo.InvariantCulture, $"The period {network.Period} is the timetable year."),
                "Each station is placed in a UAT by Locatrix with ANCPI's UAT polygons; a UAT with no station has 0 (the timetables cover the operators' whole network). County and national values are sums of the UATs (derived by Locatrix).",
                "Each count lists its stations as the timetables name them, with the operators whose trains call there; the train calls of a municipality list the same stations, each weighted by its calls on an average weekday.",
            ]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>Both indicators for every UAT of the geography (0 where no station lies), in the timetable year.</summary>
    public static List<Observation> PerUat(
        IEnumerable<(string Uat, RailStationService Station)> stations, GeographyReference geography, string period)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var byUat = stations.GroupBy(s => s.Uat, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => (Count: g.Count(), Calls: g.Sum(s => s.Station.TrainsPerWeekday)), StringComparer.Ordinal);
        var observations = new List<Observation>();
        foreach (var uat in geography.AtLevel(GeoLevels.Lau))
        {
            var (count, calls) = byUat.GetValueOrDefault(uat.Id);
            observations.Add(new Observation(Stations.Id, uat.Id, period, count));
            observations.Add(new Observation(CallsPerWeekday.Id, uat.Id, period, Math.Round(calls, 1, MidpointRounding.AwayFromZero)));
        }

        return observations;
    }

    /// <summary>
    /// The stations behind the counts (ADR-0083), at the UAT: one record per station for <c>rail_stations</c> (weight 1),
    /// and for <c>rail_train_calls_weekday</c> the same stations weighted by their calls on an average weekday, so the
    /// weights add up to the published value; a station with no weekday call has no record there. Name as the timetable
    /// writes it, its kind mark ("Hm.", "h."), the operators calling there; <c>Ref</c> is the timetable's station code.
    /// </summary>
    public static List<ItemEntry> Items(IEnumerable<(string Uat, RailStationService Station)> stations, string period)
    {
        ArgumentNullException.ThrowIfNull(stations);
        var entries = new List<ItemEntry>();
        foreach (var group in stations.GroupBy(s => s.Uat, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var ordered = group.Select(g => g.Station).OrderBy(s => s.Code, StringComparer.Ordinal).ToList();
            entries.Add(new ItemEntry(Stations.Id, group.Key, period, [.. ordered.Select(s => Item(s, null))]));
            var withCalls = ordered.Where(s => s.TrainsPerWeekday > 0).ToList();
            if (withCalls.Count > 0)
            {
                entries.Add(new ItemEntry(CallsPerWeekday.Id, group.Key, period, [.. withCalls.Select(s => Item(s, s.TrainsPerWeekday))]));
            }
        }

        return entries;
    }

    private static CountedItem Item(RailStationService station, double? weight)
    {
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        if (RailStations.KindMark(station.Name) is { } kind)
        {
            fields[ItemFields.Kind] = kind;
        }

        if (station.Operators.Count > 0)
        {
            fields[ItemFields.Operator] = string.Join(", ", station.Operators);
        }

        return new CountedItem(station.Name, fields.Count > 0 ? fields : null, Ref: station.Code, Weight: weight);
    }
}
