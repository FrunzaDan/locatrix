using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Aep;

/// <summary>One list on a council ballot.</summary>
/// <param name="Party">The party or alliance as AEP writes it; null for an independent candidate, who is never named.</param>
/// <param name="Independent">Tells the independents of one county apart by a number that means nothing outside the reading.</param>
public sealed record AepCouncilList(string? Party, int Independent, double Votes, double Seats);

/// <summary>One report of a council ballot: a circumscription's total (local councils) or one polling station's (county councils).</summary>
/// <param name="Unit">What tells the report apart in its county: the circumscription's or the station's number.</param>
/// <param name="Valid">The report's own count of valid votes, compared with the sum of its lists.</param>
public sealed record AepCouncilBallot(string County, string Siruta, string Uat, string Unit, double Valid, IReadOnlyList<AepCouncilList> Lists);

/// <summary>
/// Reads AEP's council files of 2012–2024 into <see cref="AepCouncilBallot"/>s, one method per layout. An independent's name
/// is used only to tell two of them apart while reading; it never leaves this class. Every method is public for tests.
/// </summary>
public static partial class AepCouncilReader
{
    private const string IndependentKey = "CANDIDAT INDEPENDENT";
    private const string VotesSuffix = "-voturi";

    /// <summary>
    /// A competitor's column: its votes, or some of its seats. The seats are in several columns: the two steps of sharing
    /// them out ("mandate-faza-1", "-2"), further seats ("mandate-g8", and "g9" in 2020), or one ("mandate", AEP's national
    /// count); every one is added, so that a new step is not lost.
    /// </summary>
    [GeneratedRegex("-(?<votes>voturi)$|-mandate(-[a-z0-9-]+)?$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.ExplicitCapture)]
    private static partial Regex CompetitorColumn();

    /// <summary>The parties of a file with a column per competitor, by <see cref="NameNormalizer.Key"/>; the independents' summed column left out.</summary>
    public static IReadOnlyDictionary<string, string> Parties(string[] header, IEnumerable<string>? more = null)
    {
        ArgumentNullException.ThrowIfNull(header);
        return header.Select(h => h.Trim()).Where(h => h.EndsWith(VotesSuffix, StringComparison.OrdinalIgnoreCase)).Select(h => h[..^VotesSuffix.Length].Trim())
            .Concat(more ?? []).Where(p => NameNormalizer.Key(p) is { Length: > 0 } key && key != IndependentKey)
            .GroupBy(NameNormalizer.Key, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
    }

    /// <summary>
    /// A file with a row per place, station or county and a column per competitor (prezenta.roaep.ro; AEP's national files).
    /// A column whose name is on no list of <paramref name="parties"/> is an independent's. A blank cell: not on that ballot.
    /// </summary>
    public static List<AepCouncilBallot> Wide(IEnumerable<string[]> rows, IReadOnlyDictionary<string, string> parties, string label)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(parties);
        using var table = new Table(rows, label);
        int county = table.ColumnOr("county_name") is var c and >= 0 ? c : table.Column("precinct_county_name");
        int siruta = table.ColumnOr("uat_siruta"), uat = table.ColumnOr("uat_name"), station = table.ColumnOr("precinct_nr"), valid = table.Column("c");
        var lists = new List<(string Name, string? Party, int Votes, List<int> Seats)>();
        for (var i = 0; i < table.Header.Length; i++)
        {
            var text = table.Header[i].Trim();
            if (CompetitorColumn().Match(text) is not { Success: true } column)
            {
                continue;
            }

            // A competitor's votes column, then its seats: a new votes column is a new competitor, whatever its name. In 2020
            // the further seats ("g8", "g9") are at the end of the header, found by the name.
            var name = text[..column.Index];
            if (column.Groups["votes"].Success)
            {
                lists.Add((name, parties.GetValueOrDefault(NameNormalizer.Key(name)), i, []));
            }
            else if (lists.Count > 0 && lists[^1].Name == name)
            {
                lists[^1].Seats.Add(i);
            }
            else if (lists.Count(l => l.Name == name) == 1)
            {
                lists.Single(l => l.Name == name).Seats.Add(i);
            }
            else
            {
                throw new InvalidDataException($"{label}: column {i + 1} has seats and belongs to no single competitor; the file's layout changed.");
            }
        }

        if (lists.Count == 0)
        {
            throw new InvalidDataException($"{label}: no column with a competitor's votes; the file's layout changed.");
        }

        var ballots = new List<AepCouncilBallot>();
        foreach (var row in table.Rows())
        {
            string Cell(int i) => i >= 0 && i < row.Length ? row[i].Trim() : "";
            if (Cell(county).Length == 0)
            {
                continue;
            }

            var found = new List<AepCouncilList>();
            foreach (var (_, party, votes, seats) in lists)
            {
                if (Cell(votes).Length > 0)
                {
                    found.Add(new AepCouncilList(party, party is null ? votes : 0, Number(Cell(votes), label), seats.Where(s => Cell(s).Length > 0).Sum(s => Number(Cell(s), label))));
                }
            }

            ballots.Add(new AepCouncilBallot(Cell(county), Cell(siruta), Cell(uat), station >= 0 ? Cell(station) : Cell(siruta), Number(Cell(valid), label), found));
        }

        return ballots;
    }

    /// <summary>
    /// The 2012 regional files, first round (TUR 1): TIPPV 2 = local council, 3 = county council. Local councils: the
    /// circumscription's total rows (SV 0) with the seats of the four steps (MAN_1–4). County councils: the stations' rows
    /// (SV above 0), and in the same pass the county's total rows with the seats (none for local councils). Independents can
    /// share a code (CODU), so the place on the ballot paper (NPOZ) tells them apart.
    /// </summary>
    public static (List<AepCouncilBallot> Ballots, List<AepCouncilBallot> CountySeats) Regional2012(IEnumerable<string[]> rows, bool local, string label)
    {
        using var table = new Table(rows, label);
        int tur = table.Column("TUR"), county = table.Column("DEN_JUD"), circ = table.Column("CIRC"), uat = table.Column("DEN_CIRC"), sv = table.Column("SV"),
            ballot = table.Column("TIPPV"), valid = table.Column("TVVE"), code = table.Column("CODU"), position = table.Column("NPOZ"), votes = table.Column("VVE"), party = table.Column("DENP");
        int[] seats = [table.Column("MAN_1"), table.Column("MAN_2"), table.Column("MAN_3"), table.Column("MAN_4")];
        var kind = local ? "2" : "3";
        var names = new AepNames();
        var ballots = new Collected();
        var countySeats = new Collected();
        foreach (var row in table.Rows())
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            if (Cell(tur) != "1" || Cell(ballot) != kind)
            {
                continue;
            }

            var totals = Cell(sv) == "0";
            if (local && !totals)
            {
                continue;
            }

            var report = (totals && !local ? countySeats : ballots).Of(Cell(county), totals ? Cell(circ) : $"{Cell(circ)}/{Cell(sv)}", "", Cell(uat));
            if (Cell(code) == "0")
            {
                report.Valid = Number(Cell(valid), label);
                continue;
            }

            var name = Cell(party);
            report.Add(names.Key(name) == IndependentKey ? null : name, Cell(position), Number(Cell(votes), label), seats.Sum(s => Cell(s).Length > 0 ? Number(Cell(s), label) : 0));
        }

        return (ballots.Ballots(), countySeats.Ballots());
    }

    /// <summary>
    /// The 2016 reports ("exportpvpag2.csv"), a row per competitor: a local council's circumscription total ("Nivel" CE) or a
    /// county council's stations (SV). The seats come from <see cref="Seats2016"/>.
    /// </summary>
    public static List<AepCouncilBallot> Reports2016(IEnumerable<string[]> rows, bool local, IReadOnlyDictionary<(string County, string Circ, string Position), double> seats, string label)
    {
        ArgumentNullException.ThrowIfNull(seats);
        using var table = new Table(rows, label);
        int level = table.Column("Nivel"), ballot = table.Column("Alegeri"), county = table.Column("NumeJudet"), circ = table.Column("NrCircumscriptie"), siruta = table.Column("Siruta"),
            uat = table.Column("Localitate"), station = table.Column("NrSectie"), valid = table.Column("c"), position = table.Column("PozitieBuletin"),
            party = table.Column("Candidatura"), type = table.Column("TipCompetitor"), votes = table.Column("NrVoturiValabile");
        var names = new AepNames();
        var collected = new Collected();
        foreach (var row in table.Rows())
        {
            string Cell(int i) => i < row.Length ? row[i].Trim().TrimStart('\uFEFF') : "";
            if (Cell(level) != (local ? "CE" : "SV") || Cell(ballot) != (local ? "CONSILIERI LOCALI" : "CONSILIERI JUDETENI"))
            {
                continue;
            }

            var report = collected.Of(Cell(county), local ? Cell(circ) : $"{Cell(circ)}/{Cell(station)}", Cell(siruta), Cell(uat));
            report.Valid = Number(Cell(valid), label);
            report.Add(names.Key(Cell(type)) == IndependentKey ? null : Cell(party), Cell(position), Number(Cell(votes), label),
                local ? seats.GetValueOrDefault((Cell(county), Cell(circ), Cell(position))) : 0);
        }

        return collected.Ballots();
    }

    /// <summary>
    /// The council seats of AEP's 2016 list of mandates ("exportmandate.csv") by county, circumscription (blank for a county
    /// council) and place on the ballot paper: AEP gives every independent the same code, 999. The candidates' names in the file are not read.
    /// </summary>
    public static Dictionary<(string County, string Circ, string Position), double> Seats2016(IEnumerable<string[]> rows, bool local, string label) =>
        SeatRows2016(rows, local, label).ToDictionary(r => (r.County, r.Circ, r.Position), r => r.Seats);

    /// <summary>The county councils' seats of the same list, a report per county.</summary>
    public static List<AepCouncilBallot> CountySeats2016(IEnumerable<string[]> rows, string label)
    {
        var collected = new Collected();
        foreach (var row in SeatRows2016(rows, local: false, label))
        {
            collected.Of(row.County, "", "", "").Add(row.Party, row.Position, 0, row.Seats);
        }

        return collected.Ballots();
    }

    private static IEnumerable<(string County, string Circ, string Position, string? Party, double Seats)> SeatRows2016(IEnumerable<string[]> rows, bool local, string label)
    {
        using var table = new Table(rows, label);
        int ballot = table.Column("Alegeri"), county = table.Column("NumeJudet"), circ = table.Column("NrCircumscriptie"), position = table.Column("PozitieBuletin"),
            type = table.Column("TipCompetitor"), competitor = table.Column("Competitor"), seats = table.Column("NumarMandate");
        foreach (var row in table.Rows())
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            if (Cell(ballot) == (local ? "CONSILIERI LOCALI" : "CONSILIERI JUDETENI"))
            {
                yield return (Cell(county), Cell(circ), Cell(position), NameNormalizer.Key(Cell(type)) == IndependentKey ? null : Cell(competitor), Number(Cell(seats), label));
            }
        }
    }

