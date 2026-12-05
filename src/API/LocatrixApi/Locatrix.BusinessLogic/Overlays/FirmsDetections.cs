using System.Globalization;
using System.Text;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>One active-fire detection of a FIRMS yearly country file, as kept (vegetation fire, confidence not low).</summary>
/// <param name="Row">The line's number in its file (1 = the first data line): with the instrument and year, the detection's id.</param>
/// <param name="Confidence">"nominal" or "high" (FIRMS's classes; MODIS percentages mapped to them).</param>
/// <param name="Frp">Fire radiative power in megawatts, when given.</param>
/// <param name="Daynight">"day" or "night".</param>
public sealed record FirmsDetection(
    int Row, string Instrument, double Latitude, double Longitude, DateOnly Date, string Confidence, double? Frp, string Daynight);

/// <summary>What a file held besides the detections kept: the lines left out by rule and the lines that could not be read.</summary>
public sealed record FirmsFileSummary(int Lines, int OtherType, int LowConfidence, int Unreadable);

/// <summary>
/// Reads NASA FIRMS yearly per-country CSV files (VIIRS S-NPP and MODIS archives). Columns are read by their header
/// names: latitude, longitude, acq_date, confidence, frp, daynight, type. Kept: <c>type</c> 0 ("presumed vegetation
/// fire"; 1 volcano, 2 other static land source, 3 offshore are left out) with a confidence that is not low: VIIRS
/// classes <c>n</c>/<c>h</c> (not <c>l</c>), MODIS 30 % and above (FIRMS's classes: low 0–29, nominal 30–79, high 80–100).
/// </summary>
public static class FirmsDetections
{
    public const string Viirs = "VIIRS";
    public const string Modis = "MODIS";

    /// <summary>MODIS confidences below this percentage are FIRMS's "low" class.</summary>
    public const int ModisNominalFrom = 30;

    /// <summary>MODIS confidences from this percentage are FIRMS's "high" class.</summary>
    public const int ModisHighFrom = 80;

    private static readonly string[] Required = ["latitude", "longitude", "acq_date", "confidence", "daynight", "type"];

    public static (List<FirmsDetection> Detections, FirmsFileSummary Summary) Parse(byte[] csv, string instrument)
    {
        ArgumentNullException.ThrowIfNull(csv);
        if (instrument is not (Viirs or Modis))
        {
            throw new ArgumentOutOfRangeException(nameof(instrument), instrument, "VIIRS or MODIS.");
        }

        var lines = Encoding.UTF8.GetString(csv).Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length == 0)
        {
            throw new InvalidDataException("The FIRMS file is empty.");
        }

        var header = lines[0].Split(',').Select(h => h.Trim()).ToList();
        var missing = Required.Where(r => !header.Contains(r)).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"The FIRMS file lacks the columns {string.Join(", ", missing)} (header: {lines[0]}).");
        }

        int Col(string name) => header.IndexOf(name);
        int lat = Col("latitude"), lon = Col("longitude"), date = Col("acq_date"), confidence = Col("confidence"),
            frp = Col("frp"), daynight = Col("daynight"), type = Col("type");
        var kept = new List<FirmsDetection>();
        int otherType = 0, low = 0, unreadable = 0;
        for (var i = 1; i < lines.Length; i++)
        {
            var f = lines[i].Split(',');
            if (f.Length != header.Count
                || !double.TryParse(f[lat], NumberStyles.Float, CultureInfo.InvariantCulture, out var latitude)
                || !double.TryParse(f[lon], NumberStyles.Float, CultureInfo.InvariantCulture, out var longitude)
                || !DateOnly.TryParseExact(f[date], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var day)
                || !int.TryParse(f[type], NumberStyles.Integer, CultureInfo.InvariantCulture, out var kind)
                || ConfidenceClass(f[confidence], instrument) is not { } level
                || f[daynight] is not ("D" or "N"))
            {
                unreadable++;
                continue;
            }

            if (kind != 0)
            {
                otherType++;
                continue;
            }

            if (level == "low")
            {
                low++;
                continue;
            }

            double? power = frp >= 0 && double.TryParse(f[frp], NumberStyles.Float, CultureInfo.InvariantCulture, out var p) && double.IsFinite(p)
                ? Math.Round(p, 1, MidpointRounding.AwayFromZero)
                : null;
            kept.Add(new FirmsDetection(i, instrument, latitude, longitude, day, level, power, f[daynight] == "D" ? "day" : "night"));
        }

        return (kept, new FirmsFileSummary(lines.Length - 1, otherType, low, unreadable));
    }

    /// <summary>"low", "nominal" or "high": VIIRS's letters, or a MODIS percentage in FIRMS's classes; null when unreadable.</summary>
    public static string? ConfidenceClass(string value, string instrument)
    {
        if (instrument == Viirs)
        {
            return value switch
            {
                "l" => "low",
                "n" => "nominal",
                "h" => "high",
                _ => null,
            };
        }

        return int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var percent) && percent is >= 0 and <= 100
            ? percent < ModisNominalFrom ? "low" : percent < ModisHighFrom ? "nominal" : "high"
            : null;
    }
}
