using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;

/// <summary>A column of ANPIS's monthly minimum guaranteed income (VMG) report.</summary>
public enum VmgColumn
{
    /// <summary>"Populaţie": the population ANPIS writes next to each county (not published, see the README).</summary>
    Population,

    /// <summary>"Beneficiari plătiţi": families and single persons paid for the month.</summary>
    Paid,

    /// <summary>"Beneficiari suspendaţi la sfârşit de lună": beneficiaries whose right is suspended at the end of the month.</summary>
    Suspended,

    /// <summary>"Suma totală plătită drepturi curente": lei paid for the month's current rights.</summary>
    AmountPaid,

    /// <summary>"Suma medie plătită drepturi curente": lei paid per beneficiary.</summary>
    AverageAmount,

    /// <summary>"Alte plăţi": other payments (arrears and corrections), negative in some months.</summary>
    OtherPayments,
}

/// <summary>One row of a monthly report: the county name as written and the values it has.</summary>
public sealed record VmgRow(string Name, IReadOnlyDictionary<VmgColumn, double> Values);

/// <summary>A month's report: its columns, its county rows and ANPIS's TOTAL row (only some 2022 files have one).</summary>
public sealed record VmgMonth(string Period, IReadOnlySet<VmgColumn> Columns, IReadOnlyList<VmgRow> Rows, VmgRow? Total);

/// <summary>A problem of a monthly file, for the build report.</summary>
public sealed record VmgProblem(string Code, string Message, bool Warning = true);

