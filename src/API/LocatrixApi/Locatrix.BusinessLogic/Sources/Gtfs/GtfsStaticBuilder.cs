using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>A served stop of one feed and the UAT whose polygon covers it.</summary>
public sealed record GtfsPlacedStop(string SourceId, GtfsStopService Stop, string Uat);

/// <summary>
/// City public transport from the static GTFS feeds a <c>gtfs-static</c> spec lists (ADR-0054). Each feed is read in one
/// pass (<see cref="GtfsFeed.Read"/>); its served stops are placed in UATs by point-in-polygon on the pack's lowest-level polygons (Romania: ANCPI's UAT polygons),
/// as the railway stations are (<see cref="LowestLevelPlacing"/>). Per UAT: stops, routes and average weekday departures. Only
/// UATs with at least one placed stop get values: a UAT without a feed has no value, never 0. County and national
/// values add up those UATs; where not every UAT of the county (or country) has a value they carry a coverage-gap flag
/// (ADR-0027) and are never ranked. A feed whose calendar ended before the build date is not counted (a warning). A
/// calendar over ten years is averaged over a window from the build date (<see cref="GtfsCalendarSpan"/>,
/// <c>gtfs.calendar-clipped</c>, and said in the feed's note).
/// </summary>
public sealed class GtfsStaticBuilder(GtfsStaticSpec spec, LowestLevelPlacing placing, TimeProvider clock) : IDatasetBuilder
{
    /// <summary>The flag of a county or national value that adds up only the UATs with a feed (labelled by the spec).</summary>
    public const string PartialFlag = "feed_places_only";

    public static readonly IReadOnlyList<string> DerivedLevels = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Stops = new(
        "transit_stops", "Public transport stops",
        "Stops in the place, from the public transport timetables (GTFS) read, where at least one trip calls on at least one day of the timetable's calendar. The platforms of one station count as one stop; the two sides of a street usually count as two.",
        "stops", Aggregation.Sum, 0, DerivedLevels);

    public static readonly IndicatorDefinition Routes = new(
        "transit_routes", "Public transport routes",
        "Routes of the public transport timetables (GTFS) read with at least one trip calling at a stop in the place on at least one day of the timetable's calendar. A county or national value counts each route once, not once per municipality.",
        "routes", Aggregation.None, 0, []);

