using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Localisation;
using Locatrix.BusinessLogic.Core.Specs;
namespace Locatrix.BusinessLogic.Products.Checks;

/// <summary>
/// <c>Countries/&lt;CC&gt;/checks.json</c> as written (ADR-0042): the country's two-source checks. Read strictly by
/// <see cref="ChecksLoader"/>; <c>Specs/checks.schema.json</c> documents the same format for people and editors.
/// </summary>
public sealed record ChecksSpecFile(
    IReadOnlyList<CheckSpecFile> Checks,
    [property: JsonPropertyName("$schema")] string? Schema = null);

/// <summary>One declared check: two sources counting the same thing per place.</summary>
/// <param name="Id">Unique, starting with the country code (<c>ro-schools-ministry-osm</c>).</param>
/// <param name="Title">What is compared, in every catalog language.</param>
/// <param name="Description">Why the two sources may differ (scope, date, mapping effort), in every catalog language.</param>
/// <param name="Level">The level compared (a level id: <c>lau</c>, <c>nuts3</c>).</param>
/// <param name="A">The official source.</param>
/// <param name="B">The second source (OpenStreetMap, another agency).</param>
/// <param name="Tests">The tests to run, in the order shown (<see cref="Domain.Build.CheckTests"/>).</param>
/// <param name="Periods"><see cref="CheckPeriodRules"/>: each side's latest period (default) or the latest both have.</param>
public sealed record CheckSpecFile(
    string Id,
    LocalisedText Title,
    LocalisedText Description,
    string Level,
    CheckSideSpecFile A,
    CheckSideSpecFile B,
    IReadOnlyList<string> Tests,
    string Periods = CheckPeriodRules.Latest);

/// <summary>One side of a check: a published indicator, plus indicators of the same dataset added to it per place.</summary>
public sealed record CheckSideSpecFile(string DatasetId, string IndicatorId, IReadOnlyList<string>? Plus = null);

/// <summary>How a check picks the period of each side; both periods are always named in the finding.</summary>
public static class CheckPeriodRules
{
    /// <summary>Each side's latest period with values at the level (they may differ: 2025-2026 against 2026).</summary>
    public const string Latest = "latest";

    /// <summary>The latest period both sides have at the level (the same year on both sides).</summary>
    public const string LatestShared = "latest-shared";

    public static IReadOnlyList<string> All { get; } = [Latest, LatestShared];
}

/// <summary>A checked declaration, ready to run.</summary>
/// <param name="File">The file it comes from (<c>Countries/RO/checks.json</c>), for messages.</param>
/// <param name="Translations">Its texts in the other catalog languages (for <c>checks.json</c>'s <c>texts</c>).</param>
public sealed record CheckDeclaration(
    string File,
    string CountryCode,
    string Id,
    string Title,
    string Description,
    string Level,
    string Periods,
    CheckSideDeclaration A,
    CheckSideDeclaration B,
    IReadOnlyList<string> Tests,
    IReadOnlyList<InlineTranslation> Translations);

/// <summary>One side of a checked declaration.</summary>
/// <param name="Plus">Further indicators of the dataset added per place; empty when none.</param>
public sealed record CheckSideDeclaration(string DatasetId, string IndicatorId, IReadOnlyList<string> Plus)
{
    /// <summary>Every indicator the side sums: <see cref="IndicatorId"/> first.</summary>
    public IReadOnlyList<string> Indicators => [IndicatorId, .. Plus];

    /// <summary>"dataset/indicator" or "dataset/indicator + other", for messages.</summary>
    public override string ToString() => $"{DatasetId}/{string.Join(" + ", Indicators)}";
}
