using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Infofer;

/// <summary>A station position of the exporter's <c>stops.geojson</c>, keyed by the timetable's station code.</summary>
public sealed record RailStopPoint(string Code, string Name, string Type, double Longitude, double Latitude);

/// <summary>One operator's timetable file as read, with the source (licence) it is published under.</summary>
public sealed record RailOperatorTimetable(string Operator, string SourceId, string Url, RailTimetableFile Timetable);

/// <summary>
/// A station served by at least one train of the timetable year: the operators whose trains call there, how many
/// trains call there in the year, and the average number of train calls on a Monday–Friday of the timetable.
/// </summary>
public sealed record RailStationService(
    string Code, string Name, IReadOnlyList<string> Operators, int Trains, double TrainsPerWeekday, RailStopPoint? Point);

/// <summary>The trains read and what was left out of the counts, for the build report.</summary>
public sealed record RailServiceSummary(
    int TrainsRead, int TrainsCounted, IReadOnlyList<string> ReplacementBuses, IReadOnlyList<string> WithoutCalendar,
    IReadOnlyList<string> UnknownCalendar, IReadOnlyList<string> NoRunningDay, IReadOnlyList<string> SeveralRoutes);

/// <summary>
/// Every served station with its coordinates (when found), and the timetable year. <c>Suspect</c>: the stretches whose
/// positions disagree with the railway length (<see cref="RailStations.SuspectStretches"/>), for the overlay's OSM check.
/// <c>Timetables</c>: the operators' files as read, for the timetable step (ADR-0051). <c>Positions</c>: every position of
/// the exporter's file by station code, also of points where no train stops, for the trains' tracks (ADR-0110).
/// </summary>
public sealed record RailNetwork(
    string Period,
    DateOnly ValidFrom,
    DateOnly ValidTo,
    int Weekdays,
    IReadOnlyList<string> Operators,
    IReadOnlyList<RailStationService> Stations,
    IReadOnlyList<string> SourceIds,
    IReadOnlyList<string> SourceUrls,
    DateTimeOffset RetrievedAt,
    string? SourceUpdatedAt,
    RailServiceSummary Summary,
    IReadOnlyList<(RailStopPoint From, RailStopPoint To, double RailKm, double StraightKm)>? Suspect = null,
    IReadOnlyList<RailOperatorTimetable>? Timetables = null,
    IReadOnlyDictionary<string, RailStopPoint>? Positions = null);

/// <summary>
/// The passenger railway stations of the current timetable year: the timetables of every operator Informatică Feroviară
/// publishes on data.gov.ro (organisation <c>sc-informatica-feroviara-sa</c>, one package per operator, one XML per
/// timetable year), joined by station code to the positions of the MIT-licensed data.gov.ro GTFS exporter
/// (<c>cfr.webgis.ro/stops.geojson</c>, whose <c>station_id</c> is the timetables' station code: the exporter writes its
/// GTFS <c>stop_id</c> from the XML's <c>CodStaOrigine</c> and takes its coordinates from this file). Shared by the
/// station overlay and the per-UAT dataset, which both report what this finds.
/// </summary>
public static partial class RailStations
{
    public const string Organisation = "sc-informatica-feroviara-sa";

    public const string OrganisationUrl = "https://data.gov.ro/organization/" + Organisation;

    /// <summary>The exporter's repository: its README asks users to link back to it.</summary>
    public const string ExporterUrl = "https://github.com/vasile/data.gov.ro-gtfs-exporter";

    /// <summary>The station positions at a fixed commit (last change 2024-12-28, "Adds new stops"), so a build is repeatable.</summary>
    public const string StopsUrl =
        "https://raw.githubusercontent.com/vasile/data.gov.ro-gtfs-exporter/736dfa2ff7129565114425fac219d622d0282118/cfr.webgis.ro/stops.geojson";

    public const string StopsRawSource = "gtfs-exporter";

    private const string RawSource = "data-gov-ro";

    /// <summary>A stretch whose straight line is longer than its railway length plus this many km has a misplaced end.</summary>
    public const double SuspectExcessKm = 2;

    private const int ListLimit = 40;

    [GeneratedRegex(@"(?<!\d)(?<from>20\d{2})\s*-\s*(?<to>20\d{2})(?!\d)")]
    private static partial Regex TimetableYearRegex();

