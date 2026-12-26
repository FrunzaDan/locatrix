using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>How one AEP polling-station file is laid out: its format and the header names of the columns read.</summary>
/// <param name="Xls">True for an Excel workbook (first sheet, header in the first row); false for delimited text.</param>
/// <param name="County">The column with the electoral circumscription (county name, "STRĂINĂTATE", or a code such as "AB", "SR").</param>
/// <param name="Siruta">The column with the SIRUTA code of the station's locality or UAT; null when the file has none (names are matched).</param>
/// <param name="Uat">The column with the UAT name, matched within its county when there is no SIRUTA column.</param>
/// <param name="Station">The column with the polling station's number (a station read twice is counted once).</param>
/// <param name="Registered">Voters on the permanent lists of the station.</param>
/// <param name="Voters">Voters who came to vote, on every list (permanent, supplementary, special ballot box).</param>
/// <param name="Filter">
/// For files with one row per ballot and competitor (or per circumscription and competitor): the (column, value) pairs a
/// row must have to be read; a station or circumscription is then read once.
/// </param>
/// <param name="Parts">
/// Further count columns read per station (the voters' age groups and sex of the presence files), added up per UAT in
/// <see cref="AepTurnoutResult.PartsByUat"/>; null when none.
/// </param>
public sealed record AepStationLayout(
    bool Xls,
    string County,
    string? Siruta,
    string? Uat,
    string Station,
    string Registered,
    string Voters,
    IReadOnlyList<(string Column, string Value)>? Filter = null,
    IReadOnlyList<string>? Parts = null);

/// <summary>One polling station's counts as read from a file; <paramref name="Parts"/> in the order of <see cref="AepStationLayout.Parts"/>.</summary>
public sealed record AepStation(string County, string Siruta, string Uat, string Station, double Registered, double Voters, IReadOnlyList<double>? Parts = null);

/// <summary>Registered voters and voters of one place.</summary>
public sealed record AepTally(double Registered, double Voters)
{
    public AepTally Add(AepStation s) => new(Registered + s.Registered, Voters + s.Voters);

    public AepTally Add(AepTally t) => new(Registered + t.Registered, Voters + t.Voters);

    /// <summary>AEP's turnout: voters on every list ÷ voters on the permanent lists × 100; null without registered voters.</summary>
    public double? Turnout => Registered > 0 ? Math.Round(Voters / Registered * 100, 2) : null;

    public static readonly AepTally Zero = new(0, 0);
}

/// <summary>The stations of one election file added up per UAT, with what could not be placed.</summary>
public sealed record AepTurnoutResult(
    IReadOnlyDictionary<string, AepTally> ByUat,
    AepTally Abroad,
    int AbroadStations,
    AepTally Unplaced,
    int UnplacedStations,
    AepTally FileTotal,
    int Stations)
{
    /// <summary>The sums of the stations' <see cref="AepStation.Parts"/> per UAT; empty when the layout reads no parts.</summary>
    public IReadOnlyDictionary<string, double[]> PartsByUat { get; init; } = new Dictionary<string, double[]>(StringComparer.Ordinal);

    /// <summary>The UAT each station was placed on, by its county and number as the file writes them.</summary>
    public IReadOnlyDictionary<(string County, string Station), string> UatOfStation { get; init; } = new Dictionary<(string, string), string>();
}

/// <summary>
/// Reads AEP's polling-station files (data.gov.ro packages 2009–2020, prezenta.roaep.ro 2024–2025) and adds the
/// stations up per UAT (ADR-0048). Only the count columns named by an <see cref="AepStationLayout"/> are read, never a
/// competitor's (<see cref="AepVoteReader"/> reads those for the votes datasets). Stations abroad are counted apart (they belong to no UAT) and reported; stations
/// whose SIRUTA code or name matches no UAT are reported with their counts.
/// </summary>
public static class AepTurnout
{
    /// <summary>
    /// The text of a delimited file: UTF-16 (2012 and 2016 files, with a byte-order mark) or UTF-8 (with or without one).
    /// </summary>
    public static string Decode(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        if (bytes.Length >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE)
        {
            return Encoding.Unicode.GetString(bytes, 2, bytes.Length - 2);
        }

        if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF)
        {
            return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        }

