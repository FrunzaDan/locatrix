using System.Globalization;
using System.Xml;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>Finding and reading MDLPA's programme files on data.gov.ro (organisation <c>mdrap</c>; wave 15, ADR-0046).</summary>
public static class MdlpaSources
{
    public const string Organisation = "mdrap";

    /// <summary>County names MDLPA misspells in its payment lists (normalised key → the county's key). Reported when used.</summary>
    private static readonly Dictionary<string, string> CountyAliases = new(StringComparer.Ordinal)
    {
        ["TEEORMAN"] = "TELEORMAN",
        ["CALARASII"] = "CALARASI",
        ["MEHDINTI"] = "MEHEDINTI",
        ["COSTANTA"] = "CONSTANTA",
        ["BISTITA NASAUD"] = "BISTRITA NASAUD",
        ["BISTRITA"] = "BISTRITA NASAUD",
        ["CARAS"] = "CARAS SEVERIN",
    };

    /// <summary>The county misspellings already reported in a build's issue log (each once).</summary>
    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<IssueLog, HashSet<string>> Reported = [];

    /// <summary>Every package of the organisation that a full-text query finds (CKAN search; package names are arbitrary).</summary>
    public static async Task<IReadOnlyList<CkanPackage>> SearchAsync(BuildContext context, string query, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        return await ckan.PackageSearchAsync(query, $"organization:{Organisation}", 1000, ct);
    }

    /// <summary>The source a package's licence belongs to, or null (reported by the caller) for any other licence.</summary>
    public static SourceInfo? SourceFor(CkanPackage package) => package?.LicenseId switch
    {
        SourceRegistry.CkanCcBy40 => SourceRegistry.MdlpaProgrammes,
        SourceRegistry.CkanOglRou10 => SourceRegistry.MdlpaProgrammesOgl,
        _ => null,
    };

    /// <summary>A package's title as a comparison key ("Plăți PNDL - ianuarie 2023" → "PLATI PNDL IANUARIE 2023").</summary>
    public static string TitleKey(CkanPackage package) => NameNormalizer.Key(package?.Title);

    /// <summary>True for a resource MDLPA publishes as a workbook (.xls or .xlsx).</summary>
    public static bool IsWorkbook(CkanResource resource) =>
        resource is not null && Path.GetExtension(Uri.UnescapeDataString(resource.Url.Split('?')[0])).ToUpperInvariant() is ".XLS" or ".XLSX";

    /// <summary>The file name of a resource URL, unescaped.</summary>
    public static string FileName(string url) => Uri.UnescapeDataString(url.Split('?')[0][(url.Split('?')[0].LastIndexOf('/') + 1)..]);

    /// <summary>The upload date of a resource (CKAN <c>last_modified</c>), if given.</summary>
    public static DateOnly? Uploaded(CkanResource resource) =>
        resource?.LastModified is { Length: >= 10 } m && DateOnly.TryParseExact(m[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : null;

    /// <summary>Normalised county name → county, with the misspellings of <see cref="CountyAliases"/>.</summary>
    public static IReadOnlyDictionary<string, GeoEntity> CountyKeys(GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var keys = new Dictionary<string, GeoEntity>(StringComparer.Ordinal);
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3))
        {
            keys[NameNormalizer.KeyWithoutPrefix(county.Name)] = county;
        }

        foreach (var (alias, target) in CountyAliases)
        {
            if (keys.TryGetValue(target, out var county))
            {
                keys[alias] = county;
            }
        }

        return keys;
    }

    /// <summary>The county a label names: by its key (aliases reported), else through the county matcher (reported when not exact).</summary>
    public static GeoEntity? County(BuildContext context, IReadOnlyDictionary<string, GeoEntity> keys, string label, string period)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(keys);
        var key = MdlpaFiles.CountyLabel(label);
        if (keys.TryGetValue(key, out var county))
        {
            if (CountyAliases.ContainsKey(key) && Reported.GetOrCreateValue(context.Issues).Add(key))
            {
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"County '{label}' read as {county.Name} (a misspelling or a short form in the files; reported once).", period);
            }

            return county;
        }

        return CountySeries.MatchCounty(context, key, period) is { } id ? context.Geography.Matcher.ById(id) : null;
    }

    /// <summary>
    /// What the workbook readers throw on a file they cannot read: a damaged .xls (<see cref="Core.Formats.XlsFormatException"/>,
    /// a <see cref="FormatException"/>), bytes that are no workbook (ExcelDataReader's <c>HeaderException</c>), a cut-off
    /// .xlsx zip (<see cref="InvalidDataException"/>) or a cut-off sheet inside one (<see cref="XmlException"/>).
    /// </summary>
    public static bool IsUnreadable(Exception ex) =>
        ex is FormatException or InvalidDataException or XmlException or ExcelDataReader.Exceptions.ExcelReaderException;

    /// <summary>Downloads and reads a workbook; a file that cannot be fetched or read is reported and skipped (null).</summary>
    public static async Task<(RawFile File, IReadOnlyList<MdlpaSheet> Sheets)?> ReadAsync(BuildContext context, SourceInfo source, CkanResource resource, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(source);
        ArgumentNullException.ThrowIfNull(resource);
        try
        {
            var file = await context.Raw.GetAsync(source.Id, resource.Url, ct);
            return (file, MdlpaWorkbook.Read(file.ReadAllBytes()));
        }
        catch (Exception ex) when (ex is HttpRequestException or SourceUnavailableException or IOException || IsUnreadable(ex))
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"'{resource.Url}' could not be fetched or read ({ex.GetType().Name}: {ex.Message}); its rows are missing.");
            return null;
        }
    }

    /// <summary>Notes' list of months ("2023-01, 2023-02"), or "none".</summary>
    public static string MonthList(IEnumerable<(int Year, int Month)> months)
    {
        var list = months.Distinct().Order().Select(m => string.Create(CultureInfo.InvariantCulture, $"{m.Year:D4}-{m.Month:D2}")).ToList();
        return list.Count == 0 ? "none" : string.Join(", ", list);
    }
}
