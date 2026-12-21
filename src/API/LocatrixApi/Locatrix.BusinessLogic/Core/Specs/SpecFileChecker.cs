using System.Text.Json;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.Domain.Catalog;
using static Locatrix.BusinessLogic.Core.Specs.DatasetSpecLoader;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// The checks of one dataset spec file (ADR-0031), shared by every <see cref="ISpecKind"/>: each failure names the file.
/// A kind deserialises its file with <see cref="Deserialize{T}"/> and checks it with these helpers; texts read with
/// <see cref="Text"/> are collected for translation.
/// </summary>
public sealed class SpecFileChecker(string path, IReadOnlyCollection<string> languages)
{
    /// <summary>The file's path from the project folder (Countries/&lt;CC&gt;/Specs/&lt;category&gt;/&lt;id&gt;.json).</summary>
    public string FilePath => path;

    public List<InlineTranslation> Translations { get; } = [];

    /// <summary>The file's declared checks (ADR-0055), once <see cref="Declared"/> has read them; null when it has none.</summary>
    public DatasetChecks? Checks { get; private set; }

    /// <summary>Checks and keeps the file's <c>checks</c> block against the indicators it defines.</summary>
    public void Declared(string id, SpecChecksFile? file, IReadOnlyList<IndicatorDefinition> indicators)
    {
        Checks = file is null ? null : SpecChecks.Resolve(id, file, indicators, Fail);
    }

    public void Fail(string problem) => throw Problem(path, problem);

    public void That(bool condition, string problem)
    {
        if (!condition)
        {
            Fail(problem);
        }
    }

    public (string CountryCode, string Category, string Id) Location()
    {
        var match = PathRegex().Match(path);
        That(match.Success, "a spec file must be at Countries/<CC>/Specs/<category>/<dataset-id>.json.");
        return (match.Groups["cc"].Value, match.Groups["category"].Value, match.Groups["id"].Value);
    }

