using System.Globalization;
using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>One registration code of a snapshot: flags (removed, form group), the index of its seat's place key, its registration day.</summary>
public readonly record struct OnrcEntry(byte Flags, int Place, int Registered)
{
    public const byte RemovedFlag = 1;
    public const byte FormKnownFlag = 8;

    public bool Removed => (Flags & RemovedFlag) != 0;

    /// <summary>The form group, when the snapshot gives the legal form (the <c>OD_FIRME</c> layout).</summary>
    public OnrcFormGroup? Group => (Flags & FormKnownFlag) != 0 ? (OnrcFormGroup)((Flags >> 1) & 3) : null;

    /// <summary>The registration date as <see cref="DateOnly.DayNumber"/>, when the snapshot gives it (0: not given).</summary>
    public DateOnly? RegisteredOn => Registered > 0 ? DateOnly.FromDayNumber(Registered) : null;

    public static byte FlagsOf(bool removed, OnrcFormGroup? group) =>
        (byte)((removed ? RemovedFlag : 0) | (group is { } g ? FormKnownFlag | ((int)g << 1) : 0));
}

/// <summary>
/// One ONRC snapshot reduced to what the closures need (ADR-0049): every registration code once (sorted 64-bit keys from
/// <see cref="OnrcHistory.TryCodeKey"/>, both forms of a code as one; other shapes as text), whether it is removed, its seat's place key (a UAT id,
/// <c>county:&lt;id&gt;</c> or <c>none</c>, by <see cref="OnrcPlacer"/>), and for the <c>OD_FIRME</c> layout its form group and
/// registration date. Never a name, CUI or address. Rows without a code cannot be followed between snapshots: they are
/// counted per place and form group (<see cref="Untracked"/>), as the register's stock only.
/// </summary>
public sealed class OnrcSnapshotTable
{
    private const int Version = 2;

    private readonly long[] _keys;
    private readonly OnrcEntry[] _entries;
    private readonly Dictionary<string, OnrcEntry> _text;

    public OnrcSnapshotTable(DateOnly date, IReadOnlyList<string> places, long[] keys, OnrcEntry[] entries, Dictionary<string, OnrcEntry> text, int[] untracked)
    {
        ArgumentNullException.ThrowIfNull(keys);
        ArgumentNullException.ThrowIfNull(entries);
        ArgumentNullException.ThrowIfNull(untracked);
        if (keys.Length != entries.Length)
        {
            throw new ArgumentException("One entry per key.", nameof(entries));
        }

        Date = date;
        Places = places;
        _keys = keys;
        _entries = entries;
        _text = text;
        Untracked = untracked;
    }

    public DateOnly Date { get; }

    /// <summary>The place keys the entries point to.</summary>
    public IReadOnlyList<string> Places { get; }

    /// <summary>Not-removed rows without a registration code, by place × <see cref="OnrcReduction.Groups"/> + form group.</summary>
    public int[] Untracked { get; }

    public int KeyCount => _keys.Length;

    public ReadOnlySpan<long> Keys => _keys;

    public ReadOnlySpan<OnrcEntry> Entries => _entries;

    public IReadOnlyDictionary<string, OnrcEntry> TextCodes => _text;

    /// <summary>The codes counted, keyed and as text.</summary>
    public int Count => _keys.Length + _text.Count;

    public bool TryGet(string code, out OnrcEntry entry)
    {
        ArgumentNullException.ThrowIfNull(code);
        if (OnrcHistory.TryCodeKey(code, out var key))
        {
            return TryGet(key, out entry);
        }

        return _text.TryGetValue(code, out entry);
    }

    public bool TryGet(long key, out OnrcEntry entry)
    {
        var i = Array.BinarySearch(_keys, key);
        entry = i >= 0 ? _entries[i] : default;
        return i >= 0;
    }

