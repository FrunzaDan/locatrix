using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// Which indicators the links step tests and which pairs of them it may set side by side (ADR-0058, ADR-0048
/// amendment 2026-12-06). The C# twin of the web app's <c>isForbiddenPair</c> (<c>shared/indicators/indicator-traits.ts</c>): one
/// rule in each layer.
/// </summary>
public static class IndicatorPairs
{
    /// <summary>
    /// True when one side is <c>justice</c> and the other <c>civic</c> or <c>identity</c> (in either order): crime and court
    /// counts are never set against votes, ethnicity, mother tongue or religion.
    /// </summary>
    public static bool IsForbidden(string? sensitivityA, string? sensitivityB) =>
        (sensitivityA == IndicatorSensitivity.Justice && sensitivityB is IndicatorSensitivity.Civic or IndicatorSensitivity.Identity)
        || (sensitivityB == IndicatorSensitivity.Justice && sensitivityA is IndicatorSensitivity.Civic or IndicatorSensitivity.Identity);

    /// <summary>
    /// Why an indicator is not tested, or null when it is: a total (<c>aggregation: sum</c>, which tracks population), a
    /// modelled value, a categorical code, or a bound of another indicator's band.
    /// </summary>
    public static string? NotTested(IndicatorDefinition indicator, IReadOnlyList<IndicatorDefinition> datasetIndicators)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        ArgumentNullException.ThrowIfNull(datasetIndicators);
        if (indicator.Aggregation == Aggregation.Sum)
        {
            return "sum";
        }

        if (indicator.Kind == IndicatorKind.Modelled)
        {
            return "modelled";
        }

        if (indicator.Categories is { Count: > 0 })
        {
            return "categorical";
        }

        return datasetIndicators.Any(i => i.Band is { } band && (band.Low == indicator.Id || band.High == indicator.Id)) ? "band-bound" : null;
    }

    /// <summary>
    /// Why a pair of tested indicators is left out, or <see cref="PairVerdict.Allowed"/>: both of one dataset, a side
    /// that is tested only against its partners or topics and the other is not one, both of one catalog category, one indicator id
    /// on both sides, one same-measure family, a forbidden pair, a shared ratio input, or periods more than
    /// <paramref name="maxYearsApart"/> years apart (in that order). Partners are tested inside one category too (ADR-0096).
    /// </summary>
    public static PairVerdict Verdict(LinkCandidate a, LinkCandidate b, int? maxYearsApart = null)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        if (a.Side.DatasetId == b.Side.DatasetId)
        {
            return PairVerdict.SameDataset;
        }

        var partners = PairingOf(a, b) is not null;
        if (!partners && (a.OnlyWith is not null || b.OnlyWith is not null))
        {
            return PairVerdict.NotPartners;
        }

        if (!partners && !(OnTopic(a, b) && OnTopic(b, a)))
        {
            return PairVerdict.NotPartners;
        }

        // Main session, wave 19: links within one catalog category, and one indicator id in two datasets, mostly restate
        // one measure (voter age shares of two elections, a census share and a register share).
        if (!partners && a.Category == b.Category)
        {
            return PairVerdict.SameCategory;
        }

        if (a.Side.IndicatorId == b.Side.IndicatorId)
        {
            return PairVerdict.SameIndicatorId;
        }

        // Declared by the country pack: one measure twice, or linked by definition.
        if (a.Families is { Count: > 0 } families && b.Families is { Count: > 0 } && families.Overlaps(b.Families))
        {
            return PairVerdict.SameFamily;
        }

        if (IsForbidden(a.Sensitivity, b.Sensitivity))
        {
            return PairVerdict.Forbidden;
        }

        if (a.Inputs.SharesInputWith(a.Side.DatasetId, b.Inputs, b.Side.DatasetId))
        {
            return PairVerdict.SharedRatioInput;
        }

        return maxYearsApart is { } max && YearsApart(a.Side.Period, b.Side.Period) > max ? PairVerdict.YearsApart : PairVerdict.Allowed;
    }

    /// <summary>True when an indicator's topics (ADR-0144) allow the other side's category; without topics, always.</summary>
    private static bool OnTopic(LinkCandidate restricted, LinkCandidate other) => restricted.Topics?.Contains(other.Category, StringComparer.Ordinal) != false;

    /// <summary>
    /// The pairing (ADR-0096) in which one side is restricted and the other its partner, at one period where it asks for
    /// that (its id then carries the period); null when there is none. The first by id when several hold.
    /// </summary>
    public static string? PairingOf(LinkCandidate a, LinkCandidate b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        if (a.OnlyWith is null && b.OnlyWith is null)
        {
            return null;
        }

        return Meet(a, b).Concat(Meet(b, a)).Where(p => !p.SamePeriod || a.Side.Period == b.Side.Period)
            .Select(p => p.SamePeriod ? $"{p.Id}@{a.Side.Period}" : p.Id).Min(StringComparer.Ordinal);

        static IEnumerable<LinkPairing> Meet(LinkCandidate restricted, LinkCandidate partner) =>
            restricted.OnlyWith is { } only && partner.PartnerIn is { } of ? only.Intersect(of) : [];
    }

    /// <summary>The years between two periods (each starts with its year); 0 when one does not.</summary>
    public static int YearsApart(string a, string b) => Year(a) is { } x && Year(b) is { } y ? Math.Abs(x - y) : 0;

    /// <summary>The year a period starts with; null when it starts with none.</summary>
    public static int? Year(string period) =>
        period.Length >= 4 && int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year) ? year : null;
}

/// <summary>What <see cref="IndicatorPairs.Verdict"/> found for a pair.</summary>
public enum PairVerdict
{
    Allowed,
    SameDataset,
    SameCategory,
    SameIndicatorId,
    SameFamily,
    Forbidden,
    SharedRatioInput,

    /// <summary>A side is tested only against its partners or topics, and the other is not one (ADR-0096, ADR-0144).</summary>
    NotPartners,

    /// <summary>The two periods are further apart than the pack allows (ADR-0096).</summary>
    YearsApart,
}

/// <summary>
/// The datasets a ratio indicator is computed from (its spec's numerator and denominator terms, ADR-0012); empty for an
/// indicator that is not a ratio. <paramref name="Shared"/> leaves out a denominator that is a population or an area
/// (catalog <c>concept</c>, ADR-0057): dividing by the people or the km² of a place is what makes places comparable, so
/// two values per inhabitant are still tested against each other. <paramref name="Every"/> keeps it.
/// </summary>
/// <param name="Shared">Input datasets that make two ratios "share an input": numerators, and denominators that are not a population or an area.</param>
/// <param name="Every">Every input dataset, population and area denominators included.</param>
public sealed record RatioInputs(IReadOnlySet<string> Shared, IReadOnlySet<string> Every)
{
    public static RatioInputs None { get; } = new(new HashSet<string>(), new HashSet<string>());

    /// <summary>
    /// True when the two ratios share an input dataset (<see cref="Shared"/>), or one side's dataset is an input of the
    /// other (a ratio against its own numerator or denominator, <see cref="Every"/>).
    /// </summary>
    public bool SharesInputWith(string ownDataset, RatioInputs other, string otherDataset)
    {
        ArgumentNullException.ThrowIfNull(other);
        return Shared.Overlaps(other.Shared) || Every.Contains(otherDataset) || other.Every.Contains(ownDataset);
    }
}
