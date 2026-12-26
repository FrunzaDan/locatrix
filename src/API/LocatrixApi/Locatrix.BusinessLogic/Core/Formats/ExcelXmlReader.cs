using System.Globalization;
using System.Xml;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Reads "XML Spreadsheet 2003" workbooks (<c>&lt;?mso-application progid="Excel.Sheet"?&gt;</c>), which some ministries publish as
/// ".xml". Rows come one by one, blank cells as "", as <see cref="XlsxReader.StreamRows"/> gives them.
/// </summary>
public static class ExcelXmlReader
{
    private const string Ss = "urn:schemas-microsoft-com:office:spreadsheet";

    /// <summary>The rows of the worksheet named <paramref name="sheet"/> (in any case); none when there is no such sheet.</summary>
    public static IEnumerable<string[]> StreamRows(string path, string sheet)
    {
        using var stream = File.OpenRead(path);
        foreach (var row in StreamRows(stream, sheet))
        {
            yield return row;
        }
    }

    public static IEnumerable<string[]> StreamRows(Stream stream, string sheet) =>
        StreamSheets(stream).Where(r => string.Equals(r.Sheet.Trim(), sheet, StringComparison.OrdinalIgnoreCase)).Select(r => r.Row);

    /// <summary>Every row of the workbook with the name of its worksheet, in the file's order.</summary>
    public static IEnumerable<(string Sheet, string[] Row)> StreamSheets(Stream stream)
    {
        ArgumentNullException.ThrowIfNull(stream);
        using var reader = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit, IgnoreWhitespace = false });
        var sheet = "";
        while (reader.Read())
        {
            if (reader.NodeType != XmlNodeType.Element || reader.NamespaceURI != Ss)
            {
                continue;
            }

            if (reader.LocalName == "Worksheet")
            {
                sheet = reader.GetAttribute("Name", Ss) ?? "";
            }
            else if (reader.LocalName == "Row")
            {
                using var row = reader.ReadSubtree();
                yield return (sheet, Cells(row));
            }
        }
    }

    private static string[] Cells(XmlReader row)
    {
        var cells = new List<string>();
        int across = 0, cell = 0;
        while (row.Read())
        {
            if (row.NamespaceURI != Ss || row.NodeType != XmlNodeType.Element)
            {
                continue;
            }

            if (row.LocalName == "Cell")
            {
                cell = row.Depth;
                // A cell may name its column (from 1) when blank cells before it are left out, and may span the next ones.
                var column = int.TryParse(row.GetAttribute("Index", Ss), NumberStyles.None, CultureInfo.InvariantCulture, out var index) ? index : cells.Count + across + 1;
                while (cells.Count < column)
                {
                    cells.Add("");
                }

                across = int.TryParse(row.GetAttribute("MergeAcross", Ss), NumberStyles.None, CultureInfo.InvariantCulture, out var merged) ? merged : 0;
            }
            else if (row.LocalName == "Data" && cells.Count > 0 && row.Depth == cell + 1)
            {
                // Deeper data is a comment on the cell (with its author's name), never read.
                using var data = row.ReadSubtree();
                var text = new System.Text.StringBuilder();
                while (data.Read())
                {
                    if (data.NodeType is XmlNodeType.Text or XmlNodeType.CDATA or XmlNodeType.Whitespace or XmlNodeType.SignificantWhitespace)
                    {
                        text.Append(data.Value);
                    }
                }

                cells[^1] = text.ToString().Trim();
            }
        }

        return [.. cells];
    }
}
