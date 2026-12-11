using System.Collections.Concurrent;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;

namespace Locatrix.BusinessLogic.Core.Localisation;

/// <summary>
/// Where a translation's wording comes from (ADR-0029): the source's own words in that language, or Locatrix's
/// translation of the English. Kept per configuration file so a reader can always tell the two apart.
/// </summary>
public static class TextOrigin
{
    /// <summary>Written by the source in that language and copied as published.</summary>
    public const string Source = "source";

    /// <summary>Translated by Locatrix (including source wording Locatrix adapted, such as diacritics added).</summary>
    public const string Locatrix = "locatrix";

    public static readonly IReadOnlyList<string> All = [Source, Locatrix];
}

/// <summary>
/// A translation written next to its English in a dataset spec file (ADR-0031), not in <c>Localisation/</c>.
/// <paramref name="Where"/> names the file and the field, for error messages.
/// </summary>
public sealed record InlineTranslation(string Language, string English, string Translation, string Where);

/// <summary>
/// The translations of the catalog's English texts into one language (ADR-0029), read from the pipeline's
/// configuration files <c>Localisation/&lt;language&gt;/*.json</c> and from the dataset spec files' inline texts
/// (ADR-0031, Locatrix's wording):
/// <code>
/// { "language": "ro", "origin": "locatrix" | "source", "from": "which source (for origin source)", "about": "…",
///   "texts":    { "English text": "translation", … },
///   "patterns": { "Computed by Locatrix from: {inputs:ls}.": "Calculat de Locatrix din: {inputs:ls}.", … } }
/// </code>
/// A pattern is for texts a builder writes with values in them (years, file names, counts). Its placeholders are
/// <c>{name}</c> (copied as is), <c>{name:n}</c> (an English number, written in the language's format; <c>{name:nd}</c> adds the word a count needs, Romanian "20 de"),
/// <c>{name:t}</c> (a text translated in turn) and <c>{name:ls}</c> / <c>{name:lc}</c> (a list separated by "; " or
/// ", ", each item translated in turn). A pattern applies only when every translated part has a translation.
/// </summary>
public sealed partial class TextTranslations
{
    private readonly Dictionary<string, (string Text, string Origin)> _exact;
    private readonly List<Pattern> _patterns;
    // Shared through Embedded by steps and tests that run in parallel: a plain Dictionary written from two threads breaks.
    private readonly ConcurrentDictionary<string, (string? Text, string? Origin)> _memo = new(StringComparer.Ordinal);

    private TextTranslations(
        string language, Dictionary<string, (string, string)> exact, List<Pattern> patterns, (string Group, string Decimal) number)
    {
        Language = language;
        _exact = exact;
        _patterns = patterns;
        _number = number;
    }

    private readonly (string Group, string Decimal) _number;

    public string Language { get; }

    /// <summary>Exact translations per origin, for the build report and the tests.</summary>
    public IReadOnlyDictionary<string, int> CountByOrigin =>
        _exact.Values.GroupBy(v => v.Origin, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal)
            .Concat([new KeyValuePair<string, int>("patterns", _patterns.Count)])
            .ToDictionary(kv => kv.Key, kv => kv.Value, StringComparer.Ordinal);

    /// <summary>Every exact entry: English → (translation, origin).</summary>
    public IReadOnlyDictionary<string, (string Text, string Origin)> Exact => _exact;

    /// <summary>The patterns' English and translated templates, in the order they are tried.</summary>
    public IReadOnlyList<(string English, string Translation)> Patterns => [.. _patterns.Select(p => (p.English, p.Translation))];

    /// <summary>
    /// The configured languages, read from the embedded configuration files, with the dataset specs' inline texts
    /// (<see cref="DatasetSpecs.Embedded"/>).
    /// </summary>
    public static IReadOnlyList<TextTranslations> Embedded => LazyEmbedded.Value;

    /// <summary>The languages that have a folder of configuration files (<c>Localisation/&lt;language&gt;/</c>).</summary>
    public static IReadOnlyList<string> EmbeddedLanguages =>
        [.. EmbeddedResourceNames().Select(n => n.Name.Split('.')[0]).Distinct(StringComparer.Ordinal)];

    private static readonly Lazy<IReadOnlyList<TextTranslations>> LazyEmbedded = new(LoadEmbedded);

