using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// Registered pipeline steps (ADR-0059): run in their phase's place, a throw failing that step only (the catalog and the
/// report are still written), carried when not selected, and an inactive step neither run nor accepted by <c>--only</c>.
/// </summary>
public partial class StepKeepTests
{
    [Fact]
    public async Task A_registered_step_runs_in_its_phase_and_a_throw_fails_only_that_step()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var throwing = new FakeStep("throwing", PipelinePhase.Links, active: true, throws: true);

        Assert.Equal(1, await Runner(raw, store, people, ratio, throwing).RunAsync(new PipelineOptions(null), ct));

        var report = Report(store);
        Assert.Equal(["geography", "boundaries-nuts3", "people", "people-share", "places", "throwing", "catalog-texts"], report.Steps.Select(s => s.Id));
        var failed = report.Steps.Single(s => s.Id == "throwing");
        Assert.Equal((DatasetStatus.Failed, "throwing"), (failed.Status, failed.Kind));
        Assert.Equal(IssueCodes.BuildFailed, Assert.Single(failed.Issues).Code);
        Assert.Null(failed.Inputs);
        Assert.True(store.Files.ContainsKey("catalog.json"));
        Assert.Equal(1, throwing.Runs);
    }

    [Fact]
    public async Task A_step_not_selected_is_carried_and_an_inactive_step_is_neither_run_nor_known()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var step = new FakeStep("extra", PipelinePhase.Checks, active: true, throws: false);
        var inactive = new FakeStep("inactive", PipelinePhase.Checks, active: false, throws: false);
        await Runner(raw, store, people, ratio, step, inactive).RunAsync(new PipelineOptions(null), ct);
        var first = Report(store).Steps.Single(s => s.Id == "extra");

        Assert.Equal(0, await Runner(raw, store, people, ratio, step, inactive).RunAsync(new PipelineOptions(new HashSet<string> { "people" }), ct));
        Assert.Equal(2, await Runner(raw, store, people, ratio, step, inactive).RunAsync(new PipelineOptions(new HashSet<string> { "inactive" }), ct));

        Assert.Equal(1, step.Runs);
        Assert.Equal(0, inactive.Runs);
        var carried = Report(store).Steps.Single(s => s.Id == "extra");
        Assert.Equal((first.StartedAt, first.Inputs?.Hash), (carried.StartedAt, carried.Inputs?.Hash));
        Assert.DoesNotContain(Report(store).Steps, s => s.Id == "inactive");
    }

    private static PipelineRunner Runner(IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, ShareBuilder ratio, params IPipelineStep[] steps)
    {
        ICountryPack[] packs = [new Pack()];
        return new(raw, new ArtifactPublisher(store, packs), packs, [people], [ratio], [], steps, new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);
    }

    /// <summary>A step of no dependency that records its runs and publishes nothing, or throws.</summary>
    private sealed class FakeStep(string id, PipelinePhase phase, bool active, bool throws) : IPipelineStep
    {
        public int Runs { get; private set; }

        public string Id => id;

        public PipelinePhase Phase => phase;

        public bool Active => active;

        public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

        public async Task ExecuteAsync(StepContext context, CancellationToken ct)
        {
            if (!context.Executor.SelectOrCarry(id))
            {
                return;
            }

            await context.Executor.KeepOrRunAsync(new StepWork(
                id, id, new FingerprintParts("code", "geo"), [], ReadsSources: false, _ => { }, _ => { },
                (issues, _) =>
                {
                    Runs++;
                    return throws
                        ? throw new InvalidDataException("The fake step failed.")
                        : Task.FromResult(StepExecutor.Step(id, id, issues, context.BuildTime, System.Diagnostics.Stopwatch.StartNew(), 0, 0));
                }), ct);
        }
    }
}
