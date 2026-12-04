using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Localisation;

/// <summary>
/// Adds the catalog's texts in other languages (ADR-0029): every text field the web app shows is looked up by its
/// English value in the language's <see cref="TextTranslations"/>, and the translations are published in
/// <see cref="PublishedCatalog.Texts"/>. A text without a translation stays English in that language and is reported
/// (warning <c>text.untranslated</c>), never left out silently.
/// </summary>
public static class CatalogLocaliser
{
    public const string UntranslatedCode = "text.untranslated";

    /// <summary>
    /// Units the web app recognises as codes and words itself in every language (<c>utils/format.ts</c>: "%", a count
    /// of people with its plural form): never translated, so the comparisons keep working.
    /// </summary>
    public static readonly IReadOnlySet<string> AppFormattedUnits = new HashSet<string>(["percent", "persons"], StringComparer.Ordinal);

    /// <summary>
    /// Every text field of the catalog shown to readers, with where it is (for the report). The web app's
    /// <c>utils/catalog-text.ts</c> translates exactly these fields; ids, codes, URLs, tags and dates are not texts.
    /// </summary>
    public static IEnumerable<(string Text, string Where)> Texts(PublishedCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        foreach (var country in catalog.Countries)
        {
            yield return (country.Name, $"country {country.Code}");
            foreach (var level in country.Levels)
            {
                yield return (level.Name, $"level {level.Id}");
                if (level.Plural is { } plural)
                {
                    yield return (plural, $"level {level.Id} plural");
                }
            }

            foreach (var kpi in country.Featured?.Kpis ?? [])
            {
                yield return (kpi.Label, $"featured kpi {kpi.DatasetId}/{kpi.IndicatorId}");
            }

            foreach (var ranking in country.Featured?.Rankings ?? [])
            {
                yield return (ranking.Title, $"featured ranking {ranking.DatasetId}/{ranking.IndicatorId}");
            }
        }

        foreach (var category in catalog.Categories ?? [])
        {
            yield return (category.Name, $"category {category.Id}");
        }

        foreach (var source in catalog.Sources)
        {
            yield return (source.Name, $"source {source.Id} name");
            yield return (source.Publisher, $"source {source.Id} publisher");
            yield return (source.Attribution, $"source {source.Id} attribution");
            yield return (source.Licence.Name, $"source {source.Id} licence");
        }

        foreach (var d in catalog.Datasets)
        {
            yield return (d.Title, $"{d.Id} title");
            yield return (d.Description, $"{d.Id} description");
            yield return (d.UpdateFrequency, $"{d.Id} update frequency");
            foreach (var note in d.Provenance.Notes)
            {
                yield return (note, $"{d.Id} note");
            }

            foreach (var flag in d.Flags ?? [])
            {
                if (flag.Label is { } label)
                {
                    yield return (label, $"{d.Id} flag {flag.Code}");
                }
            }

            if (d.Licence is { } licence)
            {
                yield return (licence.Name, $"{d.Id} licence");
            }

            foreach (var i in d.Indicators)
            {
                yield return (i.Name, $"{d.Id}/{i.Id} name");
                yield return (i.Description, $"{d.Id}/{i.Id} description");
                if (!AppFormattedUnits.Contains(i.Unit))
                {
                    yield return (i.Unit, $"{d.Id}/{i.Id} unit");
                }

                if (i.Formula is { } formula)
                {
                    yield return (formula, $"{d.Id}/{i.Id} formula");
                }
            }
        }

        foreach (var o in catalog.Overlays ?? [])
        {
            yield return (o.Title, $"{o.Id} title");
            yield return (o.Description, $"{o.Id} description");
            yield return (o.Period, $"{o.Id} period");
            foreach (var note in o.Provenance.Notes)
            {
                yield return (note, $"{o.Id} note");
            }

            if (o.Licence is { } licence)
            {
                yield return (licence.Name, $"{o.Id} licence");
            }

            foreach (var p in o.Properties)
            {
                yield return (p.Name, $"{o.Id}/{p.Id} name");
                if (p.Unit is { } unit)
                {
                    yield return (unit, $"{o.Id}/{p.Id} unit");
                }

                foreach (var band in p.Bands ?? [])
                {
                    yield return (band.Label, $"{o.Id}/{p.Id} band");
                }
            }

            foreach (var category in o.Style.Categories ?? [])
            {
                yield return (category.Label, $"{o.Id} category {category.Value}");
            }
        }
    }

    /// <summary>Whether a text needs a translation at all: one without letters ("%", "2024") reads the same.</summary>
    public static bool IsTranslatable(string text) => !string.IsNullOrWhiteSpace(text) && text.Any(char.IsLetter);

    /// <summary>
    /// The catalog with <see cref="PublishedCatalog.Texts"/> for every language. Only translations that differ from the
    /// English are published (the web app falls back to the English). Untranslated texts are reported once each.
    /// </summary>
    public static PublishedCatalog Localise(PublishedCatalog catalog, IReadOnlyList<TextTranslations> languages, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        ArgumentNullException.ThrowIfNull(languages);
        ArgumentNullException.ThrowIfNull(issues);
        var texts = Texts(catalog).Where(t => IsTranslatable(t.Text)).ToList();
        var published = new SortedDictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
        foreach (var language in languages)
        {
            var map = new SortedDictionary<string, string>(StringComparer.Ordinal);
            var missing = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            var origins = new Dictionary<string, int>(StringComparer.Ordinal);
            foreach (var (text, where) in texts)
            {
                if (map.ContainsKey(text) || missing.ContainsKey(text))
                {
                    if (missing.TryGetValue(text, out var places))
                    {
                        places.Add(where);
                    }

                    continue;
                }

                if (language.Translate(text) is { } translation)
                {
                    map[text] = translation;
                    var origin = language.OriginOf(text) ?? TextOrigin.Locatrix;
                    origins[origin] = origins.GetValueOrDefault(origin) + 1;
                }
                else
                {
                    missing[text] = [where];
                }
            }

            foreach (var (text, places) in missing)
            {
                issues.Warning(UntranslatedCode,
                    $"No {language.Language} text for \"{(text.Length > 160 ? text[..160] + "…" : text)}\"; shown in English.",
                    string.Join("; ", places.Take(5)) + (places.Count > 5 ? $"; and {places.Count - 5} more" : ""));
            }

            issues.Info("text.translated",
                $"{language.Language}: {map.Count} of {map.Count + missing.Count} distinct texts translated "
                + $"({string.Join(", ", origins.OrderBy(o => o.Key, StringComparer.Ordinal).Select(o => $"{o.Value} {(o.Key == TextOrigin.Source ? "in the source's own words" : "by Locatrix")}"))}).");

            // Translations equal to the English (codes, units such as "km²") are left out: the English is shown anyway.
            var differing = map.Where(kv => kv.Value != kv.Key).ToDictionary(kv => kv.Key, kv => kv.Value, StringComparer.Ordinal);
            if (differing.Count > 0)
            {
                published[language.Language] = new SortedDictionary<string, string>(differing, StringComparer.Ordinal);
            }
        }

        return catalog with { Texts = published.Count > 0 ? published : null };
    }
}
