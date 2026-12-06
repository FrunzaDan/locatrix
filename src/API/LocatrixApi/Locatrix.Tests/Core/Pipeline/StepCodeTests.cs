using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Aep;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa.LocalBudgets;
using Locatrix.BusinessLogic.Products.Ratios;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>ADR-0038 and ADR-0059: a step's code hash is the shared code, its module and the modules it uses.</summary>
public class StepCodeTests
{
    private const string Runtime = "10.0.0";
    private const string BusinessLogic = StepCode.BusinessLogic;

    private static readonly IReadOnlyList<IPipelineModule> Modules = PipelineModules.All;

    [Fact]
    public void The_shared_code_is_core_the_packs_and_what_the_packs_use()
    {
        var shared = StepCode.SharedFiles(StepCode.Files, Modules).Select(f => f.Path).ToList();

        Assert.Contains("Locatrix.Domain/Build/BuildReport.cs", shared);
        Assert.Contains("Locatrix.DataAccess/Raw/RawStore.cs", shared);
        Assert.Contains("Directory.Packages.props", shared);
        Assert.Contains(BusinessLogic + "BusinessLogicDependencyInjection.cs", shared);
        Assert.Contains(BusinessLogic + "Core/Geography/GeoMatcher.cs", shared);
        Assert.Contains(BusinessLogic + "Core/Publishing/ArtifactPublisher.cs", shared);
        Assert.Contains(BusinessLogic + "Countries/RO/RomaniaPack.cs", shared);
        Assert.Contains(BusinessLogic + "Countries/RO/Geography/UatBoundaryBuilder.cs", shared);
        Assert.Contains(BusinessLogic + "Sources/Ckan/CkanClient.cs", shared);
        Assert.DoesNotContain(StepCode.ModuleList, shared);
        Assert.DoesNotContain(shared, p => p.EndsWith(".json", StringComparison.Ordinal));
        Assert.DoesNotContain(shared, p => p.StartsWith(BusinessLogic + "Countries/RO/Sources/", StringComparison.Ordinal));
        Assert.DoesNotContain(shared, p => p.StartsWith(BusinessLogic + "Products/", StringComparison.Ordinal));
        Assert.DoesNotContain(shared, p => p.StartsWith(BusinessLogic + "Sources/Osm/", StringComparison.Ordinal));
    }

    [Fact]
    public void Every_business_logic_file_is_shared_or_in_a_module()
    {
        var shared = StepCode.SharedFiles(StepCode.Files, Modules).Select(f => f.Path).ToHashSet(StringComparer.Ordinal);
        var loose = StepCode.Files.Select(f => f.Path)
            .Where(p => p.StartsWith(BusinessLogic, StringComparison.Ordinal) && !shared.Contains(p) && p != StepCode.ModuleList)
            .Where(p => !p.StartsWith(BusinessLogic + "Basemap/", StringComparison.Ordinal)) // the basemap command, no build step
            .Where(p => PipelineModules.OwnerOf(Path.GetDirectoryName(p[BusinessLogic.Length..])!.Replace('\\', '/'), Modules) is null)
            .ToList();

        Assert.Empty(loose);
    }

    [Fact]
    public void A_change_in_a_module_changes_its_hash_and_those_of_the_modules_using_it_only()
    {
        var files = StepCode.Files;
        var before = StepCode.ModuleHashes(files, Modules, Runtime);
        foreach (var module in Modules.Where(m => !PipelineModules.IsCountryPack(m) && !IsUsedByAPack(m)))
        {
            var edited = Edit(files, f => f.StartsWith($"{BusinessLogic}{module.Folder}/{module.Name}Module.cs", StringComparison.Ordinal));
            var after = StepCode.ModuleHashes(edited, Modules, Runtime);

            var changed = Modules.Where(m => before[m.Folder] != after[m.Folder]).Select(m => m.Name).Order(StringComparer.Ordinal);
            var users = Modules.Where(m => PipelineModules.Closure(m, Modules).Contains(module.Folder)).Select(m => m.Name).Order(StringComparer.Ordinal);
            Assert.Equal(users, changed);
        }

        // A module nobody uses: only its own steps rebuild.
        var aep = StepCode.ModuleHashes(Edit(files, f => f.EndsWith("/Aep/AepTurnoutBuilder.cs", StringComparison.Ordinal)), Modules, Runtime);
        Assert.Equal(["Countries/RO/Sources/Aep"], Modules.Where(m => before[m.Folder] != aep[m.Folder]).Select(m => m.Folder));
    }

