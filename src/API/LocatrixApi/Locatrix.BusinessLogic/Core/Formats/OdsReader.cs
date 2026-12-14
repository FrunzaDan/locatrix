using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Minimal streaming reader for the first table of an OpenDocument spreadsheet (.ods): the rows of
/// <c>content.xml</c>, read one at a time, so a 300 MB sheet (Evaluarea Națională 2017) never sits in memory.
/// Numbers are read from <c>office:value</c>, text from the cell's paragraphs (<c>text:s</c> spaces included);
/// repeated cells and rows are expanded, empty trailing cells dropped. No third-party dependency. Strict where the format
/// allows a silent defect: malformed or cut-off XML, a non-numeric <c>office:value</c>, a bad repeat count, and non-empty
/// cells or rows repeated more than <c>MaxRepeat</c> times (they would be cut short) throw an <see cref="OdsFormatException"/>
/// naming the row and cell.
/// </summary>
public static class OdsReader
{
    private static readonly XNamespace Table = "urn:oasis:names:tc:opendocument:xmlns:table:1.0";
    private static readonly XNamespace Office = "urn:oasis:names:tc:opendocument:xmlns:office:1.0";
    private static readonly XNamespace TextNs = "urn:oasis:names:tc:opendocument:xmlns:text:1.0";

    /// <summary>A guard against expanding the thousands of blank repeated rows and columns spreadsheets end with.</summary>
    private const int MaxRepeat = 1000;

    /// <summary>Whether the zip archive at <paramref name="path"/> is an OpenDocument file (it has a <c>content.xml</c>).</summary>
    public static bool IsOds(string path)
    {
        using var zip = ZipFile.OpenRead(path);
        return zip.GetEntry("content.xml") is not null;
    }

    /// <summary>The non-empty rows of the first table; each row is as wide as its last non-empty cell.</summary>
    public static IEnumerable<string[]> StreamRows(string path)
    {
        using var zip = OpenZip(path);
        var entry = zip.GetEntry("content.xml") ?? throw new OdsFormatException("Not an OpenDocument file: no content.xml", path);
        using var stream = entry.Open();
        using var reader = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
        Xml(path, 0, () => reader.MoveToContent());
        var tables = 0;
        var rowNumber = 0;
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.NamespaceURI == Table.NamespaceName && reader.LocalName == "table")
            {
                if (++tables > 1)
                {
                    yield break;
                }

                Xml(path, rowNumber, () => reader.Read());
            }
            else if (reader.NodeType == XmlNodeType.Element && reader.NamespaceURI == Table.NamespaceName && reader.LocalName == "table-row")
            {
                var row = Xml(path, rowNumber, () => (XElement)XNode.ReadFrom(reader));
                var first = rowNumber + 1;
                var repeat = Repeat(row, "number-rows-repeated", path, first, null);
                rowNumber += repeat;
                var values = RowValues(row, path, first);
                if (values.Length == 0)
                {
                    continue;
                }

                if (repeat > MaxRepeat)
                {
                    throw new OdsFormatException($"A non-empty row is repeated {repeat} times, more than the {MaxRepeat} the reader expands", path, first);
                }

                for (var i = 0; i < repeat; i++)
                {
                    yield return values;
                }
            }
            else
            {
                Xml(path, rowNumber, () => reader.Read());
            }
        }
    }

    private static ZipArchive OpenZip(string path)
    {
        try
        {
            return ZipFile.OpenRead(path);
        }
        catch (InvalidDataException ex)
        {
            throw new OdsFormatException($"Not a readable OpenDocument file: {ex.Message}", path);
        }
    }

    /// <summary>Runs an XML read, giving malformed or cut-off XML as an <see cref="OdsFormatException"/> after row <paramref name="row"/>.</summary>
    private static T Xml<T>(string path, int row, Func<T> read)
    {
        try
        {
            return read();
        }
        catch (Exception ex) when (ex is XmlException or InvalidDataException)
        {
            var line = ex is XmlException { LineNumber: > 0 } xml ? $", XML line {xml.LineNumber}" : "";
            throw new OdsFormatException($"Malformed or cut-off content.xml after row {row}{line}: {ex.Message}", path);
        }
    }

    private static void Xml(string path, int row, Action read) => Xml(path, row, () =>
    {
        read();
        return 0;
    });

    private static string[] RowValues(XElement row, string path, int rowNumber)
    {
        var values = new List<string>();
        var pending = 0;
        var column = 0;
        foreach (var cell in row.Elements())
        {
            if (cell.Name != Table + "table-cell" && cell.Name != Table + "covered-table-cell")
            {
                continue;
            }

            var reference = XlsxReader.ColumnName(column) + rowNumber.ToString(System.Globalization.CultureInfo.InvariantCulture);
            var text = CellText(cell, path, rowNumber, reference);
            var repeat = Repeat(cell, "number-columns-repeated", path, rowNumber, reference);
            column += repeat;
            if (text.Length == 0)
            {
                pending += repeat;
                continue;
            }

            for (; pending > 0; pending--)
            {
                values.Add("");
            }

            if (repeat > MaxRepeat)
            {
                throw new OdsFormatException($"A non-empty cell is repeated {repeat} times, more than the {MaxRepeat} the reader expands", path, rowNumber, reference);
            }

            for (var i = 0; i < repeat; i++)
            {
                values.Add(text);
            }
        }

        return [.. values];
    }

    private static string CellText(XElement cell, string path, int row, string reference)
    {
        var type = (string?)cell.Attribute(Office + "value-type");
        if (type is "float" or "percentage" or "currency" && (string?)cell.Attribute(Office + "value") is { } number)
        {
            if (!Locatrix.BusinessLogic.Core.Text.Numbers.TryParseFinite(number, out _))
            {
                throw new OdsFormatException($"A {type} cell has the non-numeric value '{number}'", path, row, reference);
            }

            return number;
        }

        var paragraphs = cell.Elements(TextNs + "p").Select(ParagraphText);
        return string.Join("\n", paragraphs);
    }

    private static string ParagraphText(XElement paragraph)
    {
        var sb = new StringBuilder();
        foreach (var node in paragraph.Nodes())
        {
            switch (node)
            {
                case XText text:
                    sb.Append(text.Value);
                    break;
                case XElement { Name.LocalName: "s" } space:
                    sb.Append(' ', (int?)space.Attribute(TextNs + "c") ?? 1);
                    break;
                case XElement { Name.LocalName: "tab" }:
                    sb.Append('\t');
                    break;
                case XElement { Name.LocalName: "line-break" }:
                    sb.Append('\n');
                    break;
                case XElement element:
                    sb.Append(ParagraphText(element));
                    break;
            }
        }

        return sb.ToString();
    }

    private static int Repeat(XElement element, string attribute, string path, int row, string? cell)
    {
        if (element.Attribute(Table + attribute)?.Value is not { } text)
        {
            return 1;
        }

        return int.TryParse(text, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var count) && count >= 1
            ? count
            : throw new OdsFormatException($"table:{attribute} is '{text}', not a positive whole number", path, row, cell);
    }
}
