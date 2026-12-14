using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// <c>build --changed</c> selects a step whose code changed (ADR-0038, 2026-12-14 amendment): the recorded code hash
/// against the one the step would record now, with the reason the dry run prints.
/// </summary>
public class CodeChangesTests
{
    private static readonly DateTimeOffset Built = new(2026, 12, 4, 4, 5, 14, TimeSpan.Zero);

    private static readonly BuildReport Previous = new(4, Built,
    [
        Step("same", "code-same"),
        Step("edited", "code-old-1234567890"),
        Step("failed", "code-old", DatasetStatus.Failed),
        Step("unrecorded", null),
        Step("kept-by-hand", "code-old"),
        Step("not-asked", "code-old"),
    ]);

    [Fact]
    public void A_step_whose_recorded_code_differs_is_selected_with_the_reason()
    {
        var changed = Find(Previous);

        var (id, reason) = Assert.Single(changed);
        Assert.Equal("edited", id);
        Assert.Equal("code changed: module Sources/Edited (recorded code-old, now code-new)", reason);
    }

    [Fact]
    public void Steps_never_built_failed_or_without_a_code_hash_are_left_to_the_source_check()
    {
        var changed = Find(Previous);

        Assert.DoesNotContain("failed", changed.Keys);
        Assert.DoesNotContain("unrecorded", changed.Keys);
        Assert.DoesNotContain("new", changed.Keys);
        Assert.Empty(Find(null));
    }

    [Fact]
    public void Keep_and_only_limit_the_selection_and_a_step_without_a_code_hash_is_never_selected()
    {
        var steps = new (string, string?)[] { ("kept-by-hand", "code-new"), ("not-asked", "code-new"), ("geography", null) };
        var previous = Previous with { Steps = [.. Previous.Steps, Step("geography", "code-old")] };

        var changed = CodeChanges.Find(previous, steps, id => id != "not-asked", new HashSet<string> { "kept-by-hand" }, _ => "x");

        Assert.Empty(changed);
        Assert.Equal(["not-asked"], CodeChanges.Find(previous, steps, _ => true, new HashSet<string> { "kept-by-hand" }, _ => "x").Keys);
    }

    [Fact]
    public void The_freshness_plan_runs_a_code_changed_step_and_says_why()
    {
        var plan = new FreshnessPlan(new Dictionary<string, StepFreshness>
        {
            ["edited"] = new(Built, FreshnessStates.No, false, "No source changed since its last build.", []),
            ["fresh"] = new(Built, FreshnessStates.Yes, true, "Changed: a.", []),
            ["quiet"] = new(Built, FreshnessStates.No, false, "No source changed since its last build.", []),
        });

        var withCode = plan.WithCodeChanges(new Dictionary<string, string>
        {
            ["edited"] = "code changed: module Sources/Edited",
            ["places"] = "code changed: module Products/Places",
        });

        Assert.Equal(["edited", "fresh", "places"], withCode.ToRun.Order(StringComparer.Ordinal));
        Assert.True(withCode.For("edited")!.Ran);
        Assert.Equal("Runs for its code: code changed: module Sources/Edited. Its sources: No source changed since its last build.", withCode.For("edited")!.Reason);
        Assert.Equal(FreshnessStates.No, withCode.For("edited")!.Changed);
        Assert.Equal(plan.For("fresh"), withCode.For("fresh"));
        Assert.False(withCode.For("quiet")!.Ran);
        Assert.Same(plan, plan.WithCodeChanges(new Dictionary<string, string>()));
    }

    [Fact]
    public void A_code_hash_is_named_by_its_module_or_the_shared_code()
    {
        Assert.Equal("the shared code", StepCode.NameOf(StepCode.SharedHash));
        Assert.Equal("module Products/Places", StepCode.NameOf(StepCode.HashOf(typeof(BusinessLogic.Products.Places.PlaceFilesBuilder))));
        Assert.Equal("code abcdef12", StepCode.NameOf("abcdef1234567890"));
    }

    private static IReadOnlyDictionary<string, string> Find(BuildReport? previous) =>
        CodeChanges.Find(previous,
            [("same", "code-same"), ("edited", "code-new"), ("failed", "code-new"), ("unrecorded", "code-new"), ("new", "code-new")],
            _ => true, null, code => code == "code-new" ? "module Sources/Edited" : "?");

    private static BuildStepResult Step(string id, string? code, string status = DatasetStatus.Published) =>
        new(id, "dataset", status, Built, 5, 1, 1, [])
        {
            Inputs = code is null ? null : new StepInputs("hash-" + id, Built, []) { Code = code },
        };
}
