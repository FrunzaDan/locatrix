using Locatrix.BusinessLogic.Core.Localisation;
namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>One spec file as loaded: where it is, its country (from the folder), kind and dataset id.</summary>
public sealed record DatasetSpecFileInfo(string Path, string CountryCode, string Kind, string DatasetId);

/// <summary>
/// Every dataset spec file, validated and turned into the generic builders' specs (ADR-0031). The specs are kept as
/// their kind read them (<see cref="SpecFileResult.Spec"/>): <see cref="OfKind"/> gives one kind's, <see cref="Of{T}"/>
/// and <see cref="Spec{T}"/> those of one spec type, so this class names no kind (ADR-0060).
/// </summary>
public sealed class DatasetSpecs
{
    private static readonly Lazy<DatasetSpecs> LazyEmbedded = new(() =>
        DatasetSpecLoader.Load(DatasetSpecLoader.EmbeddedFiles(), TextTranslations.EmbeddedLanguages));

    private readonly IReadOnlyDictionary<string, object> _byId;

    internal DatasetSpecs(
        IReadOnlyList<DatasetSpecFileInfo> files, IReadOnlyDictionary<string, object> byId, IReadOnlyList<InlineTranslation> translations,
        IReadOnlyDictionary<string, DatasetChecks> checks)
    {
        Files = files;
        _byId = byId;
        Translations = translations;
        Checks = checks;
    }

    /// <summary>The spec files built into the pipeline (<c>Countries/&lt;CC&gt;/Specs/**/*.json</c>, embedded).</summary>
    public static DatasetSpecs Embedded => LazyEmbedded.Value;

    /// <summary>Every spec file, in the order loaded (the embedded ones by path).</summary>
    public IReadOnlyList<DatasetSpecFileInfo> Files { get; }

    /// <summary>The specs' texts in the other languages, for the <c>catalog-texts</c> step (ADR-0029).</summary>
    public IReadOnlyList<InlineTranslation> Translations { get; }

    /// <summary>The checks the spec files declare (ADR-0055), by dataset id; run by <see cref="SpecChecks"/> after each builder.</summary>
    public IReadOnlyDictionary<string, DatasetChecks> Checks { get; }

    /// <summary>The specs of the kind named <paramref name="kind"/>, in file order (none: empty).</summary>
    public IReadOnlyList<object> OfKind(string kind) =>
        [.. Files.Where(f => f.Kind == kind).Select(f => _byId[f.DatasetId])];

    /// <summary>Every spec of type <typeparamref name="T"/> (such as the ratio specs), in file order.</summary>
    public IReadOnlyList<T> Of<T>() => [.. Files.Select(f => _byId[f.DatasetId]).OfType<T>()];

    /// <summary>The spec of type <typeparamref name="T"/> of dataset <paramref name="datasetId"/>; throws when there is none.</summary>
    public T Spec<T>(string datasetId) =>
        _byId.TryGetValue(datasetId, out var spec) && spec is T typed
            ? typed
            : throw new InvalidOperationException($"No {typeof(T).Name} spec file has the dataset id '{datasetId}'.");
}