    /// <summary>"Mers tren - Softrans 2026-2027", "trenuri_2026-2027_x.xml" → 2026 (the year the timetable starts); null otherwise.</summary>
    public static int? TimetableYear(string? text)
    {
        if (text is null)
        {
            return null;
        }

        foreach (Match match in TimetableYearRegex().Matches(text))
        {
            var from = int.Parse(match.Groups["from"].Value, CultureInfo.InvariantCulture);
            if (int.Parse(match.Groups["to"].Value, CultureInfo.InvariantCulture) == from + 1)
            {
                return from;
            }
        }

        return null;
    }

    /// <summary>"Mers tren - Softrans S.R.L." → "Softrans S.R.L.": the operator as data.gov.ro names its package.</summary>
    public static string OperatorName(string packageTitle)
    {
        ArgumentNullException.ThrowIfNull(packageTitle);
        var dash = packageTitle.IndexOf(" - ", StringComparison.Ordinal);
        return (dash >= 0 ? packageTitle[(dash + 3)..] : packageTitle).Trim();
    }

    /// <summary>Romanian comma-below letters for the legacy cedilla ones the timetables use ("Braşov" → "Brașov").</summary>
    public static string DisplayName(string name) =>
        name.Replace('ş', 'ș').Replace('Ş', 'Ș').Replace('ţ', 'ț').Replace('Ţ', 'Ț');

    /// <summary>
    /// Reads the exporter's stops file (GeoJSON points with <c>station_id</c>, <c>name</c>, <c>type</c>). A code listed
    /// twice keeps its first position; the repeated codes are returned in <paramref name="duplicates"/>.
    /// </summary>
    public static Dictionary<string, RailStopPoint> ParseStops(byte[] geojson, out List<string> duplicates)
    {
        using var doc = JsonDocument.Parse(geojson);
        var stops = new Dictionary<string, RailStopPoint>(StringComparer.Ordinal);
        duplicates = [];
        foreach (var f in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            var p = f.GetProperty("properties");
            var geometry = f.GetProperty("geometry");
            if (Text(p, "station_id") is not { Length: > 0 } code
                || Text(geometry, "type") != "Point"
                || geometry.GetProperty("coordinates") is not { ValueKind: JsonValueKind.Array } c || c.GetArrayLength() < 2)
            {
                throw new InvalidDataException("A stop without station_id or point coordinates in the exporter's stops file.");
            }

            var point = new RailStopPoint(code.Trim(), Text(p, "name") ?? "", Text(p, "type") ?? "", c[0].GetDouble(), c[1].GetDouble());
            if (!stops.TryAdd(point.Code, point))
            {
                duplicates.Add(point.Code);
            }
        }

        return stops;
    }

    /// <summary>
    /// The served stations of the timetables. Replacement buses, trains without a calendar or with a calendar entry other
    /// than "runs" (<c>Tip="Da"</c>), and trains whose calendar gives no day in the validity period are not counted (listed
    /// in the summary). A train's share of a weekday is the number of Monday–Friday dates of its timetable's validity on
    /// which its calendar says it runs, divided by the number of those dates; a station's trains per weekday is the sum of
    /// the shares of the trains that call there.
    /// </summary>
    public static (List<RailStationService> Stations, RailServiceSummary Summary) Aggregate(
        IReadOnlyList<RailOperatorTimetable> timetables, IReadOnlyDictionary<string, RailStopPoint> stops)
    {
        ArgumentNullException.ThrowIfNull(timetables);
        ArgumentNullException.ThrowIfNull(stops);
        var stations = new Dictionary<string, StationTotals>(StringComparer.Ordinal);
        List<string> buses = [], withoutCalendar = [], unknownCalendar = [], noDay = [], severalRoutes = [];
        var read = 0;
        var counted = 0;
        foreach (var (op, _, _, timetable) in timetables)
        {
            var weekdays = timetable.Weekdays().ToList();
            foreach (var train in timetable.Trains)
            {
                read++;
                var label = $"{train.Category} {train.Number} ({op})";
                if (train.IsReplacementBus)
                {
                    buses.Add(label);
                    continue;
                }

                if (train.Calendars.Count == 0)
                {
                    withoutCalendar.Add(label);
                    continue;
                }

                if (train.Calendars.Any(c => !c.Runs))
                {
                    unknownCalendar.Add(label);
                    continue;
                }

                if (!RunsAtAll(train, timetable))
                {
                    noDay.Add(label);
                    continue;
                }

                if (train.Routes > 1)
                {
                    severalRoutes.Add(label);
                }

                counted++;
                var share = WeekdayShare(train, weekdays);
                foreach (var call in train.Calls)
                {
                    if (!stations.TryGetValue(call.Code, out var totals))
                    {
                        stations[call.Code] = totals = new StationTotals();
                    }

                    totals.Names[call.Name] = totals.Names.GetValueOrDefault(call.Name) + 1;
                    totals.Operators.Add(op);
                    totals.Trains++;
                    totals.PerWeekday += share;
                }
            }
        }

        var list = stations
            .Select(s => new RailStationService(
                s.Key,
                DisplayName(s.Value.Names.OrderByDescending(n => n.Value).ThenBy(n => n.Key, StringComparer.Ordinal).First().Key),
                [.. s.Value.Operators.Order(StringComparer.Ordinal)],
                s.Value.Trains,
                Math.Round(s.Value.PerWeekday, 1, MidpointRounding.AwayFromZero),
                stops.GetValueOrDefault(s.Key)))
            .OrderBy(s => s.Code, StringComparer.Ordinal)
            .ToList();
        return (list, new RailServiceSummary(read, counted, buses, withoutCalendar, unknownCalendar, noDay, severalRoutes));
    }

