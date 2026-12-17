using System.Xml;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;

/// <summary>Reading a year's workbook, leaving out (and reporting) one that cannot be read.</summary>
public sealed partial class LocalBudgetSource
{
    /// <summary>
    /// What <see cref="XlsReader"/> throws on a file it cannot read: a damaged .xls (<see cref="XlsFormatException"/>, a
    /// <see cref="FormatException"/>), bytes that are no workbook (ExcelDataReader's <c>HeaderException</c>), a cut-off .xlsx
    /// zip (<see cref="InvalidDataException"/>) or a cut-off sheet inside one (<see cref="XmlException"/>).
    /// </summary>
    public static bool IsUnreadable(Exception ex) =>
        ex is FormatException or InvalidDataException or XmlException or ExcelDataReader.Exceptions.ExcelReaderException;

    /// <summary>
    /// A year's workbook as sheets, or null when it cannot be read: that year is reported (naming the file) and left out,
    /// and the other years are still built.
    /// </summary>
    public static IReadOnlyList<Worksheet>? ReadSheets(RawFile file, string year, CkanResource resource, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(resource);
        ArgumentNullException.ThrowIfNull(issues);
        try
        {
            return XlsReader.ReadSheets(file.ReadAllBytes());
        }
        catch (Exception ex) when (IsUnreadable(ex))
        {
            issues.Warning(IssueCodes.SourceMissingResource,
                $"{year} (\"{resource.Name}\") cannot be read and is left out ({ex.GetType().Name}: {ex.Message}); the other years are built.", resource.Url);
            return null;
        }
    }
}
