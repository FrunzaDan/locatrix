using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The catalog's published files (ADR-0044): the core <c>catalog.json</c>, <c>catalog-details.json</c> (each entry's
/// provenance notes and source URLs, each indicator's description) and per language <c>catalog-texts/&lt;language&gt;.json</c> and
/// <c>catalog-texts/&lt;language&gt;.details.json</c> (the translations of the core's and the details' texts), and per
/// dataset <c>catalog-descriptions/&lt;dataset id&gt;.json</c> with <c>.&lt;language&gt;.json</c> beside it (its indicators'
/// descriptions and their translations, for a page that shows one description; wave 15 amendment). In
/// memory the pipeline keeps one <see cref="PublishedCatalog"/> with everything; this class splits it into the files
/// and reads them back into one, the files of schema versions 1 (one file) and 2 (descriptions in the core) too; 3 and 4
/// (ADR-0063: every file versioned) have the same catalog shape. Any other version throws.
/// </summary>
public static class CatalogFiles
{
    public const string Core = "catalog.json";
    public const string Details = "catalog-details.json";
    public const string TextsFolder = "catalog-texts";
    public const string DescriptionsFolder = "catalog-descriptions";

    /// <summary>Compact, nulls written (as the schema says), non-ASCII letters as they are (no <c>\u</c> escapes).</summary>
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>The path of a language's texts file of one part (<see cref="CatalogTextsPart"/>).</summary>
    public static string TextsPath(string language, string part) =>
        part == CatalogTextsPart.Core ? $"{TextsFolder}/{language}.json" : $"{TextsFolder}/{language}.{part}.json";

    /// <summary>
    /// The path of a dataset's descriptions file: in the catalog's language when <paramref name="language"/> is null.
    /// </summary>
    public static string DescriptionsPath(string datasetId, string? language) =>
        language is null ? $"{DescriptionsFolder}/{datasetId}.json" : $"{DescriptionsFolder}/{datasetId}.{language}.json";

    /// <summary>
    /// Every file of the catalog with its bytes, the core last (written last, so a core never names a build whose
    /// other files are not written yet): the texts of each language of <see cref="PublishedCatalog.Texts"/> (the core part
    /// with the language's <see cref="PublishedCatalog.LanguageUnitForms"/>), each
    /// dataset's descriptions (English, then each language's differing translations, an empty table when none differ),
    /// the details, the core. All carry the catalog's <see cref="PublishedCatalog.GeneratedAt"/>.
    /// </summary>
    public static IReadOnlyList<(string Path, byte[] Bytes)> Serialize(PublishedCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        var files = new List<(string, byte[])>();
        foreach (var (language, table) in catalog.Texts ?? new Dictionary<string, IReadOnlyDictionary<string, string>>())
        {
            var (core, details) = CatalogLocaliser.Split(catalog, table);
            files.Add((TextsPath(language, CatalogTextsPart.Core), Bytes(new CatalogTexts(
                catalog.SchemaVersion, catalog.GeneratedAt, language, CatalogTextsPart.Core, core,
                catalog.LanguageUnitForms?.GetValueOrDefault(language)))));
            files.Add((TextsPath(language, CatalogTextsPart.Details), Bytes(new CatalogTexts(
                catalog.SchemaVersion, catalog.GeneratedAt, language, CatalogTextsPart.Details, details))));
        }

        var languages = catalog.Texts ?? new Dictionary<string, IReadOnlyDictionary<string, string>>();
        foreach (var dataset in catalog.Datasets)
        {
            files.Add((DescriptionsPath(dataset.Id, null), Bytes(new CatalogDescriptions(catalog.SchemaVersion, catalog.GeneratedAt,
                dataset.Id, null, Sorted(dataset.Indicators.Select(i => (i.Id, (string?)i.Description)))))));
            foreach (var (language, table) in languages)
            {
                files.Add((DescriptionsPath(dataset.Id, language), Bytes(new CatalogDescriptions(catalog.SchemaVersion,
                    catalog.GeneratedAt, dataset.Id, language,
                    Sorted(dataset.Indicators.Select(i => (i.Id, table.GetValueOrDefault(i.Description))))))));
            }
        }

        files.Add((Details, Bytes(new CatalogDetails(
            catalog.SchemaVersion, catalog.GeneratedAt,
            [.. catalog.Datasets.Select(d => new CatalogEntryDetails(d.Id, d.Provenance.SourceUrls, d.Provenance.Notes,
                [.. d.Indicators.Select(i => new IndicatorDetails(i.Id, i.Description))]))],
            [.. (catalog.Overlays ?? []).Select(o => new CatalogEntryDetails(o.Id, o.Provenance.SourceUrls, o.Provenance.Notes))]))));
        // The texts, the provenance's notes and URLs and the indicators' descriptions are in-memory members
        // ([JsonIgnore]): the core leaves them out.
        files.Add((Core, Bytes(catalog)));
        return files;
    }

