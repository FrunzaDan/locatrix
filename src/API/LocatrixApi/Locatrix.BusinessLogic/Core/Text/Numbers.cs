using System.Globalization;

namespace Locatrix.BusinessLogic.Core.Text;

/// <summary>
/// Reads a number written with '.' as the decimal point (invariant culture). <c>double.TryParse</c> also accepts
/// "NaN", "Infinity" and "-Infinity" in any case, whatever the <see cref="NumberStyles"/> (a pandas export writes
/// "nan" for an empty cell); a non-finite value can never be published (JSON has no NaN) and poisons every sum it
/// enters, so here it is refused like any other unreadable cell.
/// </summary>
public static class Numbers
{
    /// <summary>A finite number in <see cref="NumberStyles.Float"/> ("12", "-3.5", "1e3"); NaN and ±∞ are refused.</summary>
    public static bool TryParseFinite(string? text, out double value) => TryParseFinite(text, NumberStyles.Float, out value);

    /// <summary>A finite number in <paramref name="styles"/>; NaN and ±∞ are refused (value 0, as a failed parse).</summary>
    public static bool TryParseFinite(string? text, NumberStyles styles, out double value)
    {
        if (double.TryParse(text, styles, CultureInfo.InvariantCulture, out value) && double.IsFinite(value))
        {
            return true;
        }

        value = 0;
        return false;
    }

    /// <summary>
    /// Whether <paramref name="text"/> is one of the values <see cref="TryParseFinite(string?, out double)"/> refuses for
    /// being non-finite ("NaN", "Infinity", "-infinity", …): for a caller whose unreadable cells are normally blank or
    /// layout (skipped silently) but which must report such a value.
    /// </summary>
    public static bool IsNonFinite(string? text, NumberStyles styles = NumberStyles.Float) =>
        double.TryParse(text, styles, CultureInfo.InvariantCulture, out var value) && !double.IsFinite(value);
}
