using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats.Shapefile;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>One layer of ANAR's hydrography package as downloaded: its records (geometry in WGS 84) and provenance.</summary>
public sealed record AnarLayer(string Name, IReadOnlyList<ShapeRecord> Records, string SourceUrl, DateTimeOffset RetrievedAt, string? SourceUpdatedAt);

/// <summary>
/// ANAR's water cadastre on data.gov.ro (package <c>hidrografie</c>, CC BY 4.0): shapefiles in Stereo70 (EPSG:3844),
/// one zip per layer. Each layer is read in one forward pass; shapes are reprojected to WGS 84 (<see cref="Stereo70"/>)
/// as they are read, after an optional simplification in metres so the 249 MB river file never sits in memory whole.
/// </summary>
public static class AnarHydrography
{
    public const string Package = "hidrografie";

    /// <summary>The Esri name of the only projection the layers are published in (their .prj).</summary>
    public const string Stereo70Prj = "Pulkovo_1942_Adj_58_Stereo_70";

    private static readonly GeometryFactory Stereo = new(new PrecisionModel(), 3844);
    private static readonly GeometryFactory Wgs84 = new(new PrecisionModel(), 4326);

    /// <summary>A layer of the package <c>hidrografie</c>.</summary>
    public static Task<AnarLayer> LoadAsync(
        IRawStore raw, IssueLog issues, string fileName, string shapeName, double toleranceMetres, CancellationToken ct) =>
        LoadAsync(raw, issues, Package, fileName, shapeName, toleranceMetres, ct);

    /// <param name="packageName">The data.gov.ro package, e.g. <c>hidrografie</c>.</param>
    /// <param name="fileName">The resource's file name, e.g. <c>baraje.zip</c>.</param>
    /// <param name="shapeName">The shapefile inside it, e.g. <c>Baraje</c>.</param>
    /// <param name="toleranceMetres">Douglas–Peucker tolerance applied in Stereo70 metres before reprojecting (0: none).</param>
    public static async Task<AnarLayer> LoadAsync(
        IRawStore raw, IssueLog issues, string packageName, string fileName, string shapeName, double toleranceMetres, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(packageName, ct);
        if (!string.Equals(package.LicenseId, "CC-BY-4.0", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidDataException($"The licence of {packageName} is now '{package.LicenseId}', not CC-BY-4.0; check it before publishing.");
        }

        var resource = package.Resources.FirstOrDefault(r => r.Url.EndsWith("/" + fileName, StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{packageName} has no resource {fileName}.");
        var file = await raw.GetAsync("data-gov-ro", resource.Url, ct);

        await using var stream = file.OpenRead();
        CheckProjection(stream, shapeName);
        var records = new List<ShapeRecord>();
        var dropped = 0;
        var repaired = 0;
        foreach (var record in ShapefileReader.ReadZip(stream, shapeName, Stereo))
        {
            ct.ThrowIfCancellationRequested();
            if (record.Geometry is null || record.Geometry.IsEmpty)
            {
                dropped++;
                continue;
            }

            var geometry = record.Geometry;
            if (toleranceMetres > 0 && geometry is not (Point or MultiPoint))
            {
                geometry = geometry is ILineal
                    ? DouglasPeuckerSimplifier.Simplify(geometry, toleranceMetres)
                    : TopologyPreservingSimplifier.Simplify(geometry, toleranceMetres);
            }

            geometry = Wgs84.CreateGeometry(Stereo70.ToWgs84(geometry));
            if (geometry is Polygon or MultiPolygon && !geometry.IsValid)
            {
                geometry = GeometryFixer.Fix(geometry);
                repaired++;
            }

            records.Add(record with { Geometry = geometry });
        }

        if (dropped > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{dropped} records of {shapeName} have no geometry and are not used.", resource.Url);
        }

        if (repaired > 0)
        {
            issues.Info("geo.invalid", $"{repaired} polygons of {shapeName} were invalid and repaired.", resource.Url);
        }

        return new AnarLayer(shapeName, records, resource.Url, file.RetrievedAt, resource.LastModified ?? package.MetadataModified);
    }

    /// <summary>A number of the attribute table (invariant culture); null when empty or not a number.</summary>
    public static double? Number(IReadOnlyDictionary<string, string?> row, string field)
    {
        ArgumentNullException.ThrowIfNull(row);
        return row.GetValueOrDefault(field) is { } text && Numbers.TryParseFinite(text, out var v)
            ? v
            : null;
    }

    public static string? Text(IReadOnlyDictionary<string, string?> row, string field)
    {
        ArgumentNullException.ThrowIfNull(row);
        return row.GetValueOrDefault(field) is { } text && !string.IsNullOrWhiteSpace(text) ? text.Trim() : null;
    }

    /// <summary>"as of 2025-02-12" from the resource's last change, or "current".</summary>
    public static string Period(string? updatedAt) => updatedAt is { Length: >= 10 } u ? $"as of {u[..10]}" : "current";

    /// <summary>Simplifies a WGS 84 geometry for the GeoJSON file; keeps the input when the result would be empty.</summary>
    public static Geometry Simplify(Geometry geometry, double toleranceDegrees)
    {
        ArgumentNullException.ThrowIfNull(geometry);
        var simplified = geometry is ILineal
            ? DouglasPeuckerSimplifier.Simplify(geometry, toleranceDegrees)
            : TopologyPreservingSimplifier.Simplify(geometry, toleranceDegrees);
        if (simplified is Polygon or MultiPolygon && !simplified.IsValid)
        {
            simplified = GeometryFixer.Fix(simplified);
        }

        return simplified.IsEmpty ? geometry : simplified;
    }

    /// <summary>Refuses a layer in another projection than Stereo70 (the reprojection is written for it alone).</summary>
    private static void CheckProjection(Stream zip, string shapeName)
    {
        using (var archive = new System.IO.Compression.ZipArchive(zip, System.IO.Compression.ZipArchiveMode.Read, leaveOpen: true))
        {
            var prj = archive.Entries.FirstOrDefault(e => e.Name.Equals(shapeName + ".prj", StringComparison.OrdinalIgnoreCase))
                ?? throw new InvalidDataException($"{shapeName} has no .prj file: its projection is unknown.");
            using var reader = new StreamReader(prj.Open());
            var text = reader.ReadToEnd();
            if (!text.Contains(Stereo70Prj, StringComparison.Ordinal) || !text.Contains("Double_Stereographic", StringComparison.Ordinal))
            {
                throw new InvalidDataException($"{shapeName} is not in Stereo70 (EPSG:3844): {text[..Math.Min(80, text.Length)]}");
            }
        }

        zip.Position = 0;
    }

    internal static string SourceId => SourceRegistry.AnarHydrography.Id;
}
