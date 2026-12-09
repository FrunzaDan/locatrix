using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

/// <summary>
/// The fields Locatrix keeps of one row of ANAF's taxpayer identification file (Research 13, DPIA): the tax code, the
/// unit type ("Sediu central", "Filiala", …), PJ (legal person) or PF (natural person), the seat's locality, Bucharest
/// sector and county, the registration and deregistration dates as written, the state and the VAT flag. The name, street,
/// number, block, flat, postcode, phone, fax and trade-register number are never read.
/// </summary>
public sealed record AnafTaxpayer(
    long Cui, string UnitType, string Kind, string Locality, string Sector, string County, string Registered, string Deregistered, string State, bool Vat);

/// <summary>
/// Reads ANAF's "date de identificare a plătitorilor" text files (data.gov.ro, package
/// <c>date_de_identificare_platitori_actualizate_iunie_2026</c>, CC BY 4.0): '^'-separated, one header line, UTF-8 with a
/// byte-order mark in 2026 (cp1250 without one), every row ending with '^'. Columns are found by name; a header
/// without the kept columns fails (the layout changed).
/// </summary>
public static class AnafIdentification
{
    /// <summary>The kept columns: the 2026 name and the 2021 "informatii fiscale" name (lower case, quoted CSV).</summary>
    private static readonly (string Name, string? Old)[] Kept =
    [
        ("COD_FISCAL", "COD_FISCAL"), ("TIP_UNITATE", null), ("TIP_CONTRIB", null), ("LOCALITATE", "LOC"), ("SECTOR", "SECT"),
        ("JUDET", "JUDET"), ("DATA_INREGISTRARE", "DI"), ("DATA_RADIERE", "SFARSIT"), ("STARE", "STARE"), ("TVA", "TVA"),
    ];

    /// <summary>
    /// Streams the kept fields of every row; rows with another number of cells or no tax code are counted in
    /// <paramref name="bad"/>. Reads the 2026 layout ('^', upper-case names) and the 2021 one (quoted CSV, lower-case
    /// names <c>cod_fiscal, loc, sect, judet, …</c>; no unit type or PJ/PF there: empty).
    /// </summary>
    public static IEnumerable<AnafTaxpayer> Read(TextReader reader, Action<string>? bad = null)
    {
        ArgumentNullException.ThrowIfNull(reader);
        var headerLine = reader.ReadLine() ?? throw new InvalidDataException("ANAF identification: the file is empty.");
        var caret = headerLine.Contains('^', StringComparison.Ordinal);
        var header = (caret ? headerLine.TrimEnd('^').Split('^') : CsvReader.Parse(headerLine, ',')[0])
            .Select(h => h.Trim().TrimStart('\uFEFF').ToUpperInvariant()).ToArray();
        var ix = Kept.Select(k => Array.IndexOf(header, k.Name) is var i && i >= 0 ? i : k.Old is null ? -2 : Array.IndexOf(header, k.Old)).ToArray();
        if (ix.Any(i => i == -1))
        {
            var missing = Kept.Where((_, i) => ix[i] == -1).Select(k => k.Name);
            throw new InvalidDataException($"ANAF identification: the header has no {string.Join(", ", missing)}; the layout changed.");
        }

        var rows = caret ? CaretRows(reader) : CsvReader.Stream(reader, ',').Select(r => r.Fields);
        foreach (var cells in rows)
        {
            if (cells.Length == 1 && cells[0].Length == 0)
            {
                continue;
            }

            if (cells.Length != header.Length && !(cells.Length == header.Length + 1 && cells[^1].Length == 0))
            {
                bad?.Invoke($"{cells.Length} cells, the header has {header.Length}");
                continue;
            }

            if (!long.TryParse(cells[ix[0]].Trim(), NumberStyles.None, CultureInfo.InvariantCulture, out var cui) || cui <= 0)
            {
                bad?.Invoke("no tax code");
                continue;
            }

            string Cell(int k) => ix[k] < 0 ? "" : cells[ix[k]].Trim();
            yield return new AnafTaxpayer(cui, Cell(1), Cell(2), Cell(3), Cell(4), Cell(5), Cell(6), Cell(7) == "null" ? "" : Cell(7), Cell(8), Cell(9) == "DA");
        }
    }

    private static IEnumerable<string[]> CaretRows(TextReader reader)
    {
        while (reader.ReadLine() is { } line)
        {
            yield return line.Split('^');
        }
    }