    /// <summary>The county ballots ("CJ", and "CGMB" in Bucharest) of the 2020 file with a row per station and competitor.</summary>
    public static List<AepCouncilBallot> StationRows2020(IEnumerable<string[]> rows, string label)
    {
        using var table = new Table(rows, label);
        int ballot = table.Column("Tip"), county = table.Column("county_name"), station = table.Column("nr_sv"), uat = table.Column("uat_name"), siruta = table.Column("uat_siruta"),
            valid = table.Column("c"), competitor = table.Column("Competitor"), votes = table.Column("VVE");
        var names = new AepNames();
        var collected = new Collected();
        foreach (var row in table.Rows())
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            if (Cell(ballot) is not ("CJ" or "CGMB"))
            {
                continue;
            }

            var report = collected.Of(Cell(county), Cell(station), Cell(siruta), Cell(uat));
            report.Valid = Number(Cell(valid), label);
            var name = Cell(competitor);
            report.Add(names.Key(name).StartsWith(IndependentKey, StringComparison.Ordinal) ? null : name, name, Number(Cell(votes), label), 0);
        }

        return collected.Ballots();
    }

    /// <summary>A count; anything else stops the build (every cell read on 2026-12-26 was a number), without the cell's column name.</summary>
    private static double Number(string text, string label) =>
        Numbers.TryParseFinite(text, out var value) && value >= 0 ? value : throw new InvalidDataException($"{label}: a count is not a number.");

    /// <summary>The rows of a file, its header first.</summary>
    private sealed class Table : IDisposable
    {
        private readonly IEnumerator<string[]> _rows;
        private readonly string[] _keys;
        private readonly string _label;

        public Table(IEnumerable<string[]> rows, string label)
        {
            ArgumentNullException.ThrowIfNull(rows);
            _label = label;
            _rows = rows.GetEnumerator();
            Header = _rows.MoveNext() ? _rows.Current : throw new InvalidDataException($"{label}: the file is empty.");
            _keys = [.. Header.Select(NameNormalizer.Key)];
        }

        public string[] Header { get; }

        public int ColumnOr(string name) => Array.IndexOf(_keys, NameNormalizer.Key(name));

        public int Column(string name) => ColumnOr(name) is var i and >= 0 ? i : throw new InvalidDataException($"{_label}: no column '{name}' in the header; the file's layout changed.");

        public IEnumerable<string[]> Rows()
        {
            while (_rows.MoveNext())
            {
                yield return _rows.Current;
            }
        }

        public void Dispose() => _rows.Dispose();
    }

    /// <summary>The reports of a file with a row per competitor, collected as they come.</summary>
    private sealed class Collected
    {
        private readonly Dictionary<(string County, string Unit), Report> _reports = [];
        private readonly Dictionary<(string County, string Mark), int> _independents = [];

        public Report Of(string county, string unit, string siruta, string uat)
        {
            if (!_reports.TryGetValue((county, unit), out var report))
            {
                _reports[(county, unit)] = report = new Report(this, county, siruta, uat);
            }

            return report;
        }

        public List<AepCouncilBallot> Ballots() =>
            [.. _reports.Select(r => new AepCouncilBallot(r.Value.County, r.Value.Siruta, r.Value.Uat, r.Key.Unit, r.Value.Valid, r.Value.Lists))];

        public sealed class Report(Collected all, string county, string siruta, string uat)
        {
            public string County => county;

            public string Siruta => siruta;

            public string Uat => uat;

            public double Valid { get; set; }

            public List<AepCouncilList> Lists { get; } = [];

            /// <summary>Adds a list; <paramref name="mark"/> tells an independent from the county's others.</summary>
            public void Add(string? party, string mark, double votes, double seats)
            {
                var independent = 0;
                if (party is null && !all._independents.TryGetValue((county, mark), out independent))
                {
                    all._independents[(county, mark)] = independent = all._independents.Count + 1;
                }

                Lists.Add(new AepCouncilList(party, independent, votes, seats));
            }
        }
    }

    /// <summary>
    /// Reports the reports whose lists do not add up to their own count of valid votes; the sum of the lists is published.
    /// </summary>
    public static void CheckValid(IReadOnlyList<AepCouncilBallot> ballots, IssueLog issues, string label)
    {
        ArgumentNullException.ThrowIfNull(ballots);
        ArgumentNullException.ThrowIfNull(issues);
        var differ = ballots.Count(b => Math.Abs(b.Lists.Sum(l => l.Votes) - b.Valid) > 0.5);
        var message = string.Create(CultureInfo.InvariantCulture,
            $"{label}: {ballots.Count:N0} reports, the lists' votes add up to {ballots.Sum(b => b.Lists.Sum(l => l.Votes)):N0}, the reports' valid votes to {ballots.Sum(b => b.Valid):N0}; {differ:N0} reports differ");
        if (differ == 0)
        {
            issues.Info("source.votes_total", message + ".", label);
        }
        else
        {
            issues.Warning("source.votes_total", message + "; the valid votes published are the sum of the lists' votes.", label);
        }
    }
}
