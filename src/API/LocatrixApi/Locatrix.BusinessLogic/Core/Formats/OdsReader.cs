using System.IO.Compression;
using System.Text;
using System.Xml;
using System.Xml.Linq;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Minimal streaming reader for the first table of an OpenDocument spreadsheet (.ods): the rows of
/// <c>content.xml</c>, read one at a time, so a 300 MB sheet (Evaluarea Națională 2017) never sits in memory.
/// Numbers are read from <c>office:value</c>, text from the cell's paragraphs (<c>text:s</c> spaces included);
/// repeated cells and rows are expanded, empty trailing cells dropped. No third-party dependency.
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
        using var zip = ZipFile.OpenRead(path);
        var entry = zip.GetEntry("content.xml") ?? throw new InvalidDataException("Not an OpenDocument file: no content.xml.");
        using var stream = entry.Open();
        using var reader = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
        reader.MoveToContent();
        var tables = 0;
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.NamespaceURI == Table.NamespaceName && reader.LocalName == "table")
            {
                if (++tables > 1)
                {
                    yield break;
                }

                reader.Read();
            }
            else if (reader.NodeType == XmlNodeType.Element && reader.NamespaceURI == Table.NamespaceName && reader.LocalName == "table-row")
            {
                var row = (XElement)XNode.ReadFrom(reader);
                var values = RowValues(row);
                if (values.Length == 0)
                {
                    continue;
                }

                var repeat = Math.Min(Repeat(row, "number-rows-repeated"), MaxRepeat);
                for (var i = 0; i < repeat; i++)
                {
                    yield return values;
                }
            }
            else
            {
                reader.Read();
            }
        }
    }

    private static string[] RowValues(XElement row)
    {
        var values = new List<string>();
        var pending = 0;
        foreach (var cell in row.Elements())
        {
            if (cell.Name != Table + "table-cell" && cell.Name != Table + "covered-table-cell")
            {
                continue;
            }

            var text = CellText(cell);
            var repeat = Repeat(cell, "number-columns-repeated");
            if (text.Length == 0)
            {
                pending += repeat;
                continue;
            }

            for (; pending > 0; pending--)
            {
                values.Add("");
            }

            for (var i = 0; i < Math.Min(repeat, MaxRepeat); i++)
            {
                values.Add(text);
            }
        }

        return [.. values];
    }

    private static string CellText(XElement cell)
    {
        var type = (string?)cell.Attribute(Office + "value-type");
        if (type is "float" or "percentage" or "currency" && (string?)cell.Attribute(Office + "value") is { } number)
        {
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

    private static int Repeat(XElement element, string attribute) =>
        Math.Max(1, (int?)element.Attribute(Table + attribute) ?? 1);
}
