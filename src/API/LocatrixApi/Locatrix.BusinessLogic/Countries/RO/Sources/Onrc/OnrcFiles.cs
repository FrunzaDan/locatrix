using System.Globalization;
using System.Text;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>
/// One firm of <c>OD_FIRME</c> as Locatrix reads it (Research 13, minimisation): only the registration code, the
/// registration date, the legal form, the seat's county and locality and the parent company's country. The name, CUI,
/// EUID, street, number, block, staircase, floor, flat, postcode, sector text, address supplement and web site are
/// skipped at parse time and never held.
/// </summary>
public sealed record OnrcFirm(string Code, string RegisteredOn, string Form, string County, string Locality, string ParentCountry);

/// <summary>
/// Readers of ONRC's open-data CSV files (UTF-8 with BOM, CRLF, <c>^</c> separator, no quoting): the firms, their state
/// codes, the state code list and the branches in other EU member states. Columns are found by name; a missing column
/// fails the build (the layout changed). Every file is read forward once as a stream (ADR-0049).
/// </summary>
public static class OnrcFiles
{
    public const char Separator = '^';

    /// <summary>The columns of <c>OD_FIRME</c> that are read; every other column is skipped.</summary>
    public static readonly IReadOnlyList<string> FirmColumns =
        ["COD_INMATRICULARE", "DATA_INMATRICULARE", "FORMA_JURIDICA", "ADR_JUDET", "ADR_LOCALITATE", "TARA_FIRMA_MAMA"];

    /// <summary>A reader that drops the BOM and reads CRLF lines.</summary>
    public static StreamReader Open(Stream stream) => new(stream, new UTF8Encoding(false), detectEncodingFromByteOrderMarks: true, 1 << 16);

    /// <summary>The index of each named column in a header line; a missing one throws.</summary>
    public static int[] Columns(string header, IReadOnlyList<string> names, string file)
    {
        ArgumentNullException.ThrowIfNull(header);
        ArgumentNullException.ThrowIfNull(names);
        var cells = header.Trim('﻿').Split(Separator);
        var index = new int[names.Count];
        for (var i = 0; i < names.Count; i++)
        {
            index[i] = Array.FindIndex(cells, c => string.Equals(c.Trim(), names[i], StringComparison.OrdinalIgnoreCase));
            if (index[i] < 0)
            {
                throw new InvalidDataException($"ONRC {file}: no column {names[i]} (columns: {string.Join(" | ", cells)}); the layout changed.");
            }
        }

        return index;
    }

    /// <summary>
    /// The kept fields of one <c>OD_FIRME</c> line, or null when it has another number of fields than the header
    /// (<paramref name="fieldCount"/>). Only the six columns of <paramref name="columns"/> are turned into strings.
    /// </summary>
    public static OnrcFirm? ParseFirm(string line, int[] columns, int fieldCount)
    {
        ArgumentNullException.ThrowIfNull(line);
        ArgumentNullException.ThrowIfNull(columns);
        Span<Range> ranges = stackalloc Range[fieldCount + 1];
        var span = line.AsSpan();
        if (span.Split(ranges, Separator) != fieldCount)
        {
            return null;
        }

        var fields = new string[columns.Length];
        for (var i = 0; i < columns.Length; i++)
        {
            fields[i] = span[ranges[columns[i]]].Trim().ToString();
        }

        return new OnrcFirm(fields[0], fields[1], fields[2], fields[3], fields[4], fields[5]);
    }

