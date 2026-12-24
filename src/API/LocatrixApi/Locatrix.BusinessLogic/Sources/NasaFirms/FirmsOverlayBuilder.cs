using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Sources.NasaFirms;

/// <summary>
/// NASA FIRMS active-fire detections of the country, one point per detection, shown one year at a time (ADR-0045): the
/// yearly per-country files of VIIRS S-NPP (375 m, 2012 on) and MODIS (1 km, Terra and Aqua, 2001 on), every year that
/// ended before the build. Kept: vegetation fires (type 0) whose confidence is not low (<see cref="FirmsDetections"/>).
/// Every detection is in the vector tiles (with its date, so the map filters by year); the GeoJSON file holds the latest
/// year only, as an overview. Each point's municipality is found in the UAT polygons (<see cref="LowestLevelPlacing"/>).
/// A year's file that is missing fails the layer, so its previous version stays published; only the latest year may be
/// missing (not published yet), which is reported.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-firms-fire-detections</c>, ADR-0063).</param>
public sealed class FirmsOverlayBuilder(LowestLevelPlacing placing, string countryCode) : IOverlayBuilder, IDeclaredOverlayProperties, ICountrySpecific
{
    /// <summary>The id without its country's prefix.</summary>
    public const string LocalId = "firms-fire-detections";
    public const string BaseUrl = "https://firms.modaps.eosdis.nasa.gov/data/country";
    public const int ViirsFrom = 2012;
    public const int ModisFrom = 2001;
    public const int MinTileZoom = 5;
    public const int MaxTileZoom = 6;

    public static readonly IReadOnlyList<OverlayProperty> Properties =
    [
        new OverlayProperty("date", "Date of detection (UTC)", OverlayPropertyKind.Date),
        new OverlayProperty("instrument", "Instrument", OverlayPropertyKind.Text),
        new OverlayProperty("confidence", "Detection confidence", OverlayPropertyKind.Text),
        new OverlayProperty("frp", "Fire radiative power", OverlayPropertyKind.Number, "MW", 1),
        new OverlayProperty("daynight", "Day or night pass", OverlayPropertyKind.Text),
        OsmLayers.MunicipalityProperty,
        OsmLayers.UatProperty,
    ];

    public string OverlayId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    public IReadOnlyList<OverlayProperty> DeclaredProperties => Properties;

    /// <summary>
    /// The yearly file of an instrument ("viirs-snpp", "modis") for a country, by its name in FIRMS's files
    /// (<see cref="ICountryPack.FirmsCountryName"/>; the files are cut by FIRMS's own country borders).
    /// </summary>
    public static string FileUrl(string countryName, string instrument, int year)
    {
        var folder = instrument == FirmsDetections.Viirs ? "viirs-snpp" : "modis";
        return $"{BaseUrl}/{folder}/{year}/{folder}_{year}_{countryName}.csv";
    }

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var countryName = context.Country.FirmsCountryName ?? throw new InvalidDataException($"{context.Country.Name} has no FIRMS country file.");
        var lastYear = context.BuildTime.UtcDateTime.Year - 1;
        var detections = new List<FirmsDetection>();
        var urls = new List<string>();
        var retrieved = DateTimeOffset.MinValue;
        var summaries = new List<string>();
        int otherType = 0, low = 0, unreadable = 0, lines = 0;
        foreach (var (instrument, from) in new[] { (FirmsDetections.Viirs, ViirsFrom), (FirmsDetections.Modis, ModisFrom) })
        {
            var years = new List<int>();
            for (var year = from; year <= lastYear; year++)
            {
                var url = FileUrl(countryName, instrument, year);
                RawFile file;
                try
                {
                    file = await context.Raw.GetAsync(SourceRegistry.NasaFirms.Id, url, ct);
                }
                catch (SourceUnavailableException ex) when (ex.StatusCode == 404 && year == lastYear)
                {
                    context.Issues.Info("firms.year-missing", $"{instrument} {year}: FIRMS has not published the country file yet (HTTP 404); the layer ends in {year - 1}.", url);
                    continue;
                }
                catch (SourceUnavailableException ex) when (ex.StatusCode == 404)
                {
                    throw new InvalidDataException($"{instrument} {year}: the FIRMS country file is missing (HTTP 404); the layer is not rebuilt, so its previous version stays published. {url}", ex);
                }

                var (kept, summary) = FirmsDetections.Parse(file.ReadAllBytes(), instrument);
                if (kept.Any(d => d.Date.Year != year))
                {
                    throw new InvalidDataException($"{instrument} {year}: the file holds detections of other years ({kept.First(d => d.Date.Year != year).Date:yyyy-MM-dd}). {url}");
                }

                detections.AddRange(kept);
                urls.Add(url);
                years.Add(year);
                retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
                (lines, otherType, low, unreadable) = (lines + summary.Lines, otherType + summary.OtherType, low + summary.LowConfidence, unreadable + summary.Unreadable);
            }

            summaries.Add($"{instrument}: {years.Count} yearly files, {(years.Count == 0 ? "none" : $"{years.Min()}–{years.Max()}")}");
        }