    /// <summary>The share of a timetable's Monday–Friday dates on which a train runs: what it counts for on an average weekday.</summary>
    public static double WeekdayShare(RailTrain train, IReadOnlyList<DateOnly> weekdays)
    {
        ArgumentNullException.ThrowIfNull(train);
        ArgumentNullException.ThrowIfNull(weekdays);
        return weekdays.Count == 0 ? 0 : (double)weekdays.Count(train.RunsOn) / weekdays.Count;
    }

    /// <summary>Whether <see cref="Aggregate"/> counts a train: not a replacement bus, and with a calendar that gives it a day.</summary>
    public static bool Counts(RailTrain train, RailTimetableFile timetable)
    {
        ArgumentNullException.ThrowIfNull(train);
        ArgumentNullException.ThrowIfNull(timetable);
        return !train.IsReplacementBus && train.Calendars.Count > 0 && train.Calendars.All(c => c.Runs) && RunsAtAll(train, timetable);
    }

    private static bool RunsAtAll(RailTrain train, RailTimetableFile timetable)
    {
        for (var d = timetable.ValidFrom; d <= timetable.ValidTo; d = d.AddDays(1))
        {
            if (train.RunsOn(d))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// Stretches whose two ends are more than <see cref="SuspectExcessKm"/> further apart in a straight line than along the
    /// railway (<c>Km</c>): one of the two positions is off. Each pair of stations once, worst first.
    /// </summary>
    public static List<(RailStopPoint From, RailStopPoint To, double RailKm, double StraightKm)> SuspectStretches(
        IEnumerable<RailTrain> trains, IReadOnlyDictionary<string, RailStopPoint> stops)
    {
        ArgumentNullException.ThrowIfNull(trains);
        ArgumentNullException.ThrowIfNull(stops);
        var seen = new HashSet<(string, string)>();
        var suspect = new List<(RailStopPoint, RailStopPoint, double, double)>();
        foreach (var segment in trains.SelectMany(t => t.Segments))
        {
            var key = string.CompareOrdinal(segment.From, segment.To) < 0 ? (segment.From, segment.To) : (segment.To, segment.From);
            if (segment.Metres <= 0 || !seen.Add(key)
                || !stops.TryGetValue(segment.From, out var from) || !stops.TryGetValue(segment.To, out var to))
            {
                continue;
            }

            var railKm = segment.Metres / 1000.0;
            var straightKm = DistanceKm(from, to);
            if (straightKm > railKm + SuspectExcessKm)
            {
                suspect.Add((from, to, railKm, straightKm));
            }
        }

        return [.. suspect.OrderByDescending(s => s.Item4 - s.Item3)];
    }

    /// <summary>Great-circle distance on the mean Earth radius.</summary>
    public static double DistanceKm(RailStopPoint a, RailStopPoint b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        const double radius = 6371.0088;
        static double Rad(double degrees) => degrees * Math.PI / 180;
        var dLat = Rad(b.Latitude - a.Latitude);
        var dLon = Rad(b.Longitude - a.Longitude);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2))
                + (Math.Cos(Rad(a.Latitude)) * Math.Cos(Rad(b.Latitude)) * Math.Sin(dLon / 2) * Math.Sin(dLon / 2));
        return 2 * radius * Math.Asin(Math.Min(1, Math.Sqrt(h)));
    }

