using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>An issue found while reducing the files, kept with the reduction so a cached one reports it again.</summary>
public sealed record OnrcIssue(string Severity, string Code, string Message, string? Context);

/// <summary>
/// The counts of one place: a UAT id, <c>county:&lt;id&gt;</c> for the firms of a county whose seat is on no UAT, or
/// <c>none</c> for firms with no known county. Arrays are flat: registrations by (year − first year) × 4 + form group,
/// states by state × 4 + form group, ages (firms in operation) by completed years 0 … <see cref="OnrcReduction.MaxAge"/>
/// (the last holds that age and more).
/// </summary>
public sealed record OnrcPlaceCounts(string Key, int[] Registrations, int[] States, int[] Ages, int[] ForeignParent, int[] EuBranches);

/// <summary>
/// What the ONRC files reduce to (ADR-0049): counts per place, never a firm. Built in one forward pass over
/// <c>OD_FIRME</c> after the state codes are read into sorted arrays; cached on disk by the files' SHA-256 values.
/// </summary>
public sealed record OnrcReduction(
    string SnapshotDate, int FirstYear, int LastYear, IReadOnlyList<OnrcPlaceCounts> Places, IReadOnlyList<OnrcIssue> Issues, long FirmsRead)
{
    public const int Groups = 4;
    public const int MaxAge = 60;
    public const int Earliest = 1990;
    public const string NoCountyKey = "none";

    public static string CountyKey(string countyId) => "county:" + countyId;

    /// <summary>
    /// Reduces the files. <paramref name="snapshot"/> is the register's date (the package name's), which ends the
    /// registration years and dates the ages; every row and code that cannot be counted as read is in the issues.
    /// </summary>
    public static OnrcReduction Reduce(Stream firms, Stream states, Stream stateNames, Stream euBranches, DateOnly snapshot, OnrcPlacer placer)
    {
        ArgumentNullException.ThrowIfNull(firms);
        ArgumentNullException.ThrowIfNull(placer);
        var issues = new List<OnrcIssue>();
        var names = OnrcFiles.ReadStateNames(stateNames);
        var map = StateMap.Read(states, names, issues);
        var branches = OnrcFiles.ReadEuBranches(euBranches);
        var lastYear = snapshot.Year;
        var years = lastYear - Earliest + 1;
        var places = new Dictionary<string, OnrcPlaceCounts>(StringComparer.Ordinal);
        var ledger = new OnrcLedger();
        var unknownForms = new Dictionary<string, int>(StringComparer.Ordinal);
        var branchCodes = new HashSet<string>(StringComparer.Ordinal);
        var stateCounts = new long[6];
        long rows = 0, malformed = 0, repeated = 0, blankCode = 0, noState = 0, noDate = 0, early = 0, future = 0;

        using var reader = OnrcFiles.Open(firms);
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

            byte mask;
            if (firm.Code.Length == 0)
            {
                blankCode++;
                mask = 0;
            }
            else
            {
                var found = map.FirstSight(firm.Code, out mask);
                if (found is null)
                {
                    repeated++;
                    continue;
                }

                noState += found.Value ? 0 : 1;
            }

            var state = OnrcStates.StateOf(mask);
            stateCounts[(int)state]++;
            var (group, known) = OnrcForms.GroupOf(firm.Form);
            if (!known)
            {
                unknownForms[firm.Form] = unknownForms.GetValueOrDefault(firm.Form) + 1;
            }

            var place = placer.Place(firm.County, firm.Locality);
            ledger.Add(place, firm, state == OnrcState.Operating);
            var key = place.UatId ?? (place.CountyId is { } c ? CountyKey(c) : NoCountyKey);
            if (!places.TryGetValue(key, out var counts))
            {
                counts = new OnrcPlaceCounts(key, new int[years * Groups], new int[6 * Groups], new int[MaxAge + 1], new int[1], new int[1]);
                places[key] = counts;
            }

            var g = (int)group;
            counts.States[((int)state * Groups) + g]++;
            var date = OnrcFiles.ParseDate(firm.RegisteredOn);
            if (date is not { } registered)
            {
                noDate++;
            }
            else if (registered.Year < Earliest)
            {
                early++;
            }
            else if (registered > snapshot)
            {
                future++;
            }
            else
            {
                counts.Registrations[((registered.Year - Earliest) * Groups) + g]++;
                if (state == OnrcState.Operating)
                {
                    counts.Ages[Math.Min(AgeOn(registered, snapshot), MaxAge)]++;
                }
            }

            if (state == OnrcState.Operating && IsAbroad(firm.ParentCountry))
            {
                counts.ForeignParent[0]++;
            }

            if (firm.Code.Length > 0 && branches.TryGetValue(firm.Code, out var listed))
            {
                counts.EuBranches[0] += listed;
                branchCodes.Add(firm.Code);
            }
        }

        string N(long n) => OnrcPlacer.N(n);
        var stateNamesInOrder = new[] { "removed", "insolvency or bankruptcy", "dissolution or liquidation", "temporarily inactive", "in operation", "other" };
        issues.Add(new("info", "onrc.states", $"OD_FIRME: {N(rows)} rows; firms counted by state: {string.Join(", ", stateNamesInOrder.Select((s, i) => $"{s} {N(stateCounts[i])}"))}.", null));
        if (malformed > 0)
        {
            issues.Add(new("warning", IssueCodes.ValueInvalid, $"OD_FIRME: {N(malformed)} rows have another number of fields than the header and are not counted.", null));
        }

        if (repeated > 0)
        {
            issues.Add(new("warning", IssueCodes.DuplicateObservation, $"OD_FIRME: {N(repeated)} rows repeat an earlier row's registration code (on 2026-12-03 mostly old Bucharest J40 codes listed again with a seat in Ilfov); each code is counted once, at its first row's seat.", null));
        }

        if (blankCode + noState > 0)
        {
            issues.Add(new("warning", "onrc.no_state", $"OD_FIRME: {N(blankCode)} rows have no registration code and {N(noState)} codes have no line in OD_STARE_FIRMA; they are counted with state other.", null));
        }

        if (noDate + early + future > 0)
        {
            issues.Add(new("warning", IssueCodes.ValueInvalid, $"OD_FIRME: {N(noDate)} firms have a blank or unreadable registration date, {N(early)} a date before {Earliest} and {N(future)} a date after the register's date {snapshot:yyyy-MM-dd}; they are counted by state but not by registration year or age.", null));
        }

        if (unknownForms.Count > 0)
        {
            issues.Add(new("warning", "onrc.form", $"OD_FIRME: legal forms not in the grouping rule, counted as other: {string.Join(", ", unknownForms.OrderByDescending(f => f.Value).Select(f => $"'{f.Key}' {N(f.Value)}"))}.", null));
        }

        var lost = branches.Where(b => !branchCodes.Contains(b.Key)).ToList();
        if (lost.Count > 0)
        {
            issues.Add(new("warning", IssueCodes.GeoUnmatched, $"OD_SUCURSALE_ALTE_STATE_MEMBRE: {N(lost.Sum(b => b.Value))} branches of {N(lost.Count)} registration codes that OD_FIRME does not have are on no place.", null));
        }

        issues.AddRange(ledger.Report(placer.DistinctTexts));
        return new OnrcReduction(snapshot.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), Earliest, lastYear,
            [.. places.Values.OrderBy(p => p.Key, StringComparer.Ordinal)], issues, rows);
    }

    /// <summary>Completed years between the registration date and the register's date.</summary>
    public static int AgeOn(DateOnly registered, DateOnly snapshot)
    {
        var age = snapshot.Year - registered.Year;
        return registered.AddYears(age) > snapshot ? age - 1 : age;
    }

    /// <summary>True for a parent company's country that is written and is not Romania.</summary>
    public static bool IsAbroad(string country) =>
        NameNormalizer.Key(country) is { Length: > 0 } key && key != "ROMANIA";

    /// <summary>Writes the reduction's issues to a build's log.</summary>
    public void Replay(IssueLog log)
    {
        ArgumentNullException.ThrowIfNull(log);
        foreach (var issue in Issues)
        {
            switch (issue.Severity)
            {
                case "error":
                    log.Error(issue.Code, issue.Message, issue.Context);
                    break;
                case "warning":
                    log.Warning(issue.Code, issue.Message, issue.Context);
                    break;
                default:
                    log.Info(issue.Code, issue.Message, issue.Context);
                    break;
            }
        }
    }

    /// <summary>
    /// The state codes of every registration code, read into sorted arrays (4.7 million lines on 2026-12-03, about 45 MB):
    /// keys from <see cref="OnrcFiles.TryKey"/>, the OR of each code's state bits, and whether a firm row used it.
    /// </summary>
    private sealed class StateMap
    {
        private long[] _keys = [];
        private byte[] _masks = [];
        private bool[] _seen = [];
        private int _count;
        private readonly Dictionary<string, byte> _text = new(StringComparer.Ordinal);
        private readonly HashSet<string> _textSeen = new(StringComparer.Ordinal);
        private readonly HashSet<long> _missingSeen = [];

        public static StateMap Read(Stream stream, Dictionary<int, string> names, List<OnrcIssue> issues)
        {
            var map = new StateMap();
            var keys = new long[1 << 20];
            var masks = new byte[1 << 20];
            var n = 0;
            long lines = 0, bad = 0;
            var unknown = new Dictionary<int, int>();
            var unlisted = new Dictionary<int, int>();
            foreach (var (code, state) in OnrcFiles.ReadStates(stream))
            {
                lines++;
                if (state < 0 || code.Length == 0)
                {
                    bad++;
                    continue;
                }

                var bit = OnrcStates.BitOf(state);
                if (bit == OnrcStates.UnknownBit)
                {
                    unknown[state] = unknown.GetValueOrDefault(state) + 1;
                    bit = 0;
                }

                if (!names.ContainsKey(state))
                {
                    unlisted[state] = unlisted.GetValueOrDefault(state) + 1;
                }

                if (OnrcFiles.TryKey(code, out var key))
                {
                    if (n == keys.Length)
                    {
                        Array.Resize(ref keys, n * 2);
                        Array.Resize(ref masks, n * 2);
                    }

                    keys[n] = key;
                    masks[n++] = bit;
                }
                else
                {
                    map._text[code] = (byte)(map._text.GetValueOrDefault(code) | bit);
                }
            }

            Array.Sort(keys, masks, 0, n);
            var m = 0;
            for (var i = 0; i < n; i++)
            {
                if (m > 0 && keys[m - 1] == keys[i])
                {
                    masks[m - 1] |= masks[i];
                }
                else
                {
                    keys[m] = keys[i];
                    masks[m++] = masks[i];
                }
            }

            (map._keys, map._masks, map._seen, map._count) = (keys, masks, new bool[m], m);
            string N(long v) => OnrcPlacer.N(v);
            issues.Add(new("info", "onrc.state_codes", $"OD_STARE_FIRMA: {N(lines)} lines, {N(m + map._text.Count)} registration codes ({N(map._text.Count)} of an unusual shape kept as text).", null));
            if (bad > 0)
            {
                issues.Add(new("warning", IssueCodes.ValueInvalid, $"OD_STARE_FIRMA: {N(bad)} lines without a registration code or a numeric state code are not read.", null));
            }

            if (unknown.Count > 0)
            {
                issues.Add(new("warning", "onrc.state_unknown", $"OD_STARE_FIRMA: state codes the precedence rule does not know (the firm's other codes decide its state): {string.Join(", ", unknown.OrderByDescending(u => u.Value).Select(u => $"{u.Key} ({names.GetValueOrDefault(u.Key) ?? "not in N_STARE_FIRMA"}) {N(u.Value)}"))}.", null));
            }

            if (unlisted.Count > 0)
            {
                issues.Add(new("warning", "onrc.state_unlisted", $"OD_STARE_FIRMA: state codes missing from N_STARE_FIRMA: {string.Join(", ", unlisted.Select(u => $"{u.Key} x{N(u.Value)}"))}.", null));
            }

            return map;
        }

        /// <summary>
        /// The firm's state bits the first time its code is seen (true: the code has state lines; false: none, mask 0);
        /// null when the code was seen before (a repeated row).
        /// </summary>
        public bool? FirstSight(string code, out byte mask)
        {
            mask = 0;
            if (OnrcFiles.TryKey(code, out var key))
            {
                var i = Array.BinarySearch(_keys, 0, _count, key);
                if (i < 0)
                {
                    return _missingSeen.Add(key) ? false : null;
                }

                if (_seen[i])
                {
                    return null;
                }

                _seen[i] = true;
                mask = _masks[i];
                return true;
            }

            if (!_textSeen.Add(code))
            {
                return null;
            }

            return _text.TryGetValue(code, out mask);
        }
    }
}

