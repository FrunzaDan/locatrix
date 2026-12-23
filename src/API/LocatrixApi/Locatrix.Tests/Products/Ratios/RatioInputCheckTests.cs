using System.Text.Json.Nodes;
using Locatrix.BusinessLogic;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.Tests.Products.Ratios;

/// <summary>Ratio spec inputs are checked when the pipeline is put together, against every builder's dataset and indicator ids.</summary>
public class RatioInputCheckTests
{
    internal const string RatioPath = "Countries/RO/Specs/housing/ro-test-ratio.json";

    internal const string Ratio = """
        {
          "kind": "ratio",
          "id": "ro-test-ratio",
          "title": { "en": "Dwellings per 1,000 inhabitants", "ro": "Locuințe la 1.000 de locuitori" },
          "description": { "en": "A test ratio.", "ro": "Un raport de test." },
          "category": "housing",
          "tags": ["housing"],
          "temporalResolution": "annual",
          "updateFrequency": { "en": "Annual", "ro": "Anual" },
          "ratios": [
            {
              "id": "dwellings_per_1000",
              "name": { "en": "Dwellings per 1,000 inhabitants", "ro": "Locuințe la 1.000 de locuitori" },
              "description": { "en": "Dwellings per 1,000 inhabitants.", "ro": "Locuințe la 1.000 de locuitori." },
              "unit": { "en": "per 1,000 inhabitants", "ro": "la 1.000 de locuitori" },
              "decimals": 1,
              "formula": { "en": "dwellings ÷ population × 1,000", "ro": "locuințe ÷ populație × 1.000" },
              "numerator": { "dataset": "ro-dwelling-stock", "indicator": "dwellings_stock" },
              "denominator": { "dataset": "ro-population-uat", "indicator": "population_domicile" },
              "scale": 1000,
              "period": "next-year",
              "periodRule": { "en": "Stock of Y over the population of Y+1.", "ro": "Fondul din Y la populația din Y+1." }
            }
          ]
        }
        """;

    private static readonly Dictionary<string, IReadOnlyCollection<string>> Buildable = new(StringComparer.Ordinal)
    {
        ["ro-dwelling-stock"] = ["dwellings_stock", "living_floor_area"],
        ["ro-population-uat"] = ["population_domicile"],
        ["ro-test-ratio"] = ["dwellings_per_1000"],
    };

    private static DatasetSpecs Load(Action<JsonObject>? edit = null)
    {
        var node = JsonNode.Parse(Ratio)!.AsObject();
        edit?.Invoke(node);
        return DatasetSpecLoader.Load([(RatioPath, node.ToJsonString())], ["ro"]);
    }

    private static string Problem(Action<JsonObject> edit) =>
        Assert.Throws<InvalidDataException>(() => RatioInputCheck.Check(Load(edit), Buildable)).Message;

    [Fact]
    public void Accepts_inputs_the_pipeline_builds()
    {
        RatioInputCheck.Check(Load(), Buildable);
        RatioInputCheck.Check(Load(o => o["ratios"]![0]!["numerator"]!["plus"] = new JsonArray("living_floor_area")), Buildable);
    }

    [Fact]
    public void Rejects_a_dataset_no_builder_has_naming_the_spec_file()
    {
        var problem = Problem(o => o["ratios"]![0]!["denominator"]!["dataset"] = "ro-population-uta");
        Assert.Equal(
            $"Dataset spec {RatioPath}: ratio dwellings_per_1000: denominator dataset 'ro-population-uta' is not built by the pipeline (no builder or spec file has this id).",
            problem);
    }

    [Fact]
    public void Rejects_an_indicator_or_a_plus_line_the_dataset_does_not_publish()
    {
        var indicator = Problem(o => o["ratios"]![0]!["numerator"]!["indicator"] = "dwellings");
        Assert.Equal(
            $"Dataset spec {RatioPath}: ratio dwellings_per_1000: numerator indicator 'dwellings' not in dataset 'ro-dwelling-stock' (it has: dwellings_stock, living_floor_area).",
            indicator);

        var plus = Problem(o => o["ratios"]![0]!["numerator"]!["plus"] = new JsonArray("living_floor_area", "rooms"));
        Assert.Contains("numerator indicator 'rooms' not in dataset 'ro-dwelling-stock'", plus, StringComparison.Ordinal);
        Assert.StartsWith($"Dataset spec {RatioPath}:", plus, StringComparison.Ordinal);
    }