    public string KindOf(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            That(document.RootElement.ValueKind == JsonValueKind.Object, "the file must hold one JSON object.");
            That(document.RootElement.TryGetProperty("kind", out var kind) && kind.ValueKind == JsonValueKind.String,
                $"'kind' is missing; it names the builder: {string.Join(", ", SpecKindRegistry.Names)}.");
            var name = kind.GetString()!;
            That(SpecKindRegistry.Names.Contains(name), $"unknown kind '{name}'; known kinds: {string.Join(", ", SpecKindRegistry.Names)}.");
            return name;
        }
        catch (JsonException ex)
        {
            Fail($"not valid JSON ({ex.Message})");
            throw;
        }
    }

    public T Deserialize<T>(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<T>(json, Strict) ?? throw Problem(path, "the file is empty.");
        }
        catch (JsonException ex)
        {
            Fail(ex.Message);
            throw;
        }
    }

    /// <summary>An optional first and last year: each plausible, the first not after the last; <paramref name="where"/> starts each problem.</summary>
    public void Years(int? from, int? to, string where)
    {
        That(from is null or >= 1800 and <= 2100, $"{where}'fromYear' {from} is not a plausible year.");
        That(to is null or >= 1800 and <= 2100, $"{where}'toYear' {to} is not a plausible year.");
        That(from is null || to is null || from <= to, $"{where}'fromYear' {from} is after 'toYear' {to}.");
    }

    public void Common(string id, string category, IReadOnlyList<string> tags)
    {
        That(DatasetIdRegex().IsMatch(id), $"id '{id}' must be lower-case words joined by '-'.");
        That(KnownCategories.Contains(category),
            $"unknown category '{category}'; known: {string.Join(", ", KnownCategories.Order(StringComparer.Ordinal))}.");
        That(tags.Count > 0 && tags.All(t => !string.IsNullOrWhiteSpace(t)), "'tags' needs at least one tag.");
        Unique(tags, "tag");
    }

    public IndicatorDefinition Indicator(
        string id, LocalisedText name, LocalisedText description, LocalisedText unit, string aggregation, int decimals, LocalisedText? formula, string? direction)
    {
        That(CodeRegex().IsMatch(id), $"indicator id '{id}' must be lower_snake_case.");
        That(KnownAggregations.Contains(aggregation), $"indicator {id}: unknown aggregation '{aggregation}'; known: {string.Join(", ", KnownAggregations)}.");
        That(decimals is >= 0 and <= 6, $"indicator {id}: 'decimals' must be 0–6.");
        That(direction is null || KnownDirections.Contains(direction),
            $"indicator {id}: unknown direction '{direction}'; known: {string.Join(", ", KnownDirections)} (or none).");
        return new IndicatorDefinition(
            id, Text(name, $"indicator {id} name"), Text(description, $"indicator {id} description"), Text(unit, $"indicator {id} unit"),
            aggregation, decimals, [], formula is null ? null : Text(formula, $"indicator {id} formula"), direction);
    }

    /// <summary>
    /// An indicator's kind as published (ADR-0041): null for observed (the default, also when the file says
    /// "observed"), <see cref="IndicatorKind.Modelled"/> for a projection, which must name its scenario; a scenario on
    /// an observed indicator is refused.
    /// </summary>
    public string? IndicatorKindOf(string id, string? kind, string? scenario)
    {
        That(kind is null || KnownKinds.Contains(kind),
            $"indicator {id}: unknown kind '{kind}'; known: {string.Join(", ", KnownKinds.Order(StringComparer.Ordinal))} (absent: observed).");
        var modelled = kind == IndicatorKind.Modelled;
        That(!modelled || !string.IsNullOrWhiteSpace(scenario), $"indicator {id}: a modelled indicator needs its 'scenario' (such as \"RCP4.5\").");
        That(modelled || scenario is null, $"indicator {id}: 'scenario' is only for a modelled indicator (kind \"modelled\").");
        return modelled ? IndicatorKind.Modelled : null;
    }

    /// <summary>
    /// An indicator's sensitivity (ADR-0048): one of <see cref="IndicatorSensitivity"/> or none; identity
    /// and civic data have no better side, so a direction with them is refused, and crime and justice must have one, so
    /// more of it is never drawn green (ADR-0098).
    /// </summary>
    public string? SensitivityOf(string id, string? sensitivity, string? direction)
    {
        That(sensitivity is null || KnownSensitivities.Contains(sensitivity),
            $"indicator {id}: unknown sensitivity '{sensitivity}'; known: {string.Join(", ", KnownSensitivities.Order(StringComparer.Ordinal))} (or none).");
        That(sensitivity is null or IndicatorSensitivity.Justice || direction is null, $"indicator {id}: identity and civic data have no 'direction' (ADR-0048).");
        That(sensitivity != IndicatorSensitivity.Justice || direction is not null, $"indicator {id}: a justice indicator needs its 'direction' (ADR-0098).");
        return sensitivity;
    }

    /// <summary>What a money indicator's lei are (ADR-0046): one of <see cref="IndicatorMoneyBasis"/> or none.</summary>
    public string? MoneyBasisOf(string id, string? basis)
    {
        That(basis is null || KnownMoneyBases.Contains(basis),
            $"indicator {id}: unknown moneyBasis '{basis}'; known: {string.Join(", ", KnownMoneyBases.Order(StringComparer.Ordinal))} (or none).");
        return basis;
    }

    /// <summary>What an indicator is (ADR-0057): one of <see cref="IndicatorConcept"/> or none.</summary>
    public string? ConceptOf(string id, string? concept)
    {
        That(concept is null || KnownConcepts.Contains(concept),
            $"indicator {id}: unknown concept '{concept}'; known: {string.Join(", ", KnownConcepts.Order(StringComparer.Ordinal))} (or none).");
        return concept;
    }

    /// <summary>
    /// A cited target or limit (ADR-0057), its texts collected for translation. Its rules (a direction, aggregation
    /// none, an https URL) are checked by the publisher, so builders and spec files share them.
    /// </summary>
    public CitedReference? ReferenceOf(string id, CitedReferenceSpecFile? reference) =>
        reference is null
            ? null
            : new CitedReference(
                reference.Value, Text(reference.Label, $"indicator {id} reference label"),
                Text(reference.Citation, $"indicator {id} reference citation"), reference.Url, reference.InForceFrom);

    /// <summary>
    /// An indicator's listing (ADR-0084): only on a summed count that is not money (a count of things its source gives
    /// only as totals); a related list names a dataset id and an indicator id. Whether that list is published is checked
    /// when the catalog is put together (<c>RelatedItemsCheck</c>), since it may come from any module.
    /// </summary>
    public IndicatorListing? ListingOf(string id, string aggregation, string? moneyBasis, IndicatorListingSpecFile? listing)
    {
        if (listing is null)
        {
            return null;
        }

        That(aggregation == Aggregation.Sum, $"indicator {id}: 'listing' is for counts of things (aggregation sum), not for '{aggregation}'.");
        That(moneyBasis is null, $"indicator {id}: 'listing' is for counts of things, not money.");
        if (listing.Related is not { } related)
        {
            return new IndicatorListing();
        }

        That(DatasetIdRegex().IsMatch(related.Dataset), $"indicator {id}: 'listing.related.dataset' '{related.Dataset}' is not a dataset id.");
        That(CodeRegex().IsMatch(related.Indicator), $"indicator {id}: 'listing.related.indicator' '{related.Indicator}' must be lower_snake_case.");
        return new IndicatorListing(new RelatedItems(related.Dataset, related.Indicator));
    }

    /// <summary>The English of a text, after checking its languages; the translations are collected for the catalog.</summary>
    public string Text(LocalisedText text, string where)
    {
        var english = text.En;
        That(!string.IsNullOrWhiteSpace(english), $"{where} has no English ('en') text.");
        foreach (var (language, value) in text.ByLanguage)
        {
            That(LanguageRegex().IsMatch(language) && (language == LocalisedText.English || languages.Contains(language)),
                $"{where}: '{language}' is not a catalog language ({string.Join(", ", [LocalisedText.English, .. languages])}).");
            That(!string.IsNullOrWhiteSpace(value), $"{where}: the '{language}' text is empty.");
        }

        if (CatalogLocaliser.IsTranslatable(english) && !CatalogLocaliser.AppFormattedUnits.Contains(english))
        {
            foreach (var language in languages)
            {
                That(text.ByLanguage.ContainsKey(language), $"{where} needs its '{language}' text next to the English (\"{Short(english)}\").");
                Translations.Add(new InlineTranslation(language, english, text.ByLanguage[language], $"{path} ({where})"));
            }
        }

        return english;
    }

    public void Unique(IEnumerable<string> values, string what)
    {
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var value in values)
        {
            That(seen.Add(value), $"{what} '{value}' is listed twice.");
        }
    }
}
