using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// The two-source checks step (ADR-0042) in a whole run: it writes <c>checks.json</c> with credits and texts and one
/// <c>info</c> per finding; a plain build keeps it (ADR-0038); <c>--only</c> an input runs it as a dependent when the
/// input's version changed (ADR-0034); a missing input is a warning and the check is skipped.
/// </summary>
public partial class StepKeepTests
{
    private const string ChecksPath = "Countries/XF/checks.json";

    /// <summary>people (10 per province) against people-share (0.1): the share never counts more, never is 0.</summary>
    private static string ChecksJson(string bDataset = "people-share", string bIndicator = "share") => $$"""
        {"checks": [{
          "id": "xf-people-share", "title": {"en": "People and their share", "ro": "Oameni și ponderea lor"},
          "description": {"en": "The two sources differ here: test.", "ro": "Cele două surse diferă aici: test."},
          "level": "nuts3", "a": {"datasetId": "people", "indicatorId": "people"},
          "b": {"datasetId": "{{bDataset}}", "indicatorId": "{{bIndicator}}"}, "tests": ["b-above-a", "a-only"]
        }]}
        """;

    private static PipelineRunner Runner(IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, ShareBuilder ratio, string checksJson)
    {
        ICountryPack[] packs = [new Pack()];
        var publisher = new ArtifactPublisher(store, packs);
        var checks = new ChecksStep(store, publisher, [new ChecksFileText(ChecksPath, "XF", checksJson)]);
        return new(raw, publisher, packs, [people], [ratio], [], [checks], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);
    }

    private static ChecksArtifact ChecksFile(MemoryArtifactStore store) =>
        JsonSerializer.Deserialize<ChecksArtifact>(store.Files[ChecksStep.FileName], Web)!;

    [Fact]
    public async Task The_checks_step_writes_its_findings_with_credits_and_texts_and_one_info_each()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;

        Assert.Equal(0, await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(new PipelineOptions(null), ct));

        var file = ChecksFile(store);
        var finding = Assert.Single(file.Findings);
        Assert.Equal(("xf-people-share", "XF", "nuts3"), (finding.Id, finding.CountryCode, finding.Level));
        Assert.Equal(new CheckSide("people", "people", "2025"), finding.A);
        Assert.Equal(new CheckSide("people-share", "share", "2025"), finding.B);
        Assert.Equal((20d, 0.2, 2, 0), (finding.Summary.TotalA, finding.Summary.TotalB, finding.Summary.PlacesWithBoth, finding.Summary.PlacesAgreeing));
        Assert.Equal([0, 0], finding.Tests.Select(t => t.Count));
        Assert.Equal(["people", "people-share"], file.Credits!.Contents.Select(c => c.Id));
        Assert.Equal("Oameni și ponderea lor", file.Texts!["ro"]["People and their share"]);

        var step = Report(store).Steps.Single(s => s.Id == ChecksStep.StepId);
        Assert.Equal((DatasetStatus.Published, 1), (step.Status, step.RowsPublished));
        var info = Assert.Single(step.Issues, i => i.Code == ChecksStep.FindingCode);
        Assert.Equal(IssueSeverity.Info, info.Severity);
        Assert.Contains("2 places with both values", info.Message, StringComparison.Ordinal);
        Assert.NotNull(step.Inputs?.Datasets);
        Assert.Equal(["people", "people-share"], step.Inputs!.Datasets!.Keys);
    }

    [Fact]
    public async Task A_plain_build_keeps_the_checks_and_only_an_input_with_a_new_version_reruns_them()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(new PipelineOptions(null), ct);
        var bytes = store.Files[ChecksStep.FileName];

        await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(new PipelineOptions(null), ct);
        Assert.NotNull(Report(store).Steps.Single(s => s.Id == ChecksStep.StepId).KeptSince);
        Assert.Equal(bytes, store.Files[ChecksStep.FileName]);

        // --only people, same values: the version is kept, so are the checks.
        await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);
        Assert.NotNull(Report(store).Steps.Single(s => s.Id == ChecksStep.StepId).KeptSince);

        // A new value: a new version, and the checks run as a dependent.
        people.Value = 12;
        await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(PipelineOptions.FromArgs(["build", "--only", "people"]), ct);
        Assert.Null(Report(store).Steps.Single(s => s.Id == ChecksStep.StepId).KeptSince);
        Assert.Equal(24d, ChecksFile(store).Findings.Single().Summary.TotalA);

        // A changed checks file reruns the step on a plain build.
        await Runner(raw, store, people, ratio, ChecksJson().Replace("\"a-only\"", "\"b-only\"", StringComparison.Ordinal)).RunAsync(new PipelineOptions(null), ct);
        Assert.Null(Report(store).Steps.Single(s => s.Id == ChecksStep.StepId).KeptSince);
        Assert.Equal([CheckTests.BAboveA, CheckTests.BOnly], ChecksFile(store).Findings.Single().Tests.Select(t => t.Test));
    }

    [Fact]
    public async Task Only_checks_runs_the_step_and_another_id_carries_it_over()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;
        await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(new PipelineOptions(null), ct);

        Assert.Equal(0, await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(PipelineOptions.FromArgs(["build", "--only", "checks"]), ct));
        var named = Report(store).Steps.Single(s => s.Id == ChecksStep.StepId);
        Assert.Null(named.KeptSince);
        Assert.Contains(named.Issues, i => i.Code == ChecksStep.FindingCode);

        // A boundary step is no input of the checks: they are not selected, and the report keeps their step.
        await Runner(raw, store, people, ratio, ChecksJson()).RunAsync(PipelineOptions.FromArgs(["build", "--only", "boundaries-nuts3"]), ct);
        Assert.Equal(named.StartedAt, Report(store).Steps.Single(s => s.Id == ChecksStep.StepId).StartedAt);
    }

    [Fact]
    public async Task A_missing_input_is_a_warning_and_its_check_is_skipped()
    {
        var (store, raw, people, ratio) = Setup();
        var ct = TestContext.Current.CancellationToken;

        await Runner(raw, store, people, ratio, ChecksJson("absent", "nothing")).RunAsync(new PipelineOptions(null), ct);

        var step = Report(store).Steps.Single(s => s.Id == ChecksStep.StepId);
        Assert.Equal((DatasetStatus.Partial, 0), (step.Status, step.RowsPublished));
        var warning = Assert.Single(step.Issues);
        Assert.Equal((IssueSeverity.Warning, ChecksStep.MissingCode), (warning.Severity, warning.Code));
        Assert.Contains("side B, dataset absent, is not published", warning.Message, StringComparison.Ordinal);
        Assert.Empty(ChecksFile(store).Findings);

        await Runner(raw, store, people, ratio, ChecksJson("people-share", "nothing")).RunAsync(new PipelineOptions(null), ct);
        Assert.Contains("has no indicator nothing", Report(store).Steps.Single(s => s.Id == ChecksStep.StepId).Issues.Single().Message, StringComparison.Ordinal);
    }
}
