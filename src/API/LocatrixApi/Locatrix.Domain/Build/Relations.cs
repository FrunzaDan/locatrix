using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>relations/&lt;CC&gt;/&lt;level&gt;.json</c> (ADR-0090): the latest values of every indicator the links step tests
/// (ADR-0058), one row per indicator over one list of places, so the browser can set any indicator against every other
/// one ("What goes with…", "Explain…") and weigh the evidence of a pattern (ADR-0091) without loading every dataset.
/// Values are published values, rounded to the indicator's decimals; nothing here is a finding. Places, never people.
/// </summary>
/// <param name="CountryCode">The country's ISO code.</param>
/// <param name="Level">A level id of the country with at least 30 places.</param>
/// <param name="Places">Every place of the level, by id: the order of every value list.</param>
/// <param name="Parents">The parent id of each place, in <see cref="Places"/> order (within-parent checks); left out at a
/// level whose places have no parent with at least 8 places below the country (the links' within-parent rule).</param>
/// <param name="Controls">The controls a pattern is tested against (size, wealth, age: the country's link controls), each
/// also one of <see cref="Indicators"/> at the period given.</param>
/// <param name="Population">The population each place's per-inhabitant values divide by, in <see cref="Places"/> order
/// (<see cref="PopulationIndicator"/> at its period); null where unknown.</param>
/// <param name="PopulationIndicator">The indicator <see cref="Population"/> comes from.</param>
/// <param name="RegisterRatio">Population by domicile ÷ census residents of each place (both at the census year), in
/// <see cref="Places"/> order: far above 1, per-inhabitant values divide by people who live elsewhere; null where either is
/// missing; left out for the whole level when the country has no census residents.</param>
/// <param name="Indicators">Every indicator tested, with its values.</param>
/// <param name="Credits">The sources of every indicator listed (ADR-0025).</param>
public sealed record RelationsArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    string CountryCode,
    string Level,
    IReadOnlyList<string> Places,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Parents,
    IReadOnlyList<LinkControl> Controls,
    IReadOnlyList<double?> Population,
    LinkSide PopulationIndicator,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<double?>? RegisterRatio,
    IReadOnlyList<RelationIndicator> Indicators,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>One indicator at its latest period with at least 30 places.</summary>
/// <param name="N">Places with a value at <see cref="Period"/>.</param>
/// <param name="Category">The dataset's catalog category.</param>
/// <param name="Sensitivity">The indicator's sensitivity (civic, identity, justice); null when none. Pairs the country
/// forbids (justice × civic or identity) are never set side by side.</param>
/// <param name="Families">The country's same-measure families the indicator belongs to (pairs within one are true by
/// definition); null when none.</param>
/// <param name="Inputs">The published indicators this one is computed from (<c>datasetId/indicatorId</c>), population and
/// area left out: two indicators sharing an input are partly one number; null when none.</param>
/// <param name="PerInhabitant">True when the value divides by the population (so two such indicators share a
/// denominator, ADR-0091).</param>
/// <param name="Values">One value per place in <see cref="RelationsArtifact.Places"/> order; null where none is
/// published.</param>
/// <param name="EarlierPeriod">An earlier period of the dataset, about five years before <see cref="Period"/> (3–10) with
/// at least 30 places, for the "held earlier?" check; null when none.</param>
/// <param name="EarlierValues">The values at <see cref="EarlierPeriod"/>, in place order; null with it.</param>
public sealed record RelationIndicator(
    string DatasetId,
    string IndicatorId,
    string Period,
    int N,
    string Category,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Sensitivity,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Families,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<string>? Inputs,
    bool PerInhabitant,
    IReadOnlyList<double?> Values,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? EarlierPeriod = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IReadOnlyList<double?>? EarlierValues = null);