    /// <summary>The table as compressed bytes for the disk cache.</summary>
    public byte[] ToBytes()
    {
        using var memory = new MemoryStream();
        using (var brotli = new BrotliStream(memory, CompressionLevel.Optimal, leaveOpen: true))
        using (var writer = new BinaryWriter(brotli, Encoding.UTF8, leaveOpen: true))
        {
            writer.Write(Version);
            writer.Write(Date.DayNumber);
            writer.Write7BitEncodedInt(Places.Count);
            foreach (var place in Places)
            {
                writer.Write(place);
            }

            // Column by column (keys as gaps, then flags, places, dates): each column compresses well on its own.
            writer.Write7BitEncodedInt(_keys.Length);
            long previous = 0;
            foreach (var key in _keys)
            {
                writer.Write7BitEncodedInt64(key - previous);
                previous = key;
            }

            foreach (var entry in _entries)
            {
                writer.Write(entry.Flags);
            }

            foreach (var entry in _entries)
            {
                writer.Write7BitEncodedInt(entry.Place);
            }

            foreach (var entry in _entries)
            {
                writer.Write7BitEncodedInt(entry.Registered);
            }

            writer.Write7BitEncodedInt(_text.Count);
            foreach (var (code, entry) in _text.OrderBy(t => t.Key, StringComparer.Ordinal))
            {
                writer.Write(code);
                WriteEntry(writer, entry);
            }

            writer.Write7BitEncodedInt(Untracked.Length);
            foreach (var count in Untracked)
            {
                writer.Write7BitEncodedInt(count);
            }
        }

        return memory.ToArray();
    }

    public static OnrcSnapshotTable FromBytes(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        using var memory = new MemoryStream(bytes);
        using var brotli = new BrotliStream(memory, CompressionMode.Decompress);
        using var reader = new BinaryReader(brotli, Encoding.UTF8);
        if (reader.ReadInt32() != Version)
        {
            throw new InvalidDataException("ONRC snapshot table: unknown format version.");
        }

        var date = DateOnly.FromDayNumber(reader.ReadInt32());
        var places = new string[reader.Read7BitEncodedInt()];
        for (var i = 0; i < places.Length; i++)
        {
            places[i] = reader.ReadString();
        }

        var count = reader.Read7BitEncodedInt();
        var keys = new long[count];
        long previous = 0;
        for (var i = 0; i < count; i++)
        {
            previous += reader.Read7BitEncodedInt64();
            keys[i] = previous;
        }

        var flags = reader.ReadBytes(count);
        var placesOf = new int[count];
        for (var i = 0; i < count; i++)
        {
            placesOf[i] = reader.Read7BitEncodedInt();
        }

        var entries = new OnrcEntry[count];
        for (var i = 0; i < count; i++)
        {
            entries[i] = new OnrcEntry(flags[i], placesOf[i], reader.Read7BitEncodedInt());
        }

        var textCount = reader.Read7BitEncodedInt();
        var text = new Dictionary<string, OnrcEntry>(textCount, StringComparer.Ordinal);
        for (var i = 0; i < textCount; i++)
        {
            var code = reader.ReadString();
            text[code] = ReadEntry(reader);
        }

        var untracked = new int[reader.Read7BitEncodedInt()];
        for (var i = 0; i < untracked.Length; i++)
        {
            untracked[i] = reader.Read7BitEncodedInt();
        }

        return new OnrcSnapshotTable(date, places, keys, entries, text, untracked);
    }

    private static void WriteEntry(BinaryWriter writer, OnrcEntry entry)
    {
        writer.Write(entry.Flags);
        writer.Write7BitEncodedInt(entry.Place);
        writer.Write7BitEncodedInt(entry.Registered);
    }

    private static OnrcEntry ReadEntry(BinaryReader reader) => new(reader.ReadByte(), reader.Read7BitEncodedInt(), reader.Read7BitEncodedInt());
}

/// <summary>
/// Collects a snapshot's rows into an <see cref="OnrcSnapshotTable"/>: a code seen again keeps its first row's seat, form
/// and date (as <see cref="OnrcReduction"/> does) and is removed when any of its rows is.
/// </summary>
public sealed class OnrcSnapshotTableBuilder
{
    private readonly Dictionary<string, int> _placeIndex = new(StringComparer.Ordinal);
    private readonly List<string> _places = [];
    private readonly Dictionary<string, OnrcEntry> _text = new(StringComparer.Ordinal);
    private readonly List<int> _untracked = [];
    private long[] _keys = new long[1 << 20];
    private OnrcEntry[] _entries = new OnrcEntry[1 << 20];
    private int _count;

