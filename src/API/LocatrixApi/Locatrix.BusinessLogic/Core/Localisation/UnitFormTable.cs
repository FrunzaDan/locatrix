using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Localisation;

/// <summary>
/// The plural forms of the catalog units that count things (ADR-0029), read from the configuration file
/// <c>Localisation/unit-forms.json</c>, so the web app writes "1 unit", "2 units" and Romanian "1 unitate", "2 unități",
/// "26 de unități" instead of the catalog's plural after every number:
/// <code>
/// { "about": "…", "review": "…",
///   "units": { "units": { "en": { "one": "unit" }, "ro": { "one": "unitate", "few": "unități", "other": "de unități" } } } }
/// </code>
/// Keyed by the English unit as the catalog writes it (its plural, so English needs only <c>one</c>). Each language gives
/// exactly the categories it needs (<see cref="Rules"/>). <see cref="Apply"/> publishes the forms of the units the catalog
/// uses: English in <see cref="PublishedCatalog.UnitForms"/>, the others in <see cref="PublishedCatalog.LanguageUnitForms"/>
/// (their core texts files). A unit without an entry is written as today.
/// </summary>
public sealed class UnitFormTable
{
    public const string FileName = "unit-forms.json";

    /// <summary>An entry for a unit no dataset or overlay of the catalog uses (a typo, or the unit was renamed).</summary>
    public const string UnknownCode = "unit-forms.unknown";

    /// <summary>A language's plural that is not the unit's catalog translation: its forms are left out.</summary>
    public const string MismatchCode = "unit-forms.mismatch";

    /// <summary>Two units shown with the same text in a language but given different forms: both are left out there.</summary>
    public const string AmbiguousCode = "unit-forms.ambiguous";

    /// <summary>How many units have forms (info).</summary>
    public const string CountCode = "unit-forms.count";

    /// <summary>The catalog's own language: its forms are published in the core catalog.</summary>
    public const string SourceLanguage = "en";

    /// <summary>
    /// Per language: the CLDR plural categories its forms must give, and the one that must equal the unit's catalog
    /// translation (null for English, whose plural is the unit itself). Romanian: one (1), few (0, 2–19, 101–119…, any
    /// number with decimals) and other (20 and up, with "de").
    /// </summary>
    public static readonly IReadOnlyDictionary<string, (IReadOnlyList<string> Categories, string? Translated)> Rules =
        new Dictionary<string, (IReadOnlyList<string>, string?)>(StringComparer.Ordinal)
        {
            [SourceLanguage] = (["one"], null),
            ["ro"] = (["one", "few", "other"], "few"),
        };

    private UnitFormTable(IReadOnlyDictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>> units) =>
        Units = units;

    /// <summary>English unit → language → plural category → form.</summary>
    public IReadOnlyDictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>> Units { get; }

    /// <summary>The embedded <c>Localisation/unit-forms.json</c>.</summary>
    public static UnitFormTable Embedded => LazyEmbedded.Value;

    private static readonly Lazy<UnitFormTable> LazyEmbedded = new(() =>
    {
        var resource = TextTranslations.ResourcePrefix + FileName;
        using var stream = typeof(UnitFormTable).Assembly.GetManifestResourceStream(resource)
            ?? throw new InvalidOperationException($"Embedded file {resource} is missing.");
        using var reader = new StreamReader(stream, Encoding.UTF8);
        return Parse(reader.ReadToEnd(), FileName);
    });

    /// <summary>
    /// Reads a table. Fails (the forms are left out, the build reports why) on a language without <see cref="Rules"/>, a
    /// language's forms that are not exactly its categories, an empty form, or an entry for a unit the app words itself
    /// (<see cref="CatalogLocaliser.AppFormattedUnits"/>).
    /// </summary>
    public static UnitFormTable Parse(string json, string name)
    {
        using var doc = JsonDocument.Parse(json);
        var units = new SortedDictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>>(StringComparer.Ordinal);
        foreach (var unit in doc.RootElement.GetProperty("units").EnumerateObject())
        {
            if (CatalogLocaliser.AppFormattedUnits.Contains(unit.Name))
            {
                throw new InvalidDataException($"{name}: \"{unit.Name}\" is worded by the web app; it takes no forms here.");
            }

            var languages = new SortedDictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
            foreach (var language in unit.Value.EnumerateObject())
            {
                if (!Rules.TryGetValue(language.Name, out var rule))
                {
                    throw new InvalidDataException($"{name}: \"{unit.Name}\" has forms in '{language.Name}', a language without plural rules here.");
                }

                var forms = new SortedDictionary<string, string>(StringComparer.Ordinal);
                foreach (var form in language.Value.EnumerateObject())
                {
                    var text = form.Value.GetString();
                    if (string.IsNullOrWhiteSpace(text))
                    {
                        throw new InvalidDataException($"{name}: \"{unit.Name}\" has an empty '{language.Name}' form '{form.Name}'.");
                    }

                    forms[form.Name] = text;
                }

                if (!forms.Keys.Order(StringComparer.Ordinal).SequenceEqual(rule.Categories.Order(StringComparer.Ordinal), StringComparer.Ordinal))
                {
                    throw new InvalidDataException(
                        $"{name}: \"{unit.Name}\" in '{language.Name}' must give the forms {string.Join(", ", rule.Categories)}, "
                        + $"not {string.Join(", ", forms.Keys)}.");
                }

                languages[language.Name] = forms;
            }

            if (!languages.ContainsKey(SourceLanguage))
            {
                throw new InvalidDataException($"{name}: \"{unit.Name}\" has no English forms.");
            }

            units[unit.Name] = languages;
        }

        return new UnitFormTable(units);
    }

