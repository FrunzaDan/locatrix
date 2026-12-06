using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Localisation;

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
    /// Units the web app recognises as codes and words itself in every language (<c>core/i18n/format.ts</c>: "%", a count
    /// of people with its plural form): never translated, so the comparisons keep working.
    /// </summary>
    public static readonly IReadOnlySet<string> AppFormattedUnits = new HashSet<string>(["percent", "persons"], StringComparer.Ordinal);

    /// <summary>
    /// Every text field of the catalog shown to readers, with where it is (for the report): those of the core file
    /// (<see cref="CoreTexts"/>) and of <c>catalog-details.json</c> (<see cref="DetailTexts"/>, ADR-0044). The web app's
    /// <c>core/data/catalog-text.ts</c> translates exactly these fields; ids, codes, URLs, tags and dates are not texts.
    /// </summary>
    public static IEnumerable<(string Text, string Where)> Texts(PublishedCatalog catalog) =>
        CoreTexts(catalog).Concat(DetailTexts(catalog));

    /// <summary>
    /// The texts of <c>catalog-details.json</c> (ADR-0044): each dataset's and overlay's provenance notes and each
    /// indicator's description (2026-12-04 amendment).
    /// </summary>
    public static IEnumerable<(string Text, string Where)> DetailTexts(PublishedCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        foreach (var d in catalog.Datasets)
        {
            foreach (var i in d.Indicators)
            {
                yield return (i.Description, $"{d.Id}/{i.Id} description");
            }

            foreach (var note in d.Provenance.Notes)
            {
                yield return (note, $"{d.Id} note");
            }
        }

        foreach (var o in catalog.Overlays ?? [])
        {
            foreach (var note in o.Provenance.Notes)
            {
                yield return (note, $"{o.Id} note");
            }
        }
    }

    /// <summary>
    /// A language's translation table split by the file whose texts it translates (ADR-0044): the core part holds every
    /// text of <c>catalog.json</c> (and any entry no field uses), the details part the texts only
    /// <c>catalog-details.json</c> has.
    /// </summary>
    public static (IReadOnlyDictionary<string, string> Core, IReadOnlyDictionary<string, string> Details) Split(
        PublishedCatalog catalog, IReadOnlyDictionary<string, string> table)
    {
        ArgumentNullException.ThrowIfNull(table);
        var details = DetailTexts(catalog).Select(t => t.Text).ToHashSet(StringComparer.Ordinal);
        details.ExceptWith(CoreTexts(catalog).Select(t => t.Text));
        var core = new SortedDictionary<string, string>(StringComparer.Ordinal);
        var detail = new SortedDictionary<string, string>(StringComparer.Ordinal);
        foreach (var (text, translation) in table)
        {
            (details.Contains(text) ? detail : core)[text] = translation;
        }

        return (core, detail);
    }

    /// <summary>The texts of the core file <c>catalog.json</c> (ADR-0044).</summary>
    public static IEnumerable<(string Text, string Where)> CoreTexts(PublishedCatalog catalog)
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

        foreach (var scene in catalog.Scenes ?? [])
        {
            yield return (scene.Title, $"scene {scene.Id} title");
            yield return (scene.Question, $"scene {scene.Id} question");
            yield return (scene.LookFor, $"scene {scene.Id} look for");
            foreach (var caveat in scene.Caveats)
            {
                yield return (caveat, $"scene {scene.Id} caveat");
            }
        }

        foreach (var live in catalog.Live ?? [])
        {
            yield return (live.Title, $"live {live.Id} title");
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
                if (!AppFormattedUnits.Contains(i.Unit))
                {
                    yield return (i.Unit, $"{d.Id}/{i.Id} unit");
                }

                if (i.Formula is { } formula)
                {
                    yield return (formula, $"{d.Id}/{i.Id} formula");
                }

                // ADR-0048 category values ("Independent", "PSD") and the ADR-0041 band label. An abbreviation that reads
                // the same in Romanian still needs its entry ("PSD": "PSD"), or it is reported as untranslated.
                foreach (var category in i.Categories ?? [])
                {
                    yield return (category.Label, $"{d.Id}/{i.Id} category {category.Code}");
                }

                if (i.Band is { } band)
                {
                    yield return (band.Label, $"{d.Id}/{i.Id} band");
                }

                // ADR-0057: a cited target's label and act (the web app's localiseCatalog translates both).
                if (i.Reference is { } reference)
                {
                    yield return (reference.Label, $"{d.Id}/{i.Id} reference label");
                    yield return (reference.Citation, $"{d.Id}/{i.Id} reference citation");
                }
            }
        }

        foreach (var o in catalog.Overlays ?? [])
        {
            yield return (o.Title, $"{o.Id} title");
            yield return (o.Description, $"{o.Id} description");
            yield return (o.Period, $"{o.Id} period");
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