    public static readonly IndicatorDefinition DeparturesPerWeekday = new(
        "transit_departures_weekday", "Public transport departures per weekday",
        "Trips leaving the place's stops on an average Monday–Friday of the timetable's calendar, summed over its stops (a trip leaving two of them counts twice). The last stop of a trip and stops without pick-up are not departures.",
        "departures", Aggregation.Sum, 1, DerivedLevels);

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [Stops.Id, Routes.Id, DeparturesPerWeekday.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var today = DateOnly.FromDateTime(clock.GetLocalNow().DateTime);
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var placed = new List<GtfsPlacedStop>();
        var notes = new List<string>();
        var sourceIds = new List<string>();
        var urls = new List<string>();
        DateTimeOffset? retrieved = null;
        string? modified = null;
        foreach (var feed in spec.Feeds)
        {
            var file = await context.Raw.GetAsync(feed.Source.Id, feed.Url, ct);
            retrieved = retrieved is { } r && r > file.RetrievedAt ? r : file.RetrievedAt;
            modified = Later(modified, file.LastModified);
            GtfsFeedService service;
            await using (var stream = file.OpenRead())
            {
                try
                {
                    service = GtfsFeed.Read(stream, today);
                }
                catch (Exception ex) when (ex is InvalidDataException or FormatException)
                {
                    // A broken feed file (a missing column, or an unclosed quote the CSV reader refuses) fails the
                    // dataset with the feed named.
                    throw new InvalidDataException($"GTFS feed {feed.Url}: {ex.Message}", ex);
                }
            }

            context.RowsRead += service.StopTimesRead;
            var name = feed.Source.Name;
            if (service.To < today)
            {
                context.Issues.Warning("gtfs.expired",
                    string.Create(CultureInfo.InvariantCulture,
                        $"{name}: the feed's calendar ended on {service.To:yyyy-MM-dd}, before the build date {today:yyyy-MM-dd}; its {service.Stops.Count} stops are not counted (its places have no value) until the feed is renewed."),
                    feed.Url);
                notes.Add(string.Create(CultureInfo.InvariantCulture, $"Not counted: {name}, whose calendar ended on {service.To:yyyy-MM-dd}."));
                continue;
            }

            sourceIds.Add(feed.Source.Id);
            urls.Add(feed.Url);
            if (service.Clipped is { } span)
            {
                context.Issues.Info(GtfsCalendarSpan.IssueCode, span.Message(name), feed.Url);
            }

            ReportLeftOut(context.Issues, name, feed.Url, service);
            var outside = new List<GtfsStopService>();
            foreach (var stop in service.Stops)
            {
                if (locator.Find(factory.CreatePoint(new Coordinate(stop.Longitude, stop.Latitude))) is { } uat)
                {
                    placed.Add(new GtfsPlacedStop(feed.Source.Id, stop, uat.Id));
                }
                else
                {
                    outside.Add(stop);
                }
            }

            if (outside.Count > 0)
            {
                context.Issues.Info("geo.outside", string.Create(CultureInfo.InvariantCulture,
                    $"{name}: {outside.Count} of {service.Stops.Count} served stops lie outside every UAT polygon and are in no count ({outside.Sum(s => s.DeparturesPerWeekday):0.#} departures per weekday): {Listed(outside.Select(s => $"{s.Name} ({s.Key})"))}."), feed.Url);
            }

            notes.Add(service.Clipped is { } clipped
                ? string.Create(CultureInfo.InvariantCulture,
                    $"{name}: calendar from {service.From:yyyy-MM-dd} to {service.To:yyyy-MM-dd} ({service.Weekdays} Monday–Friday dates) of a calendar that runs from {clipped.FeedFrom:yyyy-MM-dd} to {clipped.FeedTo:yyyy-MM-dd}: {clipped.Why}.")
                : string.Create(CultureInfo.InvariantCulture,
                    $"{name}: calendar from {service.From:yyyy-MM-dd} to {service.To:yyyy-MM-dd} ({service.Weekdays} Monday–Friday dates)."));
        }

        var period = today.Year.ToString("D4", CultureInfo.InvariantCulture);
        var observations = Aggregate(placed, context.Geography, period);
        var items = spec.Items ? StopItems(placed, period) : null;
        if (items is { Count: > 0 })
        {
            context.Issues.Info("gtfs.items", string.Create(CultureInfo.InvariantCulture,
                $"{items.Sum(e => e.Items.Count):N0} stops listed behind the stop counts of {items.Count:N0} UATs; routes and departures have no list."));
        }

        var draft = new DatasetDraft(
            spec.DatasetId,
            spec.Title,
            spec.Description,
            spec.Category,
            spec.Tags,
            [.. sourceIds, .. CountryPacks.LowestLevelPolygonsOf(context.Country).SourceIds],
            TemporalResolution.Snapshot,
            "At every data update (the timetables are read again)",
            [Stops, Routes, DeparturesPerWeekday],
            urls,
            retrieved ?? DateTimeOffset.UtcNow,
            modified,
            [
                .. notes, string.Create(CultureInfo.InvariantCulture, $"The period {period} is the year of the data update that read the timetables."), .. spec.Notes,
                .. items is { Count: > 0 } ? [ItemsNote] : Array.Empty<string>(),
            ],
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [PartialFlag] = spec.PartialLabel },
            CoverageGapFlags: [PartialFlag]);
        return new DatasetBuildOutput(draft, observations, items is { Count: > 0 } ? items : null);
    }

    /// <summary>The note of a dataset that lists its stops (ADR-0083).</summary>
    public const string ItemsNote =
        "The list behind each municipality's stop count gives the stops counted, by their name in the timetable, with the agencies whose routes call there. Routes and departures have no list.";

    /// <summary>
    /// The stops behind each UAT's <see cref="Stops"/> value (ADR-0083): one record per placed stop, named as the feed
    /// names it, its reference the feed's source id and the stop's key ("gtfs-ro-sibiu:123"), the agencies whose routes
    /// call there as its operator. Only UATs: county and national values are their sums.
    /// </summary>
    public static List<ItemEntry> StopItems(IReadOnlyList<GtfsPlacedStop> placed, string period)
    {
        ArgumentNullException.ThrowIfNull(placed);
        return [.. placed
            .GroupBy(p => p.Uat, StringComparer.Ordinal)
            .Select(g => new ItemEntry(Stops.Id, g.Key, period, [.. g.Select(StopItem)]))];
    }

    private static CountedItem StopItem(GtfsPlacedStop p) => new(
        p.Stop.Name.Length > 0 ? p.Stop.Name : null,
        p.Stop.Agencies is { Count: > 0 } agencies ? new Dictionary<string, string>(StringComparer.Ordinal) { [ItemFields.Operator] = string.Join("; ", agencies) } : null,
        Ref: $"{p.SourceId}:{p.Stop.Key}");

    /// <summary>
    /// The three indicators for every UAT with at least one placed stop, and for the counties and the country those UATs
    /// lie in: stops and departures summed, routes counted once each (by feed and route id). A county or national value
    /// carries <see cref="PartialFlag"/> unless every UAT under it has a value.
    /// </summary>
    public static List<Observation> Aggregate(IReadOnlyList<GtfsPlacedStop> placed, GeographyReference geography, string period)
    {
        ArgumentNullException.ThrowIfNull(placed);
        ArgumentNullException.ThrowIfNull(geography);
        var observations = new List<Observation>();
        var byUat = placed.GroupBy(p => p.Uat, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal).ToList();
        foreach (var uat in byUat)
        {
            Add(uat.Key, [.. uat], null);
        }

        var uatsPerCounty = geography.AtLevel(GeoLevels.Lau).GroupBy(e => e.ParentId ?? "", StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        var byCounty = byUat.GroupBy(g => geography.Matcher.ById(g.Key)?.ParentId, StringComparer.Ordinal)
            .Where(g => g.Key is not null).OrderBy(g => g.Key, StringComparer.Ordinal);
        foreach (var county in byCounty)
        {
            var complete = county.Count() == uatsPerCounty.GetValueOrDefault(county.Key!);
            Add(county.Key!, [.. county.SelectMany(g => g)], complete ? null : PartialFlag);
        }

        if (byUat.Count > 0)
        {
            var complete = byUat.Count == uatsPerCounty.Values.Sum();
            Add(geography.CountryCode, placed, complete ? null : PartialFlag);
        }

        return observations;

        void Add(string geoId, IReadOnlyList<GtfsPlacedStop> stops, string? flag)
        {
            var routes = stops.SelectMany(s => s.Stop.Routes.Select(r => (s.SourceId, r))).Distinct().Count();
            var departures = Math.Round(stops.Sum(s => s.Stop.DeparturesPerWeekday), 1, MidpointRounding.AwayFromZero);
            observations.Add(new Observation(Stops.Id, geoId, period, stops.Count, flag));
            observations.Add(new Observation(Routes.Id, geoId, period, routes, flag));
            observations.Add(new Observation(DeparturesPerWeekday.Id, geoId, period, departures, flag));
        }
    }

    private static void ReportLeftOut(IssueLog issues, string name, string url, GtfsFeedService service)
    {
        if (service.TripsWithoutService > 0)
        {
            issues.Warning("gtfs.trip-without-service", string.Create(CultureInfo.InvariantCulture,
                $"{name}: {service.TripsWithoutService} of {service.TripsRead} trips name a service_id that neither calendar.txt nor calendar_dates.txt defines; they are not counted."), url);
        }

        if (service.TripsNoDay > 0)
        {
            issues.Info("gtfs.trip-no-day", string.Create(CultureInfo.InvariantCulture,
                $"{name}: {service.TripsNoDay} of {service.TripsRead} trips run on no date of the calendar; they are not counted."), url);
        }

        if (service.StopTimesUnknown > 0)
        {
            issues.Warning("gtfs.stop-time-unknown", string.Create(CultureInfo.InvariantCulture,
                $"{name}: {service.StopTimesUnknown} of {service.StopTimesRead} rows of stop_times.txt name a trip or stop the feed does not define; they are not counted."), url);
        }

        if (service.StopsWithoutPosition.Count > 0)
        {
            issues.Warning("gtfs.stop-without-position", string.Create(CultureInfo.InvariantCulture,
                $"{name}: {service.StopsWithoutPosition.Count} served stops have no usable coordinates and are in no count: {Listed(service.StopsWithoutPosition)}."), url);
        }
    }

    private static string Listed(IEnumerable<string> items)
    {
        var list = items.ToList();
        return list.Count <= 20 ? string.Join("; ", list) : string.Join("; ", list.Take(20)) + $"; and {list.Count - 20} more";
    }

    private static string? Later(string? current, string? lastModified)
    {
        if (lastModified is null || !DateTimeOffset.TryParse(lastModified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date))
        {
            return current;
        }

        var text = date.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        return current is null || string.CompareOrdinal(text, current) > 0 ? text : current;
    }
}
