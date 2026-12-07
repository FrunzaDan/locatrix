using System.Globalization;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Text;

/// <summary>
/// Normalizes place names into comparison keys. Handles both variants of the Romanian diacritics, for example: cedilla
/// (ş ţ, used by Romania's SIRUTA) and comma-below (ș ț, used by its ANCPI and by HDX). Both decompose under NFD into a
/// base letter plus a combining mark, which is removed.
/// </summary>
public static class NameNormalizer
{
    private static readonly string[] AdministrativePrefixes =
        ["JUDETUL", "JUD", "MUNICIPIUL", "MUN", "ORASUL", "ORAS", "COMUNA", "COM"];

    /// <summary>Upper-case, diacritic-free, punctuation replaced by single spaces.</summary>
    public static string Key(string? name)
    {
        if (string.IsNullOrWhiteSpace(name))
        {
            return string.Empty;
        }

        var decomposed = name.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(decomposed.Length);
        var lastWasSpace = true;
        foreach (var ch in decomposed)
        {
            var category = CharUnicodeInfo.GetUnicodeCategory(ch);
            if (category == UnicodeCategory.NonSpacingMark)
            {
                continue;
            }

            if (char.IsLetterOrDigit(ch))
            {
                sb.Append(char.ToUpperInvariant(ch));
                lastWasSpace = false;
            }
            else if (ch is '?' or '�')
            {
                // Keep encoding-loss markers so a wildcard match can be attempted later.
                sb.Append('?');
                lastWasSpace = false;
            }
            else if (!lastWasSpace)
            {
                sb.Append(' ');
                lastWasSpace = true;
            }
        }

        return sb.ToString().Trim();
    }

    /// <summary>Key without a leading administrative prefix ("JUDETUL ALBA" → "ALBA", "MUN. BUC." → "BUC").</summary>
    public static string KeyWithoutPrefix(string? name)
    {
        var key = Key(name);
        foreach (var prefix in AdministrativePrefixes)
        {
            if (key.StartsWith(prefix + " ", StringComparison.Ordinal))
            {
                return key[(prefix.Length + 1)..];
            }
        }

        return key;
    }

    /// <summary>
    /// Converts legacy cedilla letters to the correct Romanian comma-below letters and title-cases an
    /// upper-case name ("BISTRIŢA-NĂSĂUD" → "Bistrița-Năsăud").
    /// </summary>
    public static string ToDisplayName(string upperName)
    {
        ArgumentNullException.ThrowIfNull(upperName);
        var fixedDiacritics = upperName
            .Replace('Ş', 'Ș').Replace('ş', 'ș')
            .Replace('Ţ', 'Ț').Replace('ţ', 'ț');

        var lower = fixedDiacritics.ToLower(CultureInfo.GetCultureInfo("ro-RO"));
        var sb = new StringBuilder(lower.Length);
        var capitalizeNext = true;
        foreach (var ch in lower)
        {
            sb.Append(capitalizeNext ? char.ToUpper(ch, CultureInfo.GetCultureInfo("ro-RO")) : ch);
            capitalizeNext = ch is ' ' or '-' or '.' or '(';
        }

        return sb.ToString();
    }
}
