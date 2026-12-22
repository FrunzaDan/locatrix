using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The tempo-national kind: TEMPO matrices without a place dimension. Metadata and rows are TRN133A's (airports; fetched
/// 2026-12-22), cut to a few options and years.
/// </summary>
public sealed class TempoNationalTests : IDisposable
{
    private const string Metadata = """
        {"matrixName":"Transportul aeroportuar","ultimaActualizare":"23-04-2026",
         "dimensionsMap":[
           {"dimCode":1,"label":"Tipuri de transport","options":[{"label":"Transport aerian comercial","nomItemId":19715,"parentId":null},{"label":"Curse aeriene regulate","nomItemId":19716,"parentId":null}]},
           {"dimCode":2,"label":"Categorii de operatii","options":[{"label":"Pasageri - total","nomItemId":19719,"parentId":null},{"label":"Marfuri si posta - total","nomItemId":19722,"parentId":null}]},
           {"dimCode":3,"label":"Ani","options":[{"label":"Anul 1999","nomItemId":4418,"parentId":null},{"label":"Anul 2000","nomItemId":4437,"parentId":null}]},
           {"dimCode":4,"label":"Unitati de masura","options":[{"label":"Tone","nomItemId":9729,"parentId":null},{"label":"Numar persoane","nomItemId":9685,"parentId":null}]}],
         "details":{"matMaxDim":4,"matUMSpec":1,"matRegJ":0}}
        """;

    private const string Header = "Tipuri de transport, Categorii de operatii, Ani, Unitati de masura, Valoare\n";

    private const string Pivot = Header + """
        Transport aerian comercial, Pasageri - total, Anul 1999, Numar persoane, 2076594
        Transport aerian comercial, Pasageri - total, Anul 2000, Numar persoane, 2358103
        Transport aerian comercial, Marfuri si posta - total, Anul 1999, Tone, 15220
        """;

    private readonly string _directory = Directory.CreateTempSubdirectory("locatrix-tempo-national-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    private static GeographyReference Geography() =>
        new("RO", "TEST", "test://siruta", [new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO"))], null,
            RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);

    private static TempoNationalIndicator Indicator(string id, string operation, string? unit, params SeriesBreak[] breaks)
    {
        var at = new Dictionary<string, string> { ["Tipuri de transport"] = "Transport aerian comercial", ["Categorii de operatii"] = operation };
        if (unit is not null)
        {
            at["Unitati de masura"] = unit;
        }

        return new("TRN133A", at, new IndicatorDefinition(id, id, "d", "u", Aggregation.None, 0, []), breaks);
    }

    private async Task<(DatasetBuildOutput Output, IssueLog Issues, string Body)> Build(string pivot, params TempoNationalIndicator[] indicators)
    {
        var raw = new CannedRawStore(Metadata, pivot, _directory);
        var issues = new IssueLog();
        var spec = new TempoNationalSpec("ro-test-national", "T", "D", Categories.Economy, ["t"], indicators, ["A note."]);
        var output = await new TempoNationalBuilder(new TempoClient(raw), spec).BuildAsync(new BuildContext(raw, Geography(), issues), TestContext.Current.CancellationToken);
        return (output, issues, raw.Body);
    }

    [Fact]
    public async Task Reads_each_indicator_at_its_own_options_and_unit_for_the_country_only()
    {
        var (output, issues, body) = await Build(Pivot, Indicator("passengers", "Pasageri - total", "Numar persoane"), Indicator("freight", "Marfuri si posta - total", "Tone"));

        Assert.Contains("\"encQuery\":\"19715:19719,19722:4418,4437:9685,9729\"", body, StringComparison.Ordinal);
        Assert.All(output.Observations, o => Assert.Equal("RO", o.GeoId));
        Assert.Equal(3, output.Observations.Count); // freight has no 2000 row: no value, never a 0
        Assert.Contains(output.Observations, o => o is { IndicatorId: "passengers", Period: "2000", Value: 2358103 });
        Assert.Contains(output.Observations, o => o is { IndicatorId: "freight", Period: "1999", Value: 15220 });
        Assert.Empty(issues.Issues);
        Assert.Equal("2026-04-23", output.Dataset.SourceUpdatedAt);
        Assert.Equal(["INS TEMPO matrix TRN133A: Transportul aeroportuar", "A note.", TempoNationalBuilder.NationalNote], output.Dataset.Notes);
        Assert.Null(output.Dataset.FlagLabels);
    }

    [Fact]
    public async Task A_break_flags_only_its_own_indicator_and_year_and_one_without_a_value_is_reported()
    {
        var (output, issues, _) = await Build(Pivot,
            Indicator("passengers", "Pasageri - total", "Numar persoane", new SeriesBreak(2000, "test_break", "test break")),
            Indicator("freight", "Marfuri si posta - total", "Tone", new SeriesBreak(2000, "test_break", "test break")));

        Assert.Equal("test_break", Assert.Single(output.Observations, o => o.Flag is not null).Flag);
        Assert.Contains(output.Observations, o => o is { IndicatorId: "passengers", Period: "2000", Flag: "test_break" });
        Assert.Contains(issues.Issues, i => i.Severity == IssueSeverity.Warning && i.Message.StartsWith("freight has no value in 2000", StringComparison.Ordinal));
        Assert.Equal("test break", output.Dataset.FlagLabels!["test_break"]);
    }

    [Fact]
    public async Task Bad_and_repeated_values_are_left_out_and_reported()
    {
        var (output, issues, _) = await Build(Header + """
            Transport aerian comercial, Pasageri - total, Anul 1999, Numar persoane, 2076594
            Transport aerian comercial, Pasageri - total, Anul 1999, Numar persoane, 1
            Transport aerian comercial, Pasageri - total, Anul 2000, Numar persoane, :
            """, Indicator("passengers", "Pasageri - total", "Numar persoane"));

        Assert.Equal(2076594, Assert.Single(output.Observations).Value);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.DuplicateObservation);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid);
    }

