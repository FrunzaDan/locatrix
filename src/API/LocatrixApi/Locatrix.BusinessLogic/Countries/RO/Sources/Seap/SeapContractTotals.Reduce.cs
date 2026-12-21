using System.Globalization;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Seap;

/// <summary>
/// The heavy half of the totals, kept in the disk cache (<see cref="SeapContractReduction"/>): every contract of every
/// file counted once and placed. What it gives is <see cref="Sums"/>; nothing about one contract leaves it but the texts
/// of <see cref="SeapContractSums.Large"/>.
/// </summary>
public sealed partial class SeapContractTotals
{
    private readonly Dictionary<(ulong, ulong), Entry> _contracts = [];
    private readonly Dictionary<string, (double Value, int Count)> _leftOut = new(StringComparer.Ordinal);
    private readonly SortedDictionary<int, (double Value, int Count)> _byYear = [];
    private bool _placedDone;
    private readonly Dictionary<(string Geo, string Part, int Year), (double Value, int Count)> _placed = [];
    private readonly Dictionary<(int Year, string Bucket), (double Value, int Count)> _byBucket = [];
    private readonly Dictionary<string, (string Name, double Value, int Count)> _notInList = new(StringComparer.Ordinal);
    private readonly List<string> _large = [];

    private bool _stored;

    /// <summary>The totals of a stored reduction, placed with the same <paramref name="directory"/> (<see cref="SeapContractReduction.Key"/>).</summary>
    public static SeapContractTotals From(PublicEntityDirectory directory, SeapContractSums sums)
    {
        ArgumentNullException.ThrowIfNull(directory);
        ArgumentNullException.ThrowIfNull(sums);
        var totals = new SeapContractTotals(directory)
        {
            _stored = true,
            _placedDone = true,
            Rows = sums.Rows,
            DuplicatesInFile = sums.DuplicatesInFile,
            DuplicatesAcrossFiles = sums.DuplicatesAcrossFiles,
            Revised = sums.Revised,
        };
        foreach (var s in sums.LeftOut)
        {
            totals._leftOut.Add(s.Reason, (s.Value, s.Count));
        }

        foreach (var s in sums.ByYear)
        {
            totals._byYear.Add(s.Year, (s.Value, s.Count));
        }

        foreach (var s in sums.Placed)
        {
            totals._placed.Add((s.Geo, s.Part, s.Year), (s.Value, s.Count));
        }

        foreach (var s in sums.ByBucket)
        {
            totals._byBucket.Add((s.Year, s.Bucket), (s.Value, s.Count));
        }

        foreach (var s in sums.NotInList)
        {
            totals._notInList.Add(s.Cui, (s.Name, s.Value, s.Count));
        }

        totals._large.AddRange(sums.Large);
        return totals;
    }

    /// <summary>The sums everything else is computed from, in the order they were added up.</summary>
    public SeapContractSums Sums
    {
        get
        {
            PlaceAll();
            return new SeapContractSums(
                Rows, DuplicatesInFile, DuplicatesAcrossFiles, Revised,
                [.. _leftOut.Select(p => new SeapLeftOut(p.Key, p.Value.Value, p.Value.Count))],
                [.. _byYear.Select(p => new SeapYearSum(p.Key, p.Value.Value, p.Value.Count))],
                [.. _placed.Select(p => new SeapPlaceSum(p.Key.Geo, p.Key.Part, p.Key.Year, p.Value.Value, p.Value.Count))],
                [.. _byBucket.Select(p => new SeapBucketSum(p.Key.Year, p.Key.Bucket, p.Value.Value, p.Value.Count))],
                [.. _notInList.Select(p => new SeapAuthoritySum(p.Key, p.Value.Name, p.Value.Value, p.Value.Count))],
                [.. _large]);
        }
    }

    /// <summary>The part of a UAT's total a contract belongs to.</summary>
    public const string TownHall = "town-hall";

    public const string Institutions = "institutions";

    public const string CountyCouncil = "county-council";

    /// <summary>Buckets of the per-year reconciliation, in report order.</summary>
    public static readonly string[] Buckets =
    [
        TownHall, Institutions, CountyCouncil, "national or other body", "CUI not in the MF list", "seat matches no UAT",
    ];

    /// <summary>Above this a single contract is listed in the build report for a check (values are as the file gives them).</summary>
    public const double LargeContract = 5e9;

    public int Rows { get; private set; }

    public int DuplicatesInFile { get; private set; }

    public int DuplicatesAcrossFiles { get; private set; }

    /// <summary>Rows left out before placing, by reason: framework agreements, concessions, no value, no date, unknown kind.</summary>
    public IReadOnlyDictionary<string, (double Value, int Count)> LeftOut
    {
        get
        {
            PlaceAll();
            return _leftOut;
        }
    }

    /// <summary>Counted contracts by year of their date (all of them, placed or not).</summary>
    public IReadOnlyDictionary<int, (double Value, int Count)> ByYear
    {
        get
        {
            PlaceAll();
            return _byYear;
        }
    }

