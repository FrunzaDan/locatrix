using System.Globalization;
using System.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>One downloaded file of a snapshot package: its URL (whose name gives its kind) and a way to open it.</summary>
public sealed record OnrcSnapshotFile(string Url, Func<Stream> Open);

/// <summary>
/// Reduces one ONRC snapshot package to an <see cref="OnrcSnapshotTable"/> (wave 24, agent H): the older layout's
/// "radiate / neradiate, cu / fără sediu" files (<see cref="OnrcHistoryFiles"/>), or <c>OD_FIRME</c> + <c>OD_STARE_FIRMA</c>
/// (<see cref="OnrcFiles"/>, read as <see cref="OnrcReduction"/> reads them). Every file is streamed once; seats go through
/// <see cref="OnrcPlacer"/>; every row that cannot be counted is in the issues with its count.
/// </summary>
public static class OnrcSnapshotReader
{
    /// <summary>
    /// Reduces the older layout. A file whose first record is not a header is read with the header of its package's file
    /// of the same kind (all parts of a kind share one layout); a part with none fails the step, as does a file whose last
    /// record has no line break and not the header's field count (a download cut short).
    /// </summary>
    public static OnrcSnapshotReduction ReduceOld(string package, DateOnly date, IReadOnlyList<OnrcSnapshotFile> files, OnrcPlacer placer)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(placer);
        var kinds = files.Select(f => (File: f, Kind: OnrcHistoryFiles.KindOf(f.Url))).Where(f => f.Kind is not null).ToList();
        if (!kinds.Any(k => k.Kind!.Value.Removed) || !kinds.Any(k => !k.Kind!.Value.Removed))
        {
            throw new InvalidDataException($"ONRC package {package}: no pair of removed and not-removed files (files: {string.Join(", ", files.Select(f => f.Url))}).");
        }

