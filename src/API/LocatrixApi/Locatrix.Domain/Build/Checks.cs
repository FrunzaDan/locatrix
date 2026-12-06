using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>checks.json</c> (ADR-0042): the two-source checks of the build, each comparing an official count with a second
/// source for the same thing per place. Findings, never values of a place: not ranked, not coloured better or worse.
/// </summary>
/// <param name="Credits">The sources of every compared indicator (ADR-0025); null in files written before credits.</param>
/// <param name="Texts">Translations of the findings' texts, as the catalog's (ADR-0029): language → English → text.</param>
public sealed record ChecksArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<CheckFinding> Findings,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>>? Texts = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One declared check and what it found.</summary>
/// <param name="A">The official source.</param>
/// <param name="B">The second source (OpenStreetMap, another agency).</param>
/// <param name="Level">The level compared (a level id of the country).</param>
/// <param name="Tests">The tests the declaration asked for, in its order.</param>
public sealed record CheckFinding(
    string Id,
    string CountryCode,
    string Title,
    string Description,
    string Level,
    CheckSide A,
    CheckSide B,
    CheckSummary Summary,
    IReadOnlyList<CheckTestResult> Tests);

/// <summary>One side of a check: the indicator and the period compared (each side's latest, named).</summary>
/// <param name="Plus">
/// Further indicators of the same dataset added to <paramref name="IndicatorId"/> per place (OpenStreetMap's schools and
/// kindergartens against the ministry's units, which count both); null when the side is one indicator.
/// </param>
public sealed record CheckSide(
    string DatasetId,
    string IndicatorId,
    string Period,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Plus = null);

/// <param name="PlacesWithBoth">Places with a value on both sides.</param>
/// <param name="PlacesAgreeing">Of those, places where both values are equal.</param>
/// <param name="PearsonR">For information only (the reading is agreement, not correlation); null below 3 places.</param>
public sealed record CheckSummary(
    double TotalA,
    double TotalB,
    int PlacesWithBoth,
    int PlacesAgreeing,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? PearsonR = null);

/// <summary>A test's result: how many places, and each with both values.</summary>
/// <param name="Test">One of <see cref="CheckTests"/> values.</param>
public sealed record CheckTestResult(string Test, int Count, IReadOnlyList<CheckPlace> Places);

/// <summary>A place a test found, with the value on each side (null: no value on that side).</summary>
public sealed record CheckPlace(string GeoId, double? A, double? B);

public static class CheckTests
{
    /// <summary>B counts more than A (for OSM against an official list: points that may be stale).</summary>
    public const string BAboveA = "b-above-a";
    /// <summary>A has some, B has none.</summary>
    public const string AOnly = "a-only";
    /// <summary>B has some, A has none.</summary>
    public const string BOnly = "b-only";
}