    /// <summary>A reader for a file: UTF-8 when it starts with a byte-order mark or its first 1 MB is valid UTF-8, else cp1250.</summary>
    public static StreamReader Open(string path)
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var head = new byte[1 << 20];
        int read;
        using (var probe = File.OpenRead(path))
        {
            read = probe.ReadAtLeast(head, head.Length, throwOnEndOfStream: false);
        }

        var utf8 = true;
        try
        {
            // A multi-byte character cut at the end of the probe is not an error.
            var n = read;
            while (n > 0 && (head[n - 1] & 0xC0) == 0x80)
            {
                n--;
            }

            _ = new UTF8Encoding(false, throwOnInvalidBytes: true).GetCharCount(head, 0, Math.Max(0, n - 1));
        }
        catch (DecoderFallbackException)
        {
            utf8 = false;
        }

        return new StreamReader(path, utf8 ? new UTF8Encoding(false) : Encoding.GetEncoding(1250), detectEncodingFromByteOrderMarks: true, 1 << 16);
    }

    /// <summary>The year of a date as ANAF writes it ("17.07.2025", "21.01.2026 8:19:39"); null when it has none.</summary>
    public static int? YearOf(string date)
    {
        ArgumentNullException.ThrowIfNull(date);
        var day = date.Split(' ', 2)[0];
        return day.Length == 10 && day[2] == '.' && day[5] == '.'
            && int.TryParse(day.AsSpan(6, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year) ? year : null;
    }
}

/// <summary>
/// Where each taxpayer's seat is (ADR-0077): its county from <c>JUDET</c>, its UAT from <c>LOCALITATE</c> (in
/// Bucharest the sector) through <see cref="UatNameMatcher"/>, each distinct (county, locality, sector) resolved once.
/// A seat whose county matches but whose locality does not (or names more than one UAT) is placed in the county only.
/// Public for tests.
/// </summary>
public sealed class AnafSeats
{
    /// <summary>The seat code of a taxpayer whose county matched no county.</summary>
    public const int Nowhere = -1;

    private readonly Dictionary<long, int> _seatByCui = [];
    private readonly Dictionary<(string County, string Locality), (int Seat, UatMatchKind Kind)> _resolved = [];
    private readonly Dictionary<string, int> _countyIndex = new(StringComparer.Ordinal);
    private readonly List<string> _ids = [];
    private readonly Dictionary<string, int> _idIndex = new(StringComparer.Ordinal);
    private readonly GeographyReference _geography;
    private readonly UatLocalities? _localities;

    public AnafSeats(GeographyReference geography, UatLocalities? localities)
    {
        _geography = geography ?? throw new ArgumentNullException(nameof(geography));
        _localities = localities;
    }

    /// <summary>Matches of the distinct seats (county, locality) by kind, with the number of taxpayers of each.</summary>
    public UatMatchTally Tally { get; } = new();

    /// <summary>Taxpayer rows read, by kind (PJ, PF, other, type not given: the 2021 file has no TIP_CONTRIB).</summary>
    public Dictionary<string, int> Rows { get; } = new(StringComparer.Ordinal);

    /// <summary>Rows with a deregistration date, by year (looked at to judge the file's closures; Research 13).</summary>
    public SortedDictionary<int, int> DeregisteredByYear { get; } = [];

    /// <summary>A tax code met twice (the first row is kept).</summary>
    public int Repeated { get; private set; }

    /// <summary>Taxpayers whose seat is a UAT, in a county only, or nowhere.</summary>
    public (int Uat, int County, int Nowhere) Placed { get; private set; }

    /// <summary>The distinct seat names that matched no UAT (or more than one), with their taxpayers, for the report.</summary>
    public Dictionary<(string County, string Locality, UatMatchKind Kind), int> Unplaced { get; } = [];

    public int Count => _seatByCui.Count;

    /// <summary>Adds every taxpayer of a file; returns how many tax codes it added (a code already placed by an earlier file keeps that seat).</summary>
    public int AddAll(IEnumerable<AnafTaxpayer> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        var before = Count;
        foreach (var row in rows)
        {
            Add(row);
        }

        return Count - before;
    }

