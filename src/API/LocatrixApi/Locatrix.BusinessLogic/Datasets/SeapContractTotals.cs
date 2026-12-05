using System.Globalization;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// SEAP contracts summed per place and calendar year of the contract date (ADR-0046). A contract is counted once: rows
/// of one file with the same authority CUI, award notice, contract number, kind, date and value are one contract (a row
/// per winner of a consortium), and a later quarter's file that gives the same contract again (a republished notice)
/// replaces it, with its value if it was revised. Contracts on their own and
/// contracts under a framework agreement are counted; framework agreements themselves (a ceiling, not a contract) and
/// concessions are left out and reported. An authority is placed through the MF list (<see cref="PublicEntityDirectory"/>):
/// its town hall and the institutions it funds on the UAT, county councils and their institutions on the county; national
/// and other bodies, CUIs missing from the list and seats that match no UAT are reported with their sums.
/// </summary>
public sealed class SeapContractTotals(PublicEntityDirectory directory)
{
    private readonly Dictionary<(ulong, ulong), Entry> _contracts = [];
    private readonly Dictionary<string, (double Value, int Count)> _leftOut = new(StringComparer.Ordinal);
    private readonly SortedDictionary<int, (double Value, int Count)> _byYear = [];
    private bool _placedDone;
    private readonly Dictionary<(string Geo, string Part, int Year), (double Value, int Count)> _placed = [];
    private readonly Dictionary<(int Year, string Bucket), (double Value, int Count)> _byBucket = [];
    private readonly Dictionary<string, (string Name, double Value, int Count)> _notInList = new(StringComparer.Ordinal);
    private readonly List<string> _large = [];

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

    /// <summary>
    /// The observations for <paramref name="years"/>: per UAT the contract value and count of its town hall, of the
    /// institutions the town hall funds and their total; per county the sums of its UATs and its county council's own;
    /// the country the sums of the counties. A UAT or county whose town hall or council is in the MF list but signed no
    /// contract in a year gets 0 ("none recorded").
    /// </summary>
    public List<Observation> Observations(IReadOnlyList<int> years, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(years);
        ArgumentNullException.ThrowIfNull(geography);
        PlaceAll();
        var uats = directory.Entities.Where(e => e.Role == PublicEntityRole.TownHall && e.Uat is not null).Select(e => e.Uat!.Id)
            .Concat(_placed.Keys.Where(k => k.Part != CountyCouncil).Select(k => k.Geo)).Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal).ToList();
        var councils = directory.Entities.Where(e => e.Role == PublicEntityRole.CountyCouncil && e.County is not null).Select(e => e.County!.Id)
            .Concat(_placed.Keys.Where(k => k.Part == CountyCouncil).Select(k => k.Geo)).Distinct(StringComparer.Ordinal)
            .Order(StringComparer.Ordinal).ToList();
        var observations = new List<Observation>();
        foreach (var year in years)
        {
            var period = year.ToString(CultureInfo.InvariantCulture);
            var counties = new SortedDictionary<string, double[]>(StringComparer.Ordinal);
            foreach (var uat in uats)
            {
                var hall = _placed.GetValueOrDefault((uat, TownHall, year));
                var inst = _placed.GetValueOrDefault((uat, Institutions, year));
                double[] values = [hall.Value + inst.Value, hall.Count + inst.Count, hall.Value, hall.Count, inst.Value, inst.Count];
                AddAll(observations, uat, period, values);
                var county = geography.Matcher.ById(uat)?.ParentId;
                if (county is not null)
                {
                    var sum = counties.TryGetValue(county, out var s) ? s : counties[county] = new double[6];
                    for (var i = 0; i < 6; i++)
                    {
                        sum[i] += values[i];
                    }
                }
            }

            var country = new double[6];
            foreach (var (county, values) in counties)
            {
                AddAll(observations, county, period, values);
                for (var i = 0; i < 6; i++)
                {
                    country[i] += values[i];
                }
            }

            AddAll(observations, geography.CountryCode, period, country);
            double councilValue = 0, councilCount = 0;
            foreach (var county in councils)
            {
                var c = _placed.GetValueOrDefault((county, CountyCouncil, year));
                observations.Add(new Observation(SeapContractsBuilder.CountyCouncilValue.Id, county, period, c.Value));
                observations.Add(new Observation(SeapContractsBuilder.CountyCouncilCount.Id, county, period, c.Count));
                councilValue += c.Value;
                councilCount += c.Count;
            }

            observations.Add(new Observation(SeapContractsBuilder.CountyCouncilValue.Id, geography.CountryCode, period, councilValue));
            observations.Add(new Observation(SeapContractsBuilder.CountyCouncilCount.Id, geography.CountryCode, period, councilCount));
        }