/// <summary>
/// What happened to the firms' seats (ADR-0077: the match report is the measure of quality): firms placed per match kind,
/// firms on no UAT per reason and county with the most frequent texts, and the same for firms in operation.
/// </summary>
public sealed class OnrcLedger
{
    private readonly Dictionary<OnrcFate, (long All, long Operating)> _byFate = [];
    private readonly Dictionary<UatMatchKind, long> _byKind = [];
    private readonly Dictionary<(OnrcFate Fate, string County), long> _unplacedByCounty = [];
    private readonly Dictionary<(OnrcFate Fate, string Text), long> _samples = [];
    private readonly Dictionary<string, long> _fuzzy = new(StringComparer.Ordinal);

    public long Count(OnrcFate fate) => _byFate.GetValueOrDefault(fate).All;

    public long Rows => _byFate.Values.Sum(v => v.All);

    public void Add(OnrcPlace place, OnrcFirm firm, bool operating)
    {
        ArgumentNullException.ThrowIfNull(place);
        ArgumentNullException.ThrowIfNull(firm);
        var (all, op) = _byFate.GetValueOrDefault(place.Fate);
        _byFate[place.Fate] = (all + 1, op + (operating ? 1 : 0));
        if (place.Kind is { } kind)
        {
            _byKind[kind] = _byKind.GetValueOrDefault(kind) + 1;
        }

        if (place.Fate == OnrcFate.Placed)
        {
            if (place.Kind is not (UatMatchKind.Exact or UatMatchKind.Prefix or UatMatchKind.Sector))
            {
                var text = $"'{firm.Locality}' ({firm.County}) is {place.UatId}: {place.Detail}";
                _fuzzy[text] = _fuzzy.GetValueOrDefault(text) + 1;
            }

            return;
        }

        var county = place.CountyId ?? (firm.County.Length > 0 ? $"'{firm.County}'" : "(no county)");
        _unplacedByCounty[(place.Fate, county)] = _unplacedByCounty.GetValueOrDefault((place.Fate, county)) + 1;
        var sample = $"{firm.County}: '{firm.Locality}'" + (place.Detail is { } d ? $" ({d})" : "");
        _samples[(place.Fate, sample)] = _samples.GetValueOrDefault((place.Fate, sample)) + 1;
    }

