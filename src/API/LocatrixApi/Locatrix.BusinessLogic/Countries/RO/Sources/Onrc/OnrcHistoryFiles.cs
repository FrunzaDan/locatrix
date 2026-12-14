using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>How an ONRC snapshot file gives a firm's seat (found from its header, never guessed).</summary>
public enum OnrcSeatColumns
{
    /// <summary>No seat columns (the "fără sediu" files: firms without a seat).</summary>
    None,

    /// <summary>A county column only.</summary>
    CountyOnly,

    /// <summary>A county and a locality column (<c>JUDET</c>/<c>LOCALITATE</c> 2014–2017, <c>ADR_JUDET</c>/<c>ADR_LOCALITATE</c> 2021–2024).</summary>
    CountyAndLocality,

    /// <summary>One free address text (<c>ADRESA</c>, 2018–2020): "Sat Y, Comuna Z, Str. …, Județ W".</summary>
    Address,
}

/// <summary>
/// The columns of one file of ONRC's older snapshot layout (packages up to 2025-03: "radiate / neradiate, cu / fără sediu"
/// files): the separator, and the indexes of the registration code, the state codes and the seat. Only these columns are
/// read; the name (<c>DENUMIRE</c>), <c>CUI</c>, <c>EUID</c> and the street columns are never turned into strings (Research 13).
/// </summary>
public sealed record OnrcHistoryHeader(char Separator, int FieldCount, int Code, int States, OnrcSeatColumns Seat, int County, int Locality, int Address)
{
    /// <summary>The layout in words, for the build report.</summary>
    public string Describe() => $"'{Separator}' separated, {FieldCount} columns, seat {Seat switch
    {
        OnrcSeatColumns.CountyAndLocality => "in county and locality columns",
        OnrcSeatColumns.Address => "in one address text",
        OnrcSeatColumns.CountyOnly => "as a county column only",
        _ => "not given",
    }}";
}

/// <summary>One firm row of an older snapshot file as Locatrix keeps it: its code, whether its state codes hold 1084 (removed), its seat.</summary>
public sealed record OnrcSeatRow(string Code, bool Removed, string County, string Locality);

/// <summary>
/// Readers of ONRC's older open-data snapshots on data.gov.ro (2013–2025-03; from 2025-05 the snapshots are
/// <c>OD_FIRME</c> + <c>OD_STARE_FIRMA</c>, read by <see cref="OnrcFiles"/>). Measured 2026-12-09 on the chosen packages:
/// <list type="bullet">
/// <item>2014–2017: <c>|</c>, <c>DENUMIRE|CUI|COD_INMATRICULARE|STARE_FIRMA|JUDET|LOCALITATE</c> ("fără sediu": no seat
/// columns or <c>JUDET</c> only); the 2017 <c>.txt</c> parts quote every field with <c>"</c>; a name may hold a <c>|</c>.</item>
/// <item>2018–2020: <c>^</c>, <c>DENUMIRE^CUI^COD_INMATRICULARE^EUID^STARE_FIRMA^ADRESA</c>, the seat inside the address text.</item>
/// <item>2021–2024: <c>^</c>, <c>…^STARE_FIRMA^ADRESA_COMPLETA^ADR_TARA^ADR_LOCALITATE^ADR_JUDET^…</c>.</item>
/// </list>
/// Files are split in parts (1…5); a part after the first may have no header line, and is read with the header of its
/// package's part of the same kind (radiate/neradiate, cu/fără sediu) when its first line has that header's field count.
/// Rows of 2021–2024 mostly end with one more separator than the header (an empty last field, accepted).
/// Records end with CRLF; an address may hold a bare line break (read as part of the record). <c>STARE_FIRMA</c> lists the
/// firm's state codes ("1084,2038,2114"): 1084 (<c>radiată</c>) is removed, as in <see cref="OnrcStates.RemovedCodes"/>.
/// </summary>
public static partial class OnrcHistoryFiles
{
    /// <summary>The header of a snapshot file's first record, or null when the record is not a header (a continuation part).</summary>
    public static OnrcHistoryHeader? Header(string record)
    {
        ArgumentNullException.ThrowIfNull(record);
        var line = record.TrimStart('﻿').TrimEnd('\r', '\n');
        var separator = line.Contains('^', StringComparison.Ordinal) ? '^' : '|';
        var cells = line.Split(separator).Select(c => c.Trim().Trim('"').Trim()).ToArray();
        int Find(string name) => Array.FindIndex(cells, c => string.Equals(c, name, StringComparison.OrdinalIgnoreCase));
        var code = Find("COD_INMATRICULARE");
        var states = Find("STARE_FIRMA");
        if (code < 0 || states < 0)
        {
            return null;
        }

        var (county, locality) = Find("ADR_JUDET") is >= 0 and var adrCounty ? (adrCounty, Find("ADR_LOCALITATE")) : (Find("JUDET"), Find("LOCALITATE"));
        var address = Find("ADRESA");
        var seat = county >= 0 && locality >= 0 ? OnrcSeatColumns.CountyAndLocality
            : address >= 0 ? OnrcSeatColumns.Address
            : county >= 0 ? OnrcSeatColumns.CountyOnly
            : OnrcSeatColumns.None;
        return new OnrcHistoryHeader(separator, cells.Length, code, states, seat, county, locality, address);
    }

