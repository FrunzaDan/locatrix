using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Modules;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// The code a build step's files are made from (ADR-0038, per module since ADR-0059): the SHA-256 of every source file
/// of the shared code and of the step's module with the modules it uses, embedded at compile time
/// (<c>LocatrixCodeHashes</c> in the BusinessLogic project file), plus the .NET runtime version. Editing a module
/// rebuilds its steps and those of the modules that use it; editing shared code rebuilds every step once. A C# file is
/// hashed without blank lines and whole-line comments (<see cref="StepCodeText"/>, ADR-0071): a comment edit reruns nothing.
/// </summary>
public static class StepCode
{
    /// <summary>The project folder every module folder is under, as hashed paths start.</summary>
    public const string BusinessLogic = "Locatrix.BusinessLogic/";

    /// <summary>
    /// The fixed part of the shared code, in every step's hash: the artifact contract, the publish and raw stores, the
    /// package versions, the project file, the DI file and <c>Core/</c> (pipeline, publishing, geography, specs, text,
    /// tiles, sources registry). <see cref="SharedFiles"/> adds the country packs' own code and the modules they use.
    /// </summary>
    public static readonly IReadOnlyList<string> Shared =
    [
        "Directory.Packages.props",
        "Directory.Build.props",
        "Locatrix.Domain/",
        "Locatrix.DataAccess/",
        BusinessLogic + "Locatrix.BusinessLogic.csproj",
        BusinessLogic + "BusinessLogicDependencyInjection.cs",
        BusinessLogic + "Core/",
    ];

    /// <summary>
    /// The list of modules: not hashed, so a new module's line does not rebuild every other step (it changes which steps
    /// exist, not what an existing one publishes; each module's own code is hashed in its folder).
    /// </summary>
    public const string ModuleList = BusinessLogic + "Core/Modules/PipelineModules.cs";

    /// <summary>Every hashed file (path relative to the solution folder, '/'), as compiled into this build.</summary>
    public static IReadOnlyList<(string Path, string Sha256)> Files { get; } =
        [.. CodeHashesGenerated.Files.OrderBy(f => f.Path, StringComparer.Ordinal)];

    /// <summary>The central package versions (<c>Directory.Packages.props</c>) by package name, as compiled into this build.</summary>
    public static IReadOnlyDictionary<string, string> Packages { get; } =
        CodeHashesGenerated.Packages.ToDictionary(p => p.Name, p => p.Version, StringComparer.Ordinal);

    /// <summary>
    /// The code part of an expensive compute cache's key (ADR-0071: the flood analysis, the climate reduction): the
    /// analysis's own <paramref name="version"/> (bumped by hand when its result may change; a golden test on a small real
    /// fixture fails until it is), the hashes of its own files (<paramref name="paths"/>, as <see cref="Covered"/>), the
    /// versions of the packages it computes with (<paramref name="packages"/>, by name) and the runtime's major.minor
    /// version. Nothing else: an edit elsewhere in <c>Core/</c> or a new package line does not recompute it.
    /// </summary>
    /// <exception cref="InvalidOperationException">A path covers no file or a package is not in the central versions (a typo).</exception>
    public static string AnalysisHash(int version, IReadOnlyList<string> paths, IReadOnlyList<string> packages) =>
        AnalysisHash(version, paths, packages, Files, Packages, $"{Environment.Version.Major}.{Environment.Version.Minor}");