    /// <summary>Contracts whose value a later file gives differently (a revision): the later value is kept.</summary>
    public int Revised { get; private set; }

    /// <summary>
    /// Adds the rows of one file (<paramref name="file"/> numbers the files in reading order). Within a file, rows with
    /// the same contract key and value are one contract (a row per winner); the same key with another value is another
    /// contract (a lot). A key an earlier file already gave is replaced by this file's contracts (republished or revised).
    /// </summary>
    public void AddFile(int file, IEnumerable<SeapContractRow> rows, SeapContractsReader.SlashOrder order)
    {
        ArgumentNullException.ThrowIfNull(rows);
        if (_stored)
        {
            throw new InvalidOperationException("Totals read from the disk cache take no more files: the contracts themselves are not stored.");
        }

        var local = new Dictionary<(ulong, ulong), Entry>();
        foreach (var row in rows)
        {
            Rows++;
            var date = SeapContractsReader.ParseDate(row.DateText, order);
            var key = Key($"{row.Cui}|{row.Notice}|{row.Number}|{row.Kind}|{date}");
            var value = row.Value ?? 0;
            if (local.TryGetValue(key, out var seen))
            {
                if (seen.Values.Contains(value))
                {
                    DuplicatesInFile++;
                }
                else
                {
                    seen.Values.Add(value);
                }

                continue;
            }

            var reason = row.Concession ? "concession" : row.Kind switch
            {
                SeapContractKind.FrameworkAgreement => "framework agreement (a ceiling, not a contract)",
                SeapContractKind.Unknown => "unknown 'Incheiat prin' value",
                _ => row.Value is null ? "no value" : date is null ? "no readable contract date" : null,
            };
            local[key] = new Entry(row, date?.Year ?? 0, reason, [value]);
        }

        foreach (var (key, entry) in local)
        {
            if (_contracts.TryGetValue(key, out var earlier))
            {
                DuplicatesAcrossFiles++;
                if (!earlier.Values.Order().SequenceEqual(entry.Values.Order()))
                {
                    Revised++;
                }
            }

            _contracts[key] = entry;
        }

        _placedDone = false;
    }

    private static void Add<TKey>(Dictionary<TKey, (double Value, int Count)> map, TKey key, double value)
        where TKey : notnull
    {
        var (v, c) = map.GetValueOrDefault(key);
        map[key] = (v + value, c + 1);
    }

    /// <summary>Two independent 64-bit FNV-1a hashes of the key: a 128-bit id, so millions of keys cost no strings.</summary>
    private static (ulong, ulong) Key(string text)
    {
        ulong a = 14695981039346656037UL, b = 0x9E3779B97F4A7C15UL;
        foreach (var ch in text)
        {
            a = (a ^ ch) * 1099511628211UL;
            b = (b ^ ch) * 0x100000001B3UL;
            b ^= b >> 29;
        }

        return (a, b);
    }

    private void PlaceAll()
    {
        if (_placedDone)
        {
            return;
        }

        _placedDone = true;
        _leftOut.Clear();
        _byYear.Clear();
        _placed.Clear();
        _byBucket.Clear();
        _notInList.Clear();
        _large.Clear();
        foreach (var entry in _contracts.Values)
        {
            foreach (var value in entry.Values)
            {
                if (entry.Reason is not null)
                {
                    Add(_leftOut, entry.Reason, value);
                }
                else
                {
                    Place(entry.Row, entry.Year, value);
                }
            }
        }
    }

    private void Place(SeapContractRow row, int year, double value)
    {
        var (v, c) = _byYear.GetValueOrDefault(year);
        _byYear[year] = (v + value, c + 1);
        if (value >= LargeContract)
        {
            _large.Add(string.Create(CultureInfo.InvariantCulture, $"{row.Authority} (CUI {row.Cui}), notice {row.Notice}, contract {row.Number}: {value:N0} lei"));
        }

        var entity = directory.Find(row.Cui);
        string bucket;
        if (entity is null)
        {
            bucket = "CUI not in the MF list";
            var (n, s, k) = _notInList.GetValueOrDefault(row.Cui, (row.Authority, 0, 0));
            _notInList[row.Cui] = (n, s + value, k + 1);
        }
        else
        {
            (bucket, var geo) = entity.Role switch
            {
                PublicEntityRole.TownHall when entity.Uat is not null => (TownHall, entity.Uat.Id),
                PublicEntityRole.Local when entity.Uat is not null => (Institutions, entity.Uat.Id),
                PublicEntityRole.TownHall or PublicEntityRole.Local => ("seat matches no UAT", null),
                PublicEntityRole.CountyCouncil or PublicEntityRole.County when entity.County is not null => (CountyCouncil, entity.County.Id),
                _ => ("national or other body", (string?)null),
            };
            if (geo is not null)
            {
                Add(_placed, (geo, bucket, year), value);
            }
        }

        Add(_byBucket, (year, bucket), value);
    }

    /// <summary>One contract key of a file: a row (for the authority), the year, why it is left out (or null) and its values.</summary>
    private sealed record Entry(SeapContractRow Row, int Year, string? Reason, List<double> Values);
}
