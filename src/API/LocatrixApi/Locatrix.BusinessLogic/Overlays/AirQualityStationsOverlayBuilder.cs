using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>An air-quality station and what it measures, as reported in EU dataflow D.</summary>
public sealed record AirQualityStation(
    string Id, string Name, string? EuCode, string? NationalCode, string? Municipality, string? Area, string? StationType,
    IReadOnlyList<string> Pollutants, string? Since, double? AltitudeM, double Longitude, double Latitude, bool Closed);

/// <summary>
/// Air-quality monitoring stations of the national network, from ANPM's yearly EU reporting of assessment methods
/// ("dataflow D", INSPIRE/AQD GML; data.gov.ro dataset <c>calitate-aer-metode-de-evaluare</c>, CC BY 4.0). The most
/// recent year is used. Only station facts are read: the file also names contact persons, which are never published.
/// </summary>
public sealed partial class AirQualityStationsOverlayBuilder : IOverlayBuilder
{
    public const string Package = "calitate-aer-metode-de-evaluare";

    private static readonly XNamespace Aqd = "http://dd.eionet.europa.eu/schemaset/id2011850eu-1.0";
    private static readonly XNamespace Ef = "http://inspire.ec.europa.eu/schemas/ef/3.0";
    private static readonly XNamespace Gml = "http://www.opengis.net/gml/3.2";
    private static readonly XNamespace XLink = "http://www.w3.org/1999/xlink";

    /// <summary>
    /// Notation of the EEA air-quality pollutant vocabulary (http://dd.eionet.europa.eu/vocabulary/aq/pollutant/),
    /// verified 2026-12-02 against the EEA download service's pollutant list. Display order: main pollutants first.
    /// </summary>
    public static readonly IReadOnlyList<(string Code, string Notation)> Pollutants =
    [
        ("6001", "PM2.5"), ("5", "PM10"), ("8", "NO2"), ("9", "NOx as NO2"), ("38", "NO"), ("7", "O3"), ("1", "SO2"),
        ("10", "CO"), ("20", "C6H6"), ("5029", "BaP in PM10"), ("5012", "Pb in PM10"), ("5014", "Cd in PM10"),
        ("5015", "Ni in PM10"), ("5018", "As in PM10"),
    ];

    public static readonly IReadOnlyList<OverlayCategory> StationTypes =
    [
        new("traffic", "Traffic"),
        new("industrial", "Industrial"),
        new("background", "Background"),
        new("mixed", "More than one type"),
    ];

