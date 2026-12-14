using System.Globalization;
using System.IO.Compression;
using System.Xml;
using System.Xml.Linq;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// Minimal reader for the first worksheet of an .xlsx file (Office Open XML), returning every row as text cells.
/// Handles shared strings (including rich-text runs), inline strings, numbers and booleans; formulas are read as
/// their cached value. Enough for the tabular open-data files we ingest, with no third-party dependency. A shared-string
/// cell whose index is not a number or is outside the shared-string table throws an <see cref="XlsxFormatException"/>
/// naming the sheet and cell, instead of silently giving the index as text.
/// </summary>
public static class XlsxReader
{
    private static readonly XNamespace Main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static readonly XNamespace OfficeRel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static readonly XNamespace PackageRel = "http://schemas.openxmlformats.org/package/2006/relationships";

    /// <summary>Rows of the first sheet; each row is as wide as its last non-empty cell, gaps are empty strings.</summary>
    /// <exception cref="XlsxFormatException">A shared-string cell has a bad index.</exception>
    public static IReadOnlyList<string[]> ReadFirstSheet(byte[] xlsx)
    {
        using var zip = new ZipArchive(new MemoryStream(xlsx), ZipArchiveMode.Read);
        var shared = ReadSharedStrings(zip);
        var (name, path) = FirstSheet(zip);
        var sheet = Load(zip, path) ?? throw new InvalidDataException("Workbook has no worksheet.");

        return sheet.Descendants(Main + "row").Select(row => RowValues(row, shared, name, xlsx)).ToList();
    }

    /// <summary>The number of worksheets in the workbook at <paramref name="path"/>.</summary>
    public static int SheetCount(string path)
    {
        using var zip = ZipFile.OpenRead(path);
        return Sheets(zip).Count;
    }

