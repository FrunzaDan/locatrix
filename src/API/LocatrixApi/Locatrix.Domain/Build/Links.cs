using System.Text.Json.Serialization;
using Locatrix.Domain.Catalog;

namespace Locatrix.Domain.Build;

/// <summary>
/// <c>links.json</c> (ADR-0058): the strongest associations between published indicators across the places of a level,
/// found by the build rather than picked by hand. Each link carries both coefficients, the places counted, its partial
/// rank correlation given each control (size, wealth) and whether its sign holds inside the parent places. Findings
/// about places, never about people, and never a cause: not ranked, not coloured better or worse. Pairs the owner ruled
/// out (justice × civic, justice × identity; ADR-0048) are never tested.
/// </summary>
/// <param name="Levels">One entry per country and level scanned, in the country's level order.</param>
/// <param name="Credits">The sources of every indicator named in a link (ADR-0025); null in files written before credits.</param>
public sealed record LinksArtifact(
    int SchemaVersion,
    DateTimeOffset GeneratedAt,
    IReadOnlyList<LinkLevel> Levels,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] ArtifactCredits? Credits = null)
{
    public const int CurrentSchemaVersion = ContractVersion.Current;
}

/// <summary>The scan of one level of one country and the links it kept, strongest first (by |ρ|).</summary>
/// <param name="Level">A level id of the country.</param>
/// <param name="IndicatorsTested">Indicators that met the rules (rate-like, observed, not categorical, enough places).</param>
/// <param name="PairsTested">Allowed pairs of those indicators with enough places in common.</param>
/// <param name="PairsStrong">Of those, pairs at or above the strength and place thresholds (before the cap).</param>
/// <param name="Controls">The indicators each link is also tested against (partial ρ), with their period.</param>
/// <param name="GroupLevel">The parent level whose places the within-group sign check uses; null when none was usable.</param>
/// <param name="Links">The kept links, at most the cap, strongest first.</param>
public sealed record LinkLevel(
    string CountryCode,
    string Level,
    int IndicatorsTested,
    int PairsTested,
    int PairsStrong,
    IReadOnlyList<LinkControl> Controls,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? GroupLevel,
    IReadOnlyList<IndicatorLink> Links);

/// <summary>A control: an indicator that may explain a link (population density for size, a value per inhabitant for wealth).</summary>
/// <param name="Id">Stable kebab-case key a link's results refer to ("size", "wealth").</param>
public sealed record LinkControl(string Id, LinkSide Indicator);

/// <summary>An indicator at a period, as a link names it.</summary>
public sealed record LinkSide(string DatasetId, string IndicatorId, string Period);

/// <summary>One association between two indicators across the places of a level.</summary>
/// <param name="N">Places with a value on both sides.</param>
/// <param name="PearsonR">Pearson's r over the <paramref name="N"/> places.</param>
/// <param name="SpearmanRho">Spearman's ρ (rank correlation) over the same places; links are kept and sorted by it.</param>
/// <param name="Controls">The partial ρ given each of the level's controls that has values for enough of these places.</param>
/// <param name="Within">The sign of r inside each parent place; null when the level has no usable parent level.</param>
/// <param name="MiddleX">The values of X that bound the middle fifth of the <paramref name="N"/> places, at the link's period, so a place's own value of that period can be placed (ADR-0101).</param>
/// <param name="MiddleY">The same for Y.</param>
/// <param name="Change">Whether the two indicators also changed together over the same span (ADR-0088); null when no span qualified.</param>
public sealed record IndicatorLink(
    LinkSide X,
    LinkSide Y,
    int N,
    double PearsonR,
    double SpearmanRho,
    IReadOnlyList<LinkControlResult> Controls,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LinkWithin? Within = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LinkChange? Change = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LinkMiddle? MiddleX = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] LinkMiddle? MiddleY = null);

/// <summary>The middle fifth of a side's values: a place below <paramref name="Low"/> is on the low side, above <paramref name="High"/> on the high side, else near the middle.</summary>
/// <param name="Low">The 40th percentile.</param>
/// <param name="High">The 60th percentile.</param>
public sealed record LinkMiddle(double Low, double High);

/// <summary>
/// The link tested on changes (ADR-0088): each side's change from an earlier period to the link's period, over the
/// places with all four values, so a place's fixed traits drop out.
/// </summary>
/// <param name="FromX">X's earlier period.</param>
/// <param name="FromY">Y's earlier period (the same number of years before Y's period as <paramref name="FromX"/> before X's).</param>
/// <param name="Kind"><c>difference</c> (later − earlier) or <c>percent</c> (% change, only where every earlier value is above 0), as the Correlation tab's change axes compute it.</param>
/// <param name="N">Places with all four values.</param>
/// <param name="SpearmanRho">Spearman's ρ of the two changes, four decimals.</param>
public sealed record LinkChange(string FromX, string FromY, string Kind, int N, double SpearmanRho);

/// <summary>A link tested against one control.</summary>
/// <param name="ControlId">The <see cref="LinkControl.Id"/> of the level's control.</param>
/// <param name="N">Places with values on X, Y and the control.</param>
/// <param name="PartialRho">Spearman's ρ of X and Y with the control's ranks partialled out.</param>
/// <param name="Period">The control's period used, the closest to the link's (ADR-0101); null when it is the level's own.</param>
public sealed record LinkControlResult(string ControlId, int N, double PartialRho,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Period = null);

/// <summary>Whether a link's sign holds inside the parent places (Simpson's paradox check).</summary>
/// <param name="ParentLevel">The level of the groups (counties for municipalities, regions for counties).</param>
/// <param name="Groups">Parent places with enough of their own places to compute r.</param>
/// <param name="SameSign">Of those, groups whose r has the sign of the overall r.</param>
/// <param name="OppositeSign">Groups whose r has the other sign (the rest are 0).</param>
public sealed record LinkWithin(string ParentLevel, int Groups, int SameSign, int OppositeSign);
