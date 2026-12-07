using System.Globalization;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>An air-quality station and what it measures, as reported in EU dataflow D.</summary>
public sealed record AirQualityStation(
    string Id, string Name, string? EuCode, string? NationalCode, string? Municipality, string? Area, string? StationType,
    IReadOnlyList<string> Pollutants, string? Since, double? AltitudeM, double Longitude, double Latitude, bool Closed);

/// <summary>
/// Air-quality monitoring stations of the national network, from ANPM's yearly EU reporting of assessment methods
/// ("dataflow D", INSPIRE/AQD GML; data.gov.ro dataset <c>calitate-aer-metode-de-evaluare</c>, CC BY 4.0). The most
/// recent year is used. Only station facts are read: the file also names contact persons, which are never published.
/// </summary>
public sealed partial class AirQualityStationsOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IRomaniaSpecific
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

    public string OverlayId => "ro-air-quality-stations";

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
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var outside = 0;
        var features = open.Select(s =>
            {
                var point = factory.CreatePoint(new Coordinate(s.Longitude, s.Latitude));
                var properties = new Dictionary<string, object?>
                {
                    ["stationType"] = s.StationType,
                    ["area"] = s.Area,
                    ["pollutants"] = s.Pollutants.Count == 0 ? null : string.Join(", ", s.Pollutants),
                    ["pollutantsWithoutValues"] = WithoutValues(measured.ByStation, s),
                    ["pm10Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm10),
                    ["pm10DaysAbove50"] = DaysAboveOf(measured.ByStation, s.Id),
                    ["pm10Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm10),
                    ["pm25Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm25),
                    ["pm25Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.Pm25),
                    ["no2Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.No2),
                    ["no2Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.No2),
                    ["o3DaysAbove120"] = SeriesOf(measured.ByStation, s.Id, AirQualityMeasurements.O3)?.Ozone?.DaysAbove120,
                    ["o3Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.O3),
                    ["so2Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.So2),
                    ["so2HoursAbove350"] = AnnualOf(measured.ByStation, s.Id, AirQualityMeasurements.So2, x => x.So2?.HoursAbove350),
                    ["so2DaysAbove125"] = AnnualOf(measured.ByStation, s.Id, AirQualityMeasurements.So2, x => x.So2?.DaysAbove125),
                    ["so2DaysAbove50"] = AnnualOf(measured.ByStation, s.Id, AirQualityMeasurements.So2, x => x.So2?.DaysAbove50),
                    ["so2Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.So2),
                    ["coMax8Hour"] = AnnualOf(measured.ByStation, s.Id, AirQualityMeasurements.Co, x => x.Co?.HighestDaily8HourMean is { } m ? Math.Round(m, 3) : null),
                    ["coDaysAbove4"] = AnnualOf(measured.ByStation, s.Id, AirQualityMeasurements.Co, x => x.Co?.DaysAbove4),
                    ["coCapture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.Co),
                    ["c6h6Mean"] = MeanOf(measured.ByStation, s.Id, AirQualityMeasurements.C6H6),
                    ["c6h6Capture"] = CaptureOf(measured.ByStation, s.Id, AirQualityMeasurements.C6H6),
                    ["bapMean"] = SampledMeanOf(measured.ByStation, s.Id, AirQualityMeasurements.BaP),
                    ["bapCoverage"] = CoverageOf(measured.ByStation, s.Id, AirQualityMeasurements.BaP),
                    ["asMean"] = SampledMeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Arsenic),
                    ["asCoverage"] = CoverageOf(measured.ByStation, s.Id, AirQualityMeasurements.Arsenic),
                    ["cdMean"] = SampledMeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Cadmium),
                    ["cdCoverage"] = CoverageOf(measured.ByStation, s.Id, AirQualityMeasurements.Cadmium),
                    ["niMean"] = SampledMeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Nickel),
                    ["niCoverage"] = CoverageOf(measured.ByStation, s.Id, AirQualityMeasurements.Nickel),
                    ["pbMean"] = SampledMeanOf(measured.ByStation, s.Id, AirQualityMeasurements.Lead),
                    ["pbCoverage"] = CoverageOf(measured.ByStation, s.Id, AirQualityMeasurements.Lead),
                    ["municipalityReported"] = s.Municipality is null ? null : titleCase.ToTitleCase(s.Municipality.ToLower(CultureInfo.GetCultureInfo("ro-RO"))),
                    ["euCode"] = s.EuCode,
                    ["since"] = s.Since,
                    ["altitude"] = s.AltitudeM,
                };
                if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
                {
                    outside++;
                }

                return new OverlayFeature(s.Id, s.Name, point, properties);
            })
            .ToList();
        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "stations", UatBoundaryBuilder.ServiceUrl);

        var draft = new OverlayDraft(
            OverlayId,
            "Air-quality monitoring stations",
            $"Stations of the national air-quality monitoring network, the pollutants each one measures and its {latest.Year} values of PM10, PM2.5, NO2, ozone, SO2, CO, benzene, benzo(a)pyrene and metals (arsenic, cadmium, nickel, lead) against the EU limits, from what ANPM reported to the European Environment Agency.",
            Categories.Environment,
            OverlayGeometry.Point,
            measured.Url is null ? [SourceRegistry.AnpmAirQuality.Id] : [SourceRegistry.AnpmAirQuality.Id, SourceRegistry.AnpmAirQualityMeasurements.Id],
            latest.Year!.Value.ToString(CultureInfo.InvariantCulture),
            [
                new OverlayProperty("stationType", "Station type", OverlayPropertyKind.Text),
                new OverlayProperty("area", "Area", OverlayPropertyKind.Text),
                new OverlayProperty("pollutants", "Measures", OverlayPropertyKind.Text),
                new OverlayProperty("pollutantsWithoutValues", $"No {latest.Year} values for", OverlayPropertyKind.Text, Group: "without-values"),
                new OverlayProperty("pm10Mean", "PM10 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.Pm10), Group: "PM10"),
                new OverlayProperty("pm10DaysAbove50", "PM10 days above 50 µg/m³", OverlayPropertyKind.Number, "days", 0, AirQualityMeasurements.Pm10DaysAboveBands, Group: "PM10"),
                new OverlayProperty("pm10Capture", "PM10 data capture", OverlayPropertyKind.Number, "%", 1, Group: "PM10"),
                new OverlayProperty("pm25Mean", "PM2.5 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.Pm25), Group: "PM2.5"),
                new OverlayProperty("pm25Capture", "PM2.5 data capture", OverlayPropertyKind.Number, "%", 1, Group: "PM2.5"),
                new OverlayProperty("no2Mean", "NO2 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.No2), Group: "NO2"),
                new OverlayProperty("no2Capture", "NO2 data capture", OverlayPropertyKind.Number, "%", 1, Group: "NO2"),
                new OverlayProperty("o3DaysAbove120", "Ozone days above 120 µg/m³ (8-hour mean)", OverlayPropertyKind.Number, "days", 0, AirQualityMeasurements.O3DaysAboveBands, Group: "O3"),
                new OverlayProperty("o3Capture", "Ozone data capture", OverlayPropertyKind.Number, "%", 1, Group: "O3"),
                new OverlayProperty("so2Mean", "SO2 annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.So2MeanBands, Group: "SO2"),
                new OverlayProperty("so2HoursAbove350", "SO2 hours above 350 µg/m³", OverlayPropertyKind.Number, "hours", 0, AirQualityMeasurements.So2HoursAboveBands, Group: "SO2"),
                new OverlayProperty("so2DaysAbove125", "SO2 days above 125 µg/m³", OverlayPropertyKind.Number, "days", 0, AirQualityMeasurements.So2DaysAbove125Bands, Group: "SO2"),
                new OverlayProperty("so2DaysAbove50", "SO2 days above 50 µg/m³ (2030 rule)", OverlayPropertyKind.Number, "days", 0, AirQualityMeasurements.So2DaysAbove50Bands, Group: "SO2"),
                new OverlayProperty("so2Capture", "SO2 data capture", OverlayPropertyKind.Number, "%", 1, Group: "SO2"),
                new OverlayProperty("coMax8Hour", "CO highest daily 8-hour mean", OverlayPropertyKind.Number, "mg/m³", 2, AirQualityMeasurements.CoMax8HourBands, Group: "CO"),
                new OverlayProperty("coDaysAbove4", "CO days above 4 mg/m³ (2030 rule)", OverlayPropertyKind.Number, "days", 0, AirQualityMeasurements.CoDaysAbove4Bands, Group: "CO"),
                new OverlayProperty("coCapture", "CO data capture", OverlayPropertyKind.Number, "%", 1, Group: "CO"),
                new OverlayProperty("c6h6Mean", "Benzene annual mean", OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(AirQualityMeasurements.C6H6), Group: "C6H6"),
                new OverlayProperty("c6h6Capture", "Benzene data capture", OverlayPropertyKind.Number, "%", 1, Group: "C6H6"),
                new OverlayProperty("bapMean", "Benzo(a)pyrene annual mean", OverlayPropertyKind.Number, "ng/m³", 2, AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.BaP), Group: "BaP"),
                new OverlayProperty("bapCoverage", "Benzo(a)pyrene time coverage", OverlayPropertyKind.Number, "%", 1, Group: "BaP"),
                new OverlayProperty("asMean", "Arsenic annual mean", OverlayPropertyKind.Number, "ng/m³", 2, AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.Arsenic), Group: "As"),
                new OverlayProperty("asCoverage", "Arsenic time coverage", OverlayPropertyKind.Number, "%", 1, Group: "As"),
                new OverlayProperty("cdMean", "Cadmium annual mean", OverlayPropertyKind.Number, "ng/m³", 2, AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.Cadmium), Group: "Cd"),
                new OverlayProperty("cdCoverage", "Cadmium time coverage", OverlayPropertyKind.Number, "%", 1, Group: "Cd"),
                new OverlayProperty("niMean", "Nickel annual mean", OverlayPropertyKind.Number, "ng/m³", 2, AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.Nickel), Group: "Ni"),
                new OverlayProperty("niCoverage", "Nickel time coverage", OverlayPropertyKind.Number, "%", 1, Group: "Ni"),
                new OverlayProperty("pbMean", "Lead annual mean", OverlayPropertyKind.Number, "µg/m³", 3, AirQualityMeasurements.SampledMeanBands(AirQualityMeasurements.Lead), Group: "Pb"),
                new OverlayProperty("pbCoverage", "Lead time coverage", OverlayPropertyKind.Number, "%", 1, Group: "Pb"),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
                new OverlayProperty("municipalityReported", "Municipality (as in ANPM's station list)", OverlayPropertyKind.Text),
                new OverlayProperty("euCode", "EU station code", OverlayPropertyKind.Text),
                new OverlayProperty("since", "Operating since", OverlayPropertyKind.Date),
                new OverlayProperty("altitude", "Altitude", OverlayPropertyKind.Number, "m", 0),
            ],
            new OverlayStyle(ColorBy: "stationType", Categories: StationTypes,
                Measures:
                [
                    "pm10Mean", "pm25Mean", "no2Mean", "pm10DaysAbove50", "o3DaysAbove120", "so2Mean", "coMax8Hour", "c6h6Mean",
                    "bapMean", "asMean", "cdMean", "niMean", "pbMean",
                ]),
            sourceUrls,
            file.RetrievedAt,
            latest.Resource.LastModified,
            [
                "Station type follows the EU classification of the main emission source near the station (traffic, industrial, background); \"more than one type\" means its sampling points are classified differently.",
                "Each station's municipality (UAT) is found by Locatrix from its coordinates in ANCPI's UAT polygons; the municipality name in ANPM's station list is shown as reported, and the two can differ.",
                "Pollutants are those with a sampling point still operating at the end of the report.",
                $"PM10, PM2.5 and NO2 values are computed by Locatrix from ANPM's validated {latest.Year} measurements (EU dataflow E1a): the annual mean is the mean of the valid hourly values, or of the daily values for instruments that report daily.",
                "An annual mean is shown only when at least 90 % of the year's hours (or days) have a valid value, the minimum set by the EU Air Quality Directive 2008/50/EC (Annex XI). The data does not mark calibration and maintenance gaps, which the Directive does not count, so they count as missing here; the data capture is shown either way.",
                "PM10 days above 50 µg/m³ counts the days whose mean (from at least 18 valid hours, or one daily sample) is above 50 µg/m³, over the stations that meet the 90 % rule. The EU limit values in force are 50 µg/m³ on at most 35 days a year and 40 µg/m³ as the annual mean for PM10, 40 µg/m³ for NO2 and 25 µg/m³ for PM2.5 (annual means).",
                "Colours compare each value with those limits and with the stricter annual limits to be met by 1 January 2030 under Directive (EU) 2024/2881: 20 µg/m³ for PM10, 10 µg/m³ for PM2.5 and 20 µg/m³ for NO2. A value equal to a limit meets it. The 2030 daily PM10 rule (45 µg/m³ on at most 18 days) uses another threshold, so the day count is compared with today's rule only.",
                "Ozone days above 120 µg/m³ follow Directive 2008/50/EC Annex VII (https://www.legislation.gov.uk/eudr/2008/50/annex/VII): 8-hour running means of the valid hourly values, each needing 6 of its 8 hours and counted on the day it ends; a day's maximum 8-hour mean needs 18 of its 24 means; the count is shown only when at least 5 of the 6 summer months (April to September) have a maximum on 27 or more days. Times are taken as written in the file.",
                $"The EU target value for ozone is 120 µg/m³ as the maximum daily 8-hour mean on at most 25 days per year, averaged over three years; from 2030, at most 18 days (Directive (EU) 2024/2881, as listed on the European Commission's EU air quality standards page, https://environment.ec.europa.eu/topics/air/air-quality/eu-air-quality-standards_en). The count shown is for {latest.Year} alone, so it is an indication, not the legal three-year check. Colours: green within 18 days, amber within 25, red above 25.",
                "SO2, CO and benzene follow Directive 2008/50/EC Annex XI (https://www.legislation.gov.uk/eudr/2008/50/annex/XI), with the 2030 values of Directive (EU) 2024/2881 from the European Commission's EU air quality standards page. Each is shown only for a series with valid values on at least 90 % of the year's hours, like the annual means; a day needs 18 valid hours.",
                "SO2: the limits in force are 350 µg/m³ in an hour on at most 24 hours a year and 125 µg/m³ as a daily mean on at most 3 days; from 2030, 350 µg/m³ on at most 3 hours, 50 µg/m³ as a daily mean on at most 18 days, and 20 µg/m³ as the annual mean. There is no annual SO2 limit for health before 2030, so an annual mean above 20 µg/m³ is rated amber, not red.",
                "CO (in mg/m³): the limit in force is 10 mg/m³ as the maximum daily 8-hour mean (8-hour means as for ozone: 6 of 8 hours, counted on the day they end; 18 per day); from 2030 a daily mean of 4 mg/m³ may also be exceeded on at most 18 days. Benzene: 5 µg/m³ as the annual mean, 3.4 µg/m³ from 2030. Annex I (https://www.legislation.gov.uk/eudr/2008/50/annex/I) lets benzene be sampled on 35 % of the year at urban and traffic stations when the sampling is planned and spread over the year; ANPM's benzene series are continuous hourly instruments, so the 90 % data capture of Annex I applies and a series below it shows its capture only.",
                $"A station's card shows a pollutant only when there is a value or a data capture for it; pollutants the station lists but that have no series in the measurements are named under \"No {latest.Year} values for\". A capture of 0 % means the instrument reported no valid hour.",
                "Where a station measures a pollutant with more than one instrument, the series with the highest data capture is shown.",
                "Benzo(a)pyrene, arsenic, cadmium and nickel (total content in PM10, in ng/m³) follow Directive 2004/107/EC (https://www.legislation.gov.uk/eudr/2004/107/annex/I and /annex/IV); lead (in PM10, in µg/m³) follows Directive 2008/50/EC Annex XI and Annex I (https://www.legislation.gov.uk/eudr/2008/50/annex/I). These are sampled on some days only (24-hour samples), so the annual mean is the mean of the valid daily samples.",
                $"An annual mean of these is shown only when the samples cover the minimum time coverage of the Directives: 33 % of the year for benzo(a)pyrene and 50 % for arsenic, cadmium and nickel when measured as fixed measurements, 14 % for indicative measurements (measurements at reduced regularity, for lead too); fixed lead measurements need 90 %. {AssessmentTypes(measured.ByStation, latest.Year!.Value)} The file marks the days not sampled the same way as lost samples, so the 90 % data capture of the planned samples cannot be checked; the time coverage shown is the share of the year's days with a valid sample, and that share must reach the minimum.",
                "The EU values for these annual means are the same today and from 2030 (European Commission, EU air quality standards page): benzo(a)pyrene 1 ng/m³, arsenic 6 ng/m³, cadmium 5 ng/m³, nickel 20 ng/m³ (target values today, limit values from 2030 under Directive (EU) 2024/2881) and lead 0.5 µg/m³ (a limit value). A value equal to the EU value meets it; colours are green within it and red above it. Samples reported as valid with a value of 0 are averaged as 0 (they are counted in the build report).",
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
        await using (var stream = file.OpenRead())
        {
            series = AirQualityMeasurements.Read(stream,
                new HashSet<string>(
                    [AirQualityMeasurements.Pm10, AirQualityMeasurements.Pm25, AirQualityMeasurements.No2, AirQualityMeasurements.O3,
                     AirQualityMeasurements.So2, AirQualityMeasurements.Co, AirQualityMeasurements.C6H6, .. AirQualityMeasurements.SampledPollutants],
                    StringComparer.Ordinal),
                problems);
        }

        var wrongUnit = series.Where(s => s.Unit != AirQualityMeasurements.UnitOf(s.Pollutant)).ToList();
        problems.AddRange(wrongUnit.Select(s => $"{s.SamplingPoint}: unit '{s.Unit}' instead of {AirQualityMeasurements.UnitOf(s.Pollutant)}; series left out"));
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

        var annual = series.Where(s => s.Pollutant != AirQualityMeasurements.O3 && s.Sampled is null).ToList();
        var below = annual.Count(s => !s.MeetsAnnualCapture);
        context.Issues.Info("value.capture",
            $"{annual.Count} PM10/PM2.5/NO2/SO2/CO/benzene series read; {below} have less than 90 % data capture, so their stations show no annual value for that pollutant (unless another instrument there meets it).", resource.Url);
        var ozone = series.Where(s => s.Pollutant == AirQualityMeasurements.O3).ToList();
        var ozoneShort = ozone.Where(s => s.Ozone?.DaysAbove120 is null).Select(s => s.SamplingPoint).Order(StringComparer.Ordinal).ToList();
        context.Issues.Info("value.capture",
            $"{ozone.Count} ozone series read; {ozoneShort.Count} have fewer than 5 summer months with enough daily values (or are not hourly), so they give no count of days above 120 µg/m³" +
            (ozoneShort.Count == 0 ? "." : $": {string.Join(", ", ozoneShort.Take(30))}"), resource.Url);
        ReportSampled(context, series.Where(s => s.Sampled is not null).ToList(), resource.Url);
        context.RowsRead += series.Count;
        return new Measured(resource.Url, byStation);
    }

    /// <summary>Benzo(a)pyrene and metals: series short of the minimum time coverage, zero values, months without samples.</summary>
    private static void ReportSampled(OverlayContext context, List<SeriesSummary> sampled, string url)
    {
        var shortOfCoverage = sampled.Where(s => !s.Sampled!.MeetsTimeCoverage)
            .Select(s => $"{s.SamplingPoint} ({s.Sampled!.AssessmentType}, {s.Sampled.Coverage * 100:0.0} % of {s.Sampled.MinCoverage * 100:0} %)")
            .Order(StringComparer.Ordinal)
            .ToList();
        context.Issues.Info("value.capture",
            $"{sampled.Count} benzo(a)pyrene and metal series read; {shortOfCoverage.Count} have less than the minimum time coverage (Directive 2004/107/EC Annex IV, 2008/50/EC Annex I), so their stations show no annual mean for that pollutant" +
            (shortOfCoverage.Count == 0 ? "." : $": {string.Join(", ", shortOfCoverage.Take(30))}"), url);

        var zeros = sampled.Where(s => s.Sampled!.ZeroValues > 0).Select(s => $"{s.SamplingPoint} ({s.Sampled!.ZeroValues})").Order(StringComparer.Ordinal).ToList();
        if (zeros.Count > 0)
        {
            context.Issues.Info("value.zero",
                $"{zeros.Count} benzo(a)pyrene and metal series have valid samples of exactly 0 (perhaps below the detection limit, which the file does not flag), averaged as 0: {string.Join(", ", zeros.Take(30))}", url);
        }

        // Fixed measurements are meant to be spread over the whole year (Annex IV); indicative ones skip months by design.
        var gaps = sampled.Where(s => s.Sampled!.AssessmentType == "fixed" && s.Sampled.MonthsWithoutValues.Count > 0)
            .Select(s => $"{s.SamplingPoint} (months {string.Join(", ", s.Sampled!.MonthsWithoutValues)})")
            .Order(StringComparer.Ordinal)
            .ToList();
        if (gaps.Count > 0)
        {
            context.Issues.Info("value.coverage",
                $"{gaps.Count} fixed benzo(a)pyrene or metal series have calendar months without a valid sample, so their sampling is not spread over the whole year (Annex IV asks for an even spread; the mean is still shown when the time coverage is met): {string.Join(", ", gaps.Take(30))}", url);
        }
    }

    private static readonly IReadOnlyList<(string Code, string Name)> SampledNames =
    [
        (AirQualityMeasurements.BaP, "benzo(a)pyrene"), (AirQualityMeasurements.Arsenic, "arsenic"), (AirQualityMeasurements.Cadmium, "cadmium"),
        (AirQualityMeasurements.Nickel, "nickel"), (AirQualityMeasurements.Lead, "lead"),
    ];

    /// <summary>"In the 2024 data: benzo(a)pyrene fixed; arsenic indicative; …" from the series shown.</summary>
    private static string AssessmentTypes(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, int year)
    {
        var parts = SampledNames
            .Select(p => (p.Name, Types: byStation.Values
                .Select(station => station.GetValueOrDefault(p.Code)?.Sampled?.AssessmentType ?? "")
                .Where(t => t.Length > 0)
                .Distinct(StringComparer.Ordinal)
                .Order(StringComparer.Ordinal)
                .ToList()))
            .Where(p => p.Types.Count > 0)
            .Select(p => $"{p.Name} {string.Join(" and ", p.Types)}")
            .ToList();
        return parts.Count == 0 ? $"The {year} data has no such series." : $"Measurement types in the {year} data: {string.Join("; ", parts)}.";
    }

    private static double? SampledMeanOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        SeriesOf(byStation, station, pollutant) is { Sampled.MeetsTimeCoverage: true, Mean: { } mean } ? Math.Round(mean, 4) : null;

    private static double? CoverageOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        SeriesOf(byStation, station, pollutant)?.Sampled is { } s ? Math.Round(s.Coverage * 100, 1) : null;

    private static SeriesSummary? SeriesOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        byStation.TryGetValue(station, out var p) && p.TryGetValue(pollutant, out var s) ? s : null;

    private static double? MeanOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        SeriesOf(byStation, station, pollutant) is { MeetsAnnualCapture: true, Mean: { } mean } ? Math.Round(mean, 2) : null;

    private static double? CaptureOf(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant) =>
        SeriesOf(byStation, station, pollutant) is { } s ? Math.Round(s.Capture * 100, 1) : null;

    /// <summary>The summarised pollutants (by notation) that are measured here.</summary>
    private static readonly IReadOnlyList<(string Code, string Notation)> Summarised =
    [
        (AirQualityMeasurements.Pm10, "PM10"), (AirQualityMeasurements.Pm25, "PM2.5"), (AirQualityMeasurements.No2, "NO2"),
        (AirQualityMeasurements.O3, "O3"), (AirQualityMeasurements.So2, "SO2"), (AirQualityMeasurements.Co, "CO"),
        (AirQualityMeasurements.C6H6, "C6H6"), (AirQualityMeasurements.BaP, "BaP in PM10"), (AirQualityMeasurements.Arsenic, "As in PM10"),
        (AirQualityMeasurements.Cadmium, "Cd in PM10"), (AirQualityMeasurements.Nickel, "Ni in PM10"), (AirQualityMeasurements.Lead, "Pb in PM10"),
    ];

    /// <summary>
    /// Pollutants the station lists (dataflow D) that Locatrix summarises but that have no series in the measurements,
    /// so the card can say so instead of leaving their rows out without a word.
    /// </summary>
    private static string? WithoutValues(Dictionary<string, Dictionary<string, SeriesSummary>> byStation, AirQualityStation station)
    {
        var missing = Summarised
            .Where(p => station.Pollutants.Contains(p.Notation, StringComparer.Ordinal) && SeriesOf(byStation, station.Id, p.Code) is null)
            .Select(p => p.Notation)
            .ToList();
        return missing.Count == 0 ? null : string.Join(", ", missing);
    }

    /// <summary>A statistic of a station's series for a pollutant, only when the series meets the 90 % rule.</summary>
    private static object? AnnualOf(
        Dictionary<string, Dictionary<string, SeriesSummary>> byStation, string station, string pollutant, Func<SeriesSummary, object?> value) =>
        SeriesOf(byStation, station, pollutant) is { MeetsAnnualCapture: true } s ? value(s) : null;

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
                Numbers.TryParseFinite(altitude, out var alt) ? alt : null,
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
            || !Numbers.TryParseFinite(parts[0], out var lat)
            || !Numbers.TryParseFinite(parts[1], out var lon)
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
