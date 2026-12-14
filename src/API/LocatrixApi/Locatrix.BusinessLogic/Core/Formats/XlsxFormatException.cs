namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// An .xlsx worksheet cell that <see cref="XlsxReader"/> cannot read: a shared-string cell whose index is not a
/// number or points outside the shared-string table. Names the sheet, the cell and the bad index.
/// </summary>
public sealed class XlsxFormatException(string sheet, string cell, string index, int sharedCount, object? origin = null)
    : RawFormatException(
        $"Bad shared-string index in sheet '{sheet}', cell {cell}: '{index}' (the workbook has {sharedCount} shared string(s)).", origin)
{
    /// <summary>The worksheet's name in the workbook.</summary>
    public string Sheet { get; } = sheet;

    /// <summary>The cell reference, such as "B7".</summary>
    public string Cell { get; } = cell;

    /// <summary>The index text as written in the cell.</summary>
    public string Index { get; } = index;
}