    /// <summary>
    /// The catalog with the forms of the units it uses (indicators' and overlay properties'): English in
    /// <see cref="PublishedCatalog.UnitForms"/>, each other language that has translations in
    /// <see cref="PublishedCatalog.LanguageUnitForms"/>. Reported, never dropped silently: an entry no unit uses
    /// (<see cref="UnknownCode"/>), a language's plural that is not the unit's translation (<see cref="MismatchCode"/>, left
    /// out in that language), two units shown with one text but different forms (<see cref="AmbiguousCode"/>, both left out
    /// in that language), and how many units have forms (<see cref="CountCode"/>).
    /// </summary>
    public PublishedCatalog Apply(PublishedCatalog catalog, IReadOnlyList<TextTranslations> languages, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(languages);
        ArgumentNullException.ThrowIfNull(issues);
        var used = catalog.Datasets.SelectMany(d => d.Indicators.SelectMany(i => new[] { i.Unit, i.Counts?.Unit }).OfType<string>())
            .Concat((catalog.Overlays ?? []).SelectMany(o => o.Properties.Select(p => p.Unit)).OfType<string>())
            .Where(u => !CatalogLocaliser.AppFormattedUnits.Contains(u))
            .ToHashSet(StringComparer.Ordinal);
        foreach (var unit in Units.Keys.Where(u => !used.Contains(u)))
        {
            issues.Warning(UnknownCode, $"Plural forms are given for the unit \"{unit}\", which no dataset or overlay uses; not published.", FileName);
        }

        var inUse = Units.Where(u => used.Contains(u.Key)).ToList();
        var english = new SortedDictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
        foreach (var (unit, forms) in inUse)
        {
            english[unit] = forms[SourceLanguage];
        }

        var others = new SortedDictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>>(StringComparer.Ordinal);
        foreach (var language in languages)
        {
            if (Forms(language, inUse, issues) is { Count: > 0 } forms)
            {
                others[language.Language] = forms;
            }
        }

        issues.Info(CountCode,
            $"{english.Count} of {used.Count} units have plural forms ({string.Join(", ", others.Select(o => $"{o.Key} {o.Value.Count}"))}); "
            + "the others are written as their catalog text.");
        return catalog with
        {
            UnitForms = english.Count > 0 ? english : null,
            LanguageUnitForms = others.Count > 0 ? others : null,
        };
    }

    /// <summary>One language's forms of the units in use, checked against the unit's translation.</summary>
    private static SortedDictionary<string, IReadOnlyDictionary<string, string>> Forms(
        TextTranslations language,
        IReadOnlyList<KeyValuePair<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>>> inUse,
        IssueLog issues)
    {
        var forms = new SortedDictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
        if (!Rules.TryGetValue(language.Language, out var rule))
        {
            return forms;
        }

        // The web app finds a unit's forms by the text it shows: the unit's translation (or the English without one).
        var shown = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (unit, byLanguage) in inUse)
        {
            if (!byLanguage.TryGetValue(language.Language, out var own))
            {
                continue;
            }

            var translation = language.Translate(unit) ?? unit;
            if (rule.Translated is { } plural && own[plural] != translation)
            {
                issues.Warning(MismatchCode,
                    $"The {language.Language} plural \"{own[plural]}\" of the unit \"{unit}\" is not its catalog translation \"{translation}\"; "
                    + "its forms are left out and the translation is shown after every number.", FileName);
                continue;
            }

            forms[unit] = own;
            shown[unit] = translation;
        }

        foreach (var group in shown.GroupBy(s => s.Value, StringComparer.Ordinal).Where(g => g.Count() > 1))
        {
            var units = group.Select(g => g.Key).ToList();
            if (units.Select(u => forms[u]).Distinct(FormsComparer.Instance).Count() > 1)
            {
                issues.Warning(AmbiguousCode,
                    $"The units {string.Join(", ", units.Select(u => $"\"{u}\""))} are all shown as \"{group.Key}\" in {language.Language} "
                    + "but have different forms; they are left out there.", FileName);
                foreach (var unit in units)
                {
                    forms.Remove(unit);
                }
            }
        }

        return forms;
    }

    private sealed class FormsComparer : IEqualityComparer<IReadOnlyDictionary<string, string>>
    {
        public static readonly FormsComparer Instance = new();

        public bool Equals(IReadOnlyDictionary<string, string>? x, IReadOnlyDictionary<string, string>? y) =>
            x is not null && y is not null && x.Count == y.Count
            && x.All(kv => y.TryGetValue(kv.Key, out var other) && other == kv.Value);

        public int GetHashCode(IReadOnlyDictionary<string, string> obj) => obj.Count;
    }
}