        context.RowsRead = lines;
        if (detections.Count == 0)
        {
            throw new InvalidDataException("No FIRMS detection was read.");
        }

        if (unreadable > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{unreadable} lines of the FIRMS files could not be read (columns, coordinates, date, confidence or type) and are left out.");
        }

        context.Issues.Info("firms.kept", string.Create(CultureInfo.InvariantCulture,
            $"{string.Join("; ", summaries)}. {lines:N0} detections read; kept {detections.Count:N0} vegetation-fire detections (type 0) with nominal or high confidence; left out {otherType:N0} of other types (volcano, static land source, offshore) and {low:N0} of low confidence."));

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var outside = 0;
        var features = new List<OverlayFeature>(detections.Count);
        foreach (var d in detections.OrderBy(d => d.Date).ThenBy(d => d.Instrument, StringComparer.Ordinal).ThenBy(d => d.Row))
        {
            var point = factory.CreatePoint(new Coordinate(Math.Round(d.Longitude, 4), Math.Round(d.Latitude, 4)));
            var properties = new Dictionary<string, object?>
            {
                ["date"] = d.Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                ["instrument"] = d.Instrument,
                ["confidence"] = d.Confidence,
                ["frp"] = d.Frp,
                ["daynight"] = d.Daynight,
            };
            if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
            {
                outside++;
            }

            var id = $"{(d.Instrument == FirmsDetections.Viirs ? "v" : "m")}{d.Date.Year}-{d.Row}";
            features.Add(new OverlayFeature(id, $"{d.Instrument} fire detection", point, properties));
        }

        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "fire detections", CountryPacks.LowestLevelPolygonsOf(context.Country).SourceUrl);

        var first = detections.Min(d => d.Date.Year);
        var last = detections.Max(d => d.Date.Year);
        var draft = new OverlayDraft(
            OverlayId,
            "Fire detections by satellite (NASA FIRMS)",
            "Active-fire detections by the VIIRS (from 2012) and MODIS (from 2001) satellite instruments, from NASA's Fire Information for Resource Management System (FIRMS): vegetation fires with nominal or high confidence, including agricultural burning, one year at a time.",
            Categories.Hazards,
            OverlayGeometry.Point,
            [SourceRegistry.NasaFirms.Id],
            $"{first}–{last}",
            Properties,
            new OverlayStyle(
                ColorBy: "instrument",
                Categories: [new OverlayCategory(FirmsDetections.Viirs, "VIIRS (375 m)"), new OverlayCategory(FirmsDetections.Modis, "MODIS (1 km)")],
                SizeBy: "frp",
                SizeDomain: [0, 100]),
            urls,
            retrieved,
            null,
            [
                "A detection is a satellite pixel (375 m for VIIRS, 1 km for MODIS) with an active fire when the satellite passed; many are agricultural or stubble burning, and one fire is often detected several times. A detection is not a count of fires.",
                "Kept: FIRMS type 0 (presumed vegetation fire) with a confidence that is not low: VIIRS classes nominal and high, MODIS 30 % and above (FIRMS's classes: low below 30 %, nominal 30–79 %, high 80 % and above).",
                "VIIRS (on Suomi NPP, from 2012) and MODIS (on Terra and Aqua, from 2001) see the same fires: their detections are not added up.",
                $"FIRMS cuts the country files by its own country borders; each detection's municipality (UAT) is found by Clar in {context.Country.LowestLevelPolygonsName}, and detections outside every UAT have none.",
                "Every year that ended before the data update is included; the map shows one year at a time. The GeoJSON download holds the latest year; the map's own files hold every year.",
                "From the yearly country files FIRMS publishes (firms.modaps.eosdis.nasa.gov/data/country), which are not a documented interface: a missing year stops the layer from being rebuilt.",
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinTileZoom, MaxTileZoom),
            Time: new OverlayTime("date", OverlayTimeResolution.Year));

        var archive = OverlayTiling.Archive(new OverlayBuildOutput(draft, features));
        var lastYearPrefix = last.ToString(CultureInfo.InvariantCulture);
        var overview = features.Where(f => ((string)f.Properties["date"]!).StartsWith(lastYearPrefix, StringComparison.Ordinal)).ToList();
        context.Issues.Info("firms.overview", string.Create(CultureInfo.InvariantCulture,
            $"The GeoJSON holds the {overview.Count:N0} detections of {last}; the tiles hold all {features.Count:N0} ({first}–{last})."));
        return new OverlayBuildOutput(draft, overview, archive, features.Count, lastYearPrefix);
    }
}
