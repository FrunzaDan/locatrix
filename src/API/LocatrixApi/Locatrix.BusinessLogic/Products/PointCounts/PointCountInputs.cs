using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.PointCounts;

/// <summary>
/// An overlay builder that declares its feature properties before it runs, so the <c>point-count</c> specs that read its
/// layer are checked when the pipeline is put together (ADR-0045): every filter and date property must be one of them.
/// </summary>
public interface IDeclaredOverlayProperties
{
    /// <summary>Every property the overlay's features may carry (the draft's <see cref="OverlayDraft.Properties"/>).</summary>
    IReadOnlyList<OverlayProperty> DeclaredProperties { get; }
}

/// <summary>The zero rules of a <c>point-count</c> spec (ADR-0045).</summary>
public static class PointCountZero
{
    /// <summary>The source covers the whole country in each covered year: a UAT without a point gets 0, unflagged.</summary>
    public const string NoneRecorded = "none-recorded";

    /// <summary>The source's coverage is incomplete: a 0 carries <see cref="PointCountBuilder.CoverageGapFlag"/> (ADR-0027).</summary>
    public const string CoverageGap = "coverage-gap";

    public static readonly IReadOnlyList<string> All = [NoneRecorded, CoverageGap];
}

/// <summary>
/// One condition on a feature property (exactly one test). Text tests compare the property's text (a number as written
/// in invariant culture); number tests need a number. A feature without the property fails.
/// </summary>
public sealed record PointCountFilter(string Property, string? EqualTo, IReadOnlyList<string>? OneOf, double? AtLeast, double? AtMost)
{
    public bool Matches(IReadOnlyDictionary<string, object?> properties)
    {
        ArgumentNullException.ThrowIfNull(properties);
        if (!properties.TryGetValue(Property, out var value) || value is null)
        {
            return false;
        }

        if (EqualTo is not null || OneOf is not null)
        {
            var text = value switch
            {
                string s => s,
                double d => d.ToString(CultureInfo.InvariantCulture),
                long l => l.ToString(CultureInfo.InvariantCulture),
                int i => i.ToString(CultureInfo.InvariantCulture),
                _ => null,
            };
            return text is not null && (EqualTo is null ? OneOf!.Contains(text, StringComparer.Ordinal) : text == EqualTo);
        }

        double? number = value switch
        {
            double d => d,
            long l => l,
            int i => i,
            _ => null,
        };
        return number is { } n && (AtLeast is null || n >= AtLeast) && (AtMost is null || n <= AtMost);
    }

    /// <summary>The texts a description must name: the value(s) the condition tests.</summary>
    public IReadOnlyList<string> Values =>
        EqualTo is not null ? [EqualTo]
        : OneOf is not null ? OneOf
        : [(AtLeast ?? AtMost)!.Value.ToString(CultureInfo.InvariantCulture)];

    /// <summary>"magnitude ≥ 4", "instrument = VIIRS", "type in (a, b)", for the build report.</summary>
    public string Describe() =>
        EqualTo is not null ? $"{Property} = {EqualTo}"
        : OneOf is not null ? $"{Property} in ({string.Join(", ", OneOf)})"
        : AtLeast is not null ? $"{Property} ≥ {AtLeast.Value.ToString(CultureInfo.InvariantCulture)}"
        : $"{Property} ≤ {AtMost!.Value.ToString(CultureInfo.InvariantCulture)}";
}

/// <summary>One count of a <c>point-count</c> spec: the indicator, the report's words, its filters and its own years.</summary>
public sealed record PointCountIndicator(
    IndicatorDefinition Definition, string One, string Other, IReadOnlyList<PointCountFilter> Filters, int? FromYear = null, int? ToYear = null)
{
    public bool Matches(IReadOnlyDictionary<string, object?> properties) => Filters.All(f => f.Matches(properties));
}

/// <summary>
/// How a <c>point-count</c> spec lists the points behind its counts (ADR-0083): the point's name or not, the property
/// holding its page, and record field id → overlay property.
/// </summary>
public sealed record PointCountItems(bool Name, string? Url, IReadOnlyDictionary<string, string> Fields);

/// <summary>A <c>point-count</c> spec file as loaded (ADR-0045): texts in English.</summary>
/// <param name="File">The spec file's path, for start-up problems.</param>
/// <param name="Items">The records behind the counts; null: only the counts.</param>
public sealed record PointCountSpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    string OverlayId,
    string? DateProperty,
    string? SnapshotPeriod,
    string Zero,
    string? ZeroLabel,
    int? FromYear,
    int? ToYear,
    IReadOnlyList<PointCountIndicator> Indicators,
    IReadOnlyList<string> Notes,
    string File,
    PointCountItems? Items = null)
{
    public PointCountIndicator Indicator(string id) => Indicators.Single(i => i.Definition.Id == id);
}
