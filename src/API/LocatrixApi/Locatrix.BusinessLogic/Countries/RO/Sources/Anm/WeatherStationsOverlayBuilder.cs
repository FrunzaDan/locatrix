using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm;

/// <summary>One day of a station's climate record. Null: not measured.</summary>
/// <param name="Precipitation">mm; the source's −1 ("trace", between 0 and 0.05 mm) is read as 0.</param>
public sealed record ClimateDay(DateOnly Date, double? MeanTemp, double? MinTemp, double? MaxTemp, double? Precipitation);

/// <summary>A station's statistics for one calendar year. A value is null when too few days were measured.</summary>
public sealed record ClimateYear(int DaysInYear, int TemperatureDays, int PrecipitationDays,
    double? MeanTemp, double? MinTemp, double? MaxTemp, double? Precipitation);

/// <summary>
/// ANM weather stations with statistics of the last complete calendar year, from ANM's open climate data (daily,
/// quality-controlled; CC BY 4.0, data.gov.ro dataset <c>climatologie-statii</c>). Station positions come from
/// ANM's EDR API; daily values from its bulk download, one zip of monthly CSV files per station and year.
/// </summary>
public sealed partial class WeatherStationsOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IRomaniaSpecific
{
    public const string LocationsUrl = "https://odp.meteoromania.ro/edrapi/collections/observations/locations";
    public const string BulkUrl = "https://odp.meteoromania.ro/station_data_series/climate/daily";
    private const string RawSource = "anm";
    private static readonly string[] Header = ["wsi", "an", "luna", "zi", "ff", "p", "r", "ta", "tn", "tx"];

    /// <summary>Temperature statistics need at least this share of the year's days.</summary>
    public const double MinTemperatureCoverage = 0.95;

    public string OverlayId => "ro-weather-stations";

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var year = context.BuildTime.Year - 1;
        var locationsFile = await context.Raw.GetAsync(RawSource, LocationsUrl, ct);
        var stations = ParseLocations(locationsFile.ReadAllBytes());
        if (stations.Count == 0)
        {
            throw new InvalidDataException("ANM returned no station locations.");
        }

        await ReportUnlocatedAsync(context, stations, ct);

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var outside = 0;
        var features = new List<OverlayFeature>();
        var noFile = new List<string>();
        var partialTemperature = new List<string>();
        var partialPrecipitation = new List<string>();
        var urls = new List<string> { LocationsUrl };
        var titleCase = CultureInfo.GetCultureInfo("ro-RO").TextInfo;