    /// <summary>
    /// A station name without the words for its kind ("h.", "hc.", "Hm.", "P.O.", "PM.", "P.mac.", "Gr.A") and bracketed
    /// notes, for comparing the timetable's name with the exporter's: "Sibiu Triaj Hm." and "Sibiu Triaj" are the same.
    /// </summary>
    public static string BaseName(string name)
    {
        var key = NameNormalizer.Key(BracketRegex().Replace(name ?? "", " "));
        var words = key.Split(' ', StringSplitOptions.RemoveEmptyEntries).ToList();
        while (words.Count > 1 && KindWords.Contains(words[^1]))
        {
            words.RemoveAt(words.Count - 1);
        }

        return string.Join(' ', words);
    }

    /// <summary>
    /// The word a timetable name ends with to say what the stop is, as written ("Sibiu Triaj Hm." → "Hm.", "Brașov h." →
    /// "h."); null for a name without one. The exporter's own <c>type</c> says only whether the stop is accessible.
    /// </summary>
    public static string? KindMark(string name)
    {
        var words = BracketRegex().Replace(name ?? "", " ").Trim().Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return words.Length > 1 && words[^1].Contains('.', StringComparison.Ordinal) && KindWords.Contains(NameNormalizer.Key(words[^1]))
            ? words[^1]
            : null;
    }

    private static readonly HashSet<string> KindWords = new(StringComparer.Ordinal)
    {
        "H", "HC", "HCV", "HM", "PO", "P", "O", "PM", "M", "MAC", "GR", "A", "B",
    };

    [GeneratedRegex(@"\([^)]*\)")]
    private static partial Regex BracketRegex();

    /// <summary>
    /// Finds the latest timetable year on data.gov.ro, reads every operator's file of that year and the station positions,
    /// and reports what is left out (operators without a file for the year, unknown licences, trains not counted,
    /// stations without a position, suspect positions, names that differ).
    /// </summary>
    public static async Task<RailNetwork> LoadAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var ckan = new CkanClient(raw, RawSource, "https://data.gov.ro");
        var packages = (await ckan.PackageSearchAsync("", $"organization:{Organisation}", 100, ct))
            .OrderBy(p => p.Name, StringComparer.Ordinal)
            .ToList();
        var xmls = packages
            .SelectMany(p => p.Resources
                .Where(r => Path.GetExtension(Uri.UnescapeDataString(r.Url)).Equals(".xml", StringComparison.OrdinalIgnoreCase))
                .Select(r => (Package: p, Resource: r, Year: TimetableYear(r.Name) ?? TimetableYear(Uri.UnescapeDataString(r.Url)))))
            .Where(x => x.Year is not null)
            .ToList();
        if (xmls.Count == 0)
        {
            throw new InvalidDataException($"No timetable XML with a year (YYYY-YYYY) in the packages of {Organisation}.");
        }

