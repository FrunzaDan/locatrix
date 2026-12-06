using System.Text;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>Minimal RFC-4180-style CSV reader (quoted fields, configurable delimiter). No external dependency.</summary>
public static class CsvReader
{
    public static IReadOnlyList<string[]> Parse(string content, char delimiter)
    {
        ArgumentNullException.ThrowIfNull(content);
        var rows = new List<string[]>();
        var fields = new List<string>();
        var field = new StringBuilder();
        var inQuotes = false;

        for (var i = 0; i < content.Length; i++)
        {
            var c = content[i];
            if (inQuotes)
            {
                if (c == '"')
                {
                    if (i + 1 < content.Length && content[i + 1] == '"')
                    {
                        field.Append('"');
                        i++;
                    }
                    else
                    {
                        inQuotes = false;
                    }
                }
                else
                {
                    field.Append(c);
                }
                continue;
            }

            if (c == '"' && field.Length == 0)
            {
                inQuotes = true;
            }
            else if (c == delimiter)
            {
                fields.Add(field.ToString());
                field.Clear();
            }
            else if (c is '\r' or '\n')
            {
                if (c == '\r' && i + 1 < content.Length && content[i + 1] == '\n')
                {
                    i++;
                }
                fields.Add(field.ToString());
                field.Clear();
                rows.Add([.. fields]);
                fields.Clear();
            }
            else
            {
                field.Append(c);
            }
        }

        if (field.Length > 0 || fields.Count > 0)
        {
            fields.Add(field.ToString());
            rows.Add([.. fields]);
        }

        return rows;
    }

    /// <summary>
    /// Streams the records of a delimited text, one at a time (for files too large to hold as rows), with whether each
    /// field was quoted. Quoted fields may hold the delimiter and line breaks; blank lines give a record of one empty field.
    /// </summary>
    public static IEnumerable<CsvRecord> Stream(TextReader reader, char delimiter)
    {
        ArgumentNullException.ThrowIfNull(reader);
        var fields = new List<string>();
        var quoted = new List<bool>();
        var field = new StringBuilder();
        var inQuotes = false;
        var wasQuoted = false;
        int c;
        while ((c = reader.Read()) >= 0)
        {
            if (inQuotes)
            {
                if (c == '"')
                {
                    if (reader.Peek() == '"')
                    {
                        field.Append('"');
                        reader.Read();
                    }
                    else
                    {
                        inQuotes = false;
                    }
                }
                else
                {
                    field.Append((char)c);
                }

                continue;
            }

            if (c == '"' && field.Length == 0)
            {
                inQuotes = true;
                wasQuoted = true;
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
                }

                EndField();
                yield return new CsvRecord([.. fields], [.. quoted]);
                fields.Clear();
                quoted.Clear();
            }
            else
            {
                field.Append((char)c);
            }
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
