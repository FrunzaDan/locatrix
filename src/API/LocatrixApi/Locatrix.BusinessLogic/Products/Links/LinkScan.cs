using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>A tested indicator at one level: its values by place index (NaN where the place has none).</summary>
/// <param name="Category">Its dataset's catalog category: pairs are tested only across categories.</param>
/// <param name="Sensitivity">The catalog's sensitivity (ADR-0048), for the forbidden-pair rule; null for most indicators.</param>
/// <param name="Inputs">Its ratio inputs (<see cref="RatioInputs.None"/> when it is not a ratio).</param>
/// <param name="Families">The same-measure families it is in (<see cref="LinkFamily"/>); null or empty for most.</param>
/// <param name="OnlyWith">The pairings that restrict it (ADR-0096): tested only against a partner in one of them; null for most.</param>
/// <param name="PartnerIn">The pairings it is a partner in; null for most.</param>
/// <param name="Earlier">Its values in earlier years, any order (ADR-0101): a pair is tested at the closest years its sides have. Null:
/// tested at the side's own period only (an election's results).</param>
/// <param name="NearCopyOf">The group of near-copies it is in (<see cref="LinkPairRules.NearCopies"/>, ADR-0144); null for most.</param>
/// <param name="Topics">The categories it is tested against, its partners apart (<see cref="LinkPairRules.Topics"/>, ADR-0144); null: every one.</param>
public sealed record LinkCandidate(
    LinkSide Side, string Category, string? Sensitivity, RatioInputs Inputs, double[] Values, IReadOnlySet<string>? Families = null,
    IReadOnlyList<LinkPairing>? OnlyWith = null, IReadOnlyList<LinkPairing>? PartnerIn = null, IReadOnlyList<LinkPeriodValues>? Earlier = null,
    string? NearCopyOf = null, IReadOnlyList<string>? Topics = null);

/// <summary>An indicator's values at one period, by place index (NaN where the place has none).</summary>
public sealed record LinkPeriodValues(string Period, double[] Values);

/// <summary>A control of a level (ADR-0058): its id ("size", "wealth") and its values by place index.</summary>
public sealed record LinkControlValues(string Id, LinkCandidate Indicator);

/// <summary>The thresholds of a scan (ADR-0058 and the wave 19 plan, assumed by the owner).</summary>
/// <param name="MinPlaces">Places an indicator, a pair and a control test need (also the size of a level worth scanning).</param>
/// <param name="MinRho">|ρ| at or above which a pair is strong.</param>
/// <param name="MaxRho">|ρ| at or above which a pair is the same measure twice and is left out.</param>
/// <param name="Cap">The most links kept per level.</param>
/// <param name="PerCategoryPair">The most links kept per unordered pair of categories at a level (strongest first).</param>
/// <param name="PerIndicator">The most kept links one indicator (dataset and indicator id) may appear in at a level.</param>
/// <param name="MinGroupPlaces">Places with both values a parent place needs for its own r.</param>
/// <param name="PerDataset">The most kept links one dataset may appear in at a level (the owner, 2026-12-22).</param>
/// <param name="MaxControlLoss">The most of |ρ| one control may take away, as a share of it (ADR-0144); null: a link is kept whatever its controls leave.</param>
/// <param name="ChanceLevel">Outside the pack's pairings a link must be stronger than chance alone would make one of all the pairs tested at the
/// level, with this probability (<see cref="LinkStatistics.ChanceBound"/>, ADR-0145); null: <paramref name="MinRho"/> alone.</param>
/// <param name="LeaveOutMostlyOneValue">Outside the pack's pairings, leave out a link with a side where over half its places have one value (ADR-0145).</param>
/// <param name="Budget">Time after which the pair loop stops (reported); null: no limit.</param>
public sealed record LinkScanOptions(
    int MinPlaces = 30, double MinRho = 0.5, int Cap = 300, int MinGroupPlaces = 8, TimeSpan? Budget = null, double MaxRho = 0.95,
    int PerCategoryPair = 25, int PerIndicator = 4, int PerDataset = 20, double? MaxControlLoss = null,
    double? ChanceLevel = null, bool LeaveOutMostlyOneValue = false)
{
    public static LinkScanOptions Default { get; } = new(MaxControlLoss: 0.5, ChanceLevel: 0.05, LeaveOutMostlyOneValue: true);
}

/// <summary>A level's scan: the published entry and the counts the build report states.</summary>
/// <param name="SameDataset">Pairs left out because both indicators are of one dataset.</param>
/// <param name="SameCategory">Pairs left out because both datasets are of one catalog category.</param>
/// <param name="SameIndicatorId">Pairs left out because both sides have the same indicator id.</param>
/// <param name="SameFamily">Pairs left out because both sides are in one same-measure family of the pack.</param>
/// <param name="NearIdentical">Tested pairs left out because |ρ| ≥ <see cref="LinkScanOptions.MaxRho"/> (one measure twice).</param>
/// <param name="CategoryPairCapped">Strong pairs not kept because their category pair had its most links.</param>
/// <param name="IndicatorCapped">Strong pairs not kept because a side already had its most links (category pair not full).</param>
/// <param name="Forbidden">Pairs left out by the forbidden-pair rule (ADR-0048).</param>
/// <param name="SharedInput">Pairs left out because the two share a ratio input.</param>
/// <param name="TooFewPlaces">Allowed pairs with fewer places in common than <see cref="LinkScanOptions.MinPlaces"/>.</param>
/// <param name="NotPartners">Pairs left out because a side is tested only against its partners (ADR-0096).</param>
/// <param name="YearsApart">Pairs left out because the periods are too far apart (ADR-0096).</param>
/// <param name="Mirrored">Strong pairs not kept because they repeat a kept one with the sign turned (the two candidates of a run-off).</param>
/// <param name="DatasetCapped">Strong pairs not kept because the dataset of a side already had its most links (category pair and indicators not full).</param>
/// <param name="NearCopies">Strong pairs not kept because a kept link already joins their two groups of near-copies (ADR-0144).</param>
/// <param name="Explained">Strong pairs not kept because one control takes away more than <see cref="LinkScanOptions.MaxControlLoss"/> of ρ (ADR-0144).</param>
/// <param name="WithinChance">Strong pairs outside the pairings left out because chance alone could make a link as strong among so many pairs (ADR-0145).</param>
/// <param name="MostlyOneValue">Strong pairs outside the pairings left out because over half the places have one value on a side (ADR-0145).</param>
/// <param name="ChanceBounds">The least |ρ| that rule asked for, for the most and for the fewest places a strong pair had; null when it was not applied.</param>
/// <param name="BudgetReached">True when the loop stopped at <see cref="LinkScanOptions.Budget"/>: the counts are partial.</param>
public sealed record LinkScanResult(
    LinkLevel Level, int SameDataset, int Forbidden, int SharedInput, int TooFewPlaces, bool BudgetReached, TimeSpan Elapsed,
    int SameCategory = 0, int SameIndicatorId = 0, int NearIdentical = 0, int CategoryPairCapped = 0, int SameFamily = 0, int IndicatorCapped = 0,
    int NotPartners = 0, int YearsApart = 0, int Mirrored = 0, int DatasetCapped = 0, int NearCopies = 0, int Explained = 0,
    int WithinChance = 0, int MostlyOneValue = 0, (double Least, double Most)? ChanceBounds = null);
