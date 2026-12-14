using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>
/// A snapshot package chosen for the history: its date, and the 1 January it stands for (<see cref="Boundary"/>, the year
/// B of 1 January B) or the newest package (<see cref="Latest"/>), or both.
/// </summary>
public sealed record OnrcSnapshotChoice(DateOnly Date, CkanPackage Package, int? Boundary, bool Latest)
{
    /// <summary>
    /// The period of the register's stock at this snapshot: the year that ends at its 1 January (B − 1: the stock at the end
    /// of that year), or for the newest package that is no year's boundary, its own year.
    /// </summary>
    public int StockYear => Boundary is { } b ? b - 1 : Date.Year;

    /// <summary>Whether the package uses the <c>OD_FIRME</c> layout (from 2025-05).</summary>
    public bool OpenData => Package.Resources.Any(r => OnrcHistory.IsResource(r, "OD_FIRME"));
}

/// <summary>Firms closed in one interval and the codes counted aside, for the build report.</summary>
public sealed class OnrcIntervalTally
{
    /// <summary>Removed in the later snapshot, not removed in the earlier one.</summary>
    public long Closed { get; set; }

    /// <summary>Removed in the later snapshot, absent from the earlier one and registered after it (counted as closed too).</summary>
    public long RegisteredAndClosed { get; set; }

    /// <summary>Removed in the later snapshot, absent from the earlier one though registered before it (not counted).</summary>
    public long MissingEarlier { get; set; }

    /// <summary>Not removed in the earlier snapshot and absent from the later one (not counted).</summary>
    public long Vanished { get; set; }

    /// <summary>Removed in the earlier snapshot and not removed in the later one (a removal undone).</summary>
    public long Reinstated { get; set; }

    /// <summary>Closures whose form group is known from neither snapshot nor the newest register (counted as other).</summary>
    public long FormUnknown { get; set; }
}

/// <summary>
/// Firms closed per year from ONRC's snapshots (wave 24, agent H; owner question 2 as updated after agent F: ONRC has no
/// removal date and ANAF drops removed taxpayers). One snapshot package stands for each 1 January (the package closest to
/// it, within <see cref="WindowDays"/> days, once a package of that year exists); for two consecutive ones, a firm closed in
/// the year between when its registration code is removed (state 1084) in the later snapshot and was not removed in the
/// earlier one, or was absent from it and registered after it. It is counted at the later snapshot's seat.
/// </summary>
public static partial class OnrcHistory
{
    /// <summary>How far from 1 January a package may be to stand for it.</summary>
    public const int WindowDays = 70;

    private static readonly Dictionary<string, int> Months = new(StringComparer.OrdinalIgnoreCase)
    {
        ["ianuarie"] = 1,
        ["februarie"] = 2,
        ["martie"] = 3,
        ["aprilie"] = 4,
        ["mai"] = 5,
        ["iunie"] = 6,
        ["iulie"] = 7,
        ["august"] = 8,
        ["septembrie"] = 9,
        ["octombrie"] = 10,
        ["noiembrie"] = 11,
        ["decembrie"] = 12,
    };