        foreach (var station in stations)
        {
            var url = $"{BulkUrl}/{station.Wsi}/{station.Wsi}_{year}.zip";
            ClimateYear? stats = null;
            try
            {
                var file = await context.Raw.GetAsync(RawSource, url, ct);
                urls.Add(url);
                var days = ReadZip(file.ReadAllBytes(), station.Wsi, year, context.Issues);
                context.RowsRead += days.Count;
                stats = Summarize(days, year);
            }
            catch (SourceUnavailableException ex) when (ex.StatusCode == 404)
            {
                noFile.Add(station.Name);
            }

            if (stats is not null && stats.MeanTemp is null)
            {
                partialTemperature.Add($"{station.Name} ({stats.TemperatureDays} days)");
            }

            if (stats is not null && stats.Precipitation is null)
            {
                partialPrecipitation.Add($"{station.Name} ({stats.PrecipitationDays} days)");
            }

            var point = factory.CreatePoint(new Coordinate(station.Longitude, station.Latitude));
            var properties = new Dictionary<string, object?>
            {
                ["wsi"] = station.Wsi,
                ["meanTemp"] = stats?.MeanTemp,
                ["minTemp"] = stats?.MinTemp,
                ["maxTemp"] = stats?.MaxTemp,
                ["precipitation"] = stats?.Precipitation,
                ["daysMeasured"] = stats?.TemperatureDays ?? 0,
            };
            if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
            {
                outside++;
            }

            features.Add(new OverlayFeature(station.Wsi, titleCase.ToTitleCase(station.Name.ToLower(CultureInfo.GetCultureInfo("ro-RO"))), point, properties));
        }

        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "stations", UatBoundaryBuilder.ServiceUrl);

        if (noFile.Count > 0)
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"{noFile.Count} stations have no daily data file for {year}; shown without values: {Sample(noFile)}");
        }

        if (partialTemperature.Count > 0)
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod,
                $"{partialTemperature.Count} stations measured temperature on fewer than {MinTemperatureCoverage:P0} of the days of {year}; no temperature statistics are published for them: {Sample(partialTemperature)}");
        }

        if (partialPrecipitation.Count > 0)
        {
            context.Issues.Warning(IssueCodes.SourceMissingPeriod,
                $"{partialPrecipitation.Count} stations miss precipitation on at least one day of {year}; no yearly total is published for them: {Sample(partialPrecipitation)}");
        }

        var draft = new OverlayDraft(
            OverlayId,
            "Weather stations (yearly climate)",
            $"Weather stations of the National Meteorological Administration (ANM) with the mean, lowest and highest air temperature and the total precipitation of {year}, computed by Locatrix from ANM's quality-controlled daily data.",
            Categories.Climate,
            OverlayGeometry.Point,
            [SourceRegistry.AnmClimate.Id],
            year.ToString(CultureInfo.InvariantCulture),
            [
                new OverlayProperty("meanTemp", "Mean air temperature", OverlayPropertyKind.Number, "°C", 1),
                new OverlayProperty("minTemp", "Lowest daily minimum", OverlayPropertyKind.Number, "°C", 1),
                new OverlayProperty("maxTemp", "Highest daily maximum", OverlayPropertyKind.Number, "°C", 1),
                new OverlayProperty("precipitation", "Total precipitation", OverlayPropertyKind.Number, "mm", 0),
                new OverlayProperty("daysMeasured", "Days with temperature data", OverlayPropertyKind.Number, Decimals: 0),
                new OverlayProperty("wsi", "WIGOS station id", OverlayPropertyKind.Text),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
            ],
            new OverlayStyle(),
            urls,
            locationsFile.RetrievedAt,
            null,
            [
                $"Mean temperature is the average of the daily means (measured at 2 m). It, and the lowest and highest values, are published only when at least {MinTemperatureCoverage:P0} of the days of the year were measured.",
                "Total precipitation is published only when every day of the year has a value. Days with a trace (under 0.05 mm, coded −1 by ANM) count as 0.",
                "Each station's municipality (UAT) is found by Locatrix in ANCPI's UAT polygons; a station outside every UAT has none.",
                "Computed by Locatrix from ANM daily values; ANM does not publish these yearly figures in this form.",
            ],
            Decimals: 4);

        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>Stations in the bulk download without a location in the EDR API cannot be placed; they are reported.</summary>
    private static async Task ReportUnlocatedAsync(OverlayContext context, IReadOnlyList<StationLocation> stations, CancellationToken ct)
    {
        try
        {
            var listing = await context.Raw.GetAsync(RawSource, BulkUrl + "/", ct);
            var located = stations.Select(s => s.Wsi).ToHashSet(StringComparer.Ordinal);
            var unlocated = WsiPattern().Matches(Encoding.UTF8.GetString(listing.ReadAllBytes()))
                .Select(m => m.Value)
                .Distinct(StringComparer.Ordinal)
                .Where(id => !located.Contains(id))
                .Order(StringComparer.Ordinal)
                .ToList();
            if (unlocated.Count > 0)
            {
                context.Issues.Info("source.unlocated",
                    $"{unlocated.Count} stations of the bulk download have no location in ANM's station list and are not shown: {Sample(unlocated)}", BulkUrl);
            }
        }
        catch (SourceUnavailableException ex)
        {
            context.Issues.Warning(IssueCodes.SourceHttpError, $"The bulk station listing could not be read (HTTP {ex.StatusCode}); stations without a location were not checked.", BulkUrl);
        }
    }

    [GeneratedRegex(@"\d+-\d+-\d+-\d+(?=/)")]
    private static partial Regex WsiPattern();

    public sealed record StationLocation(string Wsi, string Name, double Longitude, double Latitude);

    public static List<StationLocation> ParseLocations(byte[] geojson)
    {
        using var doc = JsonDocument.Parse(geojson);
        var result = new List<StationLocation>();
        foreach (var f in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            var c = f.GetProperty("geometry").GetProperty("coordinates");
            result.Add(new StationLocation(
                f.GetProperty("id").GetString()!,
                f.GetProperty("properties").GetProperty("name").GetString()!.Trim(),
                c[0].GetDouble(),
                c[1].GetDouble()));
        }

        return result.OrderBy(s => s.Wsi, StringComparer.Ordinal).ToList();
    }

    /// <summary>Reads every monthly CSV in a station-year zip. Rows of another station or year are reported and skipped.</summary>
    public static List<ClimateDay> ReadZip(byte[] zip, string wsi, int year, IssueLog issues)
    {
        using var archive = new ZipArchive(new MemoryStream(zip), ZipArchiveMode.Read);
        var days = new Dictionary<DateOnly, ClimateDay>();
        var duplicates = 0;
        var foreign = 0;
        foreach (var entry in archive.Entries.Where(e => e.FullName.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)))
        {
            using var reader = new StreamReader(entry.Open(), Encoding.UTF8);
            foreach (var day in ParseCsv(reader.ReadToEnd(), wsi, year, ref foreign))
            {
                if (!days.TryAdd(day.Date, day))
                {
                    duplicates++;
                }
            }
        }

        if (duplicates > 0)
        {
            issues.Warning(IssueCodes.DuplicateObservation, $"{wsi} {year}: {duplicates} days appear more than once; the first is used.");
        }

        if (foreign > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{wsi} {year}: {foreign} rows belong to another station or year, or have an invalid date; skipped.");
        }

        return days.Values.OrderBy(d => d.Date).ToList();
    }

    /// <summary>Parses one monthly file: a free-text description, then the header <c>wsi,an,luna,zi,ff,p,r,ta,tn,tx</c>.</summary>
    public static IEnumerable<ClimateDay> ParseCsv(string text, string wsi, int year, ref int foreign)
    {
        var lines = text.Split('\n').Select(l => l.TrimEnd('\r')).ToList();
        var headerIndex = lines.FindIndex(l => l.Split(',').Select(c => c.Trim()).SequenceEqual(Header));
        if (headerIndex < 0)
        {
            throw new InvalidDataException($"{wsi} {year}: daily CSV header 'wsi,an,luna,zi,ff,p,r,ta,tn,tx' not found; the format changed.");
        }

        var result = new List<ClimateDay>();
        foreach (var line in lines.Skip(headerIndex + 1).Where(l => l.Trim().Length > 0))
        {
            var cells = line.Split(',');
            if (cells.Length != Header.Length || cells[0].Trim() != wsi
                || !int.TryParse(cells[1], CultureInfo.InvariantCulture, out var y) || y != year
                || !int.TryParse(cells[2], CultureInfo.InvariantCulture, out var m)
                || !int.TryParse(cells[3], CultureInfo.InvariantCulture, out var d)
                || m is < 1 or > 12 || d < 1 || d > DateTime.DaysInMonth(y, m))
            {
                foreign++;
                continue;
            }

            var r = Number(cells[6]);
            result.Add(new ClimateDay(new DateOnly(y, m, d), Number(cells[7]), Number(cells[8]), Number(cells[9]),
                r is { } rain && rain < 0 ? 0 : r));
        }

        return result;
    }

    public static ClimateYear Summarize(IReadOnlyList<ClimateDay> days, int year)
    {
        var daysInYear = DateTime.IsLeapYear(year) ? 366 : 365;
        var temperature = days.Where(d => d.MeanTemp is not null).ToList();
        var minDays = days.Where(d => d.MinTemp is not null).ToList();
        var maxDays = days.Where(d => d.MaxTemp is not null).ToList();
        var rain = days.Where(d => d.Precipitation is not null).ToList();
        var needed = (int)Math.Ceiling(daysInYear * MinTemperatureCoverage);

        double Round(double v) => Math.Round(v, 1, MidpointRounding.AwayFromZero);
        return new ClimateYear(
            daysInYear,
            temperature.Count,
            rain.Count,
            temperature.Count >= needed ? Round(temperature.Average(d => d.MeanTemp!.Value)) : null,
            minDays.Count >= needed ? minDays.Min(d => d.MinTemp!.Value) : null,
            maxDays.Count >= needed ? maxDays.Max(d => d.MaxTemp!.Value) : null,
            rain.Count == daysInYear ? Round(rain.Sum(d => d.Precipitation!.Value)) : null);
    }

    private static double? Number(string cell) =>
        Numbers.TryParseFinite(cell.Trim(), out var v) ? v : null;

    private static string Sample(List<string> items) =>
        string.Join(", ", items.Take(20)) + (items.Count > 20 ? ", …" : "");
}