    /// <summary>Rows that repeated a code already added.</summary>
    public long Repeated { get; private set; }

    /// <summary>Rows without a registration code.</summary>
    public long Blank { get; private set; }

    public void Add(string code, bool removed, OnrcFormGroup? group, DateOnly? registered, string placeKey)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(placeKey);
        if (!_placeIndex.TryGetValue(placeKey, out var place))
        {
            place = _places.Count;
            _placeIndex[placeKey] = place;
            _places.Add(placeKey);
        }

        if (code.Length == 0)
        {
            Blank++;
            if (!removed)
            {
                var at = (place * OnrcReduction.Groups) + (int)(group ?? OnrcFormGroup.Other);
                while (_untracked.Count <= at)
                {
                    _untracked.Add(0);
                }

                _untracked[at]++;
            }

            return;
        }

        var entry = new OnrcEntry(OnrcEntry.FlagsOf(removed, group), place, registered?.DayNumber ?? 0);
        if (OnrcHistory.TryCodeKey(code, out var key))
        {
            if (_count == _keys.Length)
            {
                Array.Resize(ref _keys, _count * 2);
                Array.Resize(ref _entries, _count * 2);
            }

            _keys[_count] = key;
            _entries[_count++] = entry;
            return;
        }

        if (_text.TryGetValue(code, out var first))
        {
            Repeated++;
            _text[code] = first with { Flags = (byte)(first.Flags | (entry.Flags & OnrcEntry.RemovedFlag)) };
            return;
        }

        _text[code] = entry;
    }

    /// <summary>The table: keys sorted, each code once (its first row, removed if any row is).</summary>
    public OnrcSnapshotTable Build(DateOnly date)
    {
        var order = new int[_count];
        for (var i = 0; i < _count; i++)
        {
            order[i] = i;
        }

        var keys = _keys[.._count];
        Array.Sort(keys, order);
        var outKeys = new long[_count];
        var outEntries = new OnrcEntry[_count];
        var m = 0;
        for (var i = 0; i < _count;)
        {
            var j = i;
            var first = order[i];
            var removed = false;
            while (j < _count && keys[j] == keys[i])
            {
                first = Math.Min(first, order[j]);
                removed |= _entries[order[j]].Removed;
                j++;
            }

            Repeated += j - i - 1;
            var entry = _entries[first];
            outKeys[m] = keys[i];
            outEntries[m++] = removed ? entry with { Flags = (byte)(entry.Flags | OnrcEntry.RemovedFlag) } : entry;
            i = j;
        }

        var untracked = new int[_places.Count * OnrcReduction.Groups];
        for (var i = 0; i < _untracked.Count; i++)
        {
            untracked[i] = _untracked[i];
        }

        return new OnrcSnapshotTable(date, [.. _places], outKeys[..m], outEntries[..m], new Dictionary<string, OnrcEntry>(_text, StringComparer.Ordinal), untracked);
    }
}

/// <summary>A snapshot's reduction as cached (ADR-0049): the table's compressed bytes, the issues of reading it, the rows read.</summary>
public sealed record OnrcSnapshotReduction(string Date, string Package, string Layout, byte[] Table, IReadOnlyList<OnrcIssue> Issues, long Rows)
{
    /// <summary>Writes the reduction's issues to a build's log, with the snapshot's date as context.</summary>
    public void Replay(IssueLog log)
    {
        ArgumentNullException.ThrowIfNull(log);
        foreach (var issue in Issues)
        {
            switch (issue.Severity)
            {
                case "error":
                    log.Error(issue.Code, issue.Message, issue.Context ?? Date);
                    break;
                case "warning":
                    log.Warning(issue.Code, issue.Message, issue.Context ?? Date);
                    break;
                default:
                    log.Info(issue.Code, issue.Message, issue.Context ?? Date);
                    break;
            }
        }
    }

    internal static string N(long n) => n.ToString("N0", CultureInfo.InvariantCulture);
}
