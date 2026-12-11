using System.Text.Json.Serialization;

namespace Locatrix.Domain.Catalog;

/// <summary>
/// <c>catalog-details.json</c> (ADR-0044): the members of each dataset and overlay that only the dataset page, About,
/// the overlay card and Data operations read, and each indicator's description (2026-12-04 amendment; Explore reads it
/// from <see cref="CatalogDescriptions"/> since wave 15), kept out of the catalog every page loads. The web app loads it on first
/// need; its <see cref="GeneratedAt"/> equals the catalog's of the same build.
/// </summary>
/// <param name="SchemaVersion">The catalog's schema version (<see cref="PublishedCatalog.CurrentSchemaVersion"/>).</param>
/// <param name="Datasets">One entry per dataset of the catalog, in the catalog's order.</param>
/// <param name="Overlays">One entry per overlay of the catalog, in the catalog's order.</param>
public sealed record CatalogDetails(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<CatalogEntryDetails> Datasets,
    IReadOnlyList<CatalogEntryDetails> Overlays);

/// <summary>A dataset's or overlay's details: its provenance's source URLs and notes, a dataset's indicator descriptions.</summary>
/// <param name="Id">The dataset or overlay id in the catalog.</param>
/// <param name="SourceUrls">The files the build read (up to 20; a note says how many when there were more).</param>
/// <param name="Notes">The source's and the build's notes on the values, in English (translated through <see cref="CatalogTexts"/>).</param>
/// <param name="Indicators">
/// A dataset's indicators with their descriptions, in the catalog's order (ADR-0044, 2026-12-04 amendment); absent for
/// an overlay.
/// </param>
public sealed record CatalogEntryDetails(
    string Id,
    IReadOnlyList<string> SourceUrls,
    IReadOnlyList<string> Notes,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<IndicatorDetails>? Indicators = null);

/// <summary>An indicator's members kept out of the core catalog (ADR-0044, 2026-12-04 amendment).</summary>
/// <param name="Id">The indicator id within its dataset.</param>
/// <param name="Description">What the indicator measures, in English (translated through <see cref="CatalogTexts"/>).</param>
public sealed record IndicatorDetails(string Id, string Description);

/// <summary>
/// <c>catalog-descriptions/&lt;dataset id&gt;.json</c> and <c>catalog-descriptions/&lt;dataset id&gt;.&lt;language&gt;.json</c>
/// (ADR-0044, wave 15 amendment): one dataset's indicator descriptions, so a page that shows one description (Explore)
/// loads a few hundred bytes instead of <c>catalog-details.json</c>. The English file holds every description; a
/// language's file only the translations that differ from the English (possibly none). The details keep the
/// descriptions too. Same <see cref="GeneratedAt"/> as the catalog of its build.
/// </summary>
/// <param name="SchemaVersion">The catalog's schema version (<see cref="PublishedCatalog.CurrentSchemaVersion"/>).</param>
/// <param name="DatasetId">The dataset whose indicators these describe.</param>
/// <param name="Language">The language of a translation file ("ro"); null for the catalog's own language (English).</param>
/// <param name="Descriptions">Indicator id → its description, sorted by id.</param>
public sealed record CatalogDescriptions(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string DatasetId,
    string? Language,
    IReadOnlyDictionary<string, string> Descriptions);

/// <summary>
/// <c>catalog-texts/&lt;language&gt;.json</c> (part <c>core</c>) and <c>catalog-texts/&lt;language&gt;.details.json</c>
/// (part <c>details</c>), ADR-0044: the translation table of ADR-0029 for one language, split by the file whose texts it
/// translates, so a page that never opens details does not load their translations. Only the language's own build
/// loads them; English (the catalog's language) has none. A text of both files is in the core part only.
/// </summary>
/// <param name="Language">The language code ("ro").</param>
/// <param name="Part">One of <see cref="CatalogTextsPart"/> values.</param>
/// <param name="Texts">English text as written in the catalog → that text in the language; only texts that differ.</param>
/// <param name="UnitForms">
/// Part <c>core</c> only: how a count is written with its unit in the language (ADR-0029, optional per ADR-0070): English
/// unit as the catalog writes it ("units") → the language's CLDR plural category → the translated unit's form for it
/// (Romanian <c>{"one":"unitate","few":"unități","other":"de unități"}</c>: "1 unitate", "2 unități", "26 de unități"). A
/// unit without an entry is written with its translated text. Absent when none, and in older files.
/// </param>
public sealed record CatalogTexts(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string Language,
    string Part,
    IReadOnlyDictionary<string, string> Texts,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? UnitForms = null);

/// <summary>Which file's texts a <see cref="CatalogTexts"/> translates.</summary>
public static class CatalogTextsPart
{
    /// <summary>The texts of <c>catalog.json</c>.</summary>
    public const string Core = "core";
    /// <summary>The texts of <c>catalog-details.json</c> not already in the core part.</summary>
    public const string Details = "details";
}
