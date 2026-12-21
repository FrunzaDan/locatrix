using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>relations/&lt;CC&gt;/&lt;level&gt;.context.json</c> (ADR-0090, ADR-0091): the part of a level's relations file
/// (<see cref="RelationsArtifact"/>) the evidence of one chosen pair needs, so the correlation tab does not load every
/// indicator's values: the places with their parents, population and register ratio, the controls with their values, and
/// what is known of every tested indicator except its values. The values at an indicator's earlier period are in a file of
/// their own (<see cref="RelationsEarlierArtifact"/>), read for the two sides of the pair only. Same step and same numbers
/// as the relations file; nothing here is computed anew.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country with at least 30 places.</param>
/// <param name="Places">Every place of the level, by id: the order of every value list, also of the earlier files.</param>
/// <param name="Parents">The parent id of each place; left out where the relations file has none.</param>
/// <param name="Controls">The controls a pattern is tested against (size, wealth, age), with their values.</param>
/// <param name="Population">The population each place's per-inhabitant values divide by; null where unknown.</param>
/// <param name="PopulationIndicator">The indicator <see cref="Population"/> comes from.</param>
/// <param name="RegisterRatio">Population by domicile ÷ census residents of each place; null where either is missing;
/// left out for the whole level when the country has no census residents.</param>
/// <param name="Indicators">Every indicator of the relations file, without its values.</param>
/// <param name="Credits">The sources of the values in this file: the controls, the population and the register ratio
/// (ADR-0025).</param>
public sealed record RelationsContextArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    string Level,
    IReadOnlyList<string> Places,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Parents,
    IReadOnlyList<RelationsContextControl> Controls,
    IReadOnlyList<double?> Population,
    LinkSide PopulationIndicator,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<double?>? RegisterRatio,
    IReadOnlyList<RelationsContextIndicator> Indicators,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>A control with its values.</summary>
/// <param name="Id">The control's id (size, wealth, age).</param>
/// <param name="Indicator">Its indicator and period, also one of <see cref="RelationsContextArtifact.Indicators"/>.</param>
/// <param name="Values">One value per place in <see cref="RelationsContextArtifact.Places"/> order; null where none is
/// published.</param>
public sealed record RelationsContextControl(string Id, LinkSide Indicator, IReadOnlyList<double?> Values);

/// <summary>What the evidence needs to know of an indicator besides its values (see <see cref="RelationIndicator"/>).</summary>
/// <param name="Period">The period of its values in the relations file: the earlier check is made for this one only.</param>
/// <param name="Families">The country's same-measure families it belongs to; null when none.</param>
/// <param name="Inputs">The published indicators it is computed from (<c>datasetId/indicatorId</c>); null when none.</param>
/// <param name="PerInhabitant">True when the value divides by the population.</param>
/// <param name="Earlier">The file of its values at an earlier period; null when it has no earlier period.</param>
public sealed record RelationsContextIndicator(
    string DatasetId,
    string IndicatorId,
    string Period,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Families,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Inputs,
    bool PerInhabitant,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] RelationsEarlierFile? Earlier = null);

/// <summary>Where an indicator's values at its earlier period are.</summary>
/// <param name="Period">The earlier period (<see cref="RelationIndicator.EarlierPeriod"/>).</param>
/// <param name="Path">The file, relative to the data folder.</param>
/// <param name="Hash">The file's own <see cref="RelationsEarlierArtifact.Hash"/>: a reader appends it to the path so a
/// changed file is fetched anew, and refuses a file that says another one.</param>
public sealed record RelationsEarlierFile(string Period, string Path, string Hash);

/// <summary>
/// <c>relations/&lt;CC&gt;/&lt;level&gt;/&lt;datasetId&gt;.&lt;indicatorId&gt;.json</c> (ADR-0091): one indicator's values
/// at its earlier period, for the "held earlier?" check. Named by the level's <see cref="RelationsContextArtifact"/>.
/// </summary>
/// <param name="Hash">The first 8 hex characters of the SHA-256 of this file's content (without <c>generatedAt</c> and with
/// an empty hash) and the context file's <c>places</c>, whose order the values are in.</param>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">The level of the places.</param>
/// <param name="Period">The earlier period the values are of.</param>
/// <param name="Values">One value per place, in the order of the context file's <c>places</c> (every place of the level, by
/// id); null where none is published.</param>
/// <param name="Credits">The dataset's sources (ADR-0025).</param>
public sealed record RelationsEarlierArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string Hash,
    string CountryCode,
    string Level,
    string DatasetId,
    string IndicatorId,
    string Period,
    IReadOnlyList<double?> Values,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}