    [Theory]
    [InlineData(BusinessLogic + "Core/Pipeline/StepExecutor.cs")]
    [InlineData(BusinessLogic + "Countries/RO/RomaniaPack.cs")]
    [InlineData(BusinessLogic + "Sources/Ckan/CkanClient.cs")]
    [InlineData("Locatrix.Domain/Build/BuildReport.cs")]
    public void A_change_in_shared_code_changes_every_hash(string path)
    {
        var before = StepCode.ModuleHashes(StepCode.Files, Modules, Runtime);
        var after = StepCode.ModuleHashes(Edit(StepCode.Files, f => f == path), Modules, Runtime);

        Assert.All(Modules, m => Assert.NotEqual(before[m.Folder], after[m.Folder]));
    }

    [Fact]
    public void A_new_line_in_the_module_list_changes_no_hash()
    {
        var before = StepCode.ModuleHashes(StepCode.Files, Modules, Runtime);
        var after = StepCode.ModuleHashes(Edit(StepCode.Files, f => f == StepCode.ModuleList), Modules, Runtime);

        Assert.Equal(before, after);
    }

    [Fact]
    public void A_step_finds_its_module_from_its_type()
    {
        var hashes = StepCode.ModuleHashes(StepCode.Files, Modules, Environment.Version.ToString());

        Assert.Equal(hashes["Countries/RO/Sources/Aep"], StepCode.HashOf(typeof(AepTurnoutBuilder)));
        Assert.Equal(hashes["Countries/RO/Sources/Anm"], StepCode.HashOf(typeof(RoAdaptClimateBuilder))); // a subfolder of Anm
        Assert.Equal(hashes["Countries/RO/Sources/Mdlpa/LocalBudgets"], StepCode.HashOf(typeof(LocalBudgetBuilder))); // nested module
        Assert.Equal(hashes["Countries/RO/Sources/Mdlpa"], StepCode.HashOf(typeof(MdlpaPaymentsBuilder)));
        Assert.Equal(hashes["Products/Ratios"], StepCode.HashOf(typeof(RatioDatasetBuilder)));
        Assert.Equal(StepCode.SharedHash, StepCode.HashOf(typeof(StepCodeTests))); // outside every module
        Assert.NotEqual(StepCode.HashOf(typeof(LocalBudgetBuilder)), StepCode.HashOf(typeof(MdlpaPaymentsBuilder)));
    }

    [Fact]
    public void The_hash_is_over_paths_contents_and_the_runtime()
    {
        (string, string)[] files = [("a.cs", "1"), ("b.cs", "2")];
        Assert.Equal(StepCode.Hash(files, "10.0.0"), StepCode.Hash(files.Reverse(), "10.0.0"));
        Assert.NotEqual(StepCode.Hash(files, "10.0.0"), StepCode.Hash([("a.cs", "1"), ("b.cs", "3")], "10.0.0"));
        Assert.NotEqual(StepCode.Hash(files, "10.0.0"), StepCode.Hash(files, "10.0.1"));
    }

    private static bool IsUsedByAPack(IPipelineModule module) =>
        Modules.Where(PipelineModules.IsCountryPack).Any(p => PipelineModules.Closure(p, Modules).Contains(module.Folder));

    private static List<(string Path, string Sha256)> Edit(IReadOnlyList<(string Path, string Sha256)> files, Func<string, bool> which)
    {
        var edited = files.Select(f => which(f.Path) ? (f.Path, Sha256: "edited") : f).ToList();
        Assert.NotEqual(files, edited);
        return edited;
    }
}
