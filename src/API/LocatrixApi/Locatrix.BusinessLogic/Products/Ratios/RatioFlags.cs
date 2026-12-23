using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Ratios;

/// <summary>
/// The status flags of computed values. A break in the series of an input (a flag the input's catalog entry marks
/// <c>seriesBreak</c>, ADR-0106) passes to the value by itself, from the numerator and the denominator; the spec's
/// <see cref="RatioDefinition.CarriedFlags"/> and the small-group flag (ADR-0103) are added. A value has room for one code,
/// so flags that meet are joined into one ("a+b"), as Eurostat writes "be": its label says both and the catalog gives it
/// every mark, so none hides another.
/// </summary>
public static class RatioFlags
{
    private const char Joiner = '+';

    /// <summary>The codes a dataset marks as a break in the series.</summary>
    public static IEnumerable<string> Breaks(DatasetInfo dataset)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        return (dataset.Flags ?? []).Where(f => f.SeriesBreak == true).Select(f => f.Code);
    }

    /// <summary>The single codes of a flag: "a+b" is a and b.</summary>
    public static IReadOnlyList<string> Parts(string flag)
    {
        ArgumentNullException.ThrowIfNull(flag);
        return flag.Split(Joiner);
    }

    /// <summary>Whether a value's flag is, or includes, <paramref name="code"/>.</summary>
    public static bool Has(string? flag, string code) => flag is not null && Parts(flag).Contains(code, StringComparer.Ordinal);

    /// <summary>One flag for a value: the codes given, each once, breaks first; null when there is none.</summary>
    public static string? Join(IReadOnlySet<string> breaks, params IEnumerable<string?> flags)
    {
        ArgumentNullException.ThrowIfNull(breaks);
        ArgumentNullException.ThrowIfNull(flags);
        var codes = flags.OfType<string>().SelectMany(Parts).Distinct(StringComparer.Ordinal).OrderBy(c => breaks.Contains(c) ? 0 : 1).ToList();
        return codes.Count == 0 ? null : string.Join(Joiner, codes);
    }

    /// <summary>
    /// What a value's flag means: the label and marks of its codes in <paramref name="inputs"/>, the labels joined with a
    /// comma. A code two inputs describe differently has no single meaning and stops the dataset: rename one in its spec.
    /// </summary>
    /// <param name="smallGroupLabel">The small-group flag's words in this dataset.</param>
    public static ObservationFlag Describe(string flag, IReadOnlyList<DatasetInfo> inputs, string smallGroupLabel)
    {
        ArgumentNullException.ThrowIfNull(inputs);
        var parts = Parts(flag).Select(code => code == SmallGroups.Flag ? new ObservationFlag(code, smallGroupLabel, 0, SmallGroup: true) : Of(code, inputs)).ToList();
        return new ObservationFlag(
            flag,
            parts.Exists(p => p.Label is null) ? null : string.Join(", ", parts.Select(p => p.Label)),
            0,
            parts.Exists(p => p.SeriesBreak == true) ? true : null,
            parts.Exists(p => p.CoverageGap == true) ? true : null,
            parts.Exists(p => p.SmallGroup == true) ? true : null);
    }

    private static ObservationFlag Of(string code, IReadOnlyList<DatasetInfo> inputs)
    {
        var meanings = inputs.SelectMany(d => (d.Flags ?? []).Where(f => f.Code == code).Select(f => (Dataset: d.Id, Flag: f with { Count = 0 }))).DistinctBy(m => m.Flag).ToList();
        return meanings.Count switch
        {
            1 => meanings[0].Flag,
            0 => new ObservationFlag(code, null, 0),
            _ => throw new InvalidDataException($"The flag '{code}' means different things in {string.Join(" and ", meanings.Select(m => m.Dataset))}; a computed value cannot carry both: give one another code."),
        };
    }
}