    public static string AnalysisHash(
        int version, IReadOnlyList<string> paths, IReadOnlyList<string> packages, IReadOnlyList<(string Path, string Sha256)> files,
        IReadOnlyDictionary<string, string> packageVersions, string runtime)
    {
        ArgumentNullException.ThrowIfNull(paths);
        ArgumentNullException.ThrowIfNull(packages);
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(packageVersions);
        var text = new StringBuilder().Append("analysis ").Append(version.ToString(System.Globalization.CultureInfo.InvariantCulture))
            .Append("\nruntime ").Append(runtime).Append('\n');
        foreach (var path in paths)
        {
            var covered = files.Where(f => IsCovered(f.Path, [path])).ToList();
            if (covered.Count == 0)
            {
                throw new InvalidOperationException($"The analysis code path '{path}' covers no hashed file.");
            }
        }

        foreach (var (path, sha) in files.Where(f => IsCovered(f.Path, paths)).OrderBy(f => f.Path, StringComparer.Ordinal))
        {
            text.Append(path).Append('\t').Append(sha).Append('\n');
        }

        foreach (var name in packages.Order(StringComparer.Ordinal))
        {
            var packageVersion = packageVersions.GetValueOrDefault(name)
                ?? throw new InvalidOperationException($"The package '{name}' is not in Directory.Packages.props.");
            text.Append("package ").Append(name).Append(' ').Append(packageVersion).Append('\n');
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }

    /// <summary>
    /// The shared code alone: the code of boundary levels (ADR-0034: their builders are in the country packs, the
    /// coverage, GeoJSON and tiling code in <c>Core/</c>) and of a builder outside every module (a test's).
    /// </summary>
    public static string SharedHash { get; } = Hash(SharedFiles(Files, PipelineModules.All), Environment.Version.ToString());

    private static readonly IReadOnlyDictionary<string, string> ByModule =
        ModuleHashes(Files, PipelineModules.All, Environment.Version.ToString());

    /// <summary>
    /// What a current code hash is, in words: the module folders whose hash it is ("module Sources/Eurostat"), "the shared
    /// code" for <see cref="SharedHash"/>, or the short hash when no current module has it.
    /// </summary>
    public static string NameOf(string hash)
    {
        ArgumentNullException.ThrowIfNull(hash);
        if (hash == SharedHash)
        {
            return "the shared code";
        }

        var folders = ByModule.Where(m => m.Value == hash).Select(m => m.Key).Order(StringComparer.Ordinal).ToList();
        return folders.Count == 0 ? $"code {Abbreviated(hash)}" : $"module {string.Join(", ", folders)}";
    }

    /// <summary>The first 8 characters of a hash, for log lines.</summary>
    public static string Abbreviated(string hash) => hash.Length > 8 ? hash[..8] : hash;

    /// <summary>Every code hash a step can record now: each module's and <see cref="SharedHash"/> (for the dry run's code check).</summary>
    public static IReadOnlySet<string> CurrentHashes() => ByModule.Values.Append(SharedHash).ToHashSet(StringComparer.Ordinal);

    /// <summary>
    /// The code hash of the steps of <paramref name="type"/>'s module (a builder or a step class; namespace = folder,
    /// <see cref="PipelineModules.OwnerOf(Type)"/>): the shared code, the module and every module it uses. A type outside
    /// every module (a test's) gets <see cref="SharedHash"/>.
    /// </summary>
    public static string HashOf(Type type) =>
        PipelineModules.OwnerOf(type) is { } module ? ByModule[module.Folder] : SharedHash;

    /// <summary>
    /// The shared files: <see cref="Shared"/> without <see cref="ModuleList"/>, the files of every country pack module
    /// (<see cref="PipelineModules.IsCountryPack"/>: <c>Countries/&lt;CC&gt;/*.cs</c>, its <c>Geography/</c> and
    /// <c>Text/</c>) and of every module a pack uses (the CKAN client its boundaries read with).
    /// </summary>
    public static IReadOnlyList<(string Path, string Sha256)> SharedFiles(
        IReadOnlyList<(string Path, string Sha256)> files, IReadOnlyList<IPipelineModule> modules)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(modules);
        var packCode = modules.Where(PipelineModules.IsCountryPack)
            .SelectMany(pack => PipelineModules.Closure(pack, modules)).ToHashSet(StringComparer.Ordinal);
        return [.. files.Where(f => f.Path != ModuleList && (IsCovered(f.Path, Shared) || OwnerFolder(f.Path, modules) is { } owner && packCode.Contains(owner)))];
    }

    /// <summary>
    /// Each module's code hash (by <see cref="IPipelineModule.Folder"/>): <see cref="SharedFiles"/> and the files owned by
    /// the module and by every module it uses, directly or not (<see cref="PipelineModules.Closure"/>).
    /// </summary>
    public static IReadOnlyDictionary<string, string> ModuleHashes(
        IReadOnlyList<(string Path, string Sha256)> files, IReadOnlyList<IPipelineModule> modules, string runtime)
    {
        ArgumentNullException.ThrowIfNull(files);
        ArgumentNullException.ThrowIfNull(modules);
        var shared = SharedFiles(files, modules);
        var owners = files.Select(f => (File: f, Owner: OwnerFolder(f.Path, modules))).Where(f => f.Owner is not null).ToList();
        return modules.ToDictionary(m => m.Folder, m =>
        {
            var closure = PipelineModules.Closure(m, modules).ToHashSet(StringComparer.Ordinal);
            return Hash(shared.Concat(owners.Where(f => closure.Contains(f.Owner!)).Select(f => f.File)).Distinct(), runtime);
        }, StringComparer.Ordinal);
    }

    /// <summary>The files a path list covers: a path ending in '/' is a folder (with its subfolders), else one file.</summary>
    public static IEnumerable<(string Path, string Sha256)> Covered(IReadOnlyList<string> paths)
    {
        ArgumentNullException.ThrowIfNull(paths);
        return Files.Where(f => IsCovered(f.Path, paths));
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

    private static bool IsCovered(string path, IReadOnlyList<string> paths) =>
        paths.Any(p => p.EndsWith('/') ? path.StartsWith(p, StringComparison.Ordinal) : path == p);

    /// <summary>The folder of the module owning a hashed file of <c>Locatrix.BusinessLogic</c>, or null.</summary>
    private static string? OwnerFolder(string path, IReadOnlyList<IPipelineModule> modules)
    {
        var slash = path.LastIndexOf('/');
        return path.StartsWith(BusinessLogic, StringComparison.Ordinal) && slash >= BusinessLogic.Length
            ? PipelineModules.OwnerOf(path[BusinessLogic.Length..slash], modules)?.Folder
            : null;
    }
}
