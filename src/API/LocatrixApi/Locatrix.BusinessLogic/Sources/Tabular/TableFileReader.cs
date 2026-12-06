using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>Reads a <c>table</c> file's rows as text cells through the shared readers of <c>Core/Formats</c>.</summary>
public static class TableFileReader
{
    /// <summary>The file types a <c>table</c> spec may name.</summary>
    public static IReadOnlyList<string> Types { get; } = ["csv", "ods", "xls", "xlsx"];

    /// <summary>The CSV encodings a <c>table</c> spec may name.</summary>
    public static IReadOnlyList<string> Encodings { get; } = ["iso-8859-2", "utf-8", "windows-1250", "windows-1252"];

    /// <summary>Every row of the file (CSV, the named or first sheet of a workbook, the first sheet of an ODS file).</summary>
    public static IReadOnlyList<string[]> ReadRows(RawFile file, TableFormatSpecFile format)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(format);
        switch (format.Type)
        {
            case "csv":
                return CsvReader.Parse(Decode(file.ReadAllBytes(), format.Encoding ?? "utf-8"), (format.Delimiter ?? ",")[0]);
            case "ods":
                return [.. OdsReader.StreamRows(file.Path)];
            default:
                var sheets = XlsReader.ReadSheets(file.ReadAllBytes());
                if (format.Sheet is null)
                {
                    return sheets[0].Rows;
                }

                return sheets.FirstOrDefault(s => s.Name.Trim() == format.Sheet)?.Rows
                    ?? throw new InvalidDataException($"{file.Url}: no sheet '{format.Sheet}'; sheets: {string.Join(", ", sheets.Select(s => s.Name))}.");
        }
    }

    /// <summary>The text of CSV bytes in the named encoding, without a byte-order mark. Public for tests.</summary>
    public static string Decode(byte[] bytes, string encoding)
    {
        ArgumentNullException.ThrowIfNull(bytes);
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        var text = Encoding.GetEncoding(encoding).GetString(bytes);
        return text.Length > 0 && text[0] == '﻿' ? text[1..] : text;
    }
}
