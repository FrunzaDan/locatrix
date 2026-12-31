using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Content;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Tests.Architecture;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.Tests.Core.Modules;

/// <summary>ADR-0059 and ADR-0060: the module list, the spec kinds it gives, and what its modules register.</summary>
public class PipelineModulesTests
{
    [Fact]
    public void The_list_is_sorted_by_name_with_one_module_per_name()
    {
        var names = PipelineModules.All.Select(m => m.Name).ToList();

        Assert.Equal(names.Order(StringComparer.Ordinal), names);
        Assert.Equal(names.Count, names.Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public void The_spec_kinds_are_the_modules_kinds_sorted()
    {
        Assert.Equal(
            ["census-table", "eurostat-regional", "gtfs-static", "local-budget", "osm-count", "point-count", "points", "ratio", "roadapt-climate", "table", "tempo-county", "tempo-locality", "tempo-national"],
            SpecKindRegistry.Names);
        Assert.Equal(PipelineModules.All.SelectMany(m => m.Kinds).Count(), SpecKindRegistry.All.Count);
        Assert.Same(PipelineModules.All.Single(m => m.Name == "Tempo").Kinds[0], SpecKindRegistry.Find("tempo-county"));
    }

    [Fact]
    public void Every_spec_file_gets_one_builder_and_every_id_is_built_once()
    {
        using var provider = ModuleBoundaryTests.Provider(out var directory);
        try
        {
            provider.GetRequiredService<PipelineRunner>(); // the start-up checks pass
            // An overlay spec file (kind points, ADR-0061) is built by an overlay builder of the same id.
            var ids = provider.GetServices<IDatasetBuilder>().Select(b => b.DatasetId)
                .Concat(provider.GetServices<IDerivedDatasetBuilder>().Select(b => b.DatasetId))
                .Concat(provider.GetServices<IOverlayBuilder>().Select(b => b.OverlayId)).ToList();

            Assert.Equal(ids.Count, ids.Distinct(StringComparer.Ordinal).Count());
            Assert.All(DatasetSpecs.Embedded.Files, f => Assert.Contains(f.DatasetId, ids));
            Assert.Equal(["checks", "clusters", "content", "gaps-series", "knowledge", "links", "logos", "peers", "place-centres", "relations", "representation", "search-index", "standouts", "timetable-stops", "timetable-tracks", "timetables", "transit", "twins"], provider.GetServices<IPipelineStep>().Select(s => s.Id).Order(StringComparer.Ordinal));
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    [Fact]
    public void Changed_checks_the_dated_steps_and_names_the_others_that_read_sources()
    {
        using var provider = ModuleBoundaryTests.Provider(out var directory);
        try
        {
            var steps = provider.GetServices<IPipelineStep>().OrderBy(s => s.Id, StringComparer.Ordinal).ToList();

            Assert.Equal(["timetable-tracks", "timetables", "transit"], steps.Where(s => s.ChecksSources).Select(s => s.Id));
            Assert.Equal(["logos", "representation"], steps.Where(s => s.NotChecked is not null).Select(s => s.Id));
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    [Fact]
    public void Every_overlay_id_is_its_countrys_and_the_renamed_ones_keep_their_former_ids()
    {
        using var provider = ModuleBoundaryTests.Provider(out var directory);
        try
        {
            provider.GetRequiredService<PipelineRunner>(); // the id rules pass (StepIdRules, ADR-0063)
            var overlays = provider.GetServices<IOverlayBuilder>().Select(b => b.OverlayId).Order(StringComparer.Ordinal).ToList();
            Assert.All(overlays, id => Assert.True(CountryIds.BelongsTo(id, "RO"), id));
            var pack = Assert.Single(provider.GetServices<ICountryPack>());
            // Every former id is one of these overlays' (no dataset was renamed); the OSM point layers end in "-points".
            Assert.All(pack.FormerIds.Keys, id => Assert.Contains(id, overlays));
            Assert.Equal(
                ["air-quality-stations", "earthquakes", "firms-fire-detections", "osm-fuel-charging", "osm-hospitals", "osm-pharmacies",
                 "osm-schools", "osm-transport-stops", "rail-stations", "weather-stations", "wikidata-monuments"],
                pack.FormerIds.Values.SelectMany(f => f).Order(StringComparer.Ordinal));
            // The layers a written view links to (ADR-0104, ADR-0107) are overlays a builder makes.
            var linked = ContentFiles.EmbeddedFiles([pack]).Where(f => f.Path.Contains("/views/", StringComparison.Ordinal))
                .SelectMany(f => JsonDocument.Parse(f.Json).RootElement.GetProperty("figures").EnumerateArray())
                .SelectMany(f => f.TryGetProperty("layers", out var l) ? l.EnumerateArray().Select(x => x.GetString()!) : []).ToList();
            Assert.NotEmpty(linked);
            Assert.All(linked, id => Assert.Contains(id, overlays));
            Assert.All(overlays.Where(id => id.StartsWith("ro-osm-", StringComparison.Ordinal)), id => Assert.EndsWith("-points", id, StringComparison.Ordinal));
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    [Fact]
    public void A_folder_belongs_to_the_deepest_module_containing_it()
    {
        Assert.Equal("Countries/RO/Sources/Mdlpa/LocalBudgets", PipelineModules.OwnerOf("Countries/RO/Sources/Mdlpa/LocalBudgets", PipelineModules.All)?.Folder);
        Assert.Equal("Countries/RO/Sources/Mdlpa", PipelineModules.OwnerOf("Countries/RO/Sources/Mdlpa", PipelineModules.All)?.Folder);
        Assert.Equal("Countries/RO/Sources/Anm", PipelineModules.OwnerOf("Countries/RO/Sources/Anm/RoAdapt", PipelineModules.All)?.Folder);
        Assert.Equal("Countries/RO", PipelineModules.OwnerOf("Countries/RO/Geography", PipelineModules.All)?.Folder);
        Assert.Null(PipelineModules.OwnerOf("Sources/OsmX", PipelineModules.All)); // a prefix of a name is not a folder
        Assert.Null(PipelineModules.OwnerOf("Core/Pipeline", PipelineModules.All));
        Assert.Equal("Sources/Osm", PipelineModules.FolderOf("Locatrix.BusinessLogic.Sources.Osm"));
        Assert.Null(PipelineModules.FolderOf("Locatrix.Tests.Core"));
    }

    [Fact]
    public void A_closure_follows_uses_through_other_modules()
    {
        var pointCounts = PipelineModules.All.Single(m => m.Name == "PointCounts");
        var closure = PipelineModules.Closure(pointCounts, PipelineModules.All);

        Assert.Contains("Products/PointCounts", closure);
        Assert.Contains("Sources/Osm", closure);
        Assert.DoesNotContain("Products/Ratios", closure); // the derived-builder contract is Core's since wave 20
        Assert.All(PipelineModules.All.Single(m => m.Name == "Osm").Uses, u => Assert.Contains(u, closure)); // through Osm
        Assert.Equal(closure.Order(StringComparer.Ordinal), closure);
    }
}