    public void Add(AnafTaxpayer row)
    {
        ArgumentNullException.ThrowIfNull(row);
        var kind = row.Kind switch { "PJ" or "PF" => row.Kind, "" => "type not given", _ => "other" };
        Rows[kind] = Rows.GetValueOrDefault(kind) + 1;
        if (AnafIdentification.YearOf(row.Deregistered) is { } year)
        {
            DeregisteredByYear[year] = DeregisteredByYear.GetValueOrDefault(year) + 1;
        }

        if (_seatByCui.ContainsKey(row.Cui))
        {
            Repeated++;
            return;
        }

        var seat = Resolve(row);
        _seatByCui[row.Cui] = seat;
        var (uat, county, nowhere) = Placed;
        Placed = seat == Nowhere ? (uat, county, nowhere + 1) : _geography.Matcher.ById(_ids[seat])?.Level == GeoLevels.Lau ? (uat + 1, county, nowhere) : (uat, county + 1, nowhere);
    }

    /// <summary>The seat of a tax code: the id of its UAT or county, or null when ANAF does not list it or its county matched none.</summary>
    public string? SeatOf(long cui, out bool listed)
    {
        listed = _seatByCui.TryGetValue(cui, out var seat);
        return listed && seat != Nowhere ? _ids[seat] : null;
    }

    /// <summary>Writes the match tally and the unmatched seat names (the 30 with most taxpayers) to the build report.</summary>
    public void Report(IssueLog issues, string context)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var rows = string.Join(", ", Rows.OrderBy(r => r.Key, StringComparer.Ordinal).Select(r => $"{r.Value:N0} {r.Key}"));
        issues.Info("anaf.rows", string.Create(CultureInfo.InvariantCulture,
            $"ANAF identification: {Count:N0} tax codes ({rows} rows; {Repeated:N0} codes met again, the first (newest) file's seat kept); seats placed in a UAT {Placed.Uat:N0}, in a county only {Placed.County:N0}, in no county {Placed.Nowhere:N0}."), context);
        Tally.Report(issues, "ANAF identification, distinct county and locality names (counted once per taxpayer)", withMoney: false, context);
        var top = Unplaced.OrderByDescending(u => u.Value).Take(30).Select(u => $"'{u.Key.Locality}' ({u.Key.County}, {u.Key.Kind.ToString().ToLowerInvariant()}): {u.Value:N0}");
        if (Unplaced.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"ANAF identification: {Unplaced.Count:N0} distinct seat names ({Unplaced.Values.Sum():N0} taxpayers) match no single UAT; those taxpayers count in their county only. Most taxpayers: {string.Join("; ", top)}."), context);
        }
    }

    private int Resolve(AnafTaxpayer row)
    {
        var bucharest = row.Sector.Length > 0 && row.Sector.All(char.IsAsciiDigit) && row.Sector != "0";
        var label = bucharest ? $"Sectorul {row.Sector}" : row.Locality;
        var key = (NameNormalizer.Key(row.County), NameNormalizer.Key(label));
        if (!_resolved.TryGetValue(key, out var resolved))
        {
            var county = CountyOf(row.County);
            if (county is null)
            {
                resolved = (Nowhere, UatMatchKind.Unmatched);
            }
            else if (key.Item2.Length == 0)
            {
                // No locality: the county only (UatNameMatcher.StripForms fails on an empty name).
                resolved = (IndexOf(county.Id), UatMatchKind.Unmatched);
            }
            else
            {
                var match = UatNameMatcher.Resolve(_geography, county, label, _localities);
                resolved = (IndexOf(match.Uat?.Id ?? county.Id), match.Kind);
            }

            _resolved[key] = resolved;
        }

        Tally.Add(new UatMatch(resolved.Kind, null, label));
        if (resolved.Kind is UatMatchKind.Unmatched or UatMatchKind.Ambiguous)
        {
            var name = bucharest ? $"{row.Locality} sector {row.Sector}" : row.Locality;
            Unplaced[(row.County, name, resolved.Kind)] = Unplaced.GetValueOrDefault((row.County, name, resolved.Kind)) + 1;
        }

        return resolved.Seat;
    }

    private GeoEntity? CountyOf(string name)
    {
        var key = NameNormalizer.Key(name);
        if (_countyIndex.TryGetValue(key, out var i))
        {
            return i < 0 ? null : _geography.Matcher.ById(_ids[i]);
        }

        var county = _geography.Matcher.MatchName(GeoLevels.Nuts3, name).Entity;
        _countyIndex[key] = county is null ? -1 : IndexOf(county.Id);
        return county;
    }

    private int IndexOf(string id)
    {
        if (!_idIndex.TryGetValue(id, out var i))
        {
            _idIndex[id] = i = _ids.Count;
            _ids.Add(id);
        }

        return i;
    }
}