    internal const string ResourcePrefix = "Locatrix.BusinessLogic.Localisation.";

    /// <summary>
    /// "ro/budgets.json" (the folder separator depends on the machine that built the assembly) → "ro.budgets.json". Only
    /// files in a language's folder: <c>Localisation/unit-forms.json</c> beside them is <see cref="UnitFormTable"/>'s.
    /// </summary>
    private static IEnumerable<(string Name, string Resource)> EmbeddedResourceNames() =>
        typeof(TextTranslations).Assembly.GetManifestResourceNames()
            .Where(n => n.StartsWith(ResourcePrefix, StringComparison.Ordinal) && n.EndsWith(".json", StringComparison.Ordinal))
            .Order(StringComparer.Ordinal)
            .Select(n => (Name: n[ResourcePrefix.Length..].Replace('\\', '.').Replace('/', '.'), Resource: n))
            .Where(n => n.Name.Count(c => c == '.') >= 2);

    private static List<TextTranslations> LoadEmbedded()
    {
        var assembly = typeof(TextTranslations).Assembly;
        var files = EmbeddedResourceNames().Select(n => (n.Name, Json: Read(assembly, n.Resource))).ToList();
        // Spec files' inline texts (ADR-0031) and the God's Eye scenes' (ADR-0043).
        var inline = DatasetSpecs.Embedded.Translations.Concat(SceneFiles.EmbeddedTranslations).ToList();
        return [.. files
            .GroupBy(f => f.Name.Split('.')[0], StringComparer.Ordinal)
            .Select(g => Load(g.Key, g.Select(f => (f.Name, f.Json)), inline))];
    }

    private static string Read(Assembly assembly, string name)
    {
        using var stream = assembly.GetManifestResourceStream(name)
            ?? throw new InvalidOperationException($"Embedded translation file {name} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return reader.ReadToEnd();
    }

    /// <summary>
    /// Reads one language's files, then the spec files' <paramref name="inline"/> translations of that language (origin
    /// Locatrix). Fails (the build stops, nothing guessed) on a file of another language, an unknown origin, one English
    /// text translated two ways (a spec text may repeat a file's entry only with the same translation; the file's origin
    /// is kept), or a pattern whose placeholders do not match.
    /// </summary>
    public static TextTranslations Load(string language, IEnumerable<(string Name, string Json)> files, IEnumerable<InlineTranslation>? inline = null)
    {
        ArgumentNullException.ThrowIfNull(files);
        var exact = new Dictionary<string, (string, string)>(StringComparer.Ordinal);
        var patterns = new List<Pattern>();
        var patternKeys = new HashSet<string>(StringComparer.Ordinal);
        (string Group, string Decimal)? number = null;
        (string Text, int From)? countLink = null;
        foreach (var (name, json) in files)
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            var fileLanguage = root.GetProperty("language").GetString();
            if (fileLanguage != language)
            {
                throw new InvalidDataException($"Translation file {name} is for '{fileLanguage}', expected '{language}'.");
            }

            var origin = root.GetProperty("origin").GetString() ?? "";
            if (!TextOrigin.All.Contains(origin))
            {
                throw new InvalidDataException($"Translation file {name}: origin '{origin}' is not one of {string.Join(", ", TextOrigin.All)}.");
            }

            if (origin == TextOrigin.Source && (!root.TryGetProperty("from", out var from) || string.IsNullOrWhiteSpace(from.GetString())))
            {
                throw new InvalidDataException($"Translation file {name}: wording from a source must say which ('from').");
            }

            if (root.TryGetProperty("number", out var numberFormat))
            {
                var format = (numberFormat.GetProperty("group").GetString() ?? "", numberFormat.GetProperty("decimal").GetString() ?? "");
                if (number is { } other && other != format)
                {
                    throw new InvalidDataException($"Translation file {name}: a second, different number format.");
                }

                number = format;
            }

            if (root.TryGetProperty("countLink", out var link))
            {
                countLink = (link.GetProperty("text").GetString() ?? "", link.GetProperty("from").GetInt32());
            }

            if (root.TryGetProperty("texts", out var texts))
            {
                foreach (var entry in texts.EnumerateObject())
                {
                    var translation = entry.Value.GetString();
                    if (string.IsNullOrWhiteSpace(translation))
                    {
                        throw new InvalidDataException($"Translation file {name}: empty translation for \"{entry.Name}\".");
                    }

                    if (exact.TryGetValue(entry.Name, out var existing))
                    {
                        throw new InvalidDataException(
                            $"Translation file {name}: \"{Short(entry.Name)}\" is translated twice ({(existing.Item1 == translation ? "the same way" : "differently")}).");
                    }

                    exact[entry.Name] = (translation, origin);
                }
            }

            if (root.TryGetProperty("patterns", out var patternEntries))
            {
                if (origin != TextOrigin.Locatrix)
                {
                    throw new InvalidDataException($"Translation file {name}: patterns are Locatrix's own wording (origin 'locatrix').");
                }

                foreach (var entry in patternEntries.EnumerateObject())
                {
                    if (!patternKeys.Add(entry.Name))
                    {
                        throw new InvalidDataException($"Translation file {name}: pattern \"{Short(entry.Name)}\" is listed twice.");
                    }

                    patterns.Add(Pattern.Parse(entry.Name, entry.Value.GetString() ?? "", name));
                }
            }
        }

        foreach (var entry in (inline ?? []).Where(t => t.Language == language))
        {
            if (exact.TryGetValue(entry.English, out var existing))
            {
                if (existing.Item1 != entry.Translation)
                {
                    throw new InvalidDataException(
                        $"{entry.Where}: \"{Short(entry.English)}\" is translated differently in Localisation/{language} (\"{Short(existing.Item1)}\").");
                }

                continue;
            }

            exact[entry.English] = (entry.Translation, TextOrigin.Locatrix);
        }

        return new TextTranslations(language, exact, patterns, number ?? (",", ".")) { _countLink = countLink };
    }

