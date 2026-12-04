using System.Globalization;

namespace Locatrix.Domain.Observations;

/// <summary>A single value of an indicator for a geographic entity and period.</summary>
/// <param name="Period">
/// ISO-like period, starting with its four-digit year: "2024" (annual or a snapshot), "2024-Q2" (quarterly), "2024-06"
/// (monthly), "2025-2026" (a school year).
/// </param>
/// <param name="Flag">
/// The status code the source attached to this value (Eurostat "p", "e", "b"…), exactly as published; null when it has
/// none. Its meaning is in the dataset's catalog <c>flags</c> (ADR-0009, 2026-12-02 amendment).
/// </param>
public sealed record Observation(string IndicatorId, string GeoId, string Period, double Value, string? Flag = null);

public static class Periods
{
    public static string Annual(int year) => year.ToString("D4", CultureInfo.InvariantCulture);

    public static string Monthly(int year, int month)
    {
        ArgumentOutOfRangeException.ThrowIfLessThan(month, 1);
        ArgumentOutOfRangeException.ThrowIfGreaterThan(month, 12);
        return string.Create(CultureInfo.InvariantCulture, $"{year:D4}-{month:D2}");
    }
}

/// <summary>
/// One year of a dataset whose observations are published in parts (ADR-0009, 2026-12-03 amendment). The dataset's
/// observations file is then a manifest listing its parts; each part is an observations file of one year's rows.
/// </summary>
/// <param name="Year">The four-digit year every period in the part starts with ("2024" holds "2024", "2024-Q1", "2024-06").</param>
/// <param name="Path">The part's path, relative to the publish root.</param>
/// <param name="ObservationCount">How many rows the part holds.</param>
/// <param name="Hash">The first 8 hex digits of the SHA-256 of the part's bytes; readers may use it to bust caches.</param>
public sealed record ObservationPart(string Year, string Path, int ObservationCount, string Hash);
