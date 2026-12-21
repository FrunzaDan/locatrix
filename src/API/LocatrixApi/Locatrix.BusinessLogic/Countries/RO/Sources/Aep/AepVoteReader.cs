using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>
/// One election file's votes: its stations, each with <see cref="AepStation.Parts"/> = the votes of each of
/// <see cref="Slugs"/>, then for each a 1 when it was on the station's ballot (0 when the file's cell is blank).
/// </summary>
/// <param name="Slugs">The slugs of the competitors with their own indicators, then "other" and "independents" where the ballot had them.</param>
/// <param name="Named">The votes in the file of each named competitor (by <see cref="AepCompetitor.Shown"/>), independents left out.</param>
public sealed record AepVotes(IReadOnlyList<string> Slugs, List<AepStation> Stations, IReadOnlyList<(AepCompetitor Competitor, double Votes)> Named)
{
    public double Total => Stations.Sum(s => s.Voters);
}

/// <summary>
/// Reads the competitors' votes of AEP's polling-station files (<see cref="AepVoteElections"/>). A column is a listed
/// competitor's (<see cref="AepCompetitors"/>) or an independent's; independents are added up while reading and their
/// names never leave this class: not into a value, a note, an issue or an exception. A column that is neither, or a listed
/// competitor missing from the ballot, stops the build (reported by column number).
/// </summary>
public static class AepVoteReader
{
    /// <summary>The end of a competitor's column on prezenta.roaep.ro (2024–2025).</summary>
    public const string VotesSuffix = "-voturi";

    private const string IndependentMark = "CANDIDAT INDEPENDENT";

    /// <summary>The competitor AEP's 2012 file writes for a candidate without a party.</summary>
    private const string NoParty = "NULL";

    public static AepVotes Read(IEnumerable<string[]> rows, string type, AepVoteFile file, IssueLog issues, string label)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(issues);
        List<string> slugs = [.. file.OnBallot, .. file.HasOther ? [AepCompetitors.Other] : Array.Empty<string>(), .. file.HasIndependents ? [AepCompetitors.Independents] : Array.Empty<string>()];
        using var enumerator = rows.GetEnumerator();
        if (!enumerator.MoveNext())
        {
            throw new InvalidDataException($"{label}: the file is empty.");
        }

        var header = enumerator.Current;
        var reading = new Reading(type, file, slugs, header, label);
        while (enumerator.MoveNext())
        {
            reading.Add(enumerator.Current);
        }