    public string OverlayId => "air-quality-stations";

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, "CC-BY-4.0", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"The licence of {Package} is now '{package.LicenseId}', not CC-BY-4.0; check it before publishing.");
        }

        var latest = package.Resources
            .Select(r => (Resource: r, Year: YearOf(r.Name)))
            .Where(r => r.Year is not null && (r.Resource.Url.EndsWith(".xml", StringComparison.OrdinalIgnoreCase)
                                               || string.Equals(r.Resource.Format, "xml", StringComparison.OrdinalIgnoreCase)))
            .OrderByDescending(r => r.Year)
            .FirstOrDefault();
        if (latest.Resource is null)
        {
            throw new InvalidDataException($"No yearly dataflow D resource (name with 'anul <year>') in {Package}.");
        }

        context.Issues.Info("source.edition", $"Using '{latest.Resource.Name}' (reporting year {latest.Year}).", latest.Resource.Url);
        var file = await context.Raw.GetAsync("data-gov-ro", latest.Resource.Url, ct);
        var unknown = new SortedSet<string>(StringComparer.Ordinal);
        var stationDoc = XDocument.Load(file.Path);
        var stations = Parse(stationDoc, unknown);
        context.RowsRead = stations.Count;

        if (unknown.Count > 0)
        {
            context.Issues.Warning("source.unknown-category", $"Pollutant codes not in Locatrix's list, shown as codes: {string.Join(", ", unknown)}", latest.Resource.Url);
        }

        var closed = stations.Where(s => s.Closed).ToList();
        if (closed.Count > 0)
        {
            context.Issues.Info("source.closed", $"{closed.Count} stations in the report have an end date and are not shown: {string.Join(", ", closed.Select(s => s.Name).Distinct().Take(30))}", latest.Resource.Url);
        }

        var open = stations.Where(s => !s.Closed).ToList();
        var noPollutant = open.Where(s => s.Pollutants.Count == 0).Select(s => s.Name).ToList();
        if (noPollutant.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{noPollutant.Count} open stations have no current sampling point: {string.Join(", ", noPollutant.Take(30))}", latest.Resource.Url);
        }

        var measured = await LoadMeasurementsAsync(context, latest.Year!.Value, StationsBySamplingPoint(stationDoc),
            open.Select(s => s.Id).ToHashSet(StringComparer.Ordinal), ct);
        var sourceUrls = measured.Url is null ? [latest.Resource.Url] : new List<string> { latest.Resource.Url, measured.Url };

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var titleCase = CultureInfo.GetCultureInfo("ro-RO").TextInfo;
        var features = open.Select(s => new OverlayFeature(s.Id, s.Name,
                factory.CreatePoint(new Coordinate(s.Longitude, s.Latitude)),
                new Dictionary<string, object?>
                {
                    ["stationType"] = s.StationType,
                    ["area"] = s.Area,
                    ["pollutants"] = s.Pollutants.Count == 0 ? null : string.Join(", ", s.Pollutants),
                    ["pm10Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm10),
                    ["pm10DaysAbove50"] = DaysAboveOf(measured.ByStation, s.Id),
                    ["pm10Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm10),
                    ["pm25Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm25),
                    ["pm25Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm25),
                    ["no2Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.No2),
                    ["no2Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.No2),
                    ["municipality"] = s.Municipality is null ? null : titleCase.ToTitleCase(s.Municipality.ToLower(CultureInfo.GetCultureInfo("ro-RO"))),
                    ["euCode"] = s.EuCode,
                    ["since"] = s.Since,
                    ["altitude"] = s.AltitudeM,
                }))
            .ToList();

        var draft = new OverlayDraft(
            OverlayId,
            "Air-quality monitoring stations",
            $"Stations of the national air-quality monitoring network, the pollutants each one measures and its {latest.Year} annual means of PM10, PM2.5 and NO2, from what ANPM reported to the European Environment Agency.",
            Categories.Environment,
            OverlayGeometry.Point,
            measured.Url is null ? [SourceRegistry.AnpmAirQuality.Id] : [SourceRegistry.AnpmAirQuality.Id, SourceRegistry.AnpmAirQualityMeasurements.Id],
            latest.Year!.Value.ToString(CultureInfo.InvariantCulture),
            [
                new OverlayProperty("stationType", "Station type", OverlayPropertyKind.Text),
                new OverlayProperty("area", "Area", OverlayPropertyKind.Text),
                new OverlayProperty("pollutants", "Measures", OverlayPropertyKind.Text),
                new OverlayProperty("pm10Mean", "PM10 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.Pm10)),
                new OverlayProperty("pm10DaysAbove50", "PM10 days above 50 µg/m³", OverlayPropertyKind.Number, "days", 0, AirQualityMeasurements.Pm10DaysAboveBands),
                new OverlayProperty("pm10Capture", "PM10 data capture", OverlayPropertyKind.Number, "%", 1),
                new OverlayProperty("pm25Mean", "PM2.5 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.Pm25)),
                new OverlayProperty("pm25Capture", "PM2.5 data capture", OverlayPropertyKind.Number, "%", 1),
                new OverlayProperty("no2Mean", "NO2 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.No2)),
                new OverlayProperty("no2Capture", "NO2 data capture", OverlayPropertyKind.Number, "%", 1),
                new OverlayProperty("municipality", "Municipality", OverlayPropertyKind.Text),
                new OverlayProperty("euCode", "EU station code", OverlayPropertyKind.Text),
                new OverlayProperty("since", "Operating since", OverlayPropertyKind.Date),
                new OverlayProperty("altitude", "Altitude", OverlayPropertyKind.Number, "m", 0),
            ],
            new OverlayStyle(ColorBy: "stationType", Categories: StationTypes,
                Measures: ["pm10Mean", "pm25Mean", "no2Mean", "pm10DaysAbove50"]),
            sourceUrls,
            file.RetrievedAt,
            latest.Resource.LastModified,
            [
                "Station type follows the EU classification of the main emission source near the station (traffic, industrial, background); \"more than one type\" means its sampling points are classified differently.",
                "Pollutants are those with a sampling point still operating at the end of the report.",
                $"PM10, PM2.5 and NO2 values are computed by Locatrix from ANPM's validated {latest.Year} measurements (EU dataflow E1a): the annual mean is the mean of the valid hourly values, or of the daily values for instruments that report daily.",
                "An annual mean is shown only when at least 90 % of the year's hours (or days) have a valid value, the minimum set by the EU Air Quality Directive 2008/50/EC (Annex XI). The data does not mark calibration and maintenance gaps, which the Directive does not count, so they count as missing here; the data capture is shown either way.",
                "PM10 days above 50 µg/m³ counts the days whose mean (from at least 18 valid hours, or one daily sample) is above 50 µg/m³, over the stations that meet the 90 % rule. The EU limit values in force are 50 µg/m³ on at most 35 days a year and 40 µg/m³ as the annual mean for PM10, 40 µg/m³ for NO2 and 25 µg/m³ for PM2.5 (annual means).",
                "Colours compare each value with those limits and with the stricter annual limits to be met by 1 January 2030 under Directive (EU) 2024/2881: 20 µg/m³ for PM10, 10 µg/m³ for PM2.5 and 20 µg/m³ for NO2. A value equal to a limit meets it. The 2030 daily PM10 rule (45 µg/m³ on at most 18 days) uses another threshold, so the day count is compared with today's rule only.",
                "Where a station measures a pollutant with more than one instrument, the series with the highest data capture is shown. Ozone, SO2, CO, benzene and metals are measured but not summarised yet.",
            ],
            Decimals: 5);

        return new OverlayBuildOutput(draft, features);
    }

    private sealed record Measured(string? Url, Dictionary<string, Dictionary<string, SeriesSummary>> ByStation);

    /// <summary>
    /// The E1a measurements of <paramref name="year"/>, by station. A missing year is reported and the stations are
    /// published without values; a download or read failure fails the overlay (the previous version is kept).
    /// </summary>
    private static async Task<Measured> LoadMeasurementsAsync(
        OverlayContext context, int year, IReadOnlyDictionary<string, string> stationBySamplingPoint, HashSet<string> shown, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(AirQualityMeasurements.Package, ct);
        if (!string.Equals(package.LicenseId, "CC-BY-4.0", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"The licence of {AirQualityMeasurements.Package} is now '{package.LicenseId}', not CC-BY-4.0; check it before publishing.");
        }

        var resource = package.Resources.FirstOrDefault(r => YearOf(r.Name) == year);
        if (resource is null)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid,
                $"No validated measurements (dataflow E1a) for {year} in {AirQualityMeasurements.Package}; stations are shown without values.");
            return new Measured(null, new Dictionary<string, Dictionary<string, SeriesSummary>>(StringComparer.Ordinal));
        }

        context.Issues.Info("source.edition", $"Using '{resource.Name?.Trim()}' for measurements.", resource.Url);
        var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);
        var problems = new List<string>();
        List<SeriesSummary> series;
        await using (var stream = File.OpenRead(file.Path))
        {
            series = AirQualityMeasurements.Read(stream,
                new HashSet<string>([AirQualityMeasurements.Pm10, AirQualityMeasurements.Pm25, AirQualityMeasurements.No2], StringComparer.Ordinal),
                problems);
        }

        var wrongUnit = series.Where(s => s.Unit != "ug.m-3").ToList();
        problems.AddRange(wrongUnit.Select(s => $"{s.SamplingPoint}: unit '{s.Unit}' instead of ug.m-3; series left out"));
        series = series.Except(wrongUnit).ToList();
        if (problems.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{problems.Count} measurement problems: {string.Join("; ", problems.Take(30))}", resource.Url);
        }

        var unmatched = new List<string>();
        var byStation = AirQualityMeasurements.ByStation(series, stationBySamplingPoint, unmatched);
        if (unmatched.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid,
                $"{unmatched.Count} measurement series name a sampling point that dataflow D does not list: {string.Join(", ", unmatched.Take(30))}", resource.Url);
        }

        var notShown = byStation.Keys.Where(k => !shown.Contains(k)).Order(StringComparer.Ordinal).ToList();
        if (notShown.Count > 0)
        {
            context.Issues.Info("source.closed", $"{notShown.Count} stations with {year} measurements are closed and not shown: {string.Join(", ", notShown.Take(30))}", resource.Url);
        }

        var below = series.Count(s => !s.MeetsAnnualCapture);
        context.Issues.Info("value.capture",
            $"{series.Count} PM10/PM2.5/NO2 series read; {below} have less than 90 % data capture, so their stations show no annual mean for that pollutant (unless another instrument there meets it).", resource.Url);
        context.RowsRead += series.Count;
        return new Measured(resource.Url, byStation);
    }

    private static SeriesSummary? SeriesOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        byStation.TryGetValue(station, out var p) && p.TryGetValue(pollutant, out var s) ? s : null;

    private static double? MeanOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        SeriesOf(byStation, station, pollutant) is { MeetsAnnualCapture: true, Mean: { } mean } ? Math.Round(mean, 2) : null;

    private static double? CaptureOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        SeriesOf(byStation, station, pollutant) is { } s ? Math.Round(s.Capture * 100, 1) : null;

    private static int? DaysAboveOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station) =>
        SeriesOf(byStation, station, AirQualityMeasurements.Pm10) is { MeetsAnnualCapture: true, DaysAbovePm10Limit: { } days } ? days : null;

    /// <summary>Sampling point gml:id → station gml:id (from <c>ef:broader</c>), for joining dataflow E1a.</summary>
    public static Dictionary<string, string> StationsBySamplingPoint(XDocument doc) =>
        doc.Descendants(Aqd + "AQD_SamplingPoint")
            .Select(sp => (Id: sp.Attribute(Gml + "id")?.Value, Station: LastSegment(sp.Element(Ef + "broader")?.Attribute(XLink + "href")?.Value)))
            .Where(p => p.Id is not null && p.Station is not null)
            .GroupBy(p => p.Id!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First().Station!, StringComparer.Ordinal);

    public static int? YearOf(string? name) =>
        name is not null && YearPattern().Match(name) is { Success: true } m ? int.Parse(m.Groups[1].Value, CultureInfo.InvariantCulture) : null;

    /// <summary>Reads stations and their sampling points. Only station facts are read, never contact details.</summary>
    public static List<AirQualityStation> Parse(XDocument doc, ISet<string> unknownPollutants)
    {
        var notation = Pollutants.ToDictionary(p => p.Code, p => p.Notation, StringComparer.Ordinal);
        var order = Pollutants.Select((p, i) => (p.Notation, i)).ToDictionary(p => p.Notation, p => p.i, StringComparer.Ordinal);

        var points = doc.Descendants(Aqd + "AQD_SamplingPoint")
            .Select(sp => new
            {
                Station = LastSegment(sp.Element(Ef + "broader")?.Attribute(XLink + "href")?.Value),
                Pollutant = LastSegment(sp.Descendants(Ef + "observedProperty").FirstOrDefault()?.Attribute(XLink + "href")?.Value),
                Ended = HasEnd(sp.Element(Ef + "operationalActivityPeriod")),
                Type = LastSegment(sp.Descendants(Aqd + "stationClassification").FirstOrDefault()?.Attribute(XLink + "href")?.Value),
            })
            .Where(p => p.Station is not null)
            .ToLookup(p => p.Station!, StringComparer.Ordinal);

        var stations = new List<AirQualityStation>();
        foreach (var st in doc.Descendants(Aqd + "AQD_Station"))
        {
            var id = st.Attribute(Gml + "id")?.Value ?? throw new InvalidDataException("A station has no gml:id.");
            var point = st.Element(Ef + "geometry")?.Descendants(Gml + "Point").FirstOrDefault()
                ?? throw new InvalidDataException($"Station {id} has no point geometry.");
            var (longitude, latitude) = Position(point, id);

            var current = points[id].Where(p => !p.Ended).ToList();
            var pollutants = current
                .Select(p => p.Pollutant)
                .Where(p => p is not null)
                .Select(p =>
                {
                    if (notation.TryGetValue(p!, out var n))
                    {
                        return n;
                    }

                    unknownPollutants.Add(p!);
                    return $"pollutant {p}";
                })
                .Distinct(StringComparer.Ordinal)
                .OrderBy(n => order.GetValueOrDefault(n, int.MaxValue))
                .ThenBy(n => n, StringComparer.Ordinal)
                .ToList();
            var types = current.Select(p => p.Type).Where(t => t is not null).Distinct(StringComparer.Ordinal).ToList();

            var since = st.Descendants(Gml + "beginPosition").FirstOrDefault()?.Value;
            var altitude = st.Element(Aqd + "altitude")?.Value;
            stations.Add(new AirQualityStation(
                id,
                st.Element(Ef + "name")?.Value.Trim() ?? id,
                st.Element(Aqd + "EUStationCode")?.Value.Trim(),
                st.Element(Aqd + "natlStationCode")?.Value.Trim(),
                st.Element(Aqd + "municipality")?.Value.Trim(),
                LastSegment(st.Element(Aqd + "areaClassification")?.Attribute(XLink + "href")?.Value),
                types.Count switch { 0 => null, 1 => types[0], _ => "mixed" },
                pollutants,
                since is { Length: >= 10 } ? since[..10] : null,
                double.TryParse(altitude, NumberStyles.Float, CultureInfo.InvariantCulture, out var alt) ? alt : null,
                longitude,
                latitude,
                HasEnd(st.Element(Ef + "operationalActivityPeriod"))));
        }

        return stations;
    }

    /// <summary>GML positions in EPSG:4326 (URN form) are "latitude longitude".</summary>
    private static (double Longitude, double Latitude) Position(XElement point, string id)
    {
        var srs = point.Attribute("srsName")?.Value ?? "";
        if (!srs.EndsWith("EPSG::4326", StringComparison.Ordinal) && !srs.EndsWith("EPSG::4258", StringComparison.Ordinal))
        {
            throw new InvalidDataException($"Station {id} uses SRS '{srs}'; only EPSG:4326/4258 are supported.");
        }

        var parts = point.Element(Gml + "pos")?.Value.Split(' ', StringSplitOptions.RemoveEmptyEntries) ?? [];
        if (parts.Length < 2
            || !double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var lat)
            || !double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var lon)
            || lat is < -90 or > 90 || lon is < -180 or > 180)
        {
            throw new InvalidDataException($"Station {id} has an invalid position.");
        }

        return (lon, lat);
    }

    private static bool HasEnd(XElement? period) =>
        period?.Descendants(Gml + "endPosition").Any(e => !string.IsNullOrWhiteSpace(e.Value)) == true;

    private static string? LastSegment(string? href) =>
        string.IsNullOrWhiteSpace(href) ? null : href.TrimEnd('/')[(href.TrimEnd('/').LastIndexOf('/') + 1)..];

    [GeneratedRegex(@"anul\s+(\d{4})", RegexOptions.IgnoreCase)]
    private static partial Regex YearPattern();
}