    /// <summary>
    /// The published catalog as one, from its files; null when there is no <c>catalog.json</c>. A dataset or overlay
    /// without an entry in the details file gets no notes and no source URLs, an indicator without a description an
    /// empty one (its next build writes them again). A core of schema version 2 still holds the descriptions: they are
    /// read from it.
    /// </summary>
    /// <param name="read">Reads a published file (path relative to the data folder), null when it does not exist.</param>
    /// <param name="list">Lists the files directly in a folder of the data folder.</param>
    public static PublishedCatalog? Read(Func<string, byte[]?> read, Func<string, IReadOnlyList<string>> list)
    {
        ArgumentNullException.ThrowIfNull(read);
        ArgumentNullException.ThrowIfNull(list);
        if (read(Core) is not { } coreBytes)
        {
            return null;
        }

        var catalog = JsonSerializer.Deserialize<PublishedCatalog>(coreBytes, Options)
            ?? throw new InvalidDataException($"{Core} is empty.");
        if (catalog.SchemaVersion is < 1 or > ContractVersion.Current)
        {
            // A catalog of another contract is never read as this one (ADR-0063).
            throw new InvalidDataException(
                $"{Core} has schema version {catalog.SchemaVersion}; this build reads versions 1 to {ContractVersion.Current}.");
        }

        if (catalog.SchemaVersion < 2)
        {
            return ReadSingleFile(coreBytes, catalog);
        }

        var details = read(Details) is { } detailBytes ? JsonSerializer.Deserialize<CatalogDetails>(detailBytes, Options) : null;
        var texts = new SortedDictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
        var unitForms = new SortedDictionary<string, IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>>(StringComparer.Ordinal);
        foreach (var path in list(TextsFolder).Order(StringComparer.Ordinal))
        {
            if (!path.EndsWith(".json", StringComparison.Ordinal) || read(path) is not { } textBytes
                || JsonSerializer.Deserialize<CatalogTexts>(textBytes, Options) is not { } file)
            {
                continue;
            }

            if (file.UnitForms is { Count: > 0 } forms)
            {
                unitForms[file.Language] = forms;
            }

            var table = texts.TryGetValue(file.Language, out var existing)
                ? new SortedDictionary<string, string>(existing.ToDictionary(), StringComparer.Ordinal)
                : new SortedDictionary<string, string>(StringComparer.Ordinal);
            foreach (var (text, translation) in file.Texts)
            {
                table[text] = translation;
            }

            texts[file.Language] = table;
        }

        return Merge(catalog,
            (details?.Datasets ?? []).ToDictionary(d => d.Id, StringComparer.Ordinal),
            (details?.Overlays ?? []).ToDictionary(o => o.Id, StringComparer.Ordinal),
            texts.Count > 0 ? texts : null,
            catalog.SchemaVersion < 3 ? CoreDescriptions(JsonNode.Parse(coreBytes)!.AsObject()) : null)
            with
        { LanguageUnitForms = unitForms.Count > 0 ? unitForms : null };
    }

