using System.Text.Json;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Products.Checks;
using Locatrix.DataAccess.Artifacts;
using Locatrix.DataAccess.Configuration;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Products.Checks;

/// <summary>
/// The checks step reads only the indicators some check compares (ADR-0042): every check still gets all of its own, and
/// the report counts every row of the files. The step in a whole run: <c>StepKeepTests</c>.
/// </summary>
public sealed class ChecksStepTests : IDisposable
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    private readonly string dir = Path.Combine(Path.GetTempPath(), "locatrix-checks-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(dir))
        {
            Directory.Delete(dir, recursive: true);
        }
    }

    [Fact]
    public void Checks_that_share_a_dataset_each_get_their_indicators_and_every_row_is_counted()
    {
        var store = new ArtifactFileStore(new ArtifactStoreOptions { Directory = dir });
        var publisher = new ArtifactPublisher(store);
        var geography = TestGeography.Create();
        DatasetInfo Publish(string id, params Observation[] observations) =>
            publisher.PublishDataset(new DatasetResult(id, Output(id, observations), new IssueLog()), geography, null, DateTimeOffset.UnixEpoch)!;
        var official = Publish("official",
            new("beds", "RO121", "2024", 10), new("beds", "RO422", "2024", 20), new("unused", "RO121", "2024", 1000),
            new("schools", "RO121", "2023", 1), new("schools", "RO121", "2024", 3), new("schools", "RO422", "2024", 4), new("unused", "RO", "2024", 9));
        var mapped = Publish("mapped",
            new("beds", "RO121", "2024", 11), new("beds", "RO422", "2024", 19), new("kindergartens", "RO121", "2024", 2),
            new("schools", "RO121", "2024", 5), new("schools", "RO422", "2024", 6));
        var step = new ChecksStep(store, publisher, [new ChecksFileText("Countries/RO/checks.json", "RO", $$"""
            {"checks": [{{Check("ro-beds", "beds", "\"indicatorId\": \"beds\"")}}, {{Check("ro-schools", "schools", "\"indicatorId\": \"schools\", \"plus\": [\"kindergartens\"]")}}]}
            """)]);

        var result = step.Run(new Dictionary<string, GeographyReference> { ["RO"] = geography }, [official, mapped], DateTimeOffset.UnixEpoch, TestContext.Current.CancellationToken);

        Assert.Equal((DatasetStatus.Published, 12, 2), (result.Status, result.RowsRead, result.RowsPublished));
        var findings = JsonSerializer.Deserialize<ChecksArtifact>(store.Read(ChecksStep.FileName)!, Web)!.Findings;
        Assert.Equal([("ro-beds", 30d, 30d, 2), ("ro-schools", 7d, 7d, 1)],
            findings.Select(f => (f.Id, f.Summary.TotalA, f.Summary.TotalB, f.Summary.PlacesWithBoth)));
    }

    private static string Check(string id, string official, string mapped) => $$"""
        {"id": "{{id}}", "title": {"en": "{{id}}", "ro": "{{id}} ro"}, "description": {"en": "{{id}} differ", "ro": "{{id}} diferă"}, "level": "nuts3",
         "a": {"datasetId": "official", "indicatorId": "{{official}}"}, "b": {"datasetId": "mapped", {{mapped}}}, "tests": ["b-above-a", "a-only"]}
        """;

    private static DatasetBuildOutput Output(string id, IReadOnlyList<Observation> observations) => new(
        new DatasetDraft(id, id, "", Categories.Demographics, [], [], TemporalResolution.Annual, "Annual",
            [.. observations.Select(o => o.IndicatorId).Distinct().Select(i => new IndicatorDefinition(i, i, "", "persons", Aggregation.Sum, 0, []))],
            [], DateTimeOffset.UnixEpoch, null, []),
        observations);
}