        // The header each kind's parts share, from the parts that have one.
        var headers = new Dictionary<(bool, bool), OnrcHistoryHeader>();
        var layouts = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var (file, kind) in kinds)
        {
            using var stream = file.Open();
            var reader = new OnrcRecordReader(OnrcFiles.Open(stream));
            if (reader.Next() is { } first && OnrcHistoryFiles.Header(first) is { } header)
            {
                if (headers.TryGetValue(kind!.Value, out var known) && known != header)
                {
                    throw new InvalidDataException($"ONRC package {package}: two layouts for one kind of file ({known.Describe()}; {header.Describe()}).");
                }

                headers[kind!.Value] = header;
                layouts.Add(header.Describe());
            }
        }

        var builder = new OnrcSnapshotTableBuilder();
        var ledger = new OnrcSeatLedger();
        long rows = 0, malformed = 0, kindMismatch = 0, headerless = 0;
        foreach (var (file, kind) in kinds)
        {
            var (removedFile, _) = kind!.Value;
            if (!headers.TryGetValue(kind.Value, out var header))
            {
                throw new InvalidDataException($"ONRC package {package}: {Name(file.Url)} has no header line and no other part of its kind has one; the layout cannot be read.");
            }

            using var stream = file.Open();
            var reader = new OnrcRecordReader(OnrcFiles.Open(stream));
            var firstRecord = true;
            while (reader.Next() is { } record)
            {
                if (firstRecord)
                {
                    firstRecord = false;
                    if (OnrcHistoryFiles.Header(record) is not null)
                    {
                        continue;
                    }

                    headerless++;
                }

                rows++;
                if (OnrcHistoryFiles.Parse(record, header) is not { } row)
                {
                    malformed++;
                    if (!reader.EndedWithBreak)
                    {
                        throw new InvalidDataException($"ONRC package {package}: {Name(file.Url)} ends without a line break in a record with another number of fields than its header: the download was cut short. Run the build again with --refresh.");
                    }

                    continue;
                }

                kindMismatch += row.Removed != removedFile ? 1 : 0;
                var place = placer.Place(row.County, row.Locality);
                ledger.Add(place, row.County, row.Locality);
                builder.Add(row.Code, row.Removed, null, null, KeyOf(place));
            }
        }

        var table = builder.Build(date);
        var issues = new List<OnrcIssue>();
        var N = OnrcSnapshotReduction.N;
        var removed = Removed(table);
        issues.Add(new("info", "onrc.history.snapshot",
            $"ONRC snapshot {package} ({date:yyyy-MM-dd}): {kinds.Count} files ({N(headerless)} parts without a header line read with their kind's header), {N(rows)} rows, {N(table.Count)} registration codes, {N(removed)} removed (state code 1084), {N(table.Count - removed)} not removed. Layouts: {string.Join("; ", layouts)}.", null));
        AddRowIssues(issues, package, malformed, builder);
        if (kindMismatch > 0)
        {
            issues.Add(new("warning", "onrc.history.kind", $"ONRC snapshot {package}: {N(kindMismatch)} rows of a 'radiate' (removed) file have no code 1084, or rows of a 'neradiate' file have it; the state codes decide.", null));
        }

        issues.AddRange(ledger.Report(package));
        return new OnrcSnapshotReduction(date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), package, string.Join("; ", layouts), table.ToBytes(), issues, rows);
    }

    /// <summary>
    /// Reduces the <c>OD_FIRME</c> layout: removed = a 1084 line in <c>OD_STARE_FIRMA</c>; the legal form's group and the
    /// registration date are kept (they also serve the older snapshots, which have neither).
    /// </summary>
    public static OnrcSnapshotReduction ReduceOpenData(string package, DateOnly date, Stream firms, Stream states, OnrcPlacer placer)
    {
        ArgumentNullException.ThrowIfNull(firms);
        ArgumentNullException.ThrowIfNull(states);
        ArgumentNullException.ThrowIfNull(placer);
        var removedKeys = new List<long>();
        var removedText = new HashSet<string>(StringComparer.Ordinal);
        long stateLines = 0;
        foreach (var (code, state) in OnrcFiles.ReadStates(states))
        {
            stateLines++;
            if (!OnrcStates.RemovedCodes.Contains(state))
            {
                continue;
            }

            if (OnrcHistory.TryCodeKey(code, out var key))
            {
                removedKeys.Add(key);
            }
            else
            {
                removedText.Add(code);
            }
        }

        var removedSorted = removedKeys.ToArray();
        Array.Sort(removedSorted);
        var builder = new OnrcSnapshotTableBuilder();
        var ledger = new OnrcSeatLedger();
        var unknownForms = 0L;
        long rows = 0, malformed = 0, noDate = 0;
        using (var reader = OnrcFiles.Open(firms))
        {
            var header = reader.ReadLine() ?? throw new InvalidDataException("ONRC OD_FIRME is empty.");
            var columns = OnrcFiles.Columns(header, OnrcFiles.FirmColumns, "OD_FIRME");
            var fieldCount = header.Split(OnrcFiles.Separator).Length;
            while (reader.ReadLine() is { } line)
            {
                rows++;
                if (OnrcFiles.ParseFirm(line, columns, fieldCount) is not { } firm)
                {
                    malformed++;
                    continue;
                }

                // A row without a code has no state lines (as OnrcReduction counts it): not removed.
                var removed = firm.Code.Length > 0
                    && (OnrcHistory.TryCodeKey(firm.Code, out var key) ? Array.BinarySearch(removedSorted, key) >= 0 : removedText.Contains(firm.Code));
                var (group, known) = OnrcForms.GroupOf(firm.Form);
                unknownForms += known ? 0 : 1;
                var registered = OnrcFiles.ParseDate(firm.RegisteredOn);
                noDate += registered is null ? 1 : 0;
                var place = placer.Place(firm.County, firm.Locality);
                ledger.Add(place, firm.County, firm.Locality);
                builder.Add(firm.Code, removed, group, registered, KeyOf(place));
            }
        }

        var table = builder.Build(date);
        var issues = new List<OnrcIssue>();
        var N = OnrcSnapshotReduction.N;
        var removedCount = Removed(table);
        issues.Add(new("info", "onrc.history.snapshot",
            $"ONRC snapshot {package} ({date:yyyy-MM-dd}): OD_FIRME {N(rows)} rows, OD_STARE_FIRMA {N(stateLines)} lines; {N(table.Count)} registration codes, {N(removedCount)} removed (a 1084 line), {N(table.Count - removedCount)} not removed; {N(noDate)} rows without a readable registration date; {N(unknownForms)} rows of a legal form outside the grouping rule (counted as other).", null));
        AddRowIssues(issues, package, malformed, builder);
        issues.AddRange(ledger.Report(package));
        return new OnrcSnapshotReduction(date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), package, "OD_FIRME + OD_STARE_FIRMA", table.ToBytes(), issues, rows);
    }

    /// <summary>The place key of a seat: its UAT, else <c>county:&lt;id&gt;</c>, else <c>none</c> (as <see cref="OnrcReduction"/>).</summary>
    public static string KeyOf(OnrcPlace place)
    {
        ArgumentNullException.ThrowIfNull(place);
        return place.UatId ?? (place.CountyId is { } county ? OnrcReduction.CountyKey(county) : OnrcReduction.NoCountyKey);
    }

    private static int Removed(OnrcSnapshotTable table)
    {
        var removed = 0;
        foreach (var entry in table.Entries)
        {
            removed += entry.Removed ? 1 : 0;
        }

        return removed + table.TextCodes.Values.Count(e => e.Removed);
    }

    private static void AddRowIssues(List<OnrcIssue> issues, string package, long malformed, OnrcSnapshotTableBuilder builder)
    {
        var N = OnrcSnapshotReduction.N;
        if (malformed > 0)
        {
            issues.Add(new("warning", IssueCodes.ValueInvalid, $"ONRC snapshot {package}: {N(malformed)} rows have another number of fields than their header and are not counted.", null));
        }

        if (builder.Repeated > 0)
        {
            issues.Add(new("warning", IssueCodes.DuplicateObservation, $"ONRC snapshot {package}: {N(builder.Repeated)} rows repeat an earlier row's registration code; each code is counted once, at its first row's seat (removed when any of its rows is).", null));
        }

        if (builder.Blank > 0)
        {
            issues.Add(new("warning", "onrc.no_state", $"ONRC snapshot {package}: {N(builder.Blank)} rows have no registration code; they cannot be followed between snapshots and count only in that snapshot's firms not removed.", null));
        }
    }

    private static string Name(string url) => Uri.UnescapeDataString(url[(url.LastIndexOf('/') + 1)..]);
}

