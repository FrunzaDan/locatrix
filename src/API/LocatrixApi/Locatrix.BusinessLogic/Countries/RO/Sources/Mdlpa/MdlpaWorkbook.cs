using System.Globalization;
using System.Text;
using ExcelDataReader;
using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>One worksheet of an MDLPA workbook: its name, whether Excel hides it, and its rows as text cells.</summary>
public sealed record MdlpaSheet(string Name, bool Hidden, IReadOnlyList<string[]> Rows);

/// <summary>
/// Reads every worksheet of MDLPA's programme workbooks (.xls or .xlsx) through ExcelDataReader (MIT, already used by
/// <see cref="XlsReader"/>), keeping each sheet's visibility: MDLPA's PNRR payment files carry hidden, stale sheets
/// ("ANGAJAMENTE BUGETARE 2014", "ordonantare (2)") that must not be read as payments. Numbers are written with the
/// invariant culture ("R"), dates as <c>yyyy-MM-dd</c>, empty cells as empty strings.
/// </summary>
public static class MdlpaWorkbook
{
    public static IReadOnlyList<MdlpaSheet> Read(byte[] workbook)
    {
        ArgumentNullException.ThrowIfNull(workbook);
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        BiffValidator.Validate(workbook);
        using var stream = new MemoryStream(workbook, writable: false);
        using var reader = ExcelReaderFactory.CreateReader(stream);
        var sheets = new List<MdlpaSheet>();
        do
        {
            var rows = new List<string[]>();
            while (reader.Read())
            {
                var cells = new string[reader.FieldCount];
                for (var i = 0; i < cells.Length; i++)
                {
                    cells[i] = reader.GetValue(i) switch
                    {
                        null => "",
                        DateTime d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
                        double d => d.ToString("R", CultureInfo.InvariantCulture),
                        IFormattable f => f.ToString(null, CultureInfo.InvariantCulture),
                        var v => v.ToString() ?? "",
                    };
                }

                rows.Add(cells);
            }

            var hidden = reader.VisibleState is { Length: > 0 } state && !state.Equals("visible", StringComparison.OrdinalIgnoreCase);
            sheets.Add(new MdlpaSheet(reader.Name, hidden, rows));
        }
        while (reader.NextResult());

        return sheets;
    }
}
