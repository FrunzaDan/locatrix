using System.Globalization;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Text;

/// <summary>
/// Parses numbers written with Romanian conventions: '.' as thousands separator and ',' as decimal separator
/// ("5.942" = 5942, "3,90" = 3.9). Integers and decimals are parsed separately because "5.942" is ambiguous
/// without knowing the measure type.
/// </summary>
public static class RomanianNumber
{
    public static bool TryParseInteger(string? text, out long value)
    {
        value = 0;
        var cleaned = Clean(text);
        if (cleaned.Length == 0)
        {
            return false;
        }

        // Thousands separators may be '.', ',', or (rarely) spaces; none are valid inside an integer count.
        cleaned = cleaned.Replace(".", "", StringComparison.Ordinal).Replace(",", "", StringComparison.Ordinal);
        return long.TryParse(cleaned, NumberStyles.AllowLeadingSign, CultureInfo.InvariantCulture, out value);
    }

    public static bool TryParseDecimal(string? text, out double value)
    {
        value = 0;
        var cleaned = Clean(text);
        if (cleaned.Length == 0)
        {
            return false;
        }

        if (cleaned.Contains(',', StringComparison.Ordinal))
        {
            // "1.234,56" → "1234.56"
            cleaned = cleaned.Replace(".", "", StringComparison.Ordinal).Replace(',', '.');
        }

        return Numbers.TryParseFinite(cleaned, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, out value);
    }

    private static string Clean(string? text) =>
        string.IsNullOrWhiteSpace(text)
            ? string.Empty
            : text.Trim().Replace(" ", "", StringComparison.Ordinal).Replace(" ", "", StringComparison.Ordinal);
}
