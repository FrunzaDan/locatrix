using System.Globalization;
using System.Xml.Linq;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>
/// The annual means of PM2.5, PM10 and NO2 in the years before the latest one, for the stations still open: one property
/// per pollutant and year (<c>pm25Mean2023</c>, beside the latest year's <c>pm25Mean</c>), so "the air at the nearest
/// station" can show every year that was measured. The rules are those of the latest year (90 % of the year's values).
/// A station that stood elsewhere in an earlier year's report gets no value for that year: it is another place's air. One
/// registered again under a new code (seven on 2022-01-01) is the same station: same name, same place.
/// </summary>
public sealed class AirQualityHistory
{
    /// <summary>Positions rounded to two decimals differ by up to about 0.7 km between reports; a move is more than this.</summary>
    public const double MaxMoveKm = 1;

    public static readonly IReadOnlyList<(string Code, string Id, string Notation)> Pollutants =
    [
        (AirQualityMeasurements.Pm10, "pm10", "PM10"), (AirQualityMeasurements.Pm25, "pm25", "PM2.5"), (AirQualityMeasurements.No2, "no2", "NO2"),
    ];

    private readonly Dictionary<(string Station, string Pollutant, int Year), double> _means = [];

    /// <summary>The published properties, by pollutant, latest year first; only years with a value at some station.</summary>
    public IReadOnlyList<(OverlayProperty Property, string Pollutant, int Year)> Properties =>
        Pollutants.SelectMany(p => _means.Keys
                .Where(k => k.Pollutant == p.Code)
                .Select(k => k.Year)
                .Distinct()
                .OrderDescending()
                .Select(year => (
                    // A group of its own: the card leaves a year without a value out.
                    new OverlayProperty(string.Create(CultureInfo.InvariantCulture, $"{p.Id}Mean{year}"), $"{p.Notation} annual mean in {year}",
                        OverlayPropertyKind.Number, "µg/m³", 1, AirQualityMeasurements.AnnualMeanBands(p.Code), Group: $"{p.Notation} {year}"),
                    p.Code, year)))
            .ToList();

    public List<string> Urls { get; } = [];

    /// <summary>The note on the earlier years, or null when there are none.</summary>
    public string? Note => _means.Count == 0
        ? null
        : string.Create(CultureInfo.InvariantCulture,
            $"PM10, PM2.5 and NO2 also have annual means from {_means.Keys.Min(k => k.Year)} to {_means.Keys.Max(k => k.Year)}, by the same rules, for the stations still open. A year is left out where a station had too few valid values, did not measure the pollutant, or stood more than {MaxMoveKm} km from where it is now.");

    public double? MeanOf(string station, string pollutant, int year) =>
        _means.TryGetValue((station, pollutant, year), out var mean) ? Math.Round(mean, 4) : null;

    /// <summary>
    /// Reads each earlier edition of the station list with the measurements of its year. A year without measurements is
    /// reported and skipped; a download or read failure fails the layer (the previous version is kept).
    /// </summary>
    public static async Task<AirQualityHistory> LoadAsync(
        OverlayContext context, IReadOnlyList<(CkanResource Resource, int Year)> editions, IReadOnlyList<AirQualityStation> open, CancellationToken ct)
    {
        var history = new AirQualityHistory();
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(AirQualityMeasurements.Package, ct);
        foreach (var (list, year) in editions)
        {
            var resource = package.Resources.FirstOrDefault(r => AirQualityStationsOverlayBuilder.YearOf(r.Name) == year);
            if (resource is null)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"No validated measurements (dataflow E1a) for {year}; the stations have no values of that year.");
                continue;
            }

