using System.Security.Cryptography;
using System.Text;

namespace Locatrix.BusinessLogic.Pipeline;

/// <summary>
/// The code a build step's files are made from (ADR-0038): the SHA-256 of every source file of the step's code group,
/// embedded at compile time (<c>LocatrixCodeHashes</c> in the BusinessLogic project file), plus the .NET runtime version.
/// Groups are folders, chosen so that a change that can alter a step's files always changes its hash; the price is
/// that a change anywhere in a group rebuilds the whole group once.
/// </summary>
public static class StepCode
{
    private const string BusinessLogic = "Locatrix.BusinessLogic/";

    /// <summary>
    /// In every group: the artifact contract, the publish and raw stores, the package versions, and the BusinessLogic
    /// folders every step goes through (sources and their registry, geography and matching, text readers, tiles, the
    /// country packs, the spec loader, the publisher and the pipeline itself).
    /// </summary>
    public static readonly IReadOnlyList<string> Shared =
    [
        "Directory.Packages.props",
        "Directory.Build.props",
        "Locatrix.Domain/",
        "Locatrix.DataAccess/",
        BusinessLogic + "Locatrix.BusinessLogic.csproj",
        BusinessLogic + "BusinessLogicDependencyInjection.cs",
        BusinessLogic + "Abstractions/",
        BusinessLogic + "Countries/",
        BusinessLogic + "Geography/",
        BusinessLogic + "Pipeline/",
        BusinessLogic + "Publishing/",
        BusinessLogic + "Sources/",
        BusinessLogic + "Specs/",
        BusinessLogic + "Text/",
        BusinessLogic + "Tiles/",
    ];

    /// <summary>
    /// Source datasets and overlays: one group, because dataset builders read overlay sources (flood zones, OpenStreetMap,
    /// protected areas) and overlays use dataset helpers.
    /// </summary>
    public static readonly IReadOnlyList<string> Builders = [BusinessLogic + "Datasets/", BusinessLogic + "Overlays/"];

    /// <summary>Derived datasets (ratios of published datasets, ADR-0012).</summary>
    public static readonly IReadOnlyList<string> Derived = [BusinessLogic + "Derived/"];

    /// <summary>Place files (ADR-0037).</summary>
    public static readonly IReadOnlyList<string> Places = [BusinessLogic + "Places/"];

    /// <summary>Two-source checks (ADR-0042); the step itself is in <c>Pipeline/</c> (shared).</summary>
    public static readonly IReadOnlyList<string> Checks = [BusinessLogic + "Checks/"];

    /// <summary>The elected officials' record (ADR-0048); the step itself is in <c>Pipeline/</c> (shared).</summary>
    public static readonly IReadOnlyList<string> Representation = [BusinessLogic + "Representation/"];

    /// <summary>The links found by the build (ADR-0058, wave 19 L); the step itself is in <c>Pipeline/</c> (shared).</summary>
    public static readonly IReadOnlyList<string> Links = [BusinessLogic + "Analytics/"];

    /// <summary>
    /// The scheduled trains (ADR-0051): the timetable sources and step, and the UAT placing they share with the overlays.
    /// </summary>
    public static readonly IReadOnlyList<string> Timetables =
        [BusinessLogic + "Timetables/", BusinessLogic + "Overlays/UatPlacing.cs", BusinessLogic + "Overlays/OsmPoiSource.cs"];

    /// <summary>
    /// Boundary levels (ADR-0034): besides the shared folders, which hold all of their code (the builders in
    /// <c>Countries/&lt;CC&gt;/</c>, the coverage, GeoJSON and tiling code in <c>Geography/</c> and <c>Tiles/</c>, the source
    /// registry, the raw and artifact stores, the publisher and its credits, and the runner's boundary step), the tile-size
    /// threshold the publisher warns at (<c>Overlays/OverlayTiling.cs</c>).
    /// </summary>
    public static readonly IReadOnlyList<string> Boundaries = [BusinessLogic + "Overlays/OverlayTiling.cs"];

    /// <summary>Every hashed file (path relative to the solution folder, '/'), as compiled into this build.</summary>
    public static IReadOnlyList<(string Path, string Sha256)> Files { get; } =
        [.. CodeHashesGenerated.Files.OrderBy(f => f.Path, StringComparer.Ordinal)];

    public static string DatasetHash { get; } = Hash([.. Shared, .. Builders]);

    public static string OverlayHash => DatasetHash;

    public static string DerivedHash { get; } = Hash([.. Shared, .. Derived]);

    public static string PlacesHash { get; } = Hash([.. Shared, .. Places]);

    public static string ChecksHash { get; } = Hash([.. Shared, .. Checks]);

    public static string RepresentationHash { get; } = Hash([.. Shared, .. Representation]);

    public static string LinksHash { get; } = Hash([.. Shared, .. Links]);

    public static string TimetablesHash { get; } = Hash([.. Shared, .. Timetables]);

    public static string BoundariesHash { get; } = Hash([.. Shared, .. Boundaries]);

    /// <summary>The files a path list covers: a path ending in '/' is a folder (with its subfolders), else one file.</summary>
    public static IEnumerable<(string Path, string Sha256)> Covered(IReadOnlyList<string> paths)
    {
        ArgumentNullException.ThrowIfNull(paths);
        return Files.Where(f => paths.Any(p => p.EndsWith('/') ? f.Path.StartsWith(p, StringComparison.Ordinal) : f.Path == p));
    }

    /// <summary>SHA-256 of the covered files (path and hash each) and the runtime version.</summary>
    public static string Hash(IReadOnlyList<string> paths) => Hash(Covered(paths), Environment.Version.ToString());

    public static string Hash(IEnumerable<(string Path, string Sha256)> files, string runtime)
    {
        ArgumentNullException.ThrowIfNull(files);
        var text = new StringBuilder().Append("runtime ").Append(runtime).Append('\n');
        foreach (var (path, sha) in files.OrderBy(f => f.Path, StringComparer.Ordinal))
        {
            text.Append(path).Append('\t').Append(sha).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