    /// <summary>
    /// The kept fields of one record, or null when it does not have the header's number of fields (plainly split, or with
    /// fields quoted in <c>"</c>, which may hold the separator).
    /// </summary>
    public static OnrcSeatRow? Parse(string record, OnrcHistoryHeader header)
    {
        ArgumentNullException.ThrowIfNull(record);
        ArgumentNullException.ThrowIfNull(header);
        var line = record.TrimStart('﻿');
        var span = line.AsSpan();
        Span<Range> ranges = stackalloc Range[header.FieldCount + 2];
        var count = span.Split(ranges, header.Separator);
        // 2021–2024: most rows end with one more '^' than the header has (an empty last field).
        if (count == header.FieldCount || (count == header.FieldCount + 1 && span[ranges[header.FieldCount]].IsEmpty))
        {
            // Only the kept columns become strings.
            var kept = new string[5];
            int[] columns = [header.Code, header.States, header.County, header.Locality, header.Address];
            for (var k = 0; k < columns.Length; k++)
            {
                kept[k] = columns[k] < 0 ? "" : Unquote(span[ranges[columns[k]]].ToString());
            }

            return Row(kept[0], kept[1], kept[2], kept[3], kept[4], header);
        }

        if (!line.Contains('"', StringComparison.Ordinal))
        {
            return null;
        }

        var cells = SplitQuoted(line, header.Separator);
        if (cells.Length == header.FieldCount + 1 && cells[^1].Length == 0)
        {
            cells = cells[..^1];
        }

        string Field(int i) => i < 0 ? "" : Unquote(cells[i]);
        return cells.Length == header.FieldCount
            ? Row(Field(header.Code), Field(header.States), Field(header.County), Field(header.Locality), Field(header.Address), header)
            : null;
    }

    private static OnrcSeatRow Row(string code, string states, string county, string locality, string address, OnrcHistoryHeader header)
    {
        if (header.Seat == OnrcSeatColumns.Address)
        {
            (county, locality) = SeatOfAddress(address);
        }

        return new OnrcSeatRow(code, HasRemovedCode(states), county, locality);
    }

    /// <summary>True when a <c>STARE_FIRMA</c> list ("1084,2038") holds a removed code (1084).</summary>
    public static bool HasRemovedCode(string states)
    {
        ArgumentNullException.ThrowIfNull(states);
        foreach (var part in states.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (int.TryParse(part, NumberStyles.None, CultureInfo.InvariantCulture, out var code) && OnrcStates.RemovedCodes.Contains(code))
            {
                return true;
            }
        }

        return false;
    }

    /// <summary>
    /// County and locality of a 2018–2020 address text: the locality is the first part, with the second when the first
    /// names a village or a town's locality ("Sat Y, Comuna Z", "Loc. Y, Oraş Z"); the county is the part "Județ W"
    /// (Bucharest's addresses have none: "Bucureşti Sectorul N, …" is Bucharest). Nothing else of the address is kept.
    /// </summary>
    public static (string County, string Locality) SeatOfAddress(string address)
    {
        ArgumentNullException.ThrowIfNull(address);
        var parts = address.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length == 0)
        {
            return ("", "");
        }

        var locality = parts.Length > 1 && VillageRegex().IsMatch(parts[0]) && UatRegex().IsMatch(parts[1]) ? $"{parts[0]}, {parts[1]}" : parts[0];
        var county = parts.Reverse().Select(p => CountyRegex().Match(p)).FirstOrDefault(m => m.Success)?.Groups["county"].Value.Trim() ?? "";
        if (county.Length == 0 && BucharestRegex().IsMatch(locality))
        {
            county = "Bucureşti";
        }

