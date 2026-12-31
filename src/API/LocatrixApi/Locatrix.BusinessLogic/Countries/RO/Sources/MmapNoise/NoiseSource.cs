using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Simplify;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>One of the directive's two noise indicators, with the three classes it is drawn in.</summary>
/// <param name="Suffix">The end of the source's table name and the start of its band names.</param>
/// <param name="From">The lowest level every map must show (Directive 2002/49/EC, Annex VI): 55 dB for the day, 50 dB at night.</param>
public sealed record NoiseMetric(string OverlayId, string Suffix, int From)
{
    /// <summary>Day, evening and night together, evenings and nights counted heavier.</summary>
    public static readonly NoiseMetric WholeDay = new("ro-noise-day", "Lden", 55);

    public static readonly NoiseMetric Night = new("ro-noise-night", "Lnight", 50);

    /// <summary>The lower bounds of the three classes, 10 dB apart: 55, 65, 75.</summary>
    public IReadOnlyList<int> Classes => [From, From + 10, From + 20];

    public static string ClassId(int from) => $"from-{from}";

    /// <summary>More decibels are worse (ADR-0015): the classes are ranked by the noise itself.</summary>
    public IReadOnlyList<OverlayCategory> Categories =>
        [.. Classes.Select((from, i) => new OverlayCategory(ClassId(from), i == 2 ? $"{from} dB and over" : $"{from}–{from + 9} dB", Severity: i + 1))];
}

/// <summary>A connected piece of a noise band: what makes the noise, the band's lower bound in dB, the area in EPSG:3035.</summary>
public sealed record NoisePiece(string Origin, int From, Geometry Area);

public sealed record NoiseBands(IReadOnlyList<NoisePiece> Pieces, IReadOnlyList<string> SourceUrls, DateTimeOffset RetrievedAt, string? SourceUpdatedAt, int Rows);

/// <summary>One of the source's GeoPackages: what makes its noise, its address and the downloaded file.</summary>
public sealed record NoiseFile(string Origin, string Url, RawFile Raw);

/// <summary>The source's files in the order of <see cref="NoiseSource.Packages"/>, with their newest dates; nothing is read yet.</summary>
public sealed record NoiseFiles(IReadOnlyList<NoiseFile> Files, DateTimeOffset RetrievedAt, string? SourceUpdatedAt);

/// <summary>
/// The strategic noise maps of stage IV (Directive 2002/49/EC, Law 121/2019) on data.gov.ro, CC BY 4.0: one GeoPackage each
/// for the main roads outside cities, the main railways and Henri Coandă airport, with one polygon table per indicator in
/// EPSG:3035 and 5 dB bands (<c>Lden5559</c>, <c>LnightGreaterThan70</c>).
/// </summary>
public static partial class NoiseSource
{
    public const string Road = "road";
    public const string Rail = "railway";
    public const string Air = "airport";

    /// <summary>The year whose traffic the maps were made for (the files' own <c>measureTime</c> and descriptions).</summary>
    public const string Period = "2021";

    /// <summary>Simplification while reading, in metres; the bands are computed on a grid, not surveyed.</summary>
    public const double ToleranceMetres = 3;

    public static readonly IReadOnlyList<(string Origin, string Package)> Packages =
    [
        (Road, "harti-de-zgomot-drumuri-principale-din-afara-aglomerarilor-art-10-directiva-2002-49-ce"),
        (Rail, "harti-strategice-de-zgomot-pentru-caile-ferate-principale-din-romania"),
        (Air, "harti-strategice-de-zgomot-aeroport-henri-coanda-art-10-din-directiva-2002-49-ce"),
    ];

    public static async Task<NoiseBands> LoadAsync(IRawStore raw, IssueLog issues, NoiseMetric metric, CancellationToken ct)
    {
        var files = await FilesAsync(raw, ct);
        var pieces = new List<NoisePiece>();
        var rows = files.Files.Sum(f => Read(f.Raw.Path, f.Origin, metric, pieces, issues, f.Url, ct));
        return new NoiseBands(pieces, [.. files.Files.Select(f => f.Url)], files.RetrievedAt, files.SourceUpdatedAt, rows);
    }