/// <summary>Where a snapshot's seats went: firms per fate and the most frequent texts of those on no UAT.</summary>
public sealed class OnrcSeatLedger
{
    private readonly Dictionary<OnrcFate, long> _byFate = [];
    private readonly Dictionary<(OnrcFate Fate, string Text), long> _samples = [];

    public long Count(OnrcFate fate) => _byFate.GetValueOrDefault(fate);

    public void Add(OnrcPlace place, string county, string locality)
    {
        ArgumentNullException.ThrowIfNull(place);
        _byFate[place.Fate] = _byFate.GetValueOrDefault(place.Fate) + 1;
        if (place.Fate != OnrcFate.Placed)
        {
            var text = $"{county}: '{locality}'";
            _samples[(place.Fate, text)] = _samples.GetValueOrDefault((place.Fate, text)) + 1;
        }
    }

    /// <summary>One information issue with the match rate, and one warning with the firms on no UAT per reason.</summary>
    public IEnumerable<OnrcIssue> Report(string package)
    {
        var N = OnrcSnapshotReduction.N;
        var all = _byFate.Values.Sum();
        var placed = Count(OnrcFate.Placed);
        var rate = all == 0 ? "0" : (100.0 * placed / all).ToString("0.00", CultureInfo.InvariantCulture);
        yield return new("info", "onrc.placement", $"ONRC snapshot {package}: {N(all)} seats, {N(placed)} placed on a UAT ({rate} %).", null);
        var unplaced = _byFate.Where(f => f.Key != OnrcFate.Placed).OrderByDescending(f => f.Value).ToList();
        if (unplaced.Count == 0)
        {
            yield break;
        }

        var text = new StringBuilder();
        foreach (var (fate, count) in unplaced)
        {
            var samples = _samples.Where(s => s.Key.Fate == fate).OrderByDescending(s => s.Value).ThenBy(s => s.Key.Text, StringComparer.Ordinal).Take(10)
                .Select(s => $"{s.Key.Text} x{N(s.Value)}");
            text.Append(CultureInfo.InvariantCulture, $" {fate}: {N(count)} ({string.Join("; ", samples)}).");
        }

        yield return new("warning", IssueCodes.GeoUnmatched,
            $"ONRC snapshot {package}: {N(all - placed)} seats are on no UAT; they count in their county's and the national values (no county: national only), never spread.{text}", null);
    }
}