    [Fact]
    public void The_ratios_module_runs_the_check_when_the_pipeline_is_put_together()
    {
        var bad = Load(o => o["ratios"]![0]!["denominator"]!["dataset"] = "ro-population-uta");
        var ratios = Assert.Single(PipelineModules.All.OfType<RatiosModule>());
        ratios.CheckInputs(Load(), Buildable);
        Assert.Throws<InvalidDataException>(() => ratios.CheckInputs(bad, Buildable));
        Assert.All(PipelineModules.All.Where(m => m is not RatiosModule), m => m.CheckInputs(bad, Buildable));
    }

    [Fact]
    public void Lists_at_most_twelve_indicators_of_a_long_dataset()
    {
        var many = new Dictionary<string, IReadOnlyCollection<string>>(Buildable, StringComparer.Ordinal)
        {
            ["ro-dwelling-stock"] = [.. Enumerable.Range(10, 20).Select(i => $"line_{i}")],
        };
        var problem = Assert.Throws<InvalidDataException>(() => RatioInputCheck.Check(Load(), many)).Message;
        Assert.EndsWith("(it has: line_10, line_11, line_12, line_13, line_14, line_15, line_16, line_17, line_18, line_19, line_20, line_21 and 8 more).", problem, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_committed_ratio_input_is_built_by_the_pipeline_as_registered()
    {
        // The CLI's composition: resolving the runner runs the check over the embedded specs and every registered builder.
        var directory = Directory.CreateTempSubdirectory("locatrix-ratio-inputs");
        try
        {
            using var provider = new ServiceCollection()
                .AddLogging()
                .AddBusinessLogic()
                .AddDataAccess(new RawStoreOptions { Directory = directory.FullName }, new ArtifactStoreOptions { Directory = directory.FullName })
                .AddRemoteFiles()
                .BuildServiceProvider();
            var buildable = provider.GetRequiredService<PipelineRunner>().BuildableIndicators();

            var inputs = DatasetSpecs.Embedded.Of<RatioDatasetSpec>().SelectMany(s => s.Ratios).SelectMany(r => r.Numerator.Terms.Concat(r.Denominator.Terms)).Select(t => t.Input).ToList();
            Assert.True(inputs.Count >= 100, $"{inputs.Count} ratio inputs");
            Assert.All(inputs, i => Assert.True(buildable.ContainsKey(i.DatasetId) && i.Parts.All(buildable[i.DatasetId].Contains), $"{i.DatasetId}: {i.Describe()}"));
            Assert.Empty(directory.EnumerateFileSystemInfos()); // nothing downloaded or written
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }

    [Fact]
    public void A_draft_with_an_indicator_its_builder_does_not_declare_fails_the_step()
    {
        var draft = new DatasetDraft("ro-x", "X", "X.", Categories.Housing, [], [], "annual", "annual",
            [new IndicatorDefinition("a", "A", "A.", "persons", Aggregation.Sum, 0, []), new IndicatorDefinition("b", "B", "B.", "persons", Aggregation.Sum, 0, [])],
            [], DateTimeOffset.UnixEpoch, null, []);

        Locatrix.BusinessLogic.Core.Pipeline.Steps.DatasetStep.CheckDeclaredIndicators("ro-x", ["a", "b", "c"], draft);
        var problem = Assert.Throws<InvalidDataException>(() => Locatrix.BusinessLogic.Core.Pipeline.Steps.DatasetStep.CheckDeclaredIndicators("ro-x", ["a"], draft)).Message;
        Assert.Equal("ro-x: the draft has indicators its builder does not declare in IndicatorIds: b.", problem);
    }
}