    /// <summary>The translation of an English text, or null when the configuration has none.</summary>
    public string? Translate(string english) => Lookup(english).Text;

    /// <summary>Where the translation comes from (<see cref="TextOrigin"/>); patterns count as Locatrix's.</summary>
    public string? OriginOf(string english) => Lookup(english).Origin;

    private (string? Text, string? Origin) Lookup(string english)
    {
        ArgumentNullException.ThrowIfNull(english);
        if (_memo.TryGetValue(english, out var known))
        {
            return known;
        }

        (string? Text, string? Origin) result = (null, null);
        if (!english.Any(char.IsLetter))
        {
            // Codes and numbers ("48.02", "34+38") read the same in every language.
            result = (english, TextOrigin.Locatrix);
        }
        else if (_exact.TryGetValue(english, out var entry))
        {
            result = entry;
        }
        else
        {
            foreach (var pattern in _patterns)
            {
                if (pattern.Apply(english, this) is { } text)
                {
                    result = (text, TextOrigin.Locatrix);
                    break;
                }
            }
        }

        _memo[english] = result;
        return result;
    }

    private static string Short(string text) => text.Length <= 80 ? text : text[..80] + "…";

    /// <summary>
    /// An English number ("1,781,061", "99.78") written with the language's separators ("1.781.061", "99,78"), as
    /// configured in a file's <c>"number": {"group": ".", "decimal": ","}</c>; the digits never change.
    /// </summary>
    public string FormatNumber(string english)
    {
        ArgumentNullException.ThrowIfNull(english);
        var parts = english.Split('.');
        var whole = parts[0].Replace(",", _number.Group, StringComparison.Ordinal);
        return parts.Length == 1 ? whole : whole + _number.Decimal + parts[1];
    }

    /// <summary>
    /// What a language puts between a whole number and the noun it counts, from the file's
    /// <c>"countLink": {"text": " de", "from": 20}</c>: Romanian writes "5 celule" but "20 de celule", "127 de celule"
    /// (the last two digits 20–99, or 00). Empty for other numbers and languages.
    /// </summary>
    public string CountLink(string english)
    {
        ArgumentNullException.ThrowIfNull(english);
        if (_countLink is not { } link || english.Contains('.', StringComparison.Ordinal)
            || !long.TryParse(english.Replace(",", "", StringComparison.Ordinal), System.Globalization.NumberStyles.None,
                System.Globalization.CultureInfo.InvariantCulture, out var n))
        {
            return "";
        }

        var lastTwo = n % 100;
        return lastTwo >= link.From || (lastTwo == 0 && n > 0) ? link.Text : "";
    }

    private (string Text, int From)? _countLink;