        return (county, locality);
    }

    /// <summary>
    /// The registration year written in a code: "J40/14758/1991" → 1991 (the last part), "J2023001161055" → 2023 (the four
    /// digits after the letter, the format since 2024); null for any other shape.
    /// </summary>
    public static int? CodeYear(string code)
    {
        ArgumentNullException.ThrowIfNull(code);
        var slash = code.LastIndexOf('/');
        var digits = slash >= 0 ? code.AsSpan(slash + 1) : code.Length >= 5 ? code.AsSpan(1, 4) : [];
        return digits.Length == 4 && int.TryParse(digits, NumberStyles.None, CultureInfo.InvariantCulture, out var year) && year is >= 1990 and <= 2100 ? year : null;
    }

    /// <summary>Fields of a line whose fields may be quoted in <c>"</c> (a doubled quote inside is one quote).</summary>
    public static string[] SplitQuoted(string line, char separator)
    {
        ArgumentNullException.ThrowIfNull(line);
        var cells = new List<string>();
        var cell = new StringBuilder();
        var i = 0;
        while (true)
        {
            cell.Clear();
            if (i < line.Length && line[i] == '"')
            {
                i++;
                while (i < line.Length)
                {
                    if (line[i] == '"')
                    {
                        if (i + 1 < line.Length && line[i + 1] == '"')
                        {
                            cell.Append('"');
                            i += 2;
                            continue;
                        }

                        if (i + 1 == line.Length || line[i + 1] == separator)
                        {
                            i++;
                            break;
                        }
                    }

                    cell.Append(line[i++]);
                }
            }
            else
            {
                while (i < line.Length && line[i] != separator)
                {
                    cell.Append(line[i++]);
                }
            }

            cells.Add(cell.ToString());
            if (i >= line.Length)
            {
                return [.. cells];
            }

            i++; // the separator
        }
    }

    private static string Unquote(string cell)
    {
        var text = cell.Trim();
        return text.Length >= 2 && text[0] == '"' && text[^1] == '"' ? text[1..^1].Replace("\"\"", "\"", StringComparison.Ordinal).Trim() : text;
    }

    /// <summary>The kind of a snapshot file from its download name: removed or not, with or without a seat; null for other files.</summary>
    public static (bool Removed, bool WithSeat)? KindOf(string url)
    {
        ArgumentNullException.ThrowIfNull(url);
        var name = Uri.UnescapeDataString(url[(url.LastIndexOf('/') + 1)..]).ToLowerInvariant();
        var letters = new string([.. name.Where(char.IsLetter)]).Replace("ă", "a", StringComparison.Ordinal);
        if (!letters.Contains("radiate", StringComparison.Ordinal) || letters.Contains("nomenclator", StringComparison.Ordinal))
        {
            return null;
        }

        return (!letters.Contains("neradiate", StringComparison.Ordinal), !letters.Contains("farasediu", StringComparison.Ordinal));
    }

    [GeneratedRegex(@"^(sat(ul)?|loc\.?|localitatea)\s", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex VillageRegex();

    [GeneratedRegex(@"^(comuna|ora[şșs](ul)?|municipiul)\s", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex UatRegex();

    [GeneratedRegex(@"^jude[țţt]\s+(?<county>.+)$", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex CountyRegex();

    [GeneratedRegex(@"^bucure[şșs]ti\b", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase | RegexOptions.NonBacktracking)]
    private static partial Regex BucharestRegex();
}

/// <summary>
/// Reads text records that end with CRLF only: a bare line feed inside a record (an address written on two lines) stays in
/// the record. <see cref="EndedWithBreak"/> tells whether the last record had its CRLF (the older ONRC parts often end
/// without one).
/// </summary>
public sealed class OnrcRecordReader(TextReader reader)
{
    private readonly char[] _buffer = new char[1 << 16];
    private readonly StringBuilder _record = new();
    private int _position;
    private int _length;

    /// <summary>Whether the last record read ended with a line break (true until the end is reached).</summary>
    public bool EndedWithBreak { get; private set; } = true;

    /// <summary>The next record without its CRLF, or null at the end.</summary>
    public string? Next()
    {
        _record.Clear();
        while (true)
        {
            if (_position == _length)
            {
                _length = reader.Read(_buffer, 0, _buffer.Length);
                _position = 0;
                if (_length == 0)
                {
                    if (_record.Length == 0)
                    {
                        return null;
                    }

                    EndedWithBreak = _record[^1] is '\n' or '\r';
                    return _record.ToString().TrimEnd('\r', '\n');
                }
            }

            var newline = Array.IndexOf(_buffer, '\n', _position, _length - _position);
            if (newline < 0)
            {
                _record.Append(_buffer, _position, _length - _position);
                _position = _length;
                continue;
            }

            _record.Append(_buffer, _position, newline - _position + 1);
            _position = newline + 1;
            if (_record.Length >= 2 && _record[^2] == '\r')
            {
                _record.Length -= 2;
                return _record.ToString();
            }
        }
    }
}
