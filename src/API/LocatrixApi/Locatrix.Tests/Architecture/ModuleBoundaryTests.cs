using System.Text.RegularExpressions;
using Locatrix.BusinessLogic;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.Tests.Architecture;

/// <summary>
/// The module layout as rules (ADR-0059): namespaces follow folders, <c>Core/</c> names no module, a module uses only the
/// modules it declares (so its code hash is true), and every module folder and builder is registered. Ratchets: the
/// lists below are today's offenders; they may only shrink, and a new offender fails.
/// </summary>
public partial class ModuleBoundaryTests
{
    private const string Project = "Locatrix.BusinessLogic/";

    /// <summary>
    /// Files of <c>Core/</c> that still use a module's namespace (file → module folder): the <c>Products/</c> ones remain
    /// until the derived-dataset and place-file contracts move into Core; the pack names the link records; the source
    /// registry still lists the GTFS feeds.
    /// </summary>
    private static readonly HashSet<string> CoreUsesToday = new(StringComparer.Ordinal)
    {
        "Core/Countries/ICountryPack.cs -> Products/Links",
        "Core/Pipeline/PipelineRunner.cs -> Products/Places",
        "Core/Pipeline/PipelineRunner.cs -> Products/Ratios",
        "Core/Pipeline/StepSelection.cs -> Products/Ratios",
        "Core/Pipeline/Steps/DerivedStep.cs -> Products/PointCounts",
        "Core/Pipeline/Steps/DerivedStep.cs -> Products/Ratios",
        "Core/Pipeline/Steps/PlacesStep.cs -> Products/Places",
        "Core/Sources/SourceRegistry.cs -> Sources/Gtfs",
        "Core/Specs/RatioInputCheck.cs -> Products/Ratios",
    };

    /// <summary>
    /// Module uses not declared in <see cref="IPipelineModule.Uses"/> (module → used module): the pack names the link
    /// records its <c>ICountryPack</c> members return, types only, no code its steps run.
    /// </summary>
    private static readonly HashSet<string> UndeclaredUsesToday = new(StringComparer.Ordinal)
    {
        "Countries/RO -> Products/Links",
    };

    private static readonly IReadOnlyList<IPipelineModule> Modules = PipelineModules.All;

    [Fact]
    public void Every_namespace_is_its_folder()
    {
        var wrong = SourceFiles.Of()
            .Select(f => (File: f, Namespace: NamespaceOf(f)))
            .Where(f => f.Namespace is null ? !f.File.EndsWith("/Program.cs", StringComparison.Ordinal) : f.Namespace != FolderNamespace(f.File))
            .Select(f => $"{f.File}: {f.Namespace ?? "(none)"}")
            .ToList();

        Assert.Empty(wrong);
    }

    [Fact]
    public void Core_uses_no_module()
    {
        var uses = BusinessLogicFiles()
            .Where(f => f.StartsWith("Core/", StringComparison.Ordinal) || f == "BusinessLogicDependencyInjection.cs")
            .Where(f => Project + f != StepCode.ModuleList) // the list of modules names them all, by design
            .SelectMany(f => UsedFolders(f).Where(IsModuleFolder).Select(u => $"{f} -> {PipelineModules.OwnerOf(u, Modules)?.Folder ?? u}"))
            .Distinct().Order(StringComparer.Ordinal).ToList();

        // A new use fails; a fixed one too, until its line is removed.
        Assert.Equal(CoreUsesToday.Order(StringComparer.Ordinal), uses);
    }

    [Fact]
    public void A_module_uses_only_the_modules_it_declares()
    {
        // The packs' modules are shared code (StepCode.SharedFiles): every module may use them without declaring them.
        var shared = Modules.Where(PipelineModules.IsCountryPack).SelectMany(p => PipelineModules.Closure(p, Modules)).ToHashSet(StringComparer.Ordinal);
        var found = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var file in BusinessLogicFiles())
        {
            if (PipelineModules.OwnerOf(FolderOf(file), Modules) is not { } module)
            {
                continue;
            }

            var used = UsedFolders(file).Select(u => PipelineModules.OwnerOf(u, Modules)).OfType<IPipelineModule>()
                .Concat(ParentModulesUsed(file, module));
            foreach (var other in used.Where(o => o.Folder != module.Folder && !module.Uses.Contains(o.Folder)))
            {
                if (PipelineModules.IsCountryPack(module) || !shared.Contains(other.Folder))
                {
                    found.Add($"{module.Folder} -> {other.Folder}");
                }
            }
        }

