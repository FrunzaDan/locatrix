namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// An .ods spreadsheet that <see cref="OdsReader"/> cannot read as it is: malformed or cut-off XML (an unclosed element
/// would end the table early or read on as text), a number cell whose <c>office:value</c> is not a number, a repeat count
/// that is not a positive whole number, or non-empty cells or rows repeated beyond what the reader expands. Names the row
/// and the cell (a row counts repeated rows), or the XML line.
/// </summary>
public sealed class OdsFormatException(string detail, string? path = null, int? row = null, string? cell = null)
    : RawFormatException(row is null ? detail : cell is null ? $"{detail} (row {row})" : $"{detail} (row {row}, cell {cell})", path)
{
    /// <summary>The 1-based row (counting repeated rows) the defect is in, when known.</summary>
    public int? Row { get; } = row;

    /// <summary>The cell reference such as "C12", when known.</summary>
    public string? Cell { get; } = cell;
}