    /// <summary>
    /// The date of <c>DATA_INMATRICULARE</c> ("13/02/1991", since 2024 also "22/04/2026 10:20:15"), or null when it is
    /// blank or not such a date.
    /// </summary>
    public static DateOnly? ParseDate(string text)
    {
        ArgumentNullException.ThrowIfNull(text);
        var day = text.Length > 10 ? text.AsSpan(0, 10) : text.AsSpan();
        return DateOnly.TryParseExact(day, "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var date) ? date : null;
    }

    /// <summary>
    /// A registration code ("J40/14758/1991", "F40/22/1991", "J2023001161055") as one exact 64-bit key, so the state map
    /// holds 4.7 million codes in arrays instead of strings: the characters after the letter (digits and '/', at most 16)
    /// in bijective base 12, then the letter. Two codes have the same key only when they are the same text. False for
    /// any other shape (those codes are kept as text).
    /// </summary>
    public static bool TryKey(ReadOnlySpan<char> code, out long key)
    {
        key = 0;
        if (code.Length is < 2 or > 17 || code[0] is < 'A' or > 'Z')
        {
            return false;
        }

        long value = 0;
        foreach (var c in code[1..])
        {
            long digit = c switch
            {
                >= '0' and <= '9' => c - '0' + 1,
                '/' => 11,
                _ => -1,
            };
            if (digit < 0)
            {
                return false;
            }

            value = (value * 12) + digit;
        }

        key = (value * 32) + (code[0] - 'A');
        return true;
    }

    /// <summary>
    /// The state code lines of <c>OD_STARE_FIRMA</c> (<c>COD_INMATRICULARE^COD</c>): the registration code and the state
    /// code of each line; a line whose code is not a number is returned with code -1.
    /// </summary>
    public static IEnumerable<(string Code, int State)> ReadStates(Stream stream)
    {
        using var reader = Open(stream);
        var header = reader.ReadLine() ?? throw new InvalidDataException("ONRC OD_STARE_FIRMA is empty.");
        var columns = Columns(header, ["COD_INMATRICULARE", "COD"], "OD_STARE_FIRMA");
        var count = header.Split(Separator).Length;
        while (reader.ReadLine() is { } line)
        {
            var cells = line.Split(Separator);
            if (cells.Length != count)
            {
                yield return (line, -1);
                continue;
            }

            yield return (cells[columns[0]].Trim(), int.TryParse(cells[columns[1]], NumberStyles.None, CultureInfo.InvariantCulture, out var state) ? state : -1);
        }
    }

    /// <summary>The state code list <c>N_STARE_FIRMA</c> (<c>COD^DENUMIRE</c>): code → ONRC's name.</summary>
    public static Dictionary<int, string> ReadStateNames(Stream stream)
    {
        using var reader = Open(stream);
        var header = reader.ReadLine() ?? throw new InvalidDataException("ONRC N_STARE_FIRMA is empty.");
        var columns = Columns(header, ["COD", "DENUMIRE"], "N_STARE_FIRMA");
        var names = new Dictionary<int, string>();
        while (reader.ReadLine() is { } line)
        {
            var cells = line.Split(Separator);
            if (cells.Length > Math.Max(columns[0], columns[1])
                && int.TryParse(cells[columns[0]], NumberStyles.None, CultureInfo.InvariantCulture, out var code))
            {
                names[code] = cells[columns[1]].Trim();
            }
        }

        return names;
    }

    /// <summary>
    /// The branches in other EU member states (<c>OD_SUCURSALE_ALTE_STATE_MEMBRE</c>): the Romanian firm's registration code →
    /// the number of branches listed for it. Only the code is read (not the branch's name, EUID or tax code).
    /// </summary>
    public static Dictionary<string, int> ReadEuBranches(Stream stream)
    {
        using var reader = Open(stream);
        var header = reader.ReadLine() ?? throw new InvalidDataException("ONRC OD_SUCURSALE_ALTE_STATE_MEMBRE is empty.");
        var column = Columns(header, ["COD_INMATRICULARE"], "OD_SUCURSALE_ALTE_STATE_MEMBRE")[0];
        var branches = new Dictionary<string, int>(StringComparer.Ordinal);
        while (reader.ReadLine() is { } line)
        {
            var cells = line.Split(Separator);
            if (cells.Length > column && cells[column].Trim() is { Length: > 0 } code)
            {
                branches[code] = branches.GetValueOrDefault(code) + 1;
            }
        }

        return branches;
    }
}
