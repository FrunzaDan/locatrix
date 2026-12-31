using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>One indicator's areas: how many pieces of noise bands it is made of, their summed km² (overlaps counted twice) and the km² inside each UAT.</summary>
public sealed record MeasuredNoise(string IndicatorId, int Pieces, double PiecesKm2, IReadOnlyDictionary<string, double> Inside);

/// <summary>What was read for one of the directive's two noise indicators, the problems found while reading it, and the areas measured from it.</summary>
public sealed record MeasuredBands(int Rows, IReadOnlyList<BuildIssue> Issues, IReadOnlyList<MeasuredNoise> Areas);

/// <summary>
/// The km² of every UAT inside the noise bands. Reading the bands and cutting them takes most of a minute, so the result is
/// kept on disk between builds (<see cref="ReducedCache"/>, ADR-0071), with the issues of the reading, which every build
/// reports again. Texts, sums and roundings are not in it: the builder makes them anew.
/// </summary>
public sealed record NoiseAreaMeasure(MeasuredBands Day, MeasuredBands Night)
{
    /// <summary>
    /// The measure's version in its cache key (ADR-0071): bump it in the same change as anything that may change an area
    /// (and add the new pinned hash in <c>NoiseAreaCacheTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>The code that makes the areas from the files and the polygons, relative to the solution folder.</summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/MmapNoise/NoiseAreaMeasure.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/MmapNoise/NoiseSource.cs",
        "Locatrix.BusinessLogic/Core/Formats/GeoPackageReader.cs",
        "Locatrix.BusinessLogic/Core/Geography/Laea3035.cs",
        "Locatrix.BusinessLogic/Core/Geography/PackedGeometry.cs",
        "Locatrix.BusinessLogic/Core/Geography/PlacePolygons.cs",
        "Locatrix.Domain/Build/BuildReport.cs", // the codes and severities of the stored issues
    ];

    private static readonly string CodeHash = StepCode.AnalysisHash(AnalysisVersion, CodePaths, ["Microsoft.Data.Sqlite", "NetTopologySuite"]);

    /// <summary>The indicators measured from each metric's bands, in the order they are published.</summary>
    private static readonly IReadOnlyList<(string Id, Func<NoisePiece, bool> Of)> DayAreas =
    [
        (NoiseAreaBuilder.AnyId, _ => true),
        (NoiseAreaBuilder.LoudId, p => p.From >= 65),
        (NoiseAreaBuilder.RoadId, p => p.Origin == NoiseSource.Road),
        (NoiseAreaBuilder.RailId, p => p.Origin == NoiseSource.Rail),
    ];

    private static readonly IReadOnlyList<(string Id, Func<NoisePiece, bool> Of)> NightAreas = [(NoiseAreaBuilder.NightId, _ => true)];

    /// <summary>
    /// The cache key: the code, the indicators' ids, each file by origin, address (the issues name it) and SHA-256, and the
    /// UAT polygons by content (each id and its WKB, by id), whatever code read them.
    /// </summary>
    /// <param name="files">The source's files, in the order they are read.</param>
    /// <param name="polygons">The UAT polygons in longitude/latitude, as given to <see cref="Compute"/>.</param>
    public static string CacheKey(IReadOnlyList<NoiseFile> files, IReadOnlyDictionary<string, Geometry> polygons)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(polygons);
        var wkb = new WKBWriter();
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        foreach (var (id, polygon) in polygons.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            sha.AppendData(Encoding.UTF8.GetBytes(id + "\n"));
            sha.AppendData(wkb.Write(polygon));
        }

        return ReducedCache.Key(CodeHash,
        [
            $"indicators {string.Join(' ', DayAreas.Concat(NightAreas).Select(a => a.Id))}",
            .. files.Select(f => $"{f.Origin} {f.Url} {f.Raw.Sha256}"),
            $"uats {Convert.ToHexStringLower(sha.GetHashAndReset())}",
        ]);
    }

    /// <summary>Reads the bands and measures them.</summary>
    /// <param name="issues">Gets the issues found so far when reading or measuring fails; otherwise they are in the result.</param>
    public static NoiseAreaMeasure Compute(
        IReadOnlyList<NoiseFile> files, IReadOnlyDictionary<string, Geometry> polygons, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(issues);
        var places = PlacePolygons.ToLaea(polygons);
        var (day, night) = (new IssueLog(), new IssueLog());
        try
        {
            return new NoiseAreaMeasure(
                Measure(files, NoiseMetric.WholeDay, DayAreas, places, day, ct),
                Measure(files, NoiseMetric.Night, NightAreas, places, night, ct));
        }
        catch
        {
            issues.Replay(day.Issues);
            issues.Replay(night.Issues);
            throw;
        }
    }

    private static MeasuredBands Measure(
        IReadOnlyList<NoiseFile> files, NoiseMetric metric, IReadOnlyList<(string Id, Func<NoisePiece, bool> Of)> areas,
        IReadOnlyDictionary<string, Geometry> places, IssueLog found, CancellationToken ct)
    {
        var bands = new List<NoisePiece>();
        var rows = 0;
        foreach (var file in files)
        {
            rows += NoiseSource.Read(file.Raw.Path, file.Origin, metric, bands, found, file.Url, ct);
        }

        var measured = new List<MeasuredNoise>();
        foreach (var (id, of) in areas)
        {
            var pieces = bands.Where(of).Select(p => p.Area).ToList();
            // A dictionary keeps the order in which the areas were measured, also when it is read back.
            var inside = new Dictionary<string, double>(PlacePolygons.SquareKmInside(pieces, places, ct), StringComparer.Ordinal);
            measured.Add(new MeasuredNoise(id, pieces.Count, pieces.Sum(p => p.Area) / 1_000_000, inside));
        }

        return new MeasuredBands(rows, found.Issues, measured);
    }
}
