using System.Globalization;
using System.Text.RegularExpressions;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>School years named in full ("2025-2026"), as sources name their editions and the ratio period rules expect.</summary>
public static partial class SchoolYear
{
    /// <summary>"retea-scolara-2025-2026" / "2025-2026" → "2025-2026"; consecutive years only; null when there is none.</summary>
    public static string? Of(string? text)
    {
        if (text is null)
        {
            return null;
        }

        foreach (Match m in SchoolYearRegex().Matches(text))
        {
            var start = int.Parse(m.Groups["start"].Value, CultureInfo.InvariantCulture);
            var end = int.Parse(m.Groups["end"].Value, CultureInfo.InvariantCulture);
            if (end == start + 1)
            {
                return string.Create(CultureInfo.InvariantCulture, $"{start}-{end}");
            }
        }

        return null;
    }

    [GeneratedRegex(@"(?<start>20\d{2})\s*[-_/]\s*(?<end>20\d{2})")]
    private static partial Regex SchoolYearRegex();
}
