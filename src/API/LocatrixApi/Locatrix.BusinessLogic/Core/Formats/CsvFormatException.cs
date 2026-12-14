namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>
/// A delimited text that <see cref="CsvReader"/> cannot read: a quoted field opens and never closes, so the rest of
/// the input would silently become one field. Names where the open quote started.
/// </summary>
public sealed class CsvFormatException(int record, int line, long offset)
    : RawFormatException(
        $"Unclosed quote in delimited text: the quoted field opened at record {record} (line {line}, character offset {offset}) never closes before the end of the input.")
{
    /// <summary>The record (1-based, the header is record 1) whose field opened the quote.</summary>
    public int Record { get; } = record;

    /// <summary>The physical line (1-based) of the opening quote.</summary>
    public int Line { get; } = line;

    /// <summary>The character offset (0-based, from the start of the input) of the opening quote.</summary>
    public long Offset { get; } = offset;
}