    /// <summary>A catalog of schema version 1: one file, the texts and full provenance inside.</summary>
    private static PublishedCatalog ReadSingleFile(byte[] bytes, PublishedCatalog catalog)
    {
        var root = JsonNode.Parse(bytes)!.AsObject();
        static Dictionary<string, CatalogEntryDetails> Entries(JsonNode? entries) =>
            (entries?.AsArray() ?? []).OfType<JsonObject>().Select(e => new CatalogEntryDetails(
                    e["id"]!.GetValue<string>(),
                    e["provenance"]?["sourceUrls"]?.Deserialize<List<string>>(Options) ?? [],
                    e["provenance"]?["notes"]?.Deserialize<List<string>>(Options) ?? []))
                .ToDictionary(e => e.Id, StringComparer.Ordinal);
        var texts = root["texts"]?.Deserialize<Dictionary<string, Dictionary<string, string>>>(Options)?
            .ToDictionary(t => t.Key, IReadOnlyDictionary<string, string> (t) => t.Value, StringComparer.Ordinal);
        return Merge(catalog, Entries(root["datasets"]), Entries(root["overlays"]), texts?.Count > 0 ? texts : null,
            CoreDescriptions(root));
    }

    /// <summary>The indicators' descriptions of a core of schema version 1 or 2, by dataset id and indicator id.</summary>
    private static Dictionary<(string Dataset, string Indicator), string> CoreDescriptions(JsonObject root)
    {
        var descriptions = new Dictionary<(string, string), string>();
        foreach (var dataset in (root["datasets"]?.AsArray() ?? []).OfType<JsonObject>())
        {
            var datasetId = dataset["id"]!.GetValue<string>();
            foreach (var indicator in (dataset["indicators"]?.AsArray() ?? []).OfType<JsonObject>())
            {
                if (indicator["description"]?.GetValue<string>() is { } description)
                {
                    descriptions[(datasetId, indicator["id"]!.GetValue<string>())] = description;
                }
            }
        }

        return descriptions;
    }

    private static PublishedCatalog Merge(
        PublishedCatalog catalog,
        IReadOnlyDictionary<string, CatalogEntryDetails> datasets,
        IReadOnlyDictionary<string, CatalogEntryDetails> overlays,
        IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? texts,
        IReadOnlyDictionary<(string Dataset, string Indicator), string>? coreDescriptions)
    {
        static Provenance With(Provenance p, CatalogEntryDetails? details) =>
            p with { SourceUrls = details?.SourceUrls ?? [], Notes = details?.Notes ?? [] };
        DatasetInfo WithDetails(DatasetInfo d, CatalogEntryDetails? details)
        {
            var described = (details?.Indicators ?? []).ToDictionary(i => i.Id, i => i.Description, StringComparer.Ordinal);
            return d with
            {
                Provenance = With(d.Provenance, details),
                Indicators = [.. d.Indicators.Select(i => i with
                {
                    Description = described.GetValueOrDefault(i.Id) ?? coreDescriptions?.GetValueOrDefault((d.Id, i.Id)) ?? "",
                })],
            };
        }

        return catalog with
        {
            Datasets = [.. catalog.Datasets.Select(d => WithDetails(d, datasets.GetValueOrDefault(d.Id)))],
            Overlays = catalog.Overlays is null ? null
                : [.. catalog.Overlays.Select(o => o with { Provenance = With(o.Provenance, overlays.GetValueOrDefault(o.Id)) })],
            Texts = texts,
        };
    }

    /// <summary>Indicator id → text, sorted by id; an indicator without a text is left out.</summary>
    private static SortedDictionary<string, string> Sorted(IEnumerable<(string Id, string? Text)> texts) =>
        new(texts.Where(t => t.Text is not null).ToDictionary(t => t.Id, t => t.Text!, StringComparer.Ordinal), StringComparer.Ordinal);

    private static byte[] Bytes<T>(T value) => JsonSerializer.SerializeToUtf8Bytes(value, Options);
}