        var year = xmls.Max(x => x.Year!.Value);
        var period = string.Create(CultureInfo.InvariantCulture, $"{year}-{year + 1}");
        var timetables = new List<RailOperatorTimetable>();
        var sourceIds = new SortedSet<string>(StringComparer.Ordinal);
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        foreach (var package in packages)
        {
            var op = OperatorName(package.Title);
            var files = xmls.Where(x => x.Package == package && x.Year == year).Select(x => x.Resource).ToList();
            if (files.Count == 0)
            {
                var latest = xmls.Where(x => x.Package == package).Select(x => x.Year!.Value).DefaultIfEmpty().Max();
                issues.Info("rail.operator-not-read",
                    $"{op}: no timetable for {period} on data.gov.ro" +
                    (latest > 0 ? string.Create(CultureInfo.InvariantCulture, $" (latest: {latest}-{latest + 1})") : "") +
                    "; its trains are not counted.", $"https://data.gov.ro/dataset/{package.Name}");
                continue;
            }

            var source = SourceOf(package.LicenseId);
            if (source is null)
            {
                issues.Warning(IssueCodes.SourceSchemaChanged,
                    $"{op}: the package is under '{package.LicenseId ?? "no licence"}', not OGL-ROU-1.0 or CC BY 4.0; not read.",
                    $"https://data.gov.ro/dataset/{package.Name}");
                continue;
            }

            if (files.Count > 1)
            {
                issues.Warning(IssueCodes.DuplicateObservation,
                    $"{op}: {files.Count} timetable files for {period}; the last modified is read.", $"https://data.gov.ro/dataset/{package.Name}");
            }

            var resource = files.OrderByDescending(r => r.LastModified, StringComparer.Ordinal).First();
            var file = await raw.GetAsync(RawSource, resource.Url, ct);
            RailTimetableFile timetable;
            using (var stream = file.OpenRead())
            {
                timetable = RailTimetable.Parse(stream);
            }

            timetables.Add(new RailOperatorTimetable(op, source.Id, resource.Url, timetable));
            sourceIds.Add(source.Id);
            urls.Add(resource.Url);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            updated = string.CompareOrdinal(resource.LastModified, updated) > 0 ? resource.LastModified : updated;
        }

        if (timetables.Count == 0)
        {
            throw new InvalidDataException($"No timetable for {period} could be read from {Organisation}.");
        }

        var validFrom = timetables[0].Timetable.ValidFrom;
        var validTo = timetables[0].Timetable.ValidTo;
        foreach (var other in timetables.Where(t => t.Timetable.ValidFrom != validFrom || t.Timetable.ValidTo != validTo))
        {
            issues.Warning("rail.validity",
                $"{other.Operator}: timetable valid {other.Timetable.ValidFrom:yyyy-MM-dd} – {other.Timetable.ValidTo:yyyy-MM-dd}, not {validFrom:yyyy-MM-dd} – {validTo:yyyy-MM-dd} like {timetables[0].Operator}; its trains are counted over its own weekdays.",
                other.Url);
        }

        var stopsFile = await raw.GetAsync(StopsRawSource, StopsUrl, ct);
        var stops = ParseStops(stopsFile.ReadAllBytes(), out var duplicates);
        sourceIds.Add(SourceRegistry.RailStationPositions.Id);
        urls.Add(StopsUrl);
        retrievedAt = stopsFile.RetrievedAt > retrievedAt ? stopsFile.RetrievedAt : retrievedAt;
        var (stations, summary) = Aggregate(timetables, stops);
        Report(issues, period, timetables, stations, summary, stops, duplicates);