            await history.AddYearAsync(context, year, list.Url, resource.Url, open, ct);
        }

        return history;
    }

    private async Task AddYearAsync(
        OverlayContext context, int year, string stationsUrl, string measurementsUrl, IReadOnlyList<AirQualityStation> open, CancellationToken ct)
    {
        var listed = XDocument.Load((await context.Raw.GetAsync("data-gov-ro", stationsUrl, ct)).Path);
        var before = AirQualityStationsOverlayBuilder.Parse(listed, new HashSet<string>(StringComparer.Ordinal))
            .ToDictionary(s => s.Id, StringComparer.Ordinal);

        var problems = new List<string>();
        List<SeriesSummary> series;
        var file = await context.Raw.GetAsync("data-gov-ro", measurementsUrl, ct);
        await using (var stream = file.OpenRead())
        {
            series = AirQualityMeasurements.Read(stream, Pollutants.Select(p => p.Code).ToHashSet(StringComparer.Ordinal), problems);
        }

        var wrongUnit = series.Where(s => s.Unit != AirQualityMeasurements.UnitOf(s.Pollutant)).ToList();
        problems.AddRange(wrongUnit.Select(s => $"{s.SamplingPoint}: unit '{s.Unit}'; series left out"));
        var unmatched = new List<string>();
        var byStation = AirQualityMeasurements.ByStation(
            series.Except(wrongUnit), year, AirQualityStationsOverlayBuilder.StationsBySamplingPoint(listed), unmatched);
        problems.AddRange(unmatched.Select(p => $"{p}: not in the station list of {year}"));

        var moved = new List<string>();
        var renewed = new List<string>();
        var used = new HashSet<string>(open.Select(s => s.Id), StringComparer.Ordinal);
        foreach (var station in open)
        {
            if (!before.TryGetValue(station.Id, out var then))
            {
                then = before.Values.FirstOrDefault(s => !used.Contains(s.Id) && s.Name == station.Name && Kilometres(station, s) <= MaxMoveKm);
                if (then is not null && byStation.ContainsKey(then.Id))
                {
                    used.Add(then.Id);
                    renewed.Add($"{station.Name} ({then.Id}, now {station.Id})");
                }
            }

            if (then is null || !byStation.TryGetValue(then.Id, out var measured))
            {
                continue;
            }

            var km = Kilometres(station, then);
            if (km > MaxMoveKm)
            {
                moved.Add(string.Create(CultureInfo.InvariantCulture, $"{station.Name} ({km:0.0} km)"));
                continue;
            }

            foreach (var s in measured.Values.Where(s => s.Mean is not null && s.MeetsAnnualCapture(year)))
            {
                _means[(station.Id, s.Pollutant, year)] = s.Mean!.Value;
            }
        }

        if (problems.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{year}: {problems.Count} measurement problems: {string.Join("; ", problems.Take(30))}", measurementsUrl);
        }

        if (moved.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid,
                $"{year}: {moved.Count} stations with measurements stood elsewhere than now, so that year's values are left out: {string.Join(", ", moved)}", stationsUrl);
        }

        if (renewed.Count > 0)
        {
            context.Issues.Info("source.station-renewed",
                $"{year}: {renewed.Count} stations were listed under another code, with the same name and place, and are read as the same station: {string.Join(", ", renewed)}", stationsUrl);
        }

        var closed = byStation.Keys.Count(id => !used.Contains(id));
        context.Issues.Info("value.capture",
            $"{year}: {series.Count} PM10/PM2.5/NO2 series read; {series.Count(s => !s.MeetsAnnualCapture(year))} have valid values on less than 90 % of the year and give no annual mean; {closed} stations with measurements are closed now and not shown.", measurementsUrl);
        context.RowsRead += series.Count;
        Urls.AddRange([stationsUrl, measurementsUrl]);
    }

    /// <summary>Great-circle distance between two positions of a station.</summary>
    private static double Kilometres(AirQualityStation a, AirQualityStation b)
    {
        static double Rad(double degrees) => degrees * Math.PI / 180;
        var h = Math.Pow(Math.Sin(Rad(b.Latitude - a.Latitude) / 2), 2)
                + Math.Cos(Rad(a.Latitude)) * Math.Cos(Rad(b.Latitude)) * Math.Pow(Math.Sin(Rad(b.Longitude - a.Longitude) / 2), 2);
        return 2 * 6371 * Math.Asin(Math.Sqrt(h));
    }
}