        // A new undeclared use fails; a declared or fixed one too, until its line is removed.
        Assert.Equal(UndeclaredUsesToday.Order(StringComparer.Ordinal), found);
    }

    [Fact]
    public void Every_module_folder_has_one_registered_module()
    {
        Assert.Equal(Modules.Count, Modules.Select(m => m.Folder).Distinct(StringComparer.Ordinal).Count());
        Assert.All(Modules, m =>
        {
            Assert.Equal(m.Name + "Module", m.GetType().Name);
            Assert.Equal(m.Folder, PipelineModules.FolderOf(m.GetType().Namespace));
            Assert.True(File.Exists(Path.Combine(SourceFiles.BackendRoot, Project + m.Folder, m.Name + "Module.cs")), m.Folder);
            Assert.All(m.Uses, u => Assert.Contains(u, Modules.Where(o => o != m).Select(o => o.Folder)));
        });

        // A module class not in the list, or a provider or product file outside every module, fails.
        var moduleFiles = BusinessLogicFiles().Where(f => f.EndsWith("Module.cs", StringComparison.Ordinal) && !f.StartsWith("Core/Modules/", StringComparison.Ordinal));
        Assert.Equal(Modules.Select(m => $"{m.Folder}/{m.Name}Module.cs").Order(StringComparer.Ordinal), moduleFiles.Order(StringComparer.Ordinal));
        var unowned = BusinessLogicFiles()
            .Where(f => ModuleRoot().IsMatch(f))
            .Where(f => PipelineModules.OwnerOf(FolderOf(f), Modules) is not { } owner || PipelineModules.IsCountryPack(owner))
            .ToList();
        Assert.Empty(unowned);
    }

    [Fact]
    public void Every_registered_builder_and_step_lives_in_a_registered_module()
    {
        using var provider = Provider(out var directory);
        try
        {
            provider.GetRequiredService<PipelineRunner>();
            IEnumerable<object> registered =
            [
                .. provider.GetServices<IDatasetBuilder>(),
                .. provider.GetServices<IDerivedDatasetBuilder>(),
                .. provider.GetServices<IOverlayBuilder>(),
                .. provider.GetServices<IPipelineStep>(),
            ];
            var outside = registered.Select(b => b.GetType()).Where(t => PipelineModules.OwnerOf(t) is null).Select(t => t.FullName).Distinct().ToList();

            Assert.Empty(outside);
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    /// <summary>The service provider the CLI builds, over an empty temporary data folder.</summary>
    internal static ServiceProvider Provider(out DirectoryInfo directory)
    {
        directory = Directory.CreateTempSubdirectory("locatrix-modules");
        return new ServiceCollection()
            .AddLogging()
            .AddBusinessLogic()
            .AddDataAccess(new RawStoreOptions { Directory = directory.FullName }, new ArtifactStoreOptions { Directory = directory.FullName })
            .AddRemoteFiles()
            .BuildServiceProvider();
    }

    /// <summary>The BusinessLogic files, as paths from the project folder.</summary>
    private static IEnumerable<string> BusinessLogicFiles() =>
        SourceFiles.Of("Locatrix.BusinessLogic").Select(f => f[Project.Length..]);

    private static string FolderOf(string file) => Path.GetDirectoryName(file)!.Replace('\\', '/');

    private static bool IsModuleFolder(string folder) =>
        folder.StartsWith("Sources/", StringComparison.Ordinal) || folder.StartsWith("Products/", StringComparison.Ordinal)
        || folder.StartsWith("Countries/", StringComparison.Ordinal);

    /// <summary>
    /// The BusinessLogic folders a file names in its <c>using</c> directives and fully qualified names (a fully qualified
    /// type gives its namespace's folder plus the type name, which <see cref="PipelineModules.OwnerOf(string, IReadOnlyList{IPipelineModule})"/> ignores).
    /// </summary>
    private static IEnumerable<string> UsedFolders(string file) =>
        SourceFiles.CodeLines(Project + file)
            .Where(l => !l.TrimStart().StartsWith("namespace ", StringComparison.Ordinal))
            .SelectMany(l => QualifiedName().Matches(l))
            .Select(m => m.Groups[1].Value.Replace('.', '/'))
            .Distinct(StringComparer.Ordinal);

    /// <summary>
    /// A nested module sees its parent namespaces' types without a <c>using</c> (LocalBudgets sees Mdlpa's): the parent
    /// modules whose top-level type names the file's code mentions.
    /// </summary>
    private static IEnumerable<IPipelineModule> ParentModulesUsed(string file, IPipelineModule module)
    {
        var code = string.Join('\n', SourceFiles.CodeLines(Project + file));
        foreach (var parent in Modules.Where(p => p != module && module.Folder.StartsWith(p.Folder + "/", StringComparison.Ordinal)))
        {
            var types = BusinessLogicFiles().Where(f => PipelineModules.OwnerOf(FolderOf(f), Modules) == parent)
                .SelectMany(f => TopLevelType().Matches(File.ReadAllText(Path.Combine(SourceFiles.BackendRoot, Project + f))).Select(m => m.Groups[1].Value));
            if (types.Any(t => Regex.IsMatch(code, $@"\b{t}\b")))
            {
                yield return parent;
            }
        }
    }

    private static string? NamespaceOf(string file) =>
        SourceFiles.CodeLines(file).Select(l => NamespaceLine().Match(l)).FirstOrDefault(m => m.Success)?.Groups[1].Value;

    private static string FolderNamespace(string file) => FolderOf(file).Replace('/', '.');

    [GeneratedRegex(@"^namespace\s+([\w.]+)\s*;")]
    private static partial Regex NamespaceLine();

    [GeneratedRegex(@"\bLocatrix\.BusinessLogic\.([A-Z][\w.]*\w)")]
    private static partial Regex QualifiedName();

    [GeneratedRegex(@"(?m)^(?:public |internal )?(?:(?:sealed|static|abstract|partial|readonly) )*(?:class|record struct|record|struct|enum|interface) ([A-Z]\w*)")]
    private static partial Regex TopLevelType();

    /// <summary>Provider and product files: every one belongs to a module of its own, not to a pack.</summary>
    [GeneratedRegex(@"^(Sources/|Products/|Countries/[A-Z]{2}/Sources/)")]
    private static partial Regex ModuleRoot();
}