        return new RailNetwork(
            period, validFrom, validTo, timetables[0].Timetable.Weekdays().Count(), [.. timetables.Select(t => t.Operator)],
            stations, [.. sourceIds], urls, retrievedAt, updated, summary,
            SuspectStretches(timetables.SelectMany(t => t.Timetable.Trains).Where(t => !t.IsReplacementBus), stops),
            timetables, stops);
    }

    private static SourceInfo? SourceOf(string? ckanLicence) =>
        string.Equals(ckanLicence, SourceRegistry.CkanOglRou10, StringComparison.OrdinalIgnoreCase) ? SourceRegistry.RailTimetables
        : string.Equals(ckanLicence, SourceRegistry.CkanCcBy40, StringComparison.OrdinalIgnoreCase) ? SourceRegistry.RailTimetablesCcBy
        : null;

    private static void Report(
        IssueLog issues, string period, List<RailOperatorTimetable> timetables, List<RailStationService> stations,
        RailServiceSummary summary, Dictionary<string, RailStopPoint> stops, List<string> duplicates)
    {
        string N(int n) => n.ToString("N0", CultureInfo.InvariantCulture);
        string List(IEnumerable<string> items)
        {
            var all = items.ToList();
            return string.Join("; ", all.Take(ListLimit)) + (all.Count > ListLimit ? $"; … ({N(all.Count - ListLimit)} more)" : "");
        }

        issues.Info("rail.trains",
            $"{N(summary.TrainsRead)} trains read from the {period} timetables of {N(timetables.Count)} operators ({string.Join(", ", timetables.Select(t => t.Operator))}); {N(summary.TrainsCounted)} counted.",
            OrganisationUrl);
        if (summary.ReplacementBuses.Count > 0)
        {
            issues.Info("rail.replacement-bus",
                $"{N(summary.ReplacementBuses.Count)} services numbered \"Auto…\" are road vehicles replacing trains and are not counted: {List(summary.ReplacementBuses)}.",
                OrganisationUrl);
        }

        if (summary.WithoutCalendar.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{N(summary.WithoutCalendar.Count)} trains have no calendar (CalendarTren), so the days they run are not known; not counted: {List(summary.WithoutCalendar)}.",
                OrganisationUrl);
        }

        if (summary.UnknownCalendar.Count > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid,
                $"{N(summary.UnknownCalendar.Count)} trains have a calendar entry other than Tip=\"Da\", whose meaning is not documented; not counted: {List(summary.UnknownCalendar)}.",
                OrganisationUrl);
        }

        if (summary.NoRunningDay.Count > 0)
        {
            issues.Info("rail.no-running-day",
                $"{N(summary.NoRunningDay.Count)} trains run on no day of the timetable by their calendar (no weekday set for the dates it covers); not counted: {List(summary.NoRunningDay)}.",
                OrganisationUrl);
        }

        if (summary.SeveralRoutes.Count > 0)
        {
            issues.Info("rail.several-routes",
                $"{N(summary.SeveralRoutes.Count)} trains have more than one route (Trasa); every station of each route is counted once: {List(summary.SeveralRoutes)}.",
                OrganisationUrl);
        }

        var matched = stations.Where(s => s.Point is not null).ToList();
        var unmatched = stations.Where(s => s.Point is null).ToList();
        issues.Info("rail.match",
            $"{N(stations.Count)} stations served by the counted trains; {N(matched.Count)} found by station code in the exporter's stops file ({N(stops.Count)} positions), {N(unmatched.Count)} not found. The exporter's station_id is the timetables' station code (CodStaOrigine, CodStaDest): its GTFS stop_id is written from that code.",
            StopsUrl);
        if (unmatched.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched,
                $"{N(unmatched.Count)} served stations have no position in the exporter's stops file and are not on the map nor in any UAT's count: {List(unmatched.Select(s => $"{s.Name} ({s.Code}, {N(s.Trains)} trains)"))}.",
                StopsUrl);
        }

        var usedDuplicates = duplicates.Distinct(StringComparer.Ordinal).Where(d => stations.Any(s => s.Code == d)).ToList();
        if (usedDuplicates.Count > 0)
        {
            issues.Info("rail.duplicate-position",
                $"{N(usedDuplicates.Count)} station codes have two positions in the exporter's stops file; the first is used: {List(usedDuplicates.Select(d => $"{stops[d].Name} ({d})"))}.",
                StopsUrl);
        }

        var renamed = matched.Where(s => BaseName(s.Name) != BaseName(s.Point!.Name)).ToList();
        if (renamed.Count > 0)
        {
            issues.Info("rail.name-differs",
                $"{N(renamed.Count)} stations are named differently in the timetables and in the exporter's stops file (apart from the words for the kind of stop, \"h.\", \"Hm.\", \"P.O.\"…); matched by code all the same: {List(renamed.Select(s => $"{s.Code}: {s.Name} / {DisplayName(s.Point!.Name)}"))}.",
                StopsUrl);
        }

        var suspect = SuspectStretches(timetables.SelectMany(t => t.Timetable.Trains).Where(t => !t.IsReplacementBus), stops);
        if (suspect.Count > 0)
        {
            issues.Warning("rail.position-suspect",
                $"{N(suspect.Count)} stretches between two stations are more than {SuspectExcessKm.ToString(CultureInfo.InvariantCulture)} km longer in a straight line between the exporter's positions than along the railway (Km in the timetable), so one of the two positions is off and its station may be counted in a neighbouring UAT: " +
                List(suspect.Select(s => string.Create(CultureInfo.InvariantCulture,
                    $"{DisplayName(s.From.Name)} – {DisplayName(s.To.Name)}: {s.RailKm:0.0} km by rail, {s.StraightKm:0.0} km straight"))) + ".",
                StopsUrl);
        }
    }

    private static string? Text(JsonElement e, string name) =>
        e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private sealed class StationTotals
    {
        public Dictionary<string, int> Names { get; } = new(StringComparer.Ordinal);

        public SortedSet<string> Operators { get; } = new(StringComparer.Ordinal);

        public int Trains { get; set; }

        public double PerWeekday { get; set; }
    }
}
