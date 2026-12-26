namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Several status flags on one value. A value has room for one code, so flags that meet are joined into one ("a+b"), as
/// Eurostat writes "be": its label says both and the catalog gives it every mark, so none hides another.
/// </summary>
public static class FlagCodes
{
    private const char Joiner = '+';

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
}
