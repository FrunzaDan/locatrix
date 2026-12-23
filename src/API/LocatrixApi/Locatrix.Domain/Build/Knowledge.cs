using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>knowledge/&lt;CC&gt;.json</c> (ADR-0100): how a country's published indicators connect, joined by the build from what
/// it already knows (ratio inputs, parts of a whole, two-source checks, links found, example questions) and from the
/// country's concepts. Names and relations only, never a value or a coefficient: a reader takes those from the place
/// files and <c>links.json</c>, so nothing here can disagree with them. A relation says that two indicators belong
/// together, never that one causes the other.
/// </summary>
/// <param name="Version"><c>yyyyMMdd-&lt;first 8 hex digits of the SHA-256 of the content&gt;</c>; unchanged content keeps its version.</param>
/// <param name="CountryCode">The country whose indicators are joined.</param>
/// <param name="Concepts">What the indicators measure, in the country's order; an indicator is in at most one.</param>
/// <param name="Relations">
/// The relations, one group per kind. A reader skips a group whose kind it does not know, so a kind can be added
/// without a new contract version.
/// </param>
/// <param name="Themes">Questions about a place, each a chain of concepts, in the country's order.</param>
public sealed record KnowledgeArtifact(
    int SchemaVersion,
    string Version,
    string CountryCode,
    IReadOnlyList<KnowledgeConcept> Concepts,
    IReadOnlyList<KnowledgeRelationGroup> Relations,
    IReadOnlyList<KnowledgeTheme> Themes)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One thing that is measured, whoever measures it and in whatever form (a total, a rate, a share).</summary>
/// <param name="Id">Stable kebab-case id ("hospital-beds").</param>
/// <param name="Name">Its name per language, English always.</param>
/// <param name="Description">One sentence per language saying what it is.</param>
/// <param name="Lead">
/// The indicators that show the concept best, best first, as <c>dataset/indicator</c>: a view takes the first one that has
/// a value for its place and falls back to the other <paramref name="Indicators"/>.
/// </param>
/// <param name="Indicators">Every indicator of the concept, the leading ones included, as <c>dataset/indicator</c>, by id.</param>
public sealed record KnowledgeConcept(
    string Id,
    IReadOnlyDictionary<string, string> Name,
    IReadOnlyDictionary<string, string> Description,
    IReadOnlyList<string> Lead,
    IReadOnlyList<string> Indicators);

/// <summary>Every relation of one kind.</summary>
/// <param name="Kind">One of <see cref="KnowledgeRelationKinds"/>, or a later one.</param>
public sealed record KnowledgeRelationGroup(string Kind, IReadOnlyList<KnowledgeRelation> Relations);

/// <summary>Two indicators that belong together, as <c>dataset/indicator</c>.</summary>
/// <param name="From">For a directed kind the one made or contained (the ratio, the part); otherwise the first side.</param>
/// <param name="To">For a directed kind what it is made from or part of; otherwise the second side.</param>
/// <param name="Level">The level the relation was found at; absent when it holds at every level.</param>
/// <param name="FromPeriod">The period of <paramref name="From"/> the relation was found at; absent when it holds at every period.</param>
/// <param name="ToPeriod">The same for <paramref name="To"/>.</param>
/// <param name="Ref">The id of what states it (a check, an example question); absent when the kind says it all.</param>
public sealed record KnowledgeRelation(
    string From,
    string To,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Level = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? FromPeriod = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ToPeriod = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Ref = null);

/// <summary>The kinds of relation this build writes.</summary>
public static class KnowledgeRelationKinds
{
    /// <summary>A ratio and what is counted in it (directed).</summary>
    public const string MadeFrom = "made-from";

    /// <summary>A ratio and what it is divided by (directed).</summary>
    public const string DividedBy = "divided-by";

    /// <summary>A part and its whole, in one dataset (directed).</summary>
    public const string PartOf = "part-of";

    /// <summary>Two sources that count the same thing, compared by a two-source check (<c>checks.json</c>).</summary>
    public const string SameThing = "same-thing";

    /// <summary>A pattern across places found by the build (<c>links.json</c> holds its coefficients).</summary>
    public const string GoesWith = "goes-with";

    /// <summary>Two sides of an example question of the country's content.</summary>
    public const string AskedWith = "asked-with";
}

/// <summary>A question about a place, answered by a chain of concepts.</summary>
/// <param name="Id">Stable kebab-case id ("children-and-schools").</param>
/// <param name="Icon">A Material Symbols name.</param>
/// <param name="Title">Its title per language.</param>
/// <param name="Question">The question it answers, per language.</param>
/// <param name="Steps">The chain, in reading order.</param>
public sealed record KnowledgeTheme(
    string Id,
    string Icon,
    IReadOnlyDictionary<string, string> Title,
    IReadOnlyDictionary<string, string> Question,
    IReadOnlyList<KnowledgeThemeStep> Steps);

/// <summary>One step of a theme.</summary>
/// <param name="Concept">The id of a concept of the same file.</param>
/// <param name="Ask">The step's own question per language ("How many pupils are there?").</param>
/// <param name="None">
/// Why a place may have no figure here, per language, where the app withholds some (ADR-0102); absent: no source publishes one.
/// </param>
public sealed record KnowledgeThemeStep(
    string Concept,
    IReadOnlyDictionary<string, string> Ask,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, string>? None = null);
