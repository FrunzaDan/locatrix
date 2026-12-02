using System.Globalization;

namespace Locatrix.Domain.Observations;

/// <summary>A single value of an indicator for a geographic entity and period.</summary>
/// <param name="Period">ISO-like period: "2024" (annual), "2024-Q2" (quarterly), "2024-06" (monthly).</param>
public sealed record Observation(string IndicatorId, string GeoId, string Period, double Value);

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
