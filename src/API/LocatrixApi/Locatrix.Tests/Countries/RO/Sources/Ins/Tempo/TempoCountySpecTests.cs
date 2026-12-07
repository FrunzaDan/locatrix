using System.Text.Json.Nodes;
using Locatrix.BusinessLogic;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.DataAccess;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Remote;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Core.Specs;
using Microsoft.Extensions.DependencyInjection;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

/// <summary>tempo-county spec files (wave 14 N): the committed ones load and are registered; a bad one names its file.</summary>
public class TempoCountySpecTests
{
    private const string Path = "Countries/RO/Specs/transport/ro-test-county.json";

    private const string Spec = """
        {
          "$schema": "../../../../Specs/dataset-spec.schema.json",
          "kind": "tempo-county",
          "id": "ro-test-county",
          "title": { "en": "Test accidents per county", "ro": "Accidente de test, pe județe" },
          "description": { "en": "A test.", "ro": "Un test." },
          "category": "transport",
          "tags": ["county"],
          "firstYear": 1999,
          "places": [
            { "label": "Mun. Bucuresti -incl. SAI", "geoId": "RO32", "note": { "en": "Bucharest with Ilfov, as a test.", "ro": "București cu Ilfov, ca test." } }
          ],
          "indicators": [
            {
              "matrix": "TRN104F", "id": "road_accidents_test",
              "name": { "en": "Test accidents", "ro": "Accidente de test" },
              "description": { "en": "Test accidents.", "ro": "Accidente de test." },
              "unit": { "en": "test accidents", "ro": "accidente de test" },
              "aggregation": "sum", "decimals": 0
            }
          ],
          "notes": [{ "en": "A test note.", "ro": "O notă de test." }]
        }
        """;

    private static DatasetSpecs Load(string json) => DatasetSpecLoader.Load([(Path, json)], ["ro"]);

    private static string Problem(string json) => Assert.Throws<InvalidDataException>(() => Load(json)).Message;

    private static string Edit(Action<JsonObject> edit)
    {
        var node = JsonNode.Parse(Spec)!.AsObject();
        edit(node);
        return node.ToJsonString();
    }

    [Fact]
    public void A_valid_file_becomes_the_builders_spec_with_its_places_and_romanian()
    {
        var specs = Load(Spec);

        var spec = Assert.Single(specs.Of<TempoCountySpec>());
        Assert.Equal(1999, spec.FirstYear);
        var place = Assert.Single(spec.Places!);
        Assert.Equal(("Mun. Bucuresti -incl. SAI", "RO32", "Bucharest with Ilfov, as a test."), (place.Label, place.GeoId, place.Note));
        var indicator = Assert.Single(spec.Indicators);
        Assert.Null(indicator.Option);
        Assert.Equal(Aggregation.Sum, indicator.Definition.Aggregation);
        Assert.Contains(specs.Translations, t => t.English == "Bucharest with Ilfov, as a test." && t.Translation == "București cu Ilfov, ca test.");
        Assert.Equal(TempoCountyKind.Name, Assert.Single(specs.Files).Kind);
        Assert.Same(spec, specs.Spec<TempoCountySpec>("ro-test-county"));
    }

    [Fact]
    public void A_fixed_dimension_reaches_the_builders_spec()
    {
        var spec = Assert.Single(Load(Edit(o => o["fixed"] = new JsonObject { ["Forme de invatamant"] = "Total" })).Of<TempoCountySpec>());
        Assert.Equal("Total", spec.Fixed!["Forme de invatamant"]);
        Assert.Null(Assert.Single(Load(Spec).Of<TempoCountySpec>()).Fixed);
    }

    [Fact]
    public void A_bad_file_stops_the_build_naming_the_file()
    {
        Assert.StartsWith($"Dataset spec {Path}:", Problem(Edit(o => o["places"]![0]!["geoId"] = "Bucharest")), StringComparison.Ordinal);
        Assert.Contains("'places' geoId 'BG32' must be a place id of the folder's country", Problem(Edit(o => o["places"]![0]!["geoId"] = "BG32")), StringComparison.Ordinal);
        Assert.Contains("'places' is empty", Problem(Edit(o => o["places"] = new JsonArray())), StringComparison.Ordinal);
        Assert.Contains("note", Problem(Edit(o => o["places"]![0]!.AsObject().Remove("note"))), StringComparison.Ordinal);
        Assert.Contains("sumOver", Problem(Edit(o => o["sumOver"] = new JsonArray("Sexe"))), StringComparison.Ordinal); // a tempo-locality member
        Assert.Contains("notes", Problem(Edit(o => o.Remove("notes"))), StringComparison.Ordinal);
        Assert.Contains("not a TEMPO matrix code", Problem(Edit(o => o["indicators"]![0]!["matrix"] = "trn104f")), StringComparison.Ordinal);
        Assert.Contains("'firstYear' 99 is not a plausible year", Problem(Edit(o => o["firstYear"] = 99)), StringComparison.Ordinal);
        Assert.Contains("year 1999 must fall after the first year published", Problem(Edit(o => o["seriesBreaks"] = new JsonArray(
            new JsonObject { ["year"] = 1999, ["code"] = "a", ["label"] = new JsonObject { ["en"] = "x", ["ro"] = "y" } }))), StringComparison.Ordinal);
        Assert.Contains("needs its 'ro' text", Problem(Edit(o => o["places"]![0]!["note"] = new JsonObject { ["en"] = "Only English." })), StringComparison.Ordinal);
        Assert.Contains("'fixed' is empty", Problem(Edit(o => o["fixed"] = new JsonObject())), StringComparison.Ordinal);
        Assert.Contains("needs a dimension label and an option label", Problem(Edit(o => o["fixed"] = new JsonObject { ["Forme de invatamant"] = " " })), StringComparison.Ordinal);
        var twice = Edit(o => o["places"]!.AsArray().Add(o["places"]![0]!.DeepClone()));
        Assert.Contains("'places' label", Problem(twice), StringComparison.Ordinal);
    }

    [Fact]
    public void Every_committed_tempo_county_file_loads_and_gets_a_builder()
    {
        var root = System.IO.Path.Combine(DatasetSpecLoaderTests.RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Countries");
        var files = Directory.GetFiles(root, "*.json", SearchOption.AllDirectories)
            .Where(f => f.Replace('\\', '/').Contains("/Specs/", StringComparison.Ordinal))
            .Count(f => JsonNode.Parse(File.ReadAllText(f))!["kind"]!.GetValue<string>() == TempoCountyKind.Name);
        Assert.Equal(files, DatasetSpecs.Embedded.Of<TempoCountySpec>().Count);
        Assert.True(files >= 7);

        // The CLI's composition, as in RatioInputCheckTests: one builder per file, nothing downloaded.
        var directory = Directory.CreateTempSubdirectory("locatrix-tempo-county");
        try
        {
            using var provider = new ServiceCollection()
                .AddLogging()
                .AddBusinessLogic()
                .AddDataAccess(new RawStoreOptions { Directory = directory.FullName }, new ArtifactStoreOptions { Directory = directory.FullName })
                .AddRemoteFiles()
                .BuildServiceProvider();
            var builders = provider.GetServices<IDatasetBuilder>().OfType<TempoCountyBuilder>().ToList();
            Assert.Equal(DatasetSpecs.Embedded.Of<TempoCountySpec>().Select(s => s.DatasetId).Order(StringComparer.Ordinal), builders.Select(b => b.DatasetId).Order(StringComparer.Ordinal));
        }
        finally
        {
            directory.Delete(recursive: true);
        }
    }
}
