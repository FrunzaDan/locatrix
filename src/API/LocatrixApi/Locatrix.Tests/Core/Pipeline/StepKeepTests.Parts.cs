using System.Text.Json;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// ADR-0038, 2026-12-14 amendment, in a whole run: a kept step's published files are re-hashed, so a place file cut short
/// or deleted after the build runs the places step (which writes it whole again, with an info saying why), and
/// <c>build --changed</c> runs a step whose code changed although its sources did not.
/// </summary>
public partial class StepKeepTests
{
    private const string PlaceFile = "places/XF/nuts3/XF1.json";

    [Fact]
    public async Task Every_published_file_is_recorded_with_its_hash_in_the_sidecar()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        var sidecar = Sidecar(store);
        var places = sidecar.Steps.Single(e => e.Id == "places").Outputs!;
        Assert.Contains(places, f => f.Path == PlaceFile);
        Assert.Contains(places, f => f.Path == "places/XF/country/XF.json");
        Assert.Contains(sidecar.Steps.Single(e => e.Id == "people").Outputs!, f => f.Path == "datasets/people/observations.json");
        Assert.All(sidecar.Steps.SelectMany(e => e.Outputs ?? []), f => Assert.Equal(Sha(store.Files[f.Path]), f.Sha256));
        Assert.All(Report(store).Steps.Where(s => s.Inputs is not null), s => Assert.Null(s.Inputs!.Outputs));
    }

    [Fact]
    public async Task A_place_file_cut_short_after_the_build_runs_the_places_step_which_writes_it_whole_again()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var whole = store.Files[PlaceFile];
        store.Files[PlaceFile] = whole[..(whole.Length / 2)];

        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct));

        var places = Report(store).Steps.Single(s => s.Id == "places");
        Assert.Null(places.KeptSince);
        var issue = Assert.Single(places.Issues, i => i.Code == PartHasher.ChangedCode);
        Assert.Contains(PlaceFile, issue.Message, StringComparison.Ordinal);
        Assert.Equal(whole, store.Files[PlaceFile]);
        Assert.Equal((1, 1), (people.Builds, ratio.Builds));

        // Whole again: the next plain build keeps every step, without the note of the run that rewrote the file.
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.All(Report(store).Steps.Where(s => s.Kind is not ("geography" or "texts")), s => Assert.NotNull(s.KeptSince));
        Assert.DoesNotContain(Report(store).Steps.Single(s => s.Id == "places").Issues, i => i.Code == PartHasher.ChangedCode);
    }

    [Fact]
    public async Task A_deleted_or_cut_file_the_place_files_share_runs_the_places_step_which_writes_it_again()
    {
        const string shared = "places/XF/contents.json";
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var whole = store.Files[shared];
        Assert.Contains(Sidecar(store).Steps.Single(e => e.Id == "places").Outputs!, f => f.Path == shared);

        store.Files.Remove(shared);
        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct));
        Assert.Equal(whole, store.Files[shared]);

        store.Files[shared] = whole[..(whole.Length / 2)];
        Assert.Equal(0, await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct));
        Assert.Equal(whole, store.Files[shared]);
        Assert.Null(Report(store).Steps.Single(s => s.Id == "places").KeptSince);
    }

    [Fact]
    public async Task A_deleted_place_file_runs_the_places_step_and_an_unchanged_one_keeps_it()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        var whole = store.Files[PlaceFile];

        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        Assert.NotNull(Report(store).Steps.Single(s => s.Id == "places").KeptSince);

        store.Files.Remove(PlaceFile);
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        var places = Report(store).Steps.Single(s => s.Id == "places");
        Assert.Null(places.KeptSince);
        Assert.Contains(places.Issues, i => i.Code == PartHasher.ChangedCode && i.Message.Contains("published part missing: " + PlaceFile, StringComparison.Ordinal));
        Assert.Equal(whole, store.Files[PlaceFile]);
    }

    [Fact]
    public async Task A_dataset_file_edited_after_the_build_runs_the_dataset_and_its_dependents_follow_the_version()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);
        const string path = "datasets/people/observations.json";
        var whole = store.Files[path];
        // Still whole JSON with the catalog's id and version (the older check passes it): only the hash sees the edit.
        store.Files[path] = [.. whole, (byte)'\n'];

        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal((2, 1), (people.Builds, ratio.Builds));
        Assert.Contains(Report(store).Steps.Single(s => s.Id == "people").Issues, i => i.Code == PartHasher.ChangedCode);
        Assert.Equal(whole, store.Files[path]);
    }

    [Fact]
    public async Task Changed_runs_a_step_whose_code_changed_although_its_sources_did_not()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio).RunAsync(new PipelineOptions(null), ct);

        // Strict: people's source cannot be dated, so nothing runs while its code is the same.
        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--changed=strict"]), ct);
        Assert.Equal(1, people.Builds);

        // The report says people was built by other code: --changed runs it, and says why.
        var report = Report(store);
        var edited = report with
        {
            Steps = [.. report.Steps.Select(s => s.Id == "people" ? s with { Inputs = s.Inputs! with { Code = "older-code" } } : s)],
        };
        store.Files["build-report.json"] = JsonSerializer.SerializeToUtf8Bytes(edited, Web);

        await Runner(raw, store, people, ratio).RunAsync(PipelineOptions.FromArgs(["build", "--changed=strict"]), ct);

        Assert.Equal(2, people.Builds);
        var after = Report(store);
        Assert.Equal(["people"], after.Run!.Requested);
        var freshness = after.Steps.Single(s => s.Id == "people").Freshness!;
        Assert.True(freshness.Ran);
        Assert.StartsWith("Runs for its code: code changed: the shared code (recorded older-co, now ", freshness.Reason, StringComparison.Ordinal);
        Assert.EndsWith("(strict: not built).", freshness.Reason, StringComparison.Ordinal);
        Assert.NotNull(after.Steps.Single(s => s.Id == "people").Inputs!.Code);
        Assert.NotEqual("older-code", after.Steps.Single(s => s.Id == "people").Inputs!.Code);
        Assert.Equal(1, ratio.Builds);
    }

    private static string Sha(byte[] bytes) => Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(bytes));
}
