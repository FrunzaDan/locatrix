using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging.Abstractions;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// A renamed overlay (ADR-0063): the pack lists its former id, the catalog entry carries it, the entry and the folder
/// under the former id go (no orphan), the changelog records a new version rather than a removal, and while the
/// renamed layer has never published, the entry under its former id stays.
/// </summary>
public partial class StepKeepTests
{
    private static readonly Dictionary<string, IReadOnlyList<string>> Renamed = new(StringComparer.Ordinal) { ["xf-quakes"] = ["quakes"] };

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_renamed_overlay_replaces_its_former_entry_and_leaves_no_folder_behind(bool only)
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        Assert.Equal(0, await RenameRunner(raw, store, people, ratio, new Pack(), new QuakeLayer("quakes")).RunAsync(new PipelineOptions(null), ct));
        Assert.True(store.Files.ContainsKey("overlays/quakes/features.geojson"));

        var options = only ? PipelineOptions.FromArgs(["build", "--only", "xf-quakes"]) : new PipelineOptions(null);
        Assert.Equal(0, await RenameRunner(raw, store, people, ratio, new RenamingPack(new Pack(), Renamed), new QuakeLayer("xf-quakes")).RunAsync(options, ct));

        var catalog = JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!;
        var overlay = Assert.Single(catalog.Overlays!);
        Assert.Equal(("xf-quakes", "overlays/xf-quakes/features.geojson"), (overlay.Id, overlay.Path));
        Assert.Equal(["quakes"], overlay.FormerIds!);
        Assert.All(catalog.Datasets, d => Assert.Null(d.FormerIds));
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("overlays/quakes/", StringComparison.Ordinal));
        Assert.DoesNotContain(Report(store).Steps, s => s.Id == "quakes");
        var changelog = JsonSerializer.Deserialize<ChangelogArtifact>(store.Files[PublishedChangelog.FileName], Web)!;
        var entry = changelog.Entries[0];
        Assert.Equal((ChangelogKinds.Overlay, "xf-quakes", ChangelogChanges.Changed), (entry.Kind, entry.Id, entry.Change));
        Assert.DoesNotContain(changelog.Entries, e => e.Id == "quakes" && e.Change == ChangelogChanges.Removed);
    }

    [Fact]
    public async Task A_renamed_overlay_whose_first_build_fails_keeps_the_entry_and_files_under_its_former_id()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await RenameRunner(raw, store, people, ratio, new Pack(), new QuakeLayer("quakes")).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(1, await RenameRunner(raw, store, people, ratio, new RenamingPack(new Pack(), Renamed), new QuakeLayer("xf-quakes", throws: true))
            .RunAsync(new PipelineOptions(null), ct));

        var catalog = JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!;
        Assert.Equal("quakes", Assert.Single(catalog.Overlays!).Id);
        Assert.True(store.Files.ContainsKey("overlays/quakes/features.geojson"));
    }

    [Fact]
    public async Task A_withdrawn_overlay_leaves_the_catalog_and_its_files_go_while_one_nobody_builds_stays()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await RenameRunner(raw, store, people, ratio, new Pack(), new QuakeLayer("quakes")).RunAsync(new PipelineOptions(null), ct);

        // Its builder is gone: the entry and its files stay (ADR-0034), and the changelog says it was removed.
        await RenameRunner(raw, store, people, ratio, new Pack(), new QuakeLayer("xf-other")).RunAsync(new PipelineOptions(null), ct);
        Assert.Contains(JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!.Overlays!, o => o.Id == "quakes");

        await RenameRunner(raw, store, people, ratio, new RenamingPack(new Pack(), CountryPacks.NoFormerIds, ["quakes"]), new QuakeLayer("xf-other"))
            .RunAsync(new PipelineOptions(null), ct);

        Assert.Equal("xf-other", Assert.Single(JsonSerializer.Deserialize<PublishedCatalog>(store.Files["catalog.json"], Web)!.Overlays!).Id);
        Assert.DoesNotContain(store.Files.Keys, k => k.StartsWith("overlays/quakes/", StringComparison.Ordinal));
        Assert.DoesNotContain(Report(store).Steps, s => s.Id == "quakes");
        var changelog = JsonSerializer.Deserialize<ChangelogArtifact>(store.Files[PublishedChangelog.FileName], Web)!;
        Assert.Single(changelog.Entries, e => e.Id == "quakes" && e.Change == ChangelogChanges.Removed);
    }

    private static PipelineRunner RenameRunner(
        IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, ShareBuilder ratio, ICountryPack pack, IOverlayBuilder overlay)
    {
        ICountryPack[] packs = [pack];
        return new(raw, new ArtifactPublisher(store, packs), packs, [people], [ratio], [overlay], [], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);
    }

    /// <summary>One point in the north province.</summary>
    private sealed class QuakeLayer(string id, bool throws = false) : IOverlayBuilder
    {
        public string OverlayId => id;

        public Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
        {
            if (throws)
            {
                throw new InvalidDataException("The feed is down.");
            }

            var draft = new OverlayDraft(id, "Quakes", "Test.", Domain.Catalog.Categories.Demographics, OverlayGeometry.Point,
                [SourceRegistry.UsgsComcat.Id], "2026", [], new OverlayStyle(), ["test://quakes"], DateTimeOffset.UnixEpoch, null, [], 3);
            OverlayFeature[] features = [new("q1", "Quake", new Point(0.5, 0.5), new Dictionary<string, object?>())];
            return Task.FromResult(new OverlayBuildOutput(draft, features));
        }
    }

    /// <summary>A pack with former ids (ADR-0063) or withdrawn ones (ADR-0102), otherwise <paramref name="inner"/>.</summary>
    private sealed class RenamingPack(
        ICountryPack inner, IReadOnlyDictionary<string, IReadOnlyList<string>> formerIds, IReadOnlyCollection<string>? withdrawn = null) : ICountryPack
    {
        public string Code => inner.Code;

        public string Name => inner.Name;

        public IReadOnlyList<string> CodeSchemes => inner.CodeSchemes;

        public string LocalCodeScheme => inner.LocalCodeScheme;

        public string Adjective => inner.Adjective;

        public string SpecsFolder => inner.SpecsFolder;

        public string TranslationsFolder => inner.TranslationsFolder;

        public IReadOnlyList<IBoundarySource> Boundaries => inner.Boundaries;

        public IReadOnlyList<CategoryInfo> Categories => inner.Categories;

        public IReadOnlyDictionary<string, IReadOnlyList<string>> FormerIds => formerIds;

        public IReadOnlyCollection<string> WithdrawnIds => withdrawn ?? [];

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => inner.LoadGeographyAsync(raw, issues, ct);

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => inner.Levels(boundaries);

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }
}