/// <summary>
/// Reads one monthly file of ANPIS's "Raport privind ajutorul social - Venitul Minim Garantat" (data.gov.ro package
/// <c>vmg</c>). Layouts verified on all 72 files (01/2018 – 12/2023, read 2026-12-06): ';' (2018 – 08/2022) or ','
/// (from 09/2022) delimiters; Windows-1250 or UTF-8; '.' thousands and ',' decimals with ';', ',' thousands (quoted,
/// "\"325,231\"") and '.' decimals with ','; negative "Alte plăţi" as "-6693" or "(1.662)"; a header split over two lines
/// inside quotes (2021); title lines, a numbering row ";;1;2;3", a TOTAL row and footnotes (02–08/2022); columns that
/// differ by month (see <see cref="VmgColumn"/>).
/// </summary>
public static class VmgReport
{
    /// <summary>Strict UTF-8 (without its BOM) when the bytes are valid UTF-8, else Windows-1250 (the older files).</summary>
    public static string Decode(byte[] bytes)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        try
        {
            return new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(bytes).TrimStart('﻿');
        }
        catch (DecoderFallbackException)
        {
            Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
            return Encoding.GetEncoding(1250).GetString(bytes);
        }
    }

    /// <summary>The delimiter of the header line ("Judeţ…"), or of the first data lines when there is no header: ';' or ','.</summary>
    public static char Delimiter(string content)
    {
        ArgumentNullException.ThrowIfNull(content);
        var lines = content.Split('\n').Where(l => !string.IsNullOrWhiteSpace(l)).ToList();
        var header = lines.FirstOrDefault(l => NameNormalizer.Key(l).StartsWith("JUDE", StringComparison.Ordinal));
        var sample = header is null ? string.Join('\n', lines.Take(10)) : header;
        return sample.Count(c => c == ';') >= sample.Count(c => c == ',') ? ';' : ',';
    }

    /// <summary>
    /// The file's data lines, cells trimmed and joined by '|': rows whose first cell is text and that have a digit after it.
    /// Two months with the same data lines are one file published twice (04/2019 repeats 04/2018).
    /// </summary>
    public static string DataLines(string content)
    {
        var rows = CsvReader.Parse(content, Delimiter(content));
        return string.Join('\n', rows
            .Where(r => r.Length > 1 && !string.IsNullOrWhiteSpace(r[0]) && !NameNormalizer.Key(r[0]).StartsWith("JUDE", StringComparison.Ordinal)
                        && r.Skip(1).Any(c => c.Any(char.IsAsciiDigit)))
            .Select(r => string.Join('|', r.Select(c => c.Trim()))));
    }

    /// <summary>
    /// A number as the file writes it: spaces trimmed, <paramref name="thousands"/> removed, the other separator read as
    /// the decimal point, "(x)" as −x. Null for an empty cell; false for text that is no number.
    /// </summary>
    public static bool TryParse(string cell, char thousands, out double? value)
    {
        ArgumentNullException.ThrowIfNull(cell);
        value = null;
        var text = cell.Trim().Replace(" ", "", StringComparison.Ordinal);
        if (text.Length == 0)
        {
            return true;
        }

        var negative = text.StartsWith('(') && text.EndsWith(')');
        if (negative)
        {
            text = text[1..^1];
        }

        var decimalMark = thousands == '.' ? ',' : '.';
        text = text.Replace(thousands.ToString(), "", StringComparison.Ordinal).Replace(decimalMark, '.');
        if (!Numbers.TryParseFinite(text, NumberStyles.AllowLeadingSign | NumberStyles.AllowDecimalPoint, out var number))
        {
            return false;
        }

        value = negative ? -number : number;
        return true;
    }

    /// <summary>The column a header cell names, or null for a column this report does not have.</summary>
    public static VmgColumn? ColumnOf(string header)
    {
        // Lost characters are written as '?' in some files ("Benefici ari pl?ti?i"): they are dropped before comparing.
        var key = NameNormalizer.Key(header).Replace("?", "", StringComparison.Ordinal);
        return key switch
        {
            _ when key.StartsWith("POPULA", StringComparison.Ordinal) => VmgColumn.Population,
            _ when key.Contains("SUSPEND", StringComparison.Ordinal) => VmgColumn.Suspended,
            _ when key.StartsWith("BENEFICIARI", StringComparison.Ordinal) => VmgColumn.Paid,
            _ when key.Contains("SUMA", StringComparison.Ordinal) && key.Contains("MEDIE", StringComparison.Ordinal) => VmgColumn.AverageAmount,
            _ when key.Contains("SUMA", StringComparison.Ordinal) && key.Contains("TOTAL", StringComparison.Ordinal) => VmgColumn.AmountPaid,
            _ when key.StartsWith("ALTE PL", StringComparison.Ordinal) => VmgColumn.OtherPayments,
            _ => null,
        };
    }

    /// <summary>
    /// Reads one month. Null (with a warning) when the file has no header, a column the report does not have (11/2018
    /// holds the child-raising allowance: "Medie zile prestaţie"), a column twice, or no beneficiaries or amount column.
    /// </summary>
    public static VmgMonth? Read(string content, string period, List<VmgProblem> problems)
    {
        ArgumentNullException.ThrowIfNull(problems);
        var delimiter = Delimiter(content);
        var thousands = delimiter == ';' ? '.' : ',';
        var rows = CsvReader.Parse(content, delimiter);
        var headerIndex = rows.ToList().FindIndex(r => r.Length > 1 && NameNormalizer.Key(r[0]).StartsWith("JUDE", StringComparison.Ordinal));
        if (headerIndex < 0)
        {
            problems.Add(new(IssueCodes.SourceSchemaChanged, $"{period}: no header row (\"Judeţ; Populaţie; …\"); the file is not read."));
            return null;
        }

        var columns = new Dictionary<int, VmgColumn>();
        var header = rows[headerIndex];
        for (var i = 1; i < header.Length; i++)
        {
            if (string.IsNullOrWhiteSpace(header[i]))
            {
                continue;
            }

            if (ColumnOf(header[i]) is not { } column)
            {
                problems.Add(new(IssueCodes.SourceSchemaChanged,
                    $"{period}: column '{header[i].Trim()}' is not a column of the VMG report (the file holds another benefit); the file is not read."));
                return null;
            }

            if (columns.ContainsValue(column))
            {
                problems.Add(new(IssueCodes.SourceSchemaChanged, $"{period}: two columns are {column}; the file is not read."));
                return null;
            }

            columns[i] = column;
        }

        // 04–07/2018: the rows have one value more than the header names (the average amount, without its heading), so
        // the last named column and those after it cannot be told apart: they are not read, the columns before are.
        var lastNamed = columns.Count == 0 ? 0 : columns.Keys.Max();
        var widest = rows.Skip(headerIndex + 1)
            .Where(r => r.Length > 0 && !string.IsNullOrWhiteSpace(r[0]))
            .Select(r => Enumerable.Range(1, r.Length - 1).LastOrDefault(i => !string.IsNullOrWhiteSpace(r[i])))
            .DefaultIfEmpty(0)
            .Max();
        if (widest > lastNamed && columns.Count > 0)
        {
            problems.Add(new(IssueCodes.SourceSchemaChanged,
                $"{period}: the rows have {widest} values, the header names {columns.Count} columns; '{header[lastNamed].Trim()}' and the values after it are not read (which value is which cannot be told)."));
            columns.Remove(lastNamed);
        }

        if (!columns.ContainsValue(VmgColumn.Paid) || !columns.ContainsValue(VmgColumn.AmountPaid))
        {
            problems.Add(new(IssueCodes.SourceSchemaChanged, $"{period}: no beneficiaries or amount paid column; the file is not read."));
            return null;
        }

        var result = new List<VmgRow>();
        VmgRow? total = null;
        foreach (var row in rows.Skip(headerIndex + 1).Where(r => r.Length > 0 && !string.IsNullOrWhiteSpace(r[0])))
        {
            var values = new Dictionary<VmgColumn, double>();
            var cells = 0;
            foreach (var (index, column) in columns)
            {
                var cell = index < row.Length ? row[index] : "";
                if (string.IsNullOrWhiteSpace(cell))
                {
                    continue;
                }

                cells++;
                var whole = column is VmgColumn.Population or VmgColumn.Paid or VmgColumn.Suspended;
                if (!TryParse(cell, thousands, out var value) || value is not { } number || (whole && (number < 0 || number != Math.Floor(number))))
                {
                    problems.Add(new(IssueCodes.ValueInvalid, $"{period}: '{cell.Trim()}' is not a valid {column} for '{row[0].Trim()}'; left out."));
                    continue;
                }

                values[column] = number;
            }

            if (cells == 0)
            {
                continue; // a title, legend or footnote line
            }

            var vmgRow = new VmgRow(row[0].Trim(), values);
            if (NameNormalizer.Key(row[0]) == "TOTAL")
            {
                total = vmgRow;
            }
            else
            {
                result.Add(vmgRow);
            }
        }

        return new VmgMonth(period, columns.Values.ToHashSet(), result, total);
    }
}
