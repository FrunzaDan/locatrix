using System.Globalization;
using System.Text;
using ExcelDataReader;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>One worksheet: its name and its rows as text cells.</summary>
public sealed record Worksheet(string Name, IReadOnlyList<string[]> Rows);

/// <summary>
/// Reads every worksheet of a legacy Excel 97–2003 workbook (.xls, BIFF8) or an .xlsx through ExcelDataReader (MIT).
/// Some publishers give tables only as .xls (for example Romania's INS, some census tables), which <see cref="XlsxReader"/> cannot read. Numbers are written with the
/// invariant culture ("R" round-trip format), so they parse back exactly; empty cells are empty strings. An .xls with a
/// defect ExcelDataReader reads on silently (a shared-string index outside the table, a truncated record or sheet) throws
/// an <see cref="XlsFormatException"/> naming the sheet and cell or the record offset (<see cref="BiffValidator"/>). An
/// .xls that also holds an Excel 95 copy of its sheets is read from the whole one (<see cref="CompoundFile.WithoutExcel95Copy"/>).
/// </summary>
public static class XlsReader
{
    /// <param name="workbook">The file's bytes.</param>
    /// <exception cref="XlsFormatException">An .xls has a defect the reader would otherwise pass over.</exception>
    /// <param name="maxRowsPerSheet">Read at most this many rows of each sheet (the rest is skipped, not kept in memory).</param>
    public static IReadOnlyList<Worksheet> ReadSheets(byte[] workbook, int maxRowsPerSheet = int.MaxValue)
    {
        // BIFF workbooks name a Windows code page (1252 in Romania's INS files, for example); .NET only ships UTF encodings without this provider.
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        BiffValidator.Validate(workbook);

        using var stream = new MemoryStream(CompoundFile.WithoutExcel95Copy(workbook), writable: false);
        using var reader = ExcelReaderFactory.CreateReader(stream);
        var sheets = new List<Worksheet>();
        do
        {
            var rows = new List<string[]>();
            while (rows.Count < maxRowsPerSheet && reader.Read())
            {
                var cells = new string[reader.FieldCount];
                for (var i = 0; i < cells.Length; i++)
                {
                    cells[i] = reader.GetValue(i) switch
                    {
                        null => "",
                        double d => d.ToString("R", CultureInfo.InvariantCulture),
                        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
                        var v => v.ToString() ?? "",
                    };
                }

                rows.Add(cells);
            }

            sheets.Add(new Worksheet(reader.Name, rows));
        }
        while (reader.NextResult());

        return sheets;
    }
}