    /// <summary>Requests the source's files and checks their licence, without reading them.</summary>
    public static async Task<NoiseFiles> FilesAsync(IRawStore raw, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var files = new List<NoiseFile>();
        var (retrieved, updated) = (DateTimeOffset.MinValue, (string?)null);
        foreach (var (origin, name) in Packages)
        {
            var package = await ckan.PackageShowAsync(name, ct);
            CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
            var resource = package.Resources.Where(r => r.Url.EndsWith(".gpkg", StringComparison.OrdinalIgnoreCase)).ToList() is [var one]
                ? one : throw new InvalidDataException($"{name}: expected one GeoPackage.");
            var file = await raw.GetAsync("data-gov-ro", resource.Url, ct);
            files.Add(new NoiseFile(origin, resource.Url, file));
            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
            var changed = resource.LastModified ?? package.MetadataModified;
            updated = string.CompareOrdinal(changed, updated) > 0 ? changed : updated;
        }

        return new NoiseFiles(files, retrieved, updated);
    }

    /// <summary>Adds the pieces of the metric's table from <see cref="NoiseMetric.From"/> up; the rows read. Public for tests.</summary>
    public static int Read(string path, string origin, NoiseMetric metric, List<NoisePiece> pieces, IssueLog issues, string url, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(metric);
        ArgumentNullException.ThrowIfNull(pieces);
        ArgumentNullException.ThrowIfNull(issues);
        var (table, srs, _) = GeoPackageReader.FeatureTables(path).Where(t => t.Name.EndsWith("_" + metric.Suffix, StringComparison.Ordinal)).ToList() is [var one]
            ? one : throw new InvalidDataException($"{url}: expected one table of {metric.Suffix} bands.");
        if (srs != 3035)
        {
            throw new InvalidDataException($"{url}: {table} is in SRS {srs}; only EPSG:3035 is supported.");
        }

        var (rows, below, empty, fixedParts) = (0, 0, 0, 0);
        foreach (var row in GeoPackageReader.StreamFeatures(path, table, ["category"]))
        {
            ct.ThrowIfCancellationRequested();
            rows++;
            var from = LowerBound(row.Attributes["category"], metric)
                ?? throw new InvalidDataException($"{url}: unknown noise band '{row.Attributes["category"]}' in {table}.");
            if (from < metric.From)
            {
                below++;
                continue;
            }

            if (row.Geometry is null || row.Geometry.IsEmpty)
            {
                empty++;
                continue;
            }

            for (var i = 0; i < row.Geometry.NumGeometries; i++)
            {
                var part = DouglasPeuckerSimplifier.Simplify(row.Geometry.GetGeometryN(i), ToleranceMetres);
                if (!part.IsValid)
                {
                    part = GeometryFixer.Fix(part);
                    fixedParts++;
                }

                pieces.AddRange(PlacePolygons.Areas(part).Select(a => new NoisePiece(origin, from, PackedGeometry.Pack(a))));
            }
        }

        if (below > 0)
        {
            issues.Info("source.excluded", $"Not published: {below} {origin} bands below {metric.From} dB ({metric.Suffix}), which the directive does not ask for; not every map has them.", url);
        }

        if (empty > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{empty} {origin} noise bands have no shape and are not used.", url);
        }

        if (fixedParts > 0)
        {
            issues.Info("geo.invalid", $"{fixedParts} pieces of {origin} noise bands were invalid and repaired.", url);
        }

        return rows;
    }

    /// <summary>"Lden5559" → 55, "LdenGreaterThan75" → 75; null for a band of another indicator or form.</summary>
    public static int? LowerBound(string? category, NoiseMetric metric)
    {
        ArgumentNullException.ThrowIfNull(metric);
        var match = Band().Match(category ?? "");
        return match.Success && match.Groups["metric"].Value == metric.Suffix
            ? int.Parse(match.Groups["from"].Value, CultureInfo.InvariantCulture)
            : null;
    }

    [GeneratedRegex(@"^(?<metric>Lden|Lnight)(GreaterThan)?(?<from>\d\d)(\d\d)?$", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
    private static partial Regex Band();
}