    /// <summary>One information issue with the placement and the match rate, the fuzzy matches, and one warning per reason.</summary>
    public IEnumerable<OnrcIssue> Report(int distinctTexts)
    {
        static string N(long n) => OnrcPlacer.N(n);
        var placed = _byFate.GetValueOrDefault(OnrcFate.Placed);
        var all = _byFate.Values.Sum(v => v.All);
        var operating = _byFate.Values.Sum(v => v.Operating);
        string Rate(long part, long whole) => whole == 0 ? "0" : (100.0 * part / whole).ToString("0.00", CultureInfo.InvariantCulture);
        var kinds = string.Join(", ", Enum.GetValues<UatMatchKind>().Where(k => _byKind.ContainsKey(k)).Select(k => $"{N(_byKind[k])} {k.ToString().ToLowerInvariant()}"));
        yield return new("info", "onrc.placement",
            $"ONRC seats: {N(all)} firms, {N(placed.All)} placed on a UAT ({Rate(placed.All, all)} %); firms in operation {N(operating)}, {N(placed.Operating)} placed ({Rate(placed.Operating, operating)} %). {N(distinctTexts)} distinct county and locality texts; matched as {kinds}.", null);
        if (_fuzzy.Count > 0)
        {
            yield return new("info", IssueCodes.GeoFuzzyMatch,
                $"ONRC seats placed through a village, a spelling or a former name: {N(_fuzzy.Values.Sum())} firms, {N(_fuzzy.Count)} texts: "
                + string.Join("; ", _fuzzy.OrderByDescending(f => f.Value).ThenBy(f => f.Key, StringComparer.Ordinal).Take(40).Select(f => $"{f.Key} x{N(f.Value)}"))
                + (_fuzzy.Count > 40 ? "; …" : "") + ".", null);
        }

        foreach (var fate in Enum.GetValues<OnrcFate>().Where(f => f != OnrcFate.Placed && _byFate.ContainsKey(f)))
        {
            var (count, op) = _byFate[fate];
            var counties = _unplacedByCounty.Where(p => p.Key.Fate == fate).OrderByDescending(p => p.Value).ThenBy(p => p.Key.County, StringComparer.Ordinal)
                .Select(p => $"{p.Key.County} {N(p.Value)}");
            var samples = _samples.Where(s => s.Key.Fate == fate).OrderByDescending(s => s.Value).ThenBy(s => s.Key.Text, StringComparer.Ordinal).Take(25)
                .Select(s => $"{s.Key.Text} x{N(s.Value)}");
            var where = fate is OnrcFate.NoCounty or OnrcFate.CountyUnmatched
                ? "they are counted only in the national values"
                : "they are counted in their county's and the national values, in no UAT (never spread)";
            yield return new("warning", IssueCodes.GeoUnmatched,
                $"ONRC seats {Describe(fate)}: {N(count)} firms ({N(op)} in operation) are on no UAT; {where}. Per county: {string.Join(", ", counties)}. Texts: {string.Join("; ", samples)}.", null);
        }
    }

    private static string Describe(OnrcFate fate) => fate switch
    {
        OnrcFate.NoCounty => "with a blank county",
        OnrcFate.CountyUnmatched => "whose county names no county",
        OnrcFate.NoLocality => "with a blank locality",
        OnrcFate.LocalityNotFound => "that ONRC writes as '***localitatea negasita***' (locality not found)",
        OnrcFate.LocalityAmbiguous => "whose locality names more than one UAT of the county",
        OnrcFate.LocalityUnmatched => "whose locality names no UAT or locality of the county",
        _ => fate.ToString(),
    };
}
