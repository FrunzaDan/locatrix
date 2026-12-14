namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// An .xls (BIFF) workbook that <see cref="XlsReader"/> cannot read as it is: a shared-string cell whose index is outside
/// the shared-string table (ExcelDataReader would give an empty cell), a record that runs past the end of the workbook
/// stream, or a sheet or workbook that never ends. Names the sheet and cell, or the record offset.
/// </summary>
public sealed class XlsFormatException(string? sheet, string? cell, string detail, object? origin = null)
    : RawFormatException(sheet is null ? detail : cell is null ? $"{detail} (sheet '{sheet}')" : $"{detail} (sheet '{sheet}', cell {cell})", origin)
{
    /// <summary>The worksheet's name, when the defect is inside one.</summary>
    public string? Sheet { get; } = sheet;

    /// <summary>The cell reference such as "B7", for a bad shared-string index.</summary>
    public string? Cell { get; } = cell;
}