    /// <summary>
    /// The register's date of a snapshot package, from its title ("… până la data de 03 februarie 2014", "… 02.06.2025") or
    /// its name (<c>firme-DD-MM-YYYY</c>); null for packages that are not snapshots of the firms (code lists, budgets, CAEN).
    /// </summary>
    public static DateOnly? SnapshotDate(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        if (NameRegex().Match(package.Name) is { Success: true } byName)
        {
            return Date(byName.Groups["d"].Value, byName.Groups["m"].Value, byName.Groups["y"].Value);
        }

        if (!(package.Title ?? "").TrimStart().StartsWith("Firme", StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return TitleRegex().Match(package.Title!.Trim()) is { Success: true } byTitle
            ? Date(byTitle.Groups["d"].Value, byTitle.Groups["m"].Value, byTitle.Groups["y"].Value)
            : null;
    }

    private static DateOnly? Date(string day, string month, string year)
    {
        var m = int.TryParse(month, NumberStyles.None, CultureInfo.InvariantCulture, out var number) ? number : Months.GetValueOrDefault(month);
        return m is >= 1 and <= 12
               && int.TryParse(day, NumberStyles.None, CultureInfo.InvariantCulture, out var d)
               && int.TryParse(year, NumberStyles.None, CultureInfo.InvariantCulture, out var y)
               && d >= 1 && d <= DateTime.DaysInMonth(y, m)
            ? new DateOnly(y, m, d)
            : null;
    }

    /// <summary>Whether a package holds a whole snapshot: <c>OD_FIRME</c> and <c>OD_STARE_FIRMA</c>, or removed and not-removed files.</summary>
    public static bool IsComplete(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        if (package.Resources.Any(r => IsResource(r, "OD_FIRME")))
        {
            return package.Resources.Any(r => IsResource(r, "OD_STARE_FIRMA"));
        }

        var kinds = package.Resources.Select(r => OnrcHistoryFiles.KindOf(r.Url)).Where(k => k is not null).ToList();
        return kinds.Any(k => k!.Value is (true, true)) && kinds.Any(k => k!.Value is (false, true));
    }

    /// <summary>Whether a resource is the named <c>OD_*</c> file.</summary>
    public static bool IsResource(CkanResource resource, string name)
    {
        ArgumentNullException.ThrowIfNull(resource);
        return string.Equals((resource.Name ?? "").Trim(), name + ".CSV", StringComparison.OrdinalIgnoreCase)
               || resource.Url.EndsWith("/" + name.ToLowerInvariant() + ".csv", StringComparison.OrdinalIgnoreCase);
    }

    /// <summary>
    /// The packages read: for each 1 January B from the first package's year to the newest's, the complete package closest to
    /// it (ties: the earlier) within <see cref="WindowDays"/> days, and the newest complete package. Of two packages of one
    /// date the one with more resources is taken.
    /// </summary>
    public static IReadOnlyList<OnrcSnapshotChoice> Choose(IReadOnlyList<CkanPackage> packages)
    {
        ArgumentNullException.ThrowIfNull(packages);
        var dated = packages
            .Select(p => (Package: p, Date: SnapshotDate(p)))
            .Where(p => p.Date is not null && IsComplete(p.Package))
            .GroupBy(p => p.Date!.Value)
            .Select(g => (Date: g.Key, Package: g.OrderByDescending(p => p.Package.Resources.Count).ThenBy(p => p.Package.Name, StringComparer.Ordinal).First().Package))
            .OrderBy(p => p.Date)
            .ToList();
        if (dated.Count == 0)
        {
            throw new InvalidDataException($"data.gov.ro has no complete ONRC snapshot package (packages: {string.Join(", ", packages.Select(p => p.Name))}).");
        }

        var newest = dated[^1];
        var byDate = new Dictionary<DateOnly, OnrcSnapshotChoice>();
        for (var year = dated[0].Date.Year; year <= newest.Date.Year; year++)
        {
            var first = new DateOnly(year, 1, 1);
            var best = dated
                .Select(d => (d.Date, d.Package, Distance: Math.Abs(d.Date.DayNumber - first.DayNumber)))
                .Where(d => d.Distance <= WindowDays)
                .OrderBy(d => d.Distance).ThenBy(d => d.Date)
                .FirstOrDefault();
            if (best.Package is not null)
            {
                byDate[best.Date] = new OnrcSnapshotChoice(best.Date, best.Package, year, best.Date == newest.Date);
            }
        }

        if (!byDate.ContainsKey(newest.Date))
        {
            byDate[newest.Date] = new OnrcSnapshotChoice(newest.Date, newest.Package, null, true);
        }

        return [.. byDate.Values.OrderBy(c => c.Date)];
    }

    /// <summary>
    /// The firms closed between two snapshots per place key: an int[<see cref="OnrcReduction.Groups"/>] of closures by form
    /// group at the later snapshot's seat. <paramref name="reference"/> (the newest register) gives the form group and the
    /// registration date of codes whose snapshot has neither.
    /// </summary>
    public static Dictionary<string, int[]> Closures(OnrcSnapshotTable earlier, OnrcSnapshotTable later, OnrcSnapshotTable? reference, OnrcIntervalTally tally)
    {
        ArgumentNullException.ThrowIfNull(earlier);
        ArgumentNullException.ThrowIfNull(later);
        ArgumentNullException.ThrowIfNull(tally);
        var result = new Dictionary<string, int[]>(StringComparer.Ordinal);
        var earlierKeys = earlier.Keys;
        var laterKeys = later.Keys;
        var earlierEntries = earlier.Entries;
        var laterEntries = later.Entries;
        int i = 0, j = 0;
        while (i < earlierKeys.Length || j < laterKeys.Length)
        {
            if (j >= laterKeys.Length || (i < earlierKeys.Length && earlierKeys[i] < laterKeys[j]))
            {
                tally.Vanished += earlierEntries[i].Removed ? 0 : 1;
                i++;
                continue;
            }

            OnrcEntry? before = i < earlierKeys.Length && earlierKeys[i] == laterKeys[j] ? earlierEntries[i] : null;
            var key = laterKeys[j];
            Count(before, laterEntries[j], null, key);
            i += before is null ? 0 : 1;
            j++;
        }

        foreach (var (code, entry) in later.TextCodes)
        {
            OnrcEntry? before = earlier.TextCodes.TryGetValue(code, out var e) ? e : null;
            Count(before, entry, code, 0);
        }

        foreach (var (code, entry) in earlier.TextCodes)
        {
            tally.Vanished += !entry.Removed && !later.TextCodes.ContainsKey(code) ? 1 : 0;
        }

        return result;

        OnrcEntry? LookUp(string? code, long key) =>
            reference is null ? null
            : code is null ? (reference.TryGet(key, out var r) ? r : null)
            : reference.TextCodes.TryGetValue(code, out var t) ? t : null;

        void Count(OnrcEntry? before, OnrcEntry after, string? code, long key)
        {
            if (!after.Removed)
            {
                tally.Reinstated += before is { Removed: true } ? 1 : 0;
                return;
            }

            if (before is { } b)
            {
                if (b.Removed)
                {
                    return;
                }

                tally.Closed++;
            }
            else
            {
                var known = LookUp(code, key);
                var registered = after.RegisteredOn ?? known?.RegisteredOn;
                var after1 = registered is { } r ? r > earlier.Date : (code is not null ? OnrcHistoryFiles.CodeYear(code) : YearOfKey(key)) is { } y && y > earlier.Date.Year;
                if (!after1)
                {
                    tally.MissingEarlier++;
                    return;
                }

                tally.Closed++;
                tally.RegisteredAndClosed++;
            }

            var group = after.Group ?? before?.Group ?? LookUp(code, key)?.Group;
            if (group is null)
            {
                tally.FormUnknown++;
            }

            var place = later.Places[after.Place];
            if (!result.TryGetValue(place, out var counts))
            {
                result[place] = counts = new int[OnrcReduction.Groups];
            }

            counts[(int)(group ?? OnrcFormGroup.Other)]++;
        }
    }

    /// <summary>
    /// The firms not removed at a snapshot per place key, by form group (from the snapshot, else the newest register, else
    /// other: counted in <paramref name="formUnknown"/>), with the rows without a code.
    /// </summary>
    public static Dictionary<string, int[]> Stock(OnrcSnapshotTable table, OnrcSnapshotTable? reference, out long formUnknown)
    {
        ArgumentNullException.ThrowIfNull(table);
        var byPlace = new int[table.Places.Count * OnrcReduction.Groups];
        long unknown = 0;
        var keys = table.Keys;
        var entries = table.Entries;
        for (var i = 0; i < keys.Length; i++)
        {
            if (!entries[i].Removed)
            {
                var group = entries[i].Group ?? (reference is not null && reference.TryGet(keys[i], out var r) ? r.Group : null);
                Add(entries[i].Place, group);
            }
        }

        foreach (var (code, entry) in table.TextCodes)
        {
            if (!entry.Removed)
            {
                Add(entry.Place, entry.Group ?? (reference is not null && reference.TextCodes.TryGetValue(code, out var r) ? r.Group : null));
            }
        }

        for (var i = 0; i < Math.Min(table.Untracked.Length, byPlace.Length); i++)
        {
            byPlace[i] += table.Untracked[i];
        }

        formUnknown = unknown;
        var result = new Dictionary<string, int[]>(StringComparer.Ordinal);
        for (var p = 0; p < table.Places.Count; p++)
        {
            var counts = byPlace.AsSpan(p * OnrcReduction.Groups, OnrcReduction.Groups).ToArray();
            if (counts.Any(c => c > 0))
            {
                result[table.Places[p]] = counts;
            }
        }

        return result;

        void Add(int place, OnrcFormGroup? group)
        {
            unknown += group is null ? 1 : 0;
            byPlace[(place * OnrcReduction.Groups) + (int)(group ?? OnrcFormGroup.Other)]++;
        }
    }

    /// <summary>
    /// One key for the two ways ONRC writes a registration code: "J13/1572/2014" (letter, county, number, year) and, since
    /// 2024, "J2014001572130" (letter, year, six-digit number, two-digit county, a check digit). ONRC rewrote the codes of
    /// many older firms in the new form (526,265 of the not-removed codes of 2021-12-09 are listed so in 2026-12-03, same
    /// CUI, same letter, year, number and county), so both forms of one registration give one key: letter, year, county
    /// and number packed in 64 bits (the check digit is left out). False for any other shape (kept as text).
    /// </summary>
    public static bool TryCodeKey(ReadOnlySpan<char> code, out long key)
    {
        key = 0;
        code = code.Trim();
        if (code.Length < 2 || code[0] is < 'A' or > 'Z')
        {
            return false;
        }

        int year, county;
        long number;
        var rest = code[1..];
        var first = rest.IndexOf('/');
        if (first > 0)
        {
            var second = rest[(first + 1)..].IndexOf('/');
            if (second <= 0
                || !int.TryParse(rest[..first], NumberStyles.None, CultureInfo.InvariantCulture, out county)
                || !long.TryParse(rest.Slice(first + 1, second), NumberStyles.None, CultureInfo.InvariantCulture, out number)
                || rest[(first + 1 + second + 1)..] is not { Length: 4 } y
                || !int.TryParse(y, NumberStyles.None, CultureInfo.InvariantCulture, out year))
            {
                return false;
            }
        }
        else if (rest.Length != 13
                 || !int.TryParse(rest[..4], NumberStyles.None, CultureInfo.InvariantCulture, out year)
                 || !long.TryParse(rest.Slice(4, 6), NumberStyles.None, CultureInfo.InvariantCulture, out number)
                 || !int.TryParse(rest.Slice(10, 2), NumberStyles.None, CultureInfo.InvariantCulture, out county)
                 || !char.IsAsciiDigit(rest[12]))
        {
            return false;
        }

        if (year is < 1900 or > 2155 || county > 127 || number >= 1L << 24)
        {
            return false;
        }

        key = ((((long)(code[0] - 'A') * 256 + (year - 1900)) * 128 + county) << 24) | number;
        return true;
    }

    /// <summary>The registration year held in a key of <see cref="TryCodeKey"/>.</summary>
    public static int YearOfKey(long key) => (int)((key >> 24) / 128 % 256) + 1900;

    [GeneratedRegex(@"^firme-(?<d>\d{2})-(?<m>\d{2})-(?<y>\d{4})$", RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex NameRegex();

    [GeneratedRegex(@"(?<d>\d{1,2})[ .](?<m>\d{2}|[a-zăâîșşțţ]+)[ .](?<y>\d{4})$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex TitleRegex();
}
