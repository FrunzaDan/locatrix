using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;

/// <summary>One protected natural area as published by the ministry (INSPIRE "Protected sites").</summary>
/// <param name="Group">One of the <see cref="ProtectedAreasSource.Groups"/> values.</param>
public sealed record ProtectedSite(
    string Code, string Name, string Scheme, string Designation, string Group, string? DesignatedOn, Geometry Geometry);

public sealed record ProtectedSites(IReadOnlyList<ProtectedSite> Sites, string SourceUrl, DateTimeOffset RetrievedAt, string? SourceUpdatedAt);

/// <summary>
/// Loads the ministry's GeoPackage of protected natural areas from data.gov.ro (dataset
/// <c>arii-naturale-protejate-romania</c>, CC BY 4.0). Sites of different designation schemes overlap: a national
/// park can also be a Natura 2000 site. Invalid polygons are repaired and reported.
/// </summary>
public static class ProtectedAreasSource
{
    public const string Package = "arii-naturale-protejate-romania";

    public static readonly IReadOnlyList<OverlayCategory> Groups =
    [
        new("natura2000-habitats", "Natura 2000: habitats (SCI/SAC)"),
        new("natura2000-birds", "Natura 2000: birds (SPA)"),
        new("national", "National designation (park, reserve, monument)"),
        new("international", "Ramsar or UNESCO site"),
    ];

    private static readonly string[] Columns =
        ["thematicIdentifier", "siteName", "designationScheme", "designation", "legalFoundationDate"];

    /// <summary>Spatial reference systems that are WGS 84 longitude/latitude to well under a metre (ETRS89, WGS 84).</summary>
    private static readonly int[] AcceptedSrs = [4258, 4326];

    private static readonly TimeZoneInfo SourceZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Bucharest");

    /// <summary>The sites as read, shared by the steps of a run that read the same file (the overlay and the share dataset).</summary>
    private static readonly RunMemo<Loaded> Memo = new();

    /// <summary>How many times the GeoPackage was read in this process (not reused).</summary>
    public static int Loads => Memo.Loads;

