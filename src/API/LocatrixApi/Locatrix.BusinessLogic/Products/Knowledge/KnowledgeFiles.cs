using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Knowledge;

// The shapes of a country's knowledge files (ADR-0100), read strictly as the other content files are (ContentFiles.Read).
// concepts.schema.json and themes.schema.json (this folder) describe the same shapes; KnowledgeStepTests keeps them in step.

/// <summary><c>Countries/&lt;CC&gt;/Content/concepts.json</c>: what the country's indicators measure.</summary>
public sealed record ConceptsContentFile(
    IReadOnlyList<ConceptEntry> Concepts,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>A concept as editors keep it: its indicators as patterns, so a new dataset that fits one joins by itself.</summary>
/// <param name="Indicators">What belongs to it; the <paramref name="Lead"/> patterns belong too and need no repeating.</param>
/// <param name="Lead">Which indicators show it best, best first.</param>
public sealed record ConceptEntry(
    string Id,
    IReadOnlyDictionary<string, string> Name,
    IReadOnlyDictionary<string, string> Description,
    IReadOnlyList<ConceptPattern> Lead,
    IReadOnlyList<ConceptPattern>? Indicators = null)
{
    /// <summary>Every pattern, the leading ones first.</summary>
    public IReadOnlyList<ConceptPattern> Patterns => [.. Lead, .. Indicators ?? []];
}

/// <summary>A dataset id and an indicator id, each exact, <c>prefix*</c>, <c>*suffix</c> or <c>*</c> (as <see cref="LinkFamilyMember"/>).</summary>
public sealed record ConceptPattern(string Dataset, string Indicator)
{
    public bool Matches(string datasetId, string indicatorId) =>
        LinkFamilyMember.Pattern(Dataset, datasetId) && LinkFamilyMember.Pattern(Indicator, indicatorId);

    /// <summary>
    /// How closely the pattern names an indicator: an exact id beats a wildcard, then the longer text wins. The closest
    /// pattern decides which concept an indicator is in, so a narrow concept can stand beside a broad one.
    /// </summary>
    public (int Exact, int Length) Closeness =>
        ((Dataset.Contains('*', StringComparison.Ordinal) ? 0 : 1) + (Indicator.Contains('*', StringComparison.Ordinal) ? 0 : 1),
            Dataset.Length + Indicator.Length);

    public override string ToString() => $"{Dataset}/{Indicator}";
}

/// <summary><c>Countries/&lt;CC&gt;/Content/themes.json</c>: the questions about a place, in order.</summary>
public sealed record ThemesContentFile(
    IReadOnlyList<KnowledgeTheme> Themes,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>The knowledge files' names in a pack's content folder.</summary>
public static class KnowledgeFiles
{
    public const string Concepts = "concepts.json";

    public const string Themes = "themes.json";

    /// <summary>The files the step reads of every pack: its own two and the example questions.</summary>
    public static IReadOnlyList<ContentFileText> EmbeddedFiles(IEnumerable<ICountryPack> packs) =>
        ContentFiles.EmbeddedFiles(packs, [Concepts, Themes, ContentFiles.Correlations]);
}