        return observations;
    }

    /// <summary>
    /// Writes the reconciliation: per year, the contracts counted and where their lei went (placed + reported = all), the
    /// share of lei placed on a place, the rows left out, the duplicates, the largest authorities missing from the MF list
    /// and single contracts above <see cref="LargeContract"/> lei.
    /// </summary>
    public void Report(IssueLog issues, IReadOnlyList<int> years, string context)
    {
        ArgumentNullException.ThrowIfNull(issues);
        ArgumentNullException.ThrowIfNull(years);
        PlaceAll();
        static string Lei(double v) => v.ToString("N0", CultureInfo.InvariantCulture);
        issues.Info("seap.rows",
            string.Create(CultureInfo.InvariantCulture, $"{Rows:N0} contract rows read; {DuplicatesInFile:N0} repeat a contract of the same file (one row per winner of a consortium, or a notice listed twice) and {DuplicatesAcrossFiles:N0} contracts are given again by a later quarter's file (a notice republished; {Revised:N0} of them with another value, the later one kept): each contract is counted once."),
            context);
        foreach (var (reason, (value, count)) in _leftOut.OrderByDescending(p => p.Value.Value))
        {
            issues.Info("seap.left_out", string.Create(CultureInfo.InvariantCulture, $"Left out: {count:N0} rows that are a {reason}, {Lei(value)} lei."), context);
        }

        foreach (var (year, (value, count)) in _byYear)
        {
            var parts = Buckets.Select(b => (b, _byBucket.GetValueOrDefault((year, b)))).Where(p => p.Item2.Count > 0)
                .Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.b} {p.Item2.Count:N0} ({Lei(p.Item2.Value)} lei)"));
            var placed = new[] { TownHall, Institutions, CountyCouncil }.Sum(b => _byBucket.GetValueOrDefault((year, b)).Value);
            var placedCount = new[] { TownHall, Institutions, CountyCouncil }.Sum(b => _byBucket.GetValueOrDefault((year, b)).Count);
            var published = years.Contains(year) ? "published" : "not published (the year's files are not all out, or it is before 2022: earlier contracts are only those whose notice came out from 2022)";
            issues.Info("seap.year", string.Create(CultureInfo.InvariantCulture,
                $"{year}: {count:N0} contracts, {Lei(value)} lei; placed on a place {placedCount:N0} contracts ({(count == 0 ? 0 : 100.0 * placedCount / count):0.0} %), {Lei(placed)} lei ({(value == 0 ? 0 : 100 * placed / value):0.0} % of the lei); by role: {string.Join("; ", parts)}. {published}."),
                year.ToString(CultureInfo.InvariantCulture));
        }

        var top = _notInList.OrderByDescending(p => p.Value.Value).Take(10)
            .Select(p => string.Create(CultureInfo.InvariantCulture, $"{p.Value.Name} (CUI {p.Key}, {p.Value.Count:N0} contracts, {Lei(p.Value.Value)} lei)"));
        issues.Info("seap.not_in_list", string.Create(CultureInfo.InvariantCulture,
            $"{_notInList.Count:N0} contracting authorities are not in the MF list of public entities (state companies, autonomous administrations, utilities); their contracts are on no place. The largest: {string.Join("; ", top)}."), context);
        if (_large.Count > 0)
        {
            issues.Warning(IssueCodes.ValueOutOfRange, $"{_large.Count} single contracts above {Lei(LargeContract)} lei, kept as the file gives them (check the source): {string.Join("; ", _large.Take(20))}.", context);
        }
    }

    private static void AddAll(List<Observation> observations, string geo, string period, double[] values)
    {
        var ids = SeapContractsBuilder.UatIndicatorIds;
        for (var i = 0; i < ids.Count; i++)
        {
            observations.Add(new Observation(ids[i], geo, period, values[i]));
        }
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
