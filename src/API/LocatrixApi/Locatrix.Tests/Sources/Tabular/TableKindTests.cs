using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Sources.Tabular;

/// <summary>The <c>table</c> spec kind's file checks (ADR-0061): closed members, one input shape, a period rule, known formats and schemes.</summary>
public class TableKindTests
{
    public const string Path = "Countries/RO/Specs/health/ro-test-table.json";

    public const string Spec = """
        {
          "kind": "table",
          "id": "ro-test-table",
          "title": { "en": "Test table", "ro": "Tabel de test" },
          "description": { "en": "A test table.", "ro": "Un tabel de test." },
          "category": "health",
          "tags": ["health"],
          "source": "pnrr-ev-chargers",
          "input": { "ckan": { "portal": "https://data.gov.ro", "package": "a-package", "resource": "\\.xlsx$", "licence": "CC-BY-4.0" } },
          "period": { "year": 2024 },
          "format": { "type": "xlsx", "headerRow": 2 },
          "geo": { "column": "Beneficiar", "scheme": "name", "level": "lau", "parentColumn": "Județ", "places": { "TOTAL": "RO" }, "sumUp": true },
          "temporalResolution": "snapshot",
          "updateFrequency": { "en": "When the list is updated", "ro": "La actualizarea listei" },
          "indicators": [
            {
              "column": "Stații",
              "id": "test_stations",
              "name": { "en": "Test stations", "ro": "Stații de test" },
              "description": { "en": "Stations in the test list.", "ro": "Stații din lista de test." },
              "unit": { "en": "stations", "ro": "stații" },
              "aggregation": "sum",
              "decimals": 0
            },
            {
              "column": "Rata",
              "id": "test_rate",
              "name": { "en": "Test rate", "ro": "Rată de test" },
              "description": { "en": "A rate in the test list.", "ro": "O rată din lista de test." },
              "unit": "%",
              "aggregation": "none",
              "decimals": 1,
              "direction": "higher-is-better"
            }
          ],
          "notes": [{ "en": "A test note.", "ro": "O notă de test." }]
        }
        """;

    public static TableSpec Load(string json = Spec) =>
        Assert.Single(DatasetSpecLoader.Load([(Path, json)], ["ro"]).OfKind(TableKind.Name).Cast<TableSpec>());

    public static string Edit(Action<JsonObject> edit, string json = Spec)
    {
        var node = JsonNode.Parse(json)!.AsObject();
        edit(node);
        return node.ToJsonString();
    }

    private static string Problem(Action<JsonObject> edit) =>
        Assert.Throws<InvalidDataException>(() => Load(Edit(edit))).Message;

    [Fact]
    public void A_table_file_loads_with_its_indicators_and_summed_levels()
    {
        var spec = Load();
        Assert.Equal("ro-test-table", spec.DatasetId);
        Assert.Equal("pnrr-ev-chargers", spec.SourceId);
        Assert.Null(Assert.Single(spec.Inputs).Period);
        Assert.Equal(["test_stations", "test_rate"], spec.Indicators.Select(i => i.Definition.Id));
        Assert.Equal([GeoLevels.Nuts3, GeoLevels.Country], spec.Indicators[0].Definition.DerivedLevels);
        Assert.Empty(spec.Indicators[1].Definition.DerivedLevels);
        Assert.Equal("higher-is-better", spec.Indicators[1].Definition.Direction);
        Assert.Equal(["A test note."], spec.Notes);
    }

    [Fact]
    public void One_file_per_period_takes_no_period_rule()
    {
        var spec = Load(Edit(o =>
        {
            o.Remove("period");
            var input = o["input"]!.DeepClone();
            o.Remove("input");
            o["inputs"] = new JsonArray(
                new JsonObject { ["period"] = "2024-2025", ["input"] = input.DeepClone() },
                new JsonObject { ["period"] = "2025-2026", ["input"] = input });
        }));
        Assert.Equal(["2024-2025", "2025-2026"], spec.Inputs.Select(i => i.Period));
    }

