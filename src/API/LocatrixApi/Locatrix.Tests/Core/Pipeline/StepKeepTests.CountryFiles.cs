using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Places;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// A derived dataset that reads a country file beside its input dataset (<see cref="ICountryFileBuilder"/>, ADR-0146): kept
/// while both are unchanged, run again when either changes, and selected with the step that writes the file.
/// </summary>
public partial class StepKeepTests
{
    [Fact]
    public async Task A_dataset_made_from_a_country_file_runs_again_when_the_file_or_its_input_changes()
    {
        var (store, raw, people, _) = Setup();
        var ct = TestContext.Current.CancellationToken;
        var file = new FileStep(store) { Content = "7" };
        var reader = new FileReader();
        Task<int> Run(params string[] args) => Runner(raw, store, people, reader, file).RunAsync(PipelineOptions.FromArgs(["build", .. args]), ct);

        Assert.Equal(0, await Run());
        Assert.Equal((1, 17d), (reader.Builds, reader.Last));

        Assert.Equal(0, await Run());
        Assert.Equal(1, reader.Builds);

        file.Content = "8";
        Assert.Equal(0, await Run());
        Assert.Equal((2, 18d), (reader.Builds, reader.Last));

        people.Value = 20;
        Assert.Equal(0, await Run("--only", "people"));
        Assert.Equal((3, 28d), (reader.Builds, reader.Last));

        file.Content = "9";
        Assert.Equal(0, await Run("--only", FileStep.StepId));
        Assert.Equal((4, 29d), (reader.Builds, reader.Last));
    }

    [Fact]
    public async Task Without_the_country_file_only_that_dataset_fails()
    {
        var (store, raw, people, _) = Setup();

        Assert.Equal(1, await Runner(raw, store, people, new FileReader(), new FileStep(store)).RunAsync(new PipelineOptions(null), TestContext.Current.CancellationToken));

        var step = Report(store).Steps.Single(s => s.Id == "from-file");
        Assert.Equal(DatasetStatus.Failed, step.Status);
        Assert.Contains(FileStep.Path, Assert.Single(step.Issues, i => i.Code == IssueCodes.BuildFailed).Message, StringComparison.Ordinal);
        Assert.Contains(Catalog(store).Datasets, d => d.Id == "people");
    }

    private static PipelineRunner Runner(IRawStore raw, MemoryArtifactStore store, PeopleBuilder people, FileReader reader, FileStep file)
    {
        ICountryPack[] packs = [new Pack()];
        return new(raw, new ArtifactPublisher(store, packs), packs, [people], [reader], [], [file], new NoRemoteFiles(), new PlaceFilesBuilder(store),
            SpecChecks.Embedded, TimeProvider.System, NullLogger<PipelineRunner>.Instance);
    }

    /// <summary>Writes its content to a country file in the overlays phase, as the place centres; nothing while it is null.</summary>
    private sealed class FileStep(MemoryArtifactStore store) : IPipelineStep
    {
        public const string StepId = "country-file";
        public const string Path = "geo/XF/number.txt";

        public string? Content { get; set; }

        public string Id => StepId;

        public PipelinePhase Phase => PipelinePhase.Overlays;

        public bool Active => true;

        public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) => null;

        public Task ExecuteAsync(StepContext context, CancellationToken ct)
        {
            if (Content is { } content && context.Selection.Includes(StepId))
            {
                store.Write(Path, Encoding.UTF8.GetBytes(content));
            }

            return Task.CompletedTask;
        }
    }

    /// <summary>Each province's people plus the number in the file.</summary>
    private sealed class FileReader : ICountryFileBuilder
    {
        public int Builds { get; private set; }

        public double Last { get; private set; }

        public string DatasetId => "from-file";

        public IReadOnlyCollection<string> IndicatorIds => ["sum"];

        public IReadOnlyList<string> InputDatasetIds => ["people"];

        public string FileStepId => FileStep.StepId;

        public string FilePath => FileStep.Path;

        public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues) => throw new NotSupportedException();

        public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, byte[] file, GeographyReference geography, IssueLog issues)
        {
            Builds++;
            var number = double.Parse(Encoding.UTF8.GetString(file), System.Globalization.CultureInfo.InvariantCulture);
            var people = inputs["people"].Observations.ToDictionary(o => (o.GeoId, o.Period), o => o.Value);
            var observations = geography.AtLevel(GeoLevels.Nuts3).Select(e => new Observation("sum", e.Id, "2025", people[(e.Id, "2025")] + number)).ToList();
            Last = observations[0].Value;
            return new DatasetBuildOutput(new DatasetDraft(DatasetId, "Sum", "Sum.", Categories.Demographics, [], ["eurostat"], "annual", "annual",
                [new IndicatorDefinition("sum", "Sum", "Sum.", "persons", Aggregation.Sum, 0, [])], ["test://sum"], DateTimeOffset.UnixEpoch, null, []), observations);
        }
    }
}
