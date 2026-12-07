using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>ADR-0071: <c>build --keep &lt;ids&gt;</c> keeps a step whatever changed, says so, and its dependents see it unchanged.</summary>
public partial class StepKeepTests
{
    [Fact]
    public async Task Keep_keeps_a_changed_step_with_a_warning_and_its_dependents_see_it_unchanged()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var before = Report(store).Steps.First(s => s.Id == "people");

        // Its source file changed (a plain build would run it), and --keep keeps it: the ratio and the place files follow
        // its unchanged version and are kept too.
        raw.Sha = "changed";
        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--keep", "people"]), ct));

        Assert.Equal((1, 1), (people.Builds, ratio.Builds));
        var report = Report(store);
        var kept = report.Steps.First(s => s.Id == "people");
        Assert.Equal(before.Inputs!.BuiltAt, kept.KeptSince);
        Assert.Equal(before.Inputs.Hash, kept.Inputs!.Hash); // its recorded fingerprint stays: the next plain build sees the change
        var warning = Assert.Single(kept.Issues, i => i.Code == PipelineOptions.KeptByRequestCode);
        Assert.Equal(IssueSeverity.Warning, warning.Severity);
        Assert.DoesNotContain(kept.Issues, i => i.Code == IssueCodes.BuildUnchanged);
        Assert.NotNull(report.Steps.First(s => s.Id == "people-share").KeptSince);
        Assert.NotNull(report.Steps.First(s => s.Id == "places").KeptSince);

        // Without --keep the change is seen and the step runs; the warning is gone.
        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct));
        Assert.Equal(2, people.Builds);
        Assert.DoesNotContain(Report(store).Steps.First(s => s.Id == "people").Issues, i => i.Code == PipelineOptions.KeptByRequestCode);
    }

    [Fact]
    public async Task Keep_runs_a_step_it_cannot_keep_and_refuses_an_unknown_id()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;

        // Never built: nothing to keep, so it runs.
        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--keep", "people"]), ct));
        Assert.Equal(1, people.Builds);
        Assert.DoesNotContain(Report(store).Steps.First(s => s.Id == "people").Issues, i => i.Code == PipelineOptions.KeptByRequestCode);

        // A published file gone: it runs.
        store.Files.Remove("datasets/people/observations.json");
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--keep", "people"]), ct);
        Assert.Equal(2, people.Builds);

        Assert.Equal(2, await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--keep", "nobody"]), ct));
    }
}
