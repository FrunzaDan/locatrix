using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Geography;
/// <summary>How a UAT name was matched (ADR-0046); every kind but <see cref="Exact"/> and <see cref="Prefix"/> is reported.</summary>
public enum UatMatchKind
{
    /// <summary>The name, with or without its type word ("Comuna", "Oraș", "Municipiul").</summary>
    Exact,

    /// <summary>A cited rename or a known spelling of the country's alias list.</summary>
    Renamed,

    /// <summary>The name after a beneficiary form ("Primăria", "CL", "UAT", "Consiliul Local al Comunei").</summary>
    Prefix,

    /// <summary>The old "î" spelling or a/i swapped (unique in the county), or a letter lost in the encoding.</summary>
    Spelling,

    /// <summary>A village or other locality of exactly one UAT (SIRUTA's level-3 rows and their parents).</summary>
    Village,

    /// <summary>A Bucharest sector, which is a locality of the municipality.</summary>
    Sector,

    /// <summary>More than one UAT of the county has the name; left out.</summary>
    Ambiguous,

    /// <summary>No UAT of the county has the name; left out.</summary>
    Unmatched,
}

/// <summary>A matched or unmatched UAT name: the kind, the UAT (null when left out), the label and why.</summary>
public sealed record UatMatch(UatMatchKind Kind, GeoEntity? Uat, string Label, string? Detail = null)
{
    public bool IsMatch => Uat is not null;
}

/// <summary>
/// Counts of a builder's matches by kind, with the money of each kind when given, written to the build report as one
/// summary issue (ADR-0046: a builder publishes how many rows and lei it placed).
/// </summary>
public sealed class UatMatchTally
{
    private readonly Dictionary<UatMatchKind, (int Count, double Money)> _byKind = [];

    public void Add(UatMatch match, double? money = null)
    {
        ArgumentNullException.ThrowIfNull(match);
        var (count, sum) = _byKind.GetValueOrDefault(match.Kind);
        _byKind[match.Kind] = (count + 1, sum + (money ?? 0));
    }

    public int Count(UatMatchKind kind) => _byKind.GetValueOrDefault(kind).Count;

    public double Money(UatMatchKind kind) => _byKind.GetValueOrDefault(kind).Money;

    public int Total => _byKind.Values.Sum(v => v.Count);

    /// <summary>"3,105 exact, 2 renamed, …, 3 unmatched (12,345 lei)": every kind with a count, in enum order.</summary>
    public string Summary(bool withMoney)
    {
        var parts = Enum.GetValues<UatMatchKind>().Where(k => Count(k) > 0).Select(k =>
            withMoney
                ? string.Create(CultureInfo.InvariantCulture, $"{Count(k):N0} {k.ToString().ToLowerInvariant()} ({Money(k):N0} lei)")
                : string.Create(CultureInfo.InvariantCulture, $"{Count(k):N0} {k.ToString().ToLowerInvariant()}"));
        return string.Join(", ", parts);
    }

    /// <summary>Writes the tally as one information issue <c>geo.match_tally</c>: "<paramref name="what"/>: …".</summary>
    public void Report(IssueLog issues, string what, bool withMoney, string? context = null)
    {
        ArgumentNullException.ThrowIfNull(issues);
        issues.Info("geo.match_tally", $"{what}: {Total:N0} names matched as {Summary(withMoney)}.", context);
    }
}
