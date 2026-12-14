using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// ADR-0038, 2026-12-14 amendment, for the boundary levels: their files (GeoJSON, tiles, bounds) are recorded with their
/// SHA-256 and re-hashed when kept, so a file cut short or deleted rebuilds that level, which writes the same bytes again;
/// the place files follow the level's published bytes, so they are kept when the rebuilt files are the same and run
/// when they differ.
/// </summary>
public partial class StepKeepTests
{
    private const string Nuts3Boundaries = "geo/XF/boundaries-nuts3.geojson";
    private const string Nuts3Tiles = "geo/XF/boundaries-nuts3.pmtiles";
    private const string Nuts3Bounds = "geo/XF/bounds-nuts3.json";

    [Fact]
    public async Task A_level_records_its_published_files_with_their_hashes()
    {
        var (store, raw, people, ratio) = Setup();
        await BoundaryRunner(raw, store, people, ratio, new Squares()).RunAsync(new PipelineOptions(null), TestContext.Current.CancellationToken);

        var outputs = Sidecar(store).Steps.Single(e => e.Id == "boundaries-nuts3").Outputs!;
        Assert.Equal([Nuts3Boundaries, Nuts3Tiles, Nuts3Bounds], outputs.Select(f => f.Path));
        Assert.All(outputs, f => Assert.Equal(Sha(store.Files[f.Path]), f.Sha256));
    }

    [Fact]
    public async Task A_boundary_file_cut_short_rebuilds_only_that_level_into_the_same_bytes_and_keeps_its_dependents()
    {
        var (store, raw, people, ratio) = Setup();
        var squares = new Squares();
        var ct = TestContext.Current.CancellationToken;
        await BoundaryRunner(raw, store, people, ratio, squares).RunAsync(new PipelineOptions(null), ct);
        var before = new Dictionary<string, byte[]>(store.Files);
        var whole = store.Files[Nuts3Boundaries];
        store.Files[Nuts3Boundaries] = whole[..(whole.Length / 2)];

        Assert.Equal(0, await BoundaryRunner(raw, store, people, ratio, squares).RunAsync(new PipelineOptions(null), ct));

        Assert.Equal(2, squares.Builds);
        var report = Report(store);
        var level = report.Steps.Single(s => s.Id == "boundaries-nuts3");
        Assert.Null(level.KeptSince);
        var issue = Assert.Single(level.Issues, i => i.Code == PartHasher.ChangedCode);
        Assert.Contains(Nuts3Boundaries, issue.Message, StringComparison.Ordinal);
        Assert.Equal(whole, store.Files[Nuts3Boundaries]);
        // Its dependents and everything else are kept: the rebuilt level has the bytes they were made from.
        Assert.Equal((1, 1), (people.Builds, ratio.Builds));
        Assert.All(report.Steps.Where(s => s.Kind is not ("geography" or "texts" or "boundaries")), s => Assert.NotNull(s.KeptSince));
        Assert.All(before.Where(f => !IsReport(f.Key) && f.Key != "build-inputs.json"), f => Assert.Equal(f.Value, store.Files[f.Key]));

        // Whole again: the next plain build keeps the level too, without the note of the run that rewrote it.
        await BoundaryRunner(raw, store, people, ratio, squares).RunAsync(new PipelineOptions(null), ct);
        Assert.Equal(2, squares.Builds);
        Assert.DoesNotContain(Report(store).Steps.Single(s => s.Id == "boundaries-nuts3").Issues, i => i.Code == PartHasher.ChangedCode);
    }

    [Fact]
    public async Task A_deleted_tile_archive_rebuilds_the_level_and_writes_it_again()
    {
        var (store, raw, people, ratio) = Setup();
        var squares = new Squares();
        var ct = TestContext.Current.CancellationToken;
        await BoundaryRunner(raw, store, people, ratio, squares).RunAsync(new PipelineOptions(null), ct);
        var tiles = store.Files[Nuts3Tiles];
        store.Files.Remove(Nuts3Tiles);

        await BoundaryRunner(raw, store, people, ratio, squares).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(2, squares.Builds);
        Assert.Equal(tiles, store.Files[Nuts3Tiles]);
        Assert.NotNull(Report(store).Steps.Single(s => s.Id == "places").KeptSince);
    }

    [Fact]
    public async Task A_level_rebuilt_into_other_bytes_runs_the_place_files_and_into_the_same_bytes_keeps_them()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await BoundaryRunner(raw, store, people, ratio, new Squares()).RunAsync(new PipelineOptions(null), ct);

        // Asked for by name, the same squares: the level runs, the place files are kept.
        await BoundaryRunner(raw, store, people, ratio, new Squares()).RunAsync(PipelineOptions.FromArgs(["build", "--only", "boundaries-nuts3"]), ct);
        var report = Report(store);
        Assert.Null(report.Steps.Single(s => s.Id == "boundaries-nuts3").KeptSince);
        Assert.NotNull(report.Steps.Single(s => s.Id == "places").KeptSince);

        // Squares moved: other bytes, so the place files run.
        await BoundaryRunner(raw, store, people, ratio, new Squares(shift: 1)).RunAsync(PipelineOptions.FromArgs(["build", "--only", "boundaries-nuts3"]), ct);
        report = Report(store);
        Assert.Null(report.Steps.Single(s => s.Id == "places").KeptSince);
        Assert.Contains("boundaries-nuts3", report.Steps.Single(s => s.Id == "places").Inputs!.Other!.Keys);
    }

    private static PipelineRunner BoundaryRunner(IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, ShareBuilder ratio, Squares squares)
    {
        ICountryPack[] packs = [new BoundaryPack(new Pack(), squares)];
        return new(raw, new ArtifactPublisher(store, packs), packs, [people], [ratio], [], [], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);
    }

    /// <summary><paramref name="inner"/> with one given boundary source (which counts its builds).</summary>
    private sealed class BoundaryPack(ICountryPack inner, IBoundarySource boundaries) : ICountryPack
    {
        public string Code => inner.Code;

        public string Name => inner.Name;

        public IReadOnlyList<string> CodeSchemes => inner.CodeSchemes;

        public string LocalCodeScheme => inner.LocalCodeScheme;

        public string Adjective => inner.Adjective;

        public string SpecsFolder => inner.SpecsFolder;

        public string TranslationsFolder => inner.TranslationsFolder;

        public IReadOnlyList<IBoundarySource> Boundaries => [boundaries];

        public IReadOnlyList<CategoryInfo> Categories => inner.Categories;

        public Task<GeographyReference> LoadGeographyAsync(IRawStore raw, IssueLog issues, CancellationToken ct) => inner.LoadGeographyAsync(raw, issues, ct);

        public IReadOnlyList<GeoLevelInfo> Levels(IReadOnlyDictionary<string, string> boundaries) => inner.Levels(boundaries);

        public CountryInfo CountryInfo(GeographyReference geography, CountryBoundaries boundaries) =>
            CountryPacks.StandardCountryInfo(this, geography, boundaries);
    }
}