    [Fact]
    public void Bad_files_stop_the_build_naming_the_problem()
    {
        Assert.Contains("exactly one of 'input'", Problem(o => o["inputs"] = new JsonArray()));
        Assert.Contains("'period' needs exactly one", Problem(o => o["period"] = new JsonObject { ["year"] = 2024, ["column"] = "An" }));
        Assert.Contains("'period' is not allowed with 'inputs'", Problem(o =>
        {
            o["inputs"] = new JsonArray(new JsonObject { ["period"] = "2024", ["input"] = o["input"]!.DeepClone() });
            o.Remove("input");
        }));
        Assert.Contains("is not a year", Problem(o =>
        {
            o.Remove("period");
            o["inputs"] = new JsonArray(new JsonObject { ["period"] = "2024-2026", ["input"] = o["input"]!.DeepClone() });
            o.Remove("input");
        }));
        Assert.Contains("exactly one of 'url' and 'ckan'", Problem(o => o["input"]!["url"] = "https://example.org/a.csv"));
        Assert.Contains("https address", Problem(o => o["input"] = new JsonObject { ["url"] = "http://example.org/a.csv" }));
        Assert.Contains("not a valid regular expression", Problem(o => o["input"]!["ckan"]!["resource"] = "(["));
        // The pattern is matched by the linear-time engine, which has no lookarounds.
        Assert.Contains("not a valid regular expression", Problem(o => o["input"]!["ckan"]!["resource"] = @"(?<!old-)lista\.xlsx$"));
        Assert.Contains("unknown format type", Problem(o => o["format"]!["type"] = "pdf"));
        Assert.Contains("'delimiter' is one character, for csv only", Problem(o => o["format"]!["delimiter"] = ";"));
        Assert.Contains("'sheet' is only for xls and xlsx", Problem(o => o["format"] = new JsonObject { ["type"] = "ods", ["sheet"] = "A" }));
        Assert.Contains("unknown geo scheme", Problem(o => o["geo"]!["scheme"] = "postcode"));
        Assert.Contains("local-code is for level lau", Problem(o =>
        {
            o["geo"]!["scheme"] = "local-code";
            o["geo"]!["level"] = "nuts3";
            o["geo"]!.AsObject().Remove("parentColumn");
        }));
        Assert.Contains("'parentColumn' is only for geo scheme name", Problem(o => o["geo"]!["scheme"] = "id"));
        Assert.Contains("'sumUp' is for geo level lau or nuts3", Problem(o => o["geo"]!["level"] = "nuts2"));
        Assert.Contains("is no source file's id", Problem(o => o["source"] = "no-such-source"));
        Assert.Contains("column 'Beneficiar' is listed twice", Problem(o => o["indicators"]![0]!["column"] = "Beneficiar"));
        Assert.Contains("unknown temporalResolution", Problem(o => o["temporalResolution"] = "weekly"));
    }

    [Fact]
    public void The_file_is_closed()
    {
        // R-14: no member beyond the declared ones, so no expression or computed column can slip in.
        Assert.Throws<InvalidDataException>(() => Load(Edit(o => o["indicators"]![0]!["formula"] = "a + b")));
        Assert.Throws<InvalidDataException>(() => Load(Edit(o => o["join"] = "other")));
    }

    [Theory]
    [InlineData("2024", "2024")]
    [InlineData(" 2024.0 ", "2024")]
    [InlineData("2024-Q2", "2024-Q2")]
    [InlineData("2024-06", "2024-06")]
    [InlineData("2024-2025", "2024-2025")]
    [InlineData("2024-2026", null)]
    [InlineData("2024-13", null)]
    [InlineData("anul 2024", null)]
    [InlineData("", null)]
    public void Periods_are_read_in_the_contract_forms(string cell, string? period) => Assert.Equal(period, TablePeriods.Read(cell));
}
