using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Localisation;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Publishing;

/// <summary>
/// The catalog's published files (ADR-0044): the core <c>catalog.json</c>, <c>catalog-details.json</c> (each entry's
/// provenance notes and source URLs) and per language <c>catalog-texts/&lt;language&gt;.json</c> and
/// <c>catalog-texts/&lt;language&gt;.details.json</c> (the translations of the core's and the details' texts). In
/// memory the pipeline keeps one <see cref="PublishedCatalog"/> with everything; this class splits it into the files
/// and reads them back into one, the single file of schema version 1 too (the first build after the split).
/// </summary>
public static class CatalogFiles
{
    public const string Core = "catalog.json";
    public const string Details = "catalog-details.json";
    public const string TextsFolder = "catalog-texts";

    /// <summary>Compact, nulls written (as the schema says), non-ASCII letters as they are (no <c>\u</c> escapes).</summary>
    private static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
    };

    /// <summary>The path of a language's texts file of one part (<see cref="CatalogTextsPart"/>).</summary>
    public static string TextsPath(string language, string part) =>
        part == CatalogTextsPart.Core ? $"{TextsFolder}/{language}.json" : $"{TextsFolder}/{language}.{part}.json";

    /// <summary>
    /// Every file of the catalog with its bytes, the core last (written last, so a core never names a build whose
    /// other files are not written yet): the texts of each language of <see cref="PublishedCatalog.Texts"/>, the details,
    /// the core. All carry the catalog's <see cref="PublishedCatalog.GeneratedAt"/>.
    /// </summary>
    public static IReadOnlyList<(string Path, byte[] Bytes)> Serialize(PublishedCatalog catalog)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        var files = new List<(string, byte[])>();
        foreach (var (language, table) in catalog.Texts ?? new Dictionary<string, IReadOnlyDictionary<string, string>>())
        {
            var (core, details) = CatalogLocaliser.Split(catalog, table);
            files.Add((TextsPath(language, CatalogTextsPart.Core), Bytes(new CatalogTexts(
                catalog.SchemaVersion, catalog.GeneratedAt, language, CatalogTextsPart.Core, core))));
            files.Add((TextsPath(language, CatalogTextsPart.Details), Bytes(new CatalogTexts(
                catalog.SchemaVersion, catalog.GeneratedAt, language, CatalogTextsPart.Details, details))));
        }

        files.Add((Details, Bytes(new CatalogDetails(
            catalog.SchemaVersion, catalog.GeneratedAt,
            [.. catalog.Datasets.Select(d => new CatalogEntryDetails(d.Id, d.Provenance.SourceUrls, d.Provenance.Notes))],
            [.. (catalog.Overlays ?? []).Select(o => new CatalogEntryDetails(o.Id, o.Provenance.SourceUrls, o.Provenance.Notes))]))));
        // The texts and the provenance's notes and URLs are in-memory members ([JsonIgnore]): the core leaves them out.
        files.Add((Core, Bytes(catalog)));
        return files;
    }

    /// <summary>
    /// The published catalog as one, from its files; null when there is no <c>catalog.json</c>. A dataset or overlay
    /// without an entry in the details file gets no notes and no source URLs (its next build writes them again).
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
        if (catalog.SchemaVersion < 2)
        {
            return ReadSingleFile(coreBytes, catalog);
        }

        var details = read(Details) is { } detailBytes ? JsonSerializer.Deserialize<CatalogDetails>(detailBytes, Options) : null;
        var texts = new SortedDictionary<string, IReadOnlyDictionary<string, string>>(StringComparer.Ordinal);
        foreach (var path in list(TextsFolder).Order(StringComparer.Ordinal))
        {
            if (!path.EndsWith(".json", StringComparison.Ordinal) || read(path) is not { } textBytes
                || JsonSerializer.Deserialize<CatalogTexts>(textBytes, Options) is not { } file)
            {
                continue;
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
            texts.Count > 0 ? texts : null);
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
        return Merge(catalog, Entries(root["datasets"]), Entries(root["overlays"]), texts?.Count > 0 ? texts : null);
    }

    private static PublishedCatalog Merge(
        PublishedCatalog catalog,
        IReadOnlyDictionary<string, CatalogEntryDetails> datasets,
        IReadOnlyDictionary<string, CatalogEntryDetails> overlays,
        IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? texts)
    {
        static Provenance With(Provenance p, CatalogEntryDetails? details) =>
            p with { SourceUrls = details?.SourceUrls ?? [], Notes = details?.Notes ?? [] };
        return catalog with
        {
            Datasets = [.. catalog.Datasets.Select(d => d with { Provenance = With(d.Provenance, datasets.GetValueOrDefault(d.Id)) })],
            Overlays = catalog.Overlays is null ? null
                : [.. catalog.Overlays.Select(o => o with { Provenance = With(o.Provenance, overlays.GetValueOrDefault(o.Id)) })],
            Texts = texts,
        };
    }

    private static byte[] Bytes<T>(T value) => JsonSerializer.SerializeToUtf8Bytes(value, Options);
}