    [Fact]
    public async Task A_dimension_left_open_an_unknown_option_and_two_indicators_on_one_cell_stop_the_build()
    {
        async Task<string> Fails(params TempoNationalIndicator[] indicators) =>
            (await Assert.ThrowsAsync<InvalidDataException>(() => Build(Pivot, indicators))).Message;

        Assert.Contains("names no option of 'Unitati de masura', which has 2", await Fails(Indicator("a", "Pasageri - total", null)), StringComparison.Ordinal);
        Assert.Contains("option 'Pasageri' not found", await Fails(Indicator("a", "Pasageri", "Tone")), StringComparison.Ordinal);
        Assert.Contains("b reads the same options as a", await Fails(Indicator("a", "Pasageri - total", "Tone"), Indicator("b", "Pasageri - total", "Tone")), StringComparison.Ordinal);
    }

    [Fact]
    public void A_matrix_with_a_place_dimension_is_refused()
    {
        var matrix = new TempoMatrix("m", null,
            [new(1, "Judete", [new("TOTAL", 1, null)]), new(2, "Ani", [new("Anul 2020", 2, null)]), new(3, "UM: Km", [new("Kilometri", 3, null)])], new TempoDetails(3, 0, 1));
        var error = Assert.Throws<InvalidDataException>(() => TempoNationalBuilder.NationalLayout.Of("TRN143A", matrix, []));
        Assert.Contains("'Judete' is a place dimension", error.Message, StringComparison.Ordinal);
    }

    private const string Spec = """
        {
          "kind": "tempo-national", "id": "ro-test-national",
          "title": { "en": "Test by mode", "ro": "Test pe moduri" },
          "description": { "en": "A test.", "ro": "Un test." },
          "category": "transport", "tags": ["country"],
          "indicators": [
            {
              "matrix": "TRN135A", "at": { "Moduri de transport": "Transport rutier" }, "id": "passengers_test",
              "name": { "en": "Test passengers", "ro": "Pasageri de test" },
              "description": { "en": "Test passengers.", "ro": "Pasageri de test." },
              "unit": { "en": "test passengers", "ro": "pasageri de test" },
              "aggregation": "none", "decimals": 0,
              "seriesBreaks": [{ "year": 2008, "code": "test_break", "label": { "en": "test break", "ro": "întrerupere de test" } }]
            }
          ],
          "notes": []
        }
        """;

    private static DatasetSpecs Load(Action<JsonObject>? edit = null)
    {
        var node = JsonNode.Parse(Spec)!.AsObject();
        edit?.Invoke(node);
        return DatasetSpecLoader.Load([("Countries/RO/Specs/transport/ro-test-national.json", node.ToJsonString())], ["ro"]);
    }

    [Fact]
    public void A_spec_file_becomes_the_builders_spec_and_a_bad_one_stops_the_build()
    {
        var indicator = Assert.Single(Assert.Single(Load().Of<TempoNationalSpec>()).Indicators);
        Assert.Equal("Transport rutier", indicator.At["Moduri de transport"]);
        Assert.Equal((2008, "test_break"), (indicator.SeriesBreaks![0].Year, indicator.SeriesBreaks[0].Code));
        Assert.Equal("TRN135A", indicator.Definition.Table!.Code);

        string Problem(Action<JsonObject> edit) => Assert.Throws<InvalidDataException>(() => Load(edit)).Message;
        Assert.Contains("'at' is empty", Problem(o => o["indicators"]![0]!["at"] = new JsonObject()), StringComparison.Ordinal);
        Assert.Contains("not a TEMPO matrix code", Problem(o => o["indicators"]![0]!["matrix"] = "trn135a"), StringComparison.Ordinal);
        Assert.Contains("must be lower_snake_case", Problem(o => o["indicators"]![0]!["seriesBreaks"]![0]!["code"] = "Bad Code"), StringComparison.Ordinal);
        Assert.Contains("places", Problem(o => o["places"] = new JsonArray()), StringComparison.Ordinal); // a tempo-county member
    }

    /// <summary>Serves the metadata for GET and the pivot text for POST, keeping the last POST body.</summary>
    private sealed class CannedRawStore(string metadata, string pivot, string directory) : IRawStore
    {
        public string Body { get; private set; } = "";

        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => Serve(url, metadata);

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct)
        {
            Body = jsonBody;
            return Serve(url, pivot);
        }

        private Task<RawFile> Serve(string url, string text)
        {
            var path = Path.Combine(directory, $"{Guid.NewGuid():N}.txt");
            File.WriteAllText(path, text);
            return Task.FromResult(new RawFile(url, path, "test", DateTimeOffset.UnixEpoch, FromCache: false));
        }
    }
}
