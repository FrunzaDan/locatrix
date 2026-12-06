using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// The tables of a Ministry of Education file, whatever its format: the sheets of an .xlsx workbook, the first table
/// of an .ods file, or a delimited text (UTF-8 or UTF-16 with a byte-order mark; tab, semicolon or comma). Every table
/// is streamed row by row; the caller looks for its header in each in turn.
/// </summary>
public static class ExamTables
{
    /// <summary>The file formats read, in order of preference when a package offers several.</summary>
    public static readonly string[] Extensions = [".xlsx", ".csv", ".ods"];

    public static IEnumerable<IEnumerable<string[]>> Read(string path)
    {
        if (IsZip(path))
        {
            if (OdsReader.IsOds(path))
            {
                yield return OdsReader.StreamRows(path);
                yield break;
            }

            for (var sheet = 0; sheet < XlsxReader.SheetCount(path); sheet++)
            {
                yield return XlsxReader.StreamRows(path, sheet);
            }

            yield break;
        }

        yield return ReadDelimited(path);
    }

    /// <summary>
    /// A delimited text. Comma-separated files of 2016–2017 write numbers unquoted with a decimal comma ("6,31"), so a
    /// row has more fields than the header; such rows are realigned by <see cref="Realign"/>.
    /// </summary>
    public static IEnumerable<string[]> ReadDelimited(string path)
    {
        string header;
        using (var probe = new StreamReader(path, Encoding.UTF8, detectEncodingFromByteOrderMarks: true))
        {
            header = probe.ReadLine() ?? "";
        }

        var delimiter = CsvReader.SniffDelimiter(header);
        using var reader = new StreamReader(path, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
        var width = -1;
        foreach (var record in CsvReader.Stream(reader, delimiter))
        {
            if (width < 0)
            {
                width = record.Fields.Length;
                yield return record.Fields;
                continue;
            }

            yield return delimiter == ',' && record.Fields.Length > width ? Realign(record, width) : record.Fields;
        }
    }

    /// <summary>
    /// A comma-separated row whose unquoted decimal numbers were split at their decimal comma, realigned to the header's
    /// <paramref name="width"/>: the leading fields up to the first two unquoted fields in a row after the first (text is
    /// quoted, and a single unquoted field between two quoted ones is one whole value, such as the school number of the 2015
    /// session 2 file, so these are in place) and, at the end, the last quoted field as the last-but-one column with the unquoted fields after it
    /// joined back as the last column ("…,"Promovat",6,31" → STATUS "Promovat", Medie "6,31"). The columns in between
    /// cannot be split reliably and are left empty; so is the end when more than one number follows the last quoted field.
    /// </summary>
    public static string[] Realign(CsvRecord record, int width)
    {
        var row = new string[width];
        Array.Fill(row, "");
        var fields = record.Fields;
        var lead = 1;
        while (lead < fields.Length
               && (record.Quoted[lead] || (lead + 1 < fields.Length && record.Quoted[lead - 1] && record.Quoted[lead + 1])))
        {
            lead++;
        }

        Array.Copy(fields, row, Math.Min(lead, width));
        var lastQuoted = Array.LastIndexOf(record.Quoted, true);
        if (width >= 2 && lastQuoted >= lead && fields.Length - lastQuoted - 1 <= 2)
        {
            row[width - 2] = fields[lastQuoted];
            row[width - 1] = string.Join(',', fields[(lastQuoted + 1)..]);
        }

        return row;
    }

    private static bool IsZip(string path)
    {
        Span<byte> magic = stackalloc byte[2];
        using var stream = File.OpenRead(path);
        return stream.Read(magic) == 2 && magic[0] == (byte)'P' && magic[1] == (byte)'K';
    }
}