    /// <summary>
    /// The protected sites. The package and the file are requested on every call, so each step records them (ADR-0038);
    /// the GeoPackage is read once per run for the same file (<see cref="RunMemo{T}"/>), its issues and row count given
    /// again to each caller. The sites are shared and must not be changed.
    /// </summary>
    public static async Task<ProtectedSites> LoadAsync(IRawStore raw, IssueLog issues, Action<int> rowsRead, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(rowsRead);
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        if (!string.Equals(package.LicenseId, "CC-BY-4.0", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"The licence of {Package} is now '{package.LicenseId}', not CC-BY-4.0; check it before publishing.");
        }

        var resource = package.Resources.FirstOrDefault(r => string.Equals(r.Format, "gpkg", StringComparison.OrdinalIgnoreCase)
                                                             || r.Url.EndsWith(".gpkg", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{Package} has no GeoPackage resource.");
        var file = await raw.GetAsync("data-gov-ro", resource.Url, ct);

        var key = string.Join('|', resource.Url, file.Sha256, file.RetrievedAt.ToString("O", CultureInfo.InvariantCulture), resource.LastModified, package.MetadataModified);
        var calledBack = false;
        var loaded = await Memo.GetAsync(key, issues, (log, _) => Task.FromResult(Read(file, resource, package, log, n =>
        {
            calledBack = true;
            rowsRead(n);
        })), ct);
        if (!calledBack)
        {
            rowsRead(loaded.Rows);
        }

        return loaded.Sites;
    }

    private sealed record Loaded(ProtectedSites Sites, int Rows);

    private static Loaded Read(RawFile file, CkanResource resource, CkanPackage package, IssueLog issues, Action<int> rowsRead)
    {
        var table = GeoPackageReader.ReadFeatures(file.Path, Columns);
        rowsRead(table.Rows.Count);
        if (!AcceptedSrs.Contains(table.SrsId))
        {
            throw new InvalidDataException($"Protected areas are in SRS {table.SrsId}; only EPSG:4258/4326 are supported.");
        }

        var sites = new List<ProtectedSite>(table.Rows.Count);
        var repaired = new List<string>();
        var dropped = new List<string>();
        var unknownSchemes = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var row in table.Rows)
        {
            var code = row.Attributes["thematicIdentifier"]?.Trim();
            var name = row.Attributes["siteName"]?.Trim();
            var scheme = row.Attributes["designationScheme"]?.Trim() ?? "";
            var designation = row.Attributes["designation"]?.Trim() ?? "";
            if (string.IsNullOrEmpty(code) || string.IsNullOrEmpty(name) || row.Geometry is null || row.Geometry.IsEmpty)
            {
                dropped.Add(code ?? name ?? "(no code)");
                continue;
            }

            var geometry = row.Geometry;
            if (!geometry.IsValid)
            {
                geometry = GeometryFixer.Fix(geometry);
                repaired.Add(code);
            }

            var group = GroupOf(scheme, designation);
            if (group is null)
            {
                unknownSchemes.Add($"{scheme}/{designation}");
                continue;
            }

            // Packed (16 bytes a point instead of 40): the sites stay in memory for the run (RunMemo), the overlay and the share both read them.
            sites.Add(new ProtectedSite(code, name, scheme, DesignationLabel(scheme, designation), group,
                LocalDate(row.Attributes["legalFoundationDate"]), PackedGeometry.Pack(geometry)));
        }

        if (repaired.Count > 0)
        {
            issues.Warning("geo.invalid", $"{repaired.Count} protected-area polygons were invalid and repaired: {Sample(repaired)}", resource.Url);
        }

        if (dropped.Count > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{dropped.Count} protected-area rows have no code, name or geometry and are not used: {Sample(dropped)}", resource.Url);
        }

        if (unknownSchemes.Count > 0)
        {
            issues.Warning("source.unknown-category", $"Unknown designation scheme(s), not published: {string.Join(", ", unknownSchemes)}", resource.Url);
        }

        var duplicates = sites.GroupBy(s => s.Code, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"Protected-area codes are not unique: {Sample(duplicates)}");
        }

        return new Loaded(new ProtectedSites(sites, resource.Url, file.RetrievedAt, table.LastChange ?? resource.LastModified ?? package.MetadataModified),
            table.Rows.Count);
    }

    public static string? GroupOf(string scheme, string designation) => scheme switch
    {
        "natura2000" when designation is "specialProtectionArea" => "natura2000-birds",
        "natura2000" when designation is "siteOfCommunityImportance" or "specialAreaOfConservation" => "natura2000-habitats",
        "IUCN" => "national",
        "ramsar" or "UNESCOWorldHeritage" or "UNESCOManAndBiosphereProgramme" => "international",
        _ => null,
    };

    /// <summary>"natura2000" + "siteOfCommunityImportance" → "Natura 2000: site of community importance".</summary>
    public static string DesignationLabel(string scheme, string designation)
    {
        var schemeLabel = scheme switch
        {
            "natura2000" => "Natura 2000",
            "IUCN" => "IUCN category",
            "ramsar" => "Ramsar wetland",
            "UNESCOWorldHeritage" => "UNESCO World Heritage",
            "UNESCOManAndBiosphereProgramme" => "UNESCO Man and the Biosphere",
            _ => Words(scheme),
        };
        var parts = designation.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(p => !string.Equals(p, scheme, StringComparison.OrdinalIgnoreCase))
            .Select(Words)
            .ToList();
        return parts.Count == 0 ? schemeLabel : $"{schemeLabel}: {string.Join("; ", parts)}";
    }

    /// <summary>The source stores dates as UTC instants of local midnight (e.g. 1978-12-31T22:00Z for 1 January 1979).</summary>
    public static string? LocalDate(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)
            || !DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var instant))
        {
            return null;
        }

        return TimeZoneInfo.ConvertTime(instant, SourceZone).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    }

    private static string Words(string camel)
    {
        var sb = new StringBuilder();
        foreach (var c in camel)
        {
            if (char.IsUpper(c) && sb.Length > 0)
            {
                sb.Append(' ');
            }

            sb.Append(char.ToLowerInvariant(c));
        }

        return sb.ToString();
    }

    private static string Sample(List<string> items) =>
        string.Join(", ", items.Take(20)) + (items.Count > 20 ? ", …" : "");
}