    /// <summary>
    /// Streams the rows of one worksheet (workbook order) of the .xlsx file at <paramref name="path"/>, row by row:
    /// for large files (exam results: 30 MB, 130 000 rows of 50 columns) that would not fit in memory as a document.
    /// Rows are as in <see cref="ReadFirstSheet"/>.
    /// </summary>
    /// <exception cref="XlsxFormatException">A shared-string cell has a bad index.</exception>
    public static IEnumerable<string[]> StreamRows(string path, int sheetIndex = 0)
    {
        using var zip = ZipFile.OpenRead(path);
        var sheets = Sheets(zip);
        if (sheetIndex < 0 || sheetIndex >= sheets.Count)
        {
            throw new ArgumentOutOfRangeException(nameof(sheetIndex), $"The workbook has {sheets.Count} sheet(s).");
        }

        var shared = StreamSharedStrings(zip);
        var (name, sheetPath) = sheets[sheetIndex];
        var entry = zip.GetEntry(sheetPath) ?? throw new InvalidDataException($"Worksheet {sheetPath} is missing.");
        using var stream = entry.Open();
        using var reader = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
        reader.MoveToContent();
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "row" && reader.NamespaceURI == Main.NamespaceName)
            {
                yield return RowValues((XElement)XNode.ReadFrom(reader), shared, name, path);
            }
            else
            {
                reader.Read();
            }
        }
    }

    /// <summary>One row's cells by column; each row is as wide as its last non-empty cell, gaps are empty strings.</summary>
    private static string[] RowValues(XElement row, List<string> shared, string sheet, object? origin = null)
    {
        var cells = new SortedDictionary<int, string>();
        var next = 0;
        foreach (var cell in row.Elements(Main + "c"))
        {
            var reference = (string?)cell.Attribute("r");
            var column = reference is null ? next : ColumnIndex(reference);
            cells[column] = CellText(cell, shared, sheet, reference ?? ColumnName(column) + (string?)row.Attribute("r"), origin);
            next = column + 1;
        }

        var values = new string[cells.Count == 0 ? 0 : cells.Keys.Max() + 1];
        Array.Fill(values, "");
        foreach (var (column, text) in cells)
        {
            values[column] = text;
        }

        return values;
    }

    private static List<string> StreamSharedStrings(ZipArchive zip)
    {
        var strings = new List<string>();
        var entry = zip.GetEntry("xl/sharedStrings.xml");
        if (entry is null)
        {
            return strings;
        }

        using var stream = entry.Open();
        using var reader = XmlReader.Create(stream, new XmlReaderSettings { DtdProcessing = DtdProcessing.Prohibit });
        reader.MoveToContent();
        while (!reader.EOF)
        {
            if (reader.NodeType == XmlNodeType.Element && reader.LocalName == "si" && reader.NamespaceURI == Main.NamespaceName)
            {
                var si = (XElement)XNode.ReadFrom(reader);
                strings.Add(string.Concat(si.Descendants(Main + "t").Select(t => t.Value)));
            }
            else
            {
                reader.Read();
            }
        }

        return strings;
    }

    /// <summary>The worksheets (name and path) in workbook order, resolved through the workbook relationships.</summary>
    private static List<(string Name, string Path)> Sheets(ZipArchive zip)
    {
        var workbook = Load(zip, "xl/workbook.xml");
        var rels = Load(zip, "xl/_rels/workbook.xml.rels");
        var targets = rels?.Root?.Elements(PackageRel + "Relationship")
            .ToDictionary(r => (string?)r.Attribute("Id") ?? "", r => (string?)r.Attribute("Target") ?? "", StringComparer.Ordinal)
            ?? [];
        var paths = new List<(string Name, string Path)>();
        foreach (var sheet in workbook?.Descendants(Main + "sheet") ?? [])
        {
            var relId = (string?)sheet.Attribute(OfficeRel + "id") ?? "";
            if (targets.TryGetValue(relId, out var target) && target.Length > 0)
            {
                paths.Add(((string?)sheet.Attribute("name") ?? "", target.StartsWith('/') ? target.TrimStart('/') : "xl/" + target));
            }
        }

        return paths.Count > 0 ? paths : [("#1", "xl/worksheets/sheet1.xml")];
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

    /// <summary>0 → "A", 25 → "Z", 26 → "AA".</summary>
    public static string ColumnName(int columnIndex)
    {
        var name = "";
        for (var n = columnIndex + 1; n > 0; n = (n - 1) / 26)
        {
            name = (char)('A' + ((n - 1) % 26)) + name;
        }

        return name;
    }

    private static string CellText(XElement cell, List<string> shared, string sheet, string reference, object? origin)
    {
        var type = (string?)cell.Attribute("t");
        if (type == "inlineStr")
        {
            return string.Concat(cell.Descendants(Main + "t").Select(t => t.Value));
        }

        var value = cell.Element(Main + "v")?.Value ?? "";
        return type switch
        {
            "s" when value.Length == 0 => "",
            "s" when int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var i) && i >= 0 && i < shared.Count => shared[i],
            "s" => throw new XlsxFormatException(sheet, reference, value, shared.Count, origin),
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

    /// <summary>The name and path of the first sheet listed in the workbook, resolved through the workbook relationships.</summary>
    private static (string Name, string Path) FirstSheet(ZipArchive zip)
    {
        var workbook = Load(zip, "xl/workbook.xml");
        var first = workbook?.Descendants(Main + "sheet").FirstOrDefault();
        var name = (string?)first?.Attribute("name") ?? "#1";
        var relId = (string?)first?.Attribute(OfficeRel + "id");
        var rels = Load(zip, "xl/_rels/workbook.xml.rels");
        var target = (string?)rels?.Root?.Elements(PackageRel + "Relationship")
            .FirstOrDefault(r => (string?)r.Attribute("Id") == relId)?.Attribute("Target");
        if (target is null)
        {
            return (name, "xl/worksheets/sheet1.xml");
        }

        return (name, target.StartsWith('/') ? target.TrimStart('/') : "xl/" + target);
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
