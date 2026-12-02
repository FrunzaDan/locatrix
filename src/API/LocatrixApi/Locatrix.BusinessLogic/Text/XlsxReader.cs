using System.Globalization;
using System.IO.Compression;
using System.Xml.Linq;

namespace Locatrix.BusinessLogic.Text;

/// <summary>
/// Minimal reader for the first worksheet of an .xlsx file (Office Open XML), returning every row as text cells.
/// Handles shared strings (including rich-text runs), inline strings, numbers and booleans; formulas are read as
/// their cached value. Enough for the tabular open-data files we ingest, with no third-party dependency.
/// </summary>
public static class XlsxReader
{
    private static readonly XNamespace Main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace OfficeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace PackageRel = "http://schemas.openxmlformats.org/package/2006/relationships";

    /// <summary>Rows of the first sheet; each row is as wide as its last non-empty cell, gaps are empty strings.</summary>
    public static IReadOnlyList<string[]> ReadFirstSheet(byte[] xlsx)
    {
        using var zip = new ZipArchive(new MemoryStream(xlsx), ZipArchiveMode.Read);
        var shared = ReadSharedStrings(zip);
        var sheet = Load(zip, FirstSheetPath(zip)) ?? throw new InvalidDataException("Workbook has no worksheet.");

        var rows = new List<string[]>();
        foreach (var row in sheet.Descendants(Main + "row"))
        {
            var cells = new SortedDictionary<int, string>();
            var next = 0;
            foreach (var cell in row.Elements(Main + "c"))
            {
                var reference = (string?)cell.Attribute("r");
                var column = reference is null ? next : ColumnIndex(reference);
                cells[column] = CellText(cell, shared);
                next = column + 1;
            }

            var values = new string[cells.Count == 0 ? 0 : cells.Keys.Max() + 1];
            Array.Fill(values, "");
            foreach (var (column, text) in cells)
            {
                values[column] = text;
            }

            rows.Add(values);
        }

        return rows;
    }

    /// <summary>"A1" → 0, "Z9" → 25, "AA10" → 26.</summary>
    public static int ColumnIndex(string cellReference)
    {
        var index = 0;
        foreach (var ch in cellReference)
        {
            if (ch is < 'A' or > 'Z')
            {
                break;
            }

            index = (index * 26) + (ch - 'A' + 1);
        }

        return index - 1;
    }

    private static string CellText(XElement cell, List<string> shared)
    {
        var type = (string?)cell.Attribute("t");
        if (type == "inlineStr")
        {
            return string.Concat(cell.Descendants(Main + "t").Select(t => t.Value));
        }

        var value = cell.Element(Main + "v")?.Value ?? "";
        return type switch
        {
            "s" when int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var i) && i >= 0 && i < shared.Count => shared[i],
            "b" => value == "1" ? "TRUE" : "FALSE",
            _ => value,
        };
    }

    private static List<string> ReadSharedStrings(ZipArchive zip)
    {
        var doc = Load(zip, "xl/sharedStrings.xml");
        return doc is null
            ? []
            : doc.Root!.Elements(Main + "si").Select(si => string.Concat(si.Descendants(Main + "t").Select(t => t.Value))).ToList();
    }

    /// <summary>The first sheet listed in the workbook, resolved through the workbook relationships.</summary>
    private static string FirstSheetPath(ZipArchive zip)
    {
        var workbook = Load(zip, "xl/workbook.xml");
        var relId = (string?)workbook?.Descendants(Main + "sheet").FirstOrDefault()?.Attribute(OfficeRel + "id");
        var rels = Load(zip, "xl/_rels/workbook.xml.rels");
        var target = (string?)rels?.Root?.Elements(PackageRel + "Relationship")
            .FirstOrDefault(r => (string?)r.Attribute("Id") == relId)?.Attribute("Target");
        if (target is null)
        {
            return "xl/worksheets/sheet1.xml";
        }

        return target.StartsWith('/') ? target.TrimStart('/') : "xl/" + target;
    }

    private static XDocument? Load(ZipArchive zip, string path)
    {
        var entry = zip.GetEntry(path);
        if (entry is null)
        {
            return null;
        }

        using var stream = entry.Open();
        return XDocument.Load(stream);
    }
}
