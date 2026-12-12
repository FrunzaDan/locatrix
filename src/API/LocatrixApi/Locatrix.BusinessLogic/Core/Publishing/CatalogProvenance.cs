using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>The provenance of a dataset's or overlay's catalog entry.</summary>
public static class CatalogProvenance
{
    /// <summary>How many distinct source URLs an entry lists; a note gives the total when there are more.</summary>
    public const int ListedSourceUrls = 20;

    /// <summary>The first <see cref="ListedSourceUrls"/> distinct source URLs, the dates, the geography edition and the notes.</summary>
    public static Provenance Of(
        IReadOnlyList<string> sourceUrls, DateTimeOffset retrievedAt, string? sourceUpdatedAt, string geographyEdition, IReadOnlyList<string> notes)
    {
        ArgumentNullException.ThrowIfNull(sourceUrls);
        ArgumentNullException.ThrowIfNull(notes);
        var distinct = sourceUrls.Distinct().ToList();
        return new([.. distinct.Take(ListedSourceUrls)], retrievedAt, sourceUpdatedAt, geographyEdition,
            distinct.Count > ListedSourceUrls ? [.. notes, $"{distinct.Count} source files in total; first {ListedSourceUrls} listed."] : notes);
    }
}