    [GeneratedRegex(@"\{(?<name>[A-Za-z][A-Za-z0-9]*)(?::(?<kind>nd|n|t|ls|lc))?\}", RegexOptions.CultureInvariant)]
    private static partial Regex PlaceholderRegex();

    private sealed class Pattern
    {
        private readonly Regex _regex;
        private readonly Dictionary<string, string> _kinds;

        private Pattern(string english, string translation, Regex regex, Dictionary<string, string> kinds)
        {
            English = english;
            Translation = translation;
            _regex = regex;
            _kinds = kinds;
        }

        public string English { get; }

        public string Translation { get; }

        public static Pattern Parse(string english, string translation, string file)
        {
            var kinds = new Dictionary<string, string>(StringComparer.Ordinal);
            var regex = new StringBuilder("^");
            var last = 0;
            foreach (Match m in PlaceholderRegex().Matches(english))
            {
                regex.Append(Regex.Escape(english[last..m.Index]));
                var placeholder = m.Groups["name"].Value;
                var kind = m.Groups["kind"].Success ? m.Groups["kind"].Value : "";
                if (!kinds.TryAdd(placeholder, kind))
                {
                    throw new InvalidDataException($"Translation file {file}: pattern \"{english}\" uses {{{placeholder}}} twice.");
                }

                regex.Append(kind is "n" or "nd"
                    ? $@"(?<{placeholder}>\d{{1,3}}(?:,\d{{3}})+(?:\.\d+)?|\d+(?:\.\d+)?)"
                    : $"(?<{placeholder}>.+?)");
                last = m.Index + m.Length;
            }

            regex.Append(Regex.Escape(english[last..])).Append('$');
            var literal = PlaceholderRegex().Replace(english, "");
            if (kinds.Count == 0 || string.IsNullOrWhiteSpace(literal))
            {
                throw new InvalidDataException($"Translation file {file}: pattern \"{english}\" needs placeholders and some fixed text.");
            }

            var used = PlaceholderRegex().Matches(translation).Select(m => m.Value).Order(StringComparer.Ordinal).ToList();
            var declared = PlaceholderRegex().Matches(english).Select(m => m.Value).Order(StringComparer.Ordinal).ToList();
            if (!used.SequenceEqual(declared))
            {
                throw new InvalidDataException(
                    $"Translation file {file}: pattern \"{english}\" and its translation must use the same placeholders, each once.");
            }

            return new Pattern(english, translation, new Regex(regex.ToString(), RegexOptions.CultureInvariant | RegexOptions.Singleline), kinds);
        }

        public string? Apply(string english, TextTranslations translations)
        {
            var match = _regex.Match(english);
            if (!match.Success)
            {
                return null;
            }

            var values = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var (name, kind) in _kinds)
            {
                var value = match.Groups[name].Value;
                string? translated = kind switch
                {
                    "n" => translations.FormatNumber(value),
                    "nd" => translations.FormatNumber(value) + translations.CountLink(value),
                    "t" => translations.Translate(value),
                    "ls" => TranslateList(value, "; ", translations),
                    "lc" => TranslateList(value, ", ", translations),
                    _ => value,
                };
                if (translated is null)
                {
                    return null;
                }

                values[name] = translated;
            }

            return PlaceholderRegex().Replace(Translation, m => values[m.Groups["name"].Value]);
        }

        private static string? TranslateList(string list, string separator, TextTranslations translations)
        {
            var items = SplitOutsideBrackets(list, separator);
            var translated = new List<string>(items.Count);
            foreach (var item in items)
            {
                if (translations.Translate(item) is not { } text)
                {
                    return null;
                }

                translated.Add(text);
            }

            return string.Join(separator, translated);
        }

        /// <summary>Splits on the separator except inside brackets ("2014 (a; b), 2015 (c)" → two items).</summary>
        private static List<string> SplitOutsideBrackets(string text, string separator)
        {
            var items = new List<string>();
            var depth = 0;
            var start = 0;
            for (var i = 0; i < text.Length; i++)
            {
                depth += text[i] switch { '(' => 1, ')' => -1, _ => 0 };
                if (depth == 0 && string.CompareOrdinal(text, i, separator, 0, separator.Length) == 0)
                {
                    items.Add(text[start..i]);
                    start = i + separator.Length;
                    i = start - 1;
                }
            }

            items.Add(text[start..]);
            return items;
        }
    }
}