        return Encoding.UTF8.GetString(bytes);
    }

    /// <summary>Rows of a file in memory (header first); see <see cref="Rows(Func{Stream}, bool)"/>.</summary>
    public static IEnumerable<string[]> Rows(byte[] bytes, bool xls) => Rows(() => new MemoryStream(bytes, writable: false), xls);

    /// <summary>
    /// Rows of a file (header first): the first sheet of a workbook, or delimited text streamed row by row (the 2012 and
    /// 2020 locals files are 13–107 MB) with its delimiter sniffed from the header and its encoding from the byte-order mark
    /// (UTF-16 in 2012 and 2016, UTF-8 otherwise).
    /// </summary>
    public static IEnumerable<string[]> Rows(Func<Stream> open, bool xls)
    {
        ArgumentNullException.ThrowIfNull(open);
        if (xls)
        {
            using var stream = open();
            using var memory = new MemoryStream();
            stream.CopyTo(memory);
            foreach (var row in XlsReader.ReadSheets(memory.ToArray())[0].Rows)
            {
                yield return row;
            }

            yield break;
        }

        char delimiter;
        using (var probe = new StreamReader(open(), Encoding.UTF8, detectEncodingFromByteOrderMarks: true))
        {
            delimiter = CsvReader.SniffDelimiter(probe.ReadLine() ?? "");
        }

        using var reader = new StreamReader(open(), Encoding.UTF8, detectEncodingFromByteOrderMarks: true, bufferSize: 1 << 16);
        foreach (var record in CsvReader.Stream(reader, delimiter))
        {
            yield return record.Fields;
        }
    }

    /// <summary>
    /// The stations of a file, a row each. In a file with a row per ballot and competitor (<see cref="AepStationLayout.Filter"/>),
    /// a station is read once. A row without a
    /// number in a count column is reported and left out. Public for tests.
    /// </summary>
    public static List<AepStation> ReadStations(IEnumerable<string[]> rows, AepStationLayout layout, IssueLog issues, string context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(issues);
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException($"{context}: the file is empty.");
        }

        var header = enumerator.Current.Select(h => NameNormalizer.Key(h)).ToArray();
        int Column(string? name)
        {
            if (name is null)
            {
                return -1;
            }

            var index = Array.IndexOf(header, NameNormalizer.Key(name));
            return index >= 0 ? index : throw new InvalidDataException($"{context}: no column '{name}' in the header; the file's layout changed.");
        }

        var county = Column(layout.County);
        var siruta = Column(layout.Siruta);
        var uat = Column(layout.Uat);
        var station = Column(layout.Station);
        var registered = Column(layout.Registered);
        var voters = Column(layout.Voters);
        var filters = (layout.Filter ?? []).Select(f => (Index: Column(f.Column), f.Value)).ToList();
        var parts = layout.Parts?.Select(Column).ToArray();
        var seen = new HashSet<(string, string)>();
        var stations = new List<AepStation>();
        var bad = 0;
        while (enumerator.MoveNext())
        {
            var row = enumerator.Current;
            string Cell(int i) => i >= 0 && i < row.Length ? row[i].Trim() : "";
            // Blank rows, and total rows at the end of the 2014 workbooks (no station number), are not stations.
            if ((row.Length <= 1 && Cell(0).Length == 0) || Cell(station).Length == 0)
            {
                continue;
            }

            if (filters.Any(f => !string.Equals(Cell(f.Index), f.Value, StringComparison.OrdinalIgnoreCase)))
            {
                continue;
            }

            // Files with a row per ballot and competitor repeat a station on many rows: read it once.
            if (filters.Count > 0 && !seen.Add((Cell(county), Cell(station))))
            {
                continue;
            }

            if (!TryNumber(Cell(registered), out var r) || !TryNumber(Cell(voters), out var v))
            {
                bad++;
                continue;
            }

            double[]? values = null;
            if (parts is not null)
            {
                values = new double[parts.Length];
                var numbers = true;
                for (var i = 0; i < parts.Length && numbers; i++)
                {
                    numbers = TryNumber(Cell(parts[i]), out values[i]);
                }

                if (!numbers)
                {
                    bad++;
                    continue;
                }
            }

            stations.Add(new AepStation(Cell(county), Cell(siruta), Cell(uat), Cell(station), r, v, values));
        }

        if (bad > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{context}: {bad} station rows have no number in a count column read; left out.", context);
        }

        return stations;
    }

    /// <summary>
    /// True for a station abroad: circumscription "STRĂINĂTATE" ("Strainatate (CE. 43)" in 2012, "Sectiile de Votare din
    /// Strainatate" in the European election of 2009; its code "SR", "DIASPORA" in 2016), or SIRUTA 9999.
    /// </summary>
    public static bool IsAbroad(AepStation station)
    {
        ArgumentNullException.ThrowIfNull(station);
        var county = NameNormalizer.Key(station.County);
        return county is "SR" or "DIASPORA" || county.Contains("STRAINATATE", StringComparison.Ordinal) || station.Siruta == "9999";
    }

    /// <summary>
    /// The county of each circumscription label the file writes as a code ("AB", "AG"), learned from the file's own stations
    /// that have a SIRUTA code: a label whose coded stations all lie in one county. Public for tests.
    /// </summary>
    public static Dictionary<string, string> CountiesOfLabels(IReadOnlyList<AepStation> stations, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(stations);
        ArgumentNullException.ThrowIfNull(context);
        return stations.Where(s => s.Siruta.Length > 0 && !IsAbroad(s))
            .Select(s => (s.County, County: context.Geography.MunicipalityOf(s.Siruta)?.ParentId))
            .Where(p => p.County is not null)
            .GroupBy(p => p.Item1, StringComparer.Ordinal)
            .Select(g => (Label: g.Key, Counties: g.Select(p => p.County!).Distinct(StringComparer.Ordinal).ToList()))
            .Where(g => g.Counties.Count == 1)
            .ToDictionary(g => g.Label, g => g.Counties[0], StringComparer.Ordinal);
    }

    /// <summary>
    /// Adds the stations up per UAT: by SIRUTA code (a UAT's own, or a locality's or Bucharest sector's, rolled up to its
    /// UAT), else by the UAT's name within its county through the shared <see cref="UatNameMatcher.Resolve"/> (with
    /// <paramref name="localities"/>, villages too). A SIRUTA code SIRUTA 2026 no longer has falls back to the name
    /// (Băneasa's 63171 in 2020). Stations abroad and stations that match no UAT are counted apart and reported (counts and
    /// sums), never spread over places; every non-exact name match is reported. Public for tests.
    /// </summary>
    /// <param name="votes">True when <see cref="AepStation.Voters"/> holds valid votes and no registered voters are read: the reports say so.</param>
    public static AepTurnoutResult AddUp(
        IReadOnlyList<AepStation> stations, BuildContext context, string label, UatLocalities? localities = null, bool votes = false)
    {
        ArgumentNullException.ThrowIfNull(stations);
        ArgumentNullException.ThrowIfNull(context);
        var byUat = new Dictionary<string, AepTally>(StringComparer.Ordinal);
        var partsByUat = new Dictionary<string, double[]>(StringComparer.Ordinal);
        var abroad = AepTally.Zero;
        var abroadStations = 0;
        var unplaced = AepTally.Zero;
        var unplacedStations = 0;
        var total = AepTally.Zero;
        var unmatched = new Dictionary<string, (int Stations, AepTally Tally)>(StringComparer.Ordinal);
        var names = new AepUatNames(context, localities, label, CountiesOfLabels(stations, context));
        var fallbacks = new HashSet<string>(StringComparer.Ordinal);
        var coded = new List<(AepStation Station, GeoEntity Uat)>();
        var placed = new Dictionary<(string, string), string>();
        foreach (var station in stations)
        {
            total = total.Add(station);
            if (IsAbroad(station))
            {
                abroad = abroad.Add(station);
                abroadStations++;
                continue;
            }

            var bySiruta = station.Siruta.Length > 0 && station.Siruta != "0";
            var uat = bySiruta ? context.Geography.MunicipalityOf(station.Siruta) : names.Of(station);
            if (uat is null && bySiruta && station.Uat.Length > 0 && names.Of(station) is { } named)
            {
                // A code SIRUTA 2026 no longer has (Băneasa, Constanța: 63171 in 2020): the UAT by its name, reported.
                if (fallbacks.Add(station.Siruta))
                {
                    context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{label}: SIRUTA {station.Siruta} is not in SIRUTA 2026; '{station.Uat}' ({station.County}) matched {named.Id} ({named.Name}) by name.", label);
                }

                uat = named;
            }

            if (uat is null)
            {
                unplaced = unplaced.Add(station);
                unplacedStations++;
                var key = station.Siruta.Length > 0 ? $"SIRUTA {station.Siruta}" : $"'{station.Uat}' ({station.County})";
                var previous = unmatched.GetValueOrDefault(key);
                unmatched[key] = (previous.Stations + 1, (previous.Tally ?? AepTally.Zero).Add(station));
                continue;
            }

            if (bySiruta && station.Uat.Length > 0)
            {
                coded.Add((station, uat));
            }

            placed[(station.County, station.Station)] = uat.Id;
            byUat[uat.Id] = byUat.GetValueOrDefault(uat.Id, AepTally.Zero).Add(station);
            if (station.Parts is { } parts)
            {
                if (!partsByUat.TryGetValue(uat.Id, out var sums))
                {
                    partsByUat[uat.Id] = sums = new double[parts.Count];
                }

                for (var i = 0; i < parts.Count; i++)
                {
                    sums[i] += parts[i];
                }
            }
        }

        foreach (var (key, (count, tally)) in unmatched.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{label}: {key} matches no UAT; its {count} stations ({(votes ? "" : tally.Registered.ToString("N0", CultureInfo.InvariantCulture) + " registered, ")}{tally.Voters:N0} {(votes ? "valid votes" : "voters")}) are on no place (they are in the file's total)."), label);
        }

        names.Report();
        var unit = votes ? "valid votes" : "voters";
        foreach (var place in coded.GroupBy(c => (c.Station.County, c.Station.Uat)))
        {
            // One place name whose stations carry the codes of several UATs (Vulcan and Țigănași, 2009): the code decides, reported.
            var uats = place.GroupBy(c => c.Uat.Id, StringComparer.Ordinal).OrderByDescending(g => g.Count()).ToList();
            foreach (var odd in uats.Skip(1))
            {
                context.Issues.Warning("source.station_code_conflict", string.Create(CultureInfo.InvariantCulture,
                    $"{label}: {odd.Count():N0} stations of '{place.Key.Uat}' ({place.Key.County}), {odd.Sum(c => c.Station.Voters):N0} {unit}, carry the code of {odd.Key} ({odd.First().Uat.Name}) while its other {uats[0].Count():N0} carry that of {uats[0].Key} ({uats[0].First().Uat.Name}); placed by their code, which may be the file's mistake."), label);
            }
        }

        context.Issues.Info("source.stations_abroad", string.Create(CultureInfo.InvariantCulture,
            $"{label}: {stations.Count:N0} stations read, {total.Voters:N0} {unit}{(votes ? "" : string.Create(CultureInfo.InvariantCulture, $" and {total.Registered:N0} registered on permanent lists"))} in the file; {abroadStations:N0} stations abroad ({abroad.Voters:N0} {unit}) belong to no UAT and are not in the county or national values; {unplacedStations:N0} stations ({unplaced.Voters:N0} {unit}) match no UAT."), label);
        return new AepTurnoutResult(byUat, abroad, abroadStations, unplaced, unplacedStations, total, stations.Count) { PartsByUat = partsByUat, UatOfStation = placed };
    }

    /// <summary>
    /// A UAT of <paramref name="county"/> by an AEP name, through the shared <see cref="UatNameMatcher.Resolve"/> (Bucharest's
    /// sectors, type words, the old î spelling, the cited aliases, and with <paramref name="localities"/> a village of one
    /// UAT); no private alias list. A renamed, spelling or village match is reported as information, an ambiguous name as a
    /// warning; null when none (the caller reports an unmatched name with its counts).
    /// </summary>
    public static GeoEntity? MatchUatName(BuildContext context, GeoEntity county, string label, UatLocalities? localities, UatMatchTally? tally = null)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(county);
        ArgumentNullException.ThrowIfNull(label);
        var match = UatNameMatcher.Resolve(context.Geography, county, label, localities);
        if (match.Uat is null && label.Contains('_', StringComparison.Ordinal))
        {
            // The 2012 parliament file lost the letter Ț (and others) to "_" ("CORBI_A", "_IFEŞTI"): the one letter that gives
            // exactly one UAT, reported as a spelling match.
            var found = LostLetters.Select(letter => UatNameMatcher.Resolve(context.Geography, county, label.Replace('_', letter), localities))
                .Where(m => m.Uat is not null).DistinctBy(m => m.Uat!.Id).ToList();
            if (found is [var only])
            {
                match = only with { Kind = UatMatchKind.Spelling, Label = label, Detail = $"a letter the file lost (\"_\" read as {only.Label[label.IndexOf('_', StringComparison.Ordinal)]})" };
            }
        }

        tally?.Add(match);
        switch (match.Kind)
        {
            case UatMatchKind.Renamed or UatMatchKind.Spelling or UatMatchKind.Village:
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{label}' ({county.Name}) is {match.Uat!.Id} ({match.Uat.Name}): {match.Detail}.", county.Id);
                break;
            case UatMatchKind.Ambiguous:
                context.Issues.Warning(IssueCodes.GeoAmbiguous, $"'{label}' ({county.Name}) matches more than one UAT ({match.Detail}); left out.", county.Id);
                break;
        }

        return match.Uat;
    }

    /// <summary>The letters a file wrote as "_": Romanian letters with a diacritic.</summary>
    private static readonly char[] LostLetters = ['Ț', 'Ș', 'Ă', 'Â', 'Î'];

    /// <summary>
    /// The UATs of the stations' names in one file: county by name (the 2019 files' "SECTOR n" circumscription is Bucharest),
    /// then <see cref="MatchUatName"/>, each name matched and reported once; <see cref="Report"/> writes the tally.
    /// </summary>
    private sealed class AepUatNames(BuildContext context, UatLocalities? localities, string label, IReadOnlyDictionary<string, string> countiesOfLabels)
    {
        private readonly Dictionary<string, GeoEntity?> _counties = new(StringComparer.Ordinal);
        private readonly Dictionary<(string, string), GeoEntity?> _names = [];
        private readonly UatMatchTally _tally = new();

        public GeoEntity? Of(AepStation station)
        {
            var countyLabel = NameNormalizer.Key(station.County).StartsWith("SECTOR", StringComparison.Ordinal) ? station.Uat : station.County;
            if (!_counties.TryGetValue(countyLabel, out var county))
            {
                county = context.Geography.Matcher.MatchName(GeoLevels.Nuts3, countyLabel).Entity
                    ?? (countiesOfLabels.TryGetValue(countyLabel, out var id) ? context.Geography.Matcher.ById(id) : null);
                _counties[countyLabel] = county;
            }

            if (county is null)
            {
                return null;
            }

            if (!_names.TryGetValue((county.Id, station.Uat), out var uat))
            {
                uat = MatchUatName(context, county, station.Uat, localities, _tally);
                _names[(county.Id, station.Uat)] = uat;
            }

            return uat;
        }

        public void Report()
        {
            if (_tally.Total > 0)
            {
                _tally.Report(context.Issues, $"{label}: UAT names of polling stations", withMoney: false, label);
            }
        }
    }

    /// <summary>
    /// The observations of one election's three indicators: registered and voters per UAT, county (sum of its UATs) and
    /// country (sum of every UAT), and turnout per place as the ratio of those sums. Public for tests.
    /// </summary>
    public static List<Observation> Observations(
        AepTurnoutResult result, string registeredId, string votersId, string turnoutId, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(context);
        var observations = new List<Observation>();
        var byCounty = new Dictionary<string, AepTally>(StringComparer.Ordinal);
        var noRegistered = 0;
        void Add(string geo, AepTally tally)
        {
            observations.Add(new Observation(registeredId, geo, period, tally.Registered));
            observations.Add(new Observation(votersId, geo, period, tally.Voters));
            if (tally.Turnout is { } turnout)
            {
                observations.Add(new Observation(turnoutId, geo, period, turnout));
            }
            else
            {
                noRegistered++;
            }
        }

        foreach (var (uat, tally) in result.ByUat.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(uat, tally);
            var county = context.Geography.Matcher.ById(uat)!.ParentId!;
            byCounty[county] = byCounty.GetValueOrDefault(county, AepTally.Zero).Add(tally);
        }

        foreach (var (county, tally) in byCounty.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(county, tally);
        }

        var without = context.Geography.AtLevel(GeoLevels.Lau).Where(u => !result.ByUat.ContainsKey(u.Id)).OrderBy(u => u.Id, StringComparer.Ordinal).ToList();
        if (without.Count > 0)
        {
            context.Issues.Info("source.uats_without_stations",
                $"{period}: {without.Count} UATs have no polling station in the file and no value: {string.Join(", ", without.Take(20).Select(u => $"{u.Id} ({u.Name})"))}{(without.Count > 20 ? ", …" : "")}.", period);
        }

        // The national value is the sum of every county: a file without some county gives none (reported).
        var withUats = context.Geography.AtLevel(GeoLevels.Lau).Select(u => u.ParentId).ToHashSet(StringComparer.Ordinal);
        var missing = context.Geography.AtLevel(GeoLevels.Nuts3).Where(c => withUats.Contains(c.Id) && !byCounty.ContainsKey(c.Id))
            .Select(c => c.Name).Order(StringComparer.Ordinal).ToList();
        if (missing.Count == 0)
        {
            Add(context.Geography.CountryCode, byCounty.Values.Aggregate(AepTally.Zero, (a, b) => a.Add(b)));
        }
        else
        {
            context.Issues.Warning(IssueCodes.ValueInvalid,
                $"{period}: the file has no polling station in {missing.Count} counties ({string.Join(", ", missing)}); they have no value and the national value is not given.", period);
        }

        if (noRegistered > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{period}: {noRegistered} places have no voters on the permanent lists in the file; their turnout is not computed.", period);
        }

        return observations;
    }

    private static bool TryNumber(string text, out double value) =>
        Numbers.TryParseFinite(text, out value);
}