        return reading.Finish(issues);
    }

    private sealed class Reading
    {
        private readonly AepVoteFile _file;
        private readonly string _label;
        private readonly List<string> _slugs;
        private readonly IReadOnlyDictionary<string, AepCompetitor> _byName;
        private readonly string[] _header;
        private readonly int _county, _siruta, _uat, _station, _valid;
        private readonly List<(int Index, string Value)> _filters;

        /// <summary>The competitors' columns: index, place in the slugs, the competitor (null for an independent).</summary>
        private readonly List<(int Index, int Slot, AepCompetitor? Competitor)> _columns = [];
        private readonly (int Competitor, int Votes)? _perRow;

        private readonly Dictionary<AepCompetitor, double> _named = [];
        private readonly Dictionary<(string County, string Station), (string Siruta, string Uat, double Valid, double[] Parts)> _stations = [];
        private int _bad;

        public Reading(string type, AepVoteFile file, List<string> slugs, string[] header, string label)
        {
            _file = file;
            _label = label;
            _slugs = slugs;
            _byName = AepCompetitors.ByName(type);
            _header = [.. header.Select(NameNormalizer.Key)];
            var layout = file.Election.Layout;
            _county = Column(layout.County);
            _siruta = layout.Siruta is { } s ? Column(s) : -1;
            _uat = layout.Uat is { } u ? Column(u) : -1;
            _station = Column(layout.Station);
            _valid = Column(file.Valid);
            _filters = [.. (layout.Filter ?? []).Select(f => (Column(f.Column), f.Value))];
            if (file.PerRow is { } perRow)
            {
                _perRow = (Column(perRow.Competitor), Column(perRow.Votes));
            }
            else
            {
                FindColumns(header);
            }
        }

        private int Column(string name)
        {
            var index = Array.IndexOf(_header, NameNormalizer.Key(name));
            return index >= 0 ? index : throw new InvalidDataException($"{_label}: no column '{name}' in the header; the file's layout changed.");
        }

        private int SlotOf(string slug) => _slugs.IndexOf(slug) is var i and >= 0
            ? i : throw new InvalidDataException($"{_label}: a competitor '{slug}' is on the ballot, not in the election's list.");

        /// <summary>The competitors' columns, from the codes, the suffix or the place in the header.</summary>
        private void FindColumns(string[] header)
        {
            var unknown = new List<int>();
            if (_file.Coded.Count > 0)
            {
                foreach (var (column, name) in _file.Coded)
                {
                    AddColumn(Column(column), name == AepCompetitors.Independents ? null : _byName[NameNormalizer.Key(name)]);
                }
            }
            else
            {
                var after = _file.After is { } a ? Column(a) : -1;
                var skip = _file.NotCompetitors.Select(NameNormalizer.Key).ToHashSet(StringComparer.Ordinal);
                for (var i = after + 1; i < header.Length; i++)
                {
                    var name = header[i].Trim();
                    if (_file.After is null)
                    {
                        if (!name.EndsWith(VotesSuffix, StringComparison.OrdinalIgnoreCase))
                        {
                            continue;
                        }

                        name = name[..^VotesSuffix.Length];
                    }

                    var key = NameNormalizer.Key(name);
                    if (key.Length == 0 || skip.Contains(key))
                    {
                        continue;
                    }

                    if (_byName.TryGetValue(key, out var competitor))
                    {
                        AddColumn(i, competitor);
                    }
                    else if (key.Contains(IndependentMark, StringComparison.Ordinal))
                    {
                        AddColumn(i, null);
                    }
                    else
                    {
                        unknown.Add(i);
                    }
                }
            }

            // Never the header's text: it may be a person's name.
            if (unknown.Count != _file.UnmarkedIndependents)
            {
                throw new InvalidDataException(
                    $"{_label}: {unknown.Count} columns are on no list of competitors ({_file.UnmarkedIndependents} expected, the independents'): columns {string.Join(", ", unknown.Select(i => i + 1))}.");
            }

            foreach (var i in unknown)
            {
                AddColumn(i, null);
            }

            if (Enumerable.Range(0, _slugs.Count).Where(s => _columns.All(c => c.Slot != s)).Select(s => _slugs[s]).ToList() is { Count: > 0 } missing)
            {
                throw new InvalidDataException($"{_label}: no column for {string.Join(", ", missing)}; the file's layout changed.");
            }
        }

        private void AddColumn(int index, AepCompetitor? competitor)
        {
            _columns.Add((index, SlotOf(competitor?.Slug ?? AepCompetitors.Independents), competitor));
            if (competitor is not null)
            {
                _named.TryAdd(competitor, 0);
            }
        }

        public void Add(string[] row)
        {
            string Cell(int i) => i >= 0 && i < row.Length ? row[i].Trim() : "";
            // Blank rows, and the total row at the end of the 2014 workbooks (no station number), are not stations.
            if (Cell(_station).Length == 0 || _filters.Any(f => !string.Equals(Cell(f.Index), f.Value, StringComparison.OrdinalIgnoreCase)))
            {
                return;
            }

            var key = (Cell(_county), Cell(_station));
            if (_perRow is { } perRow)
            {
                if (!Numbers.TryParseFinite(Cell(_valid), out var stationValid) || !Numbers.TryParseFinite(Cell(perRow.Votes), out var votes))
                {
                    _bad++;
                    return;
                }

                if (!_stations.TryGetValue(key, out var station))
                {
                    _stations[key] = station = (Cell(_siruta), Cell(_uat), stationValid, new double[_slugs.Count * 2]);
                }

                AddVotes(station.Parts, CompetitorOf(Cell(perRow.Competitor)), votes);
                return;
            }

            if (!Numbers.TryParseFinite(Cell(_valid), out var valid)
                || _columns.Any(c => Cell(c.Index).Length > 0 && !Numbers.TryParseFinite(Cell(c.Index), out _)))
            {
                _bad++;
                return;
            }

            if (_stations.ContainsKey(key))
            {
                throw new InvalidDataException($"{_label}: station {key.Item2} of {key.Item1} is in the file twice.");
            }

            var parts = new double[_slugs.Count * 2];
            foreach (var (index, slot, competitor) in _columns)
            {
                // A blank cell: the competitor was not on this constituency's ballot.
                if (Numbers.TryParseFinite(Cell(index), out var votes))
                {
                    AddVotes(parts, slot, competitor, votes);
                }
            }

            _stations[key] = (Cell(_siruta), Cell(_uat), valid, parts);
        }

        /// <summary>The competitor a row names; null for an independent. A name on no list stops the build without being written.</summary>
        private AepCompetitor? CompetitorOf(string name)
        {
            var key = NameNormalizer.Key(name);
            return _byName.TryGetValue(key, out var competitor) ? competitor
                : key == NoParty ? null
                : throw new InvalidDataException($"{_label}: a row's competitor is on no list of competitors.");
        }

        private void AddVotes(double[] parts, AepCompetitor? competitor, double votes) =>
            AddVotes(parts, SlotOf(competitor?.Slug ?? AepCompetitors.Independents), competitor, votes);

        private void AddVotes(double[] parts, int slot, AepCompetitor? competitor, double votes)
        {
            parts[slot] += votes;
            parts[_slugs.Count + slot] = 1;
            if (competitor is not null)
            {
                _named[competitor] = _named.GetValueOrDefault(competitor) + votes;
            }
        }

        public AepVotes Finish(IssueLog issues)
        {
            if (_bad > 0)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"{_label}: {_bad} rows have no number in the valid votes or in a competitor's votes; left out.", _label);
            }

            var stations = new List<AepStation>(_stations.Count);
            var differ = 0;
            var fileValid = 0d;
            foreach (var ((county, number), (siruta, uat, valid, parts)) in _stations)
            {
                var sum = parts.Take(_slugs.Count).Sum();
                fileValid += valid;
                differ += Math.Abs(sum - valid) > 0.5 ? 1 : 0;
                stations.Add(new AepStation(county, siruta, uat, number, 0, sum, parts));
            }

            var message = string.Create(CultureInfo.InvariantCulture,
                $"{_label}: the competitors' votes add up to {stations.Sum(s => s.Voters):N0}, the file's valid votes to {fileValid:N0}; {differ:N0} of {stations.Count:N0} stations differ");
            if (differ == 0)
            {
                issues.Info("source.votes_total", message + ".", _label);
            }
            else
            {
                issues.Warning("source.votes_total", message + "; the valid votes published are the sum of the competitors' votes.", _label);
            }

            return new AepVotes(_slugs, stations, [.. _named.OrderByDescending(p => p.Value).Select(p => (p.Key, p.Value))]);
        }
    }
}
