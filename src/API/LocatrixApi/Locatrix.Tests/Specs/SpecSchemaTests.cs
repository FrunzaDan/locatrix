using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Specs;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Specs;

/// <summary>
/// dataset-spec.schema.json documents the spec format for people and editors; the loader reads the records. These
/// tests keep the two in step: same members, same required members, same allowed values.
/// </summary>
public class SpecSchemaTests
{
    private static readonly Lazy<JsonObject> Schema = new(() => JsonNode.Parse(File.ReadAllText(Path.Combine(
        DatasetSpecLoaderTests.RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Specs", "dataset-spec.schema.json")))!.AsObject());

    private static JsonObject Def(string name) => Schema.Value["$defs"]![name]!.AsObject();

    private static List<string> Strings(JsonNode? array) => [.. array!.AsArray().Select(n => n!.GetValue<string>())];

    public static TheoryData<string, string, Type> Shapes => new()
    {
        { "tempoLocality", "", typeof(TempoLocalitySpecFile) },
        { "tempoLocality", "indicators", typeof(TempoIndicatorSpecFile) },
        { "tempoLocality", "seriesBreaks", typeof(SeriesBreakSpecFile) },
        { "eurostatRegional", "", typeof(EurostatRegionalSpecFile) },
        { "eurostatRegional", "indicators", typeof(EurostatIndicatorSpecFile) },
        { "ratio", "", typeof(RatioSpecFile) },
        { "ratio", "ratios", typeof(RatioIndicatorSpecFile) },
        { "ratioInput", "", typeof(RatioInputSpecFile) },
        { "ratioTerm", "", typeof(RatioTermSpecFile) },
        { "osmCount", "", typeof(OsmCountSpecFile) },
        { "osmCount", "indicators", typeof(OsmCountIndicatorSpecFile) },
        { "osmCounted", "", typeof(OsmCountedSpecFile) },
        { "tempoCounty", "", typeof(TempoCountySpecFile) },
        { "tempoCounty", "places", typeof(TempoCountyPlaceSpecFile) },
        { "pointCount", "", typeof(PointCountSpecFile) },
        { "pointCount", "indicators", typeof(PointCountIndicatorSpecFile) },
        { "pointCountFilter", "", typeof(PointCountFilterSpecFile) },
        { "checks", "", typeof(SpecChecksFile) },
        { "checks", "sumsTo", typeof(SumsToCheckFile) },
        { "checks", "range", typeof(RangeCheckFile) },
        { "checks", "coverage", typeof(CoverageCheckFile) },
        { "checks", "noRepeatedPeriod", typeof(RepeatedPeriodCheckFile) },
    };

    [Theory]
    [MemberData(nameof(Shapes))]
    public void The_schema_lists_the_members_and_required_members_of_each_record(string def, string member, Type record)
    {
        var shape = Def(def);
        if (member != "")
        {
            shape = shape["properties"]![member]!.AsObject();
            shape = (shape["items"] ?? shape).AsObject();
        }

        var parameters = record.GetConstructors().Single().GetParameters();
        var names = parameters.ToDictionary(p => p.Name!, p => JsonName(record, p), StringComparer.Ordinal);
        Assert.Equal(names.Values.Order(StringComparer.Ordinal), shape["properties"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            parameters.Where(p => !p.HasDefaultValue).Select(p => names[p.Name!]).Order(StringComparer.Ordinal),
            Strings(shape["required"]).Order(StringComparer.Ordinal));
        Assert.False(shape["additionalProperties"]!.GetValue<bool>());
    }

    [Fact]
    public void The_schema_allows_the_values_the_loader_allows()
    {
        Assert.Equal(DatasetSpecKinds.All, Strings(Schema.Value["properties"]!["kind"]!["enum"]));
        Assert.Equal(RatioPeriods.ByName.Keys, Strings(Def("ratio")["properties"]!["ratios"]!["items"]!["properties"]!["period"]!["enum"]));
        Assert.Equal(Constants(typeof(Categories)), Strings(Def("category")["enum"]).Order(StringComparer.Ordinal));
        Assert.Equal(Constants(typeof(Aggregation)), Strings(Def("aggregation")["enum"]).Order(StringComparer.Ordinal));
        Assert.Equal(Constants(typeof(IndicatorDirection)), Strings(Def("direction")["enum"]).Order(StringComparer.Ordinal));
        Assert.Equal(Constants(typeof(IndicatorKind)), Strings(Def("indicatorKind")["enum"]).Order(StringComparer.Ordinal));
        Assert.Equal(Constants(typeof(TemporalResolution)), Strings(Def("ratio")["properties"]!["temporalResolution"]!["enum"]).Order(StringComparer.Ordinal));
        Assert.Equal(Constants(typeof(GeoLevels)), Strings(Def("eurostatRegional")["properties"]!["geoLevels"]!["items"]!["enum"]).Order(StringComparer.Ordinal));
        Assert.Equal(SpecChecks.SumLevels, Strings(Def("level")["enum"]));
        Assert.Equal(SpecChecks.Severities, Strings(Def("severity")["enum"]));
    }

    [Theory]
    [MemberData(nameof(Shapes))]
    public void Every_indicator_shape_takes_a_kind_and_scenario_under_the_kind_rule(string def, string member, Type record)
    {
        // ADR-0041: every record that declares an indicator has Kind and Scenario; its schema item applies the rule
        // "modelled needs a scenario, observed has none".
        if (record.GetProperty("Kind") is null || member == "")
        {
            return;
        }

        var item = Def(def)["properties"]![member]!["items"]!.AsObject();
        Assert.Equal("#/$defs/kindRule", item["$ref"]!.GetValue<string>());
        Assert.Equal("#/$defs/indicatorKind", item["properties"]!["kind"]!["$ref"]!.GetValue<string>());
        Assert.Equal("#/$defs/scenario", item["properties"]!["scenario"]!["$ref"]!.GetValue<string>());
    }

    [Fact]
    public void The_four_checked_kinds_take_a_checks_block()
    {
        // ADR-0055: the records that read a checks block and the schema shapes that allow one are the same four.
        foreach (var (def, record) in new[] { ("tempoLocality", typeof(TempoLocalitySpecFile)), ("tempoCounty", typeof(TempoCountySpecFile)), ("eurostatRegional", typeof(EurostatRegionalSpecFile)), ("ratio", typeof(RatioSpecFile)) })
        {
            Assert.Equal(typeof(SpecChecksFile), record.GetProperty("Checks")?.PropertyType);
            Assert.Equal("#/$defs/checks", Def(def)["properties"]!["checks"]!["$ref"]!.GetValue<string>());
        }

        Assert.Null(typeof(OsmCountSpecFile).GetProperty("Checks"));
        Assert.Null(Def("osmCount")["properties"]!["checks"]);
    }

    [Fact]
    public void Every_committed_spec_names_the_schema()
    {
        foreach (var (path, json) in DatasetSpecLoader.EmbeddedFiles())
        {
            using var document = JsonDocument.Parse(json);
            Assert.True(document.RootElement.TryGetProperty("$schema", out var schema), path);
            Assert.Equal("../../../../Specs/dataset-spec.schema.json", schema.GetString());
        }
    }

    private static string JsonName(Type record, ParameterInfo parameter) =>
        record.GetProperty(parameter.Name!)?.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name
        ?? JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!);

    private static IOrderedEnumerable<string> Constants(Type type) =>
        type.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .Select(f => (string)f.GetRawConstantValue()!)
            .Order(StringComparer.Ordinal);
}
