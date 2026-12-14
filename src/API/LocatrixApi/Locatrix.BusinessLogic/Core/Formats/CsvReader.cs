using System.Text;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Minimal RFC-4180-style CSV reader (quoted fields, configurable delimiter). No external dependency. Strict about
/// the one defect that would otherwise hide data: a quoted field that never closes throws a
/// <see cref="CsvFormatException"/> naming where it opened, instead of turning the rest of the input into one field.
/// </summary>
public static class CsvReader
{
    /// <summary>Every record of <paramref name="content"/>, as in <see cref="Stream"/>.</summary>
    /// <exception cref="CsvFormatException">A quoted field never closes.</exception>
    public static IReadOnlyList<string[]> Parse(string content, char delimiter)
    {
        ArgumentNullException.ThrowIfNull(content);
        using var reader = new StringReader(content);
        return Stream(reader, delimiter).Select(record => record.Fields).ToList();
    }

    /// <summary>
    /// Streams the records of a delimited text, one at a time (for files too large to hold as rows), with whether each
    /// field was quoted. Quoted fields may hold the delimiter and line breaks; blank lines give a record of one empty field.
    /// </summary>
    /// <exception cref="CsvFormatException">A quoted field never closes (thrown when the end of the input is reached).</exception>
    public static IEnumerable<CsvRecord> Stream(TextReader reader, char delimiter)
    {
        ArgumentNullException.ThrowIfNull(reader);
        var fields = new List<string>();
        var quoted = new List<bool>();
        var field = new StringBuilder();
        var inQuotes = false;
        var wasQuoted = false;

        // Position, for the error message: the record (1-based), the physical line (1-based) and the character offset
        // (0-based) of the character just read, and those of the quote that opened the current quoted field.
        var record = 1;
        var line = 1;
        var offset = -1L;
        var quoteRecord = 0;
        var quoteLine = 0;
        var quoteOffset = 0L;

        int c;
        while ((c = reader.Read()) >= 0)
        {
            offset++;
            if (inQuotes)
            {
                if (c == '"')
                {
                    if (reader.Peek() == '"')
                    {
                        field.Append('"');
                        reader.Read();
                        offset++;
                    }
                    else
                    {
                        inQuotes = false;
                    }
                }
                else
                {
                    if (c == '\n' || (c == '\r' && reader.Peek() != '\n'))
                    {
                        line++;
                    }

                    field.Append((char)c);
                }

                continue;
            }

            if (c == '"' && field.Length == 0)
            {
                inQuotes = true;
                wasQuoted = true;
                (quoteRecord, quoteLine, quoteOffset) = (record, line, offset);
            }
            else if (c == delimiter)
            {
                EndField();
            }
            else if (c is '\r' or '\n')
            {
                if (c == '\r' && reader.Peek() == '\n')
                {
                    reader.Read();
                    offset++;
                }

                EndField();
                yield return new CsvRecord([.. fields], [.. quoted]);
                fields.Clear();
                quoted.Clear();
                record++;
                line++;
            }
            else
            {
                field.Append((char)c);
            }
        }

        if (inQuotes)
        {
            throw new CsvFormatException(quoteRecord, quoteLine, quoteOffset);
        }

        if (field.Length > 0 || fields.Count > 0)
        {
            EndField();
            yield return new CsvRecord([.. fields], [.. quoted]);
        }

        void EndField()
        {
            fields.Add(field.ToString());
            quoted.Add(wasQuoted);
            field.Clear();
            wasQuoted = false;
        }
    }

    /// <summary>The delimiter of a header line: tab, else semicolon, else comma.</summary>
    public static char SniffDelimiter(string headerLine) =>
        headerLine.Contains('\t', StringComparison.Ordinal) ? '\t' : headerLine.Contains(';', StringComparison.Ordinal) ? ';' : ',';
}

/// <summary>One record of a delimited text: its fields and, for each, whether it was quoted.</summary>
public sealed record CsvRecord(string[] Fields, bool[] Quoted);
