using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Specs;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using Locatrix.Tests.Specs;

namespace Locatrix.Tests.Datasets;

/// <summary>The <c>gtfs-static</c> kind (ADR-0054): its spec files, its schema branch, and the counts per place.</summary>
public class GtfsStaticTests
{
    private static GtfsPlacedStop Stop(string source, string key, double departures, string uat, params string[] routes) =>
        new(source, new GtfsStopService(key, key, 45, 25, departures, routes.ToHashSet(StringComparer.Ordinal)), uat);

    [Fact]
    public void Only_uats_with_a_stop_get_values_and_partial_sums_are_flagged()
    {
        var geography = TestGeography.Create();
        // Alba Iulia: two stops of feed a (route 1 at both, route 2 at one); București: one stop of feed b, whose route
        // id "1" is another route than feed a's. Aiud has no stop: no value. Alba county (Alba Iulia, Aiud) is partial;
        // București county is its one UAT, complete; the country (3 UATs, 2 with values) is partial.
        GtfsPlacedStop[] placed =
        [
            Stop("a", "s1", 10.5, "RO_1017", "1", "2"),
            Stop("a", "s2", 4.25, "RO_1017", "1"),
            Stop("b", "s1", 3, "RO_179132", "1"),
        ];

        var observations = GtfsStaticBuilder.Aggregate(placed, geography, "2026");
        string? Value(string indicator, string geo) =>
            observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo) is { } o ? FormattableString.Invariant($"{o.Value}|{o.Flag}") : null;

        Assert.Equal("2|", Value("transit_stops", "RO_1017"));
        Assert.Equal("2|", Value("transit_routes", "RO_1017"));
        Assert.Equal("14.8|", Value("transit_departures_weekday", "RO_1017")); // 14.75, one decimal, away from zero
        Assert.Null(Value("transit_stops", "RO_1213"));
        Assert.Equal("2|feed_places_only", Value("transit_stops", "RO121"));
        Assert.Equal("1|", Value("transit_stops", "RO321"));
        Assert.Equal("3|feed_places_only", Value("transit_stops", "RO"));
        Assert.Equal("3|feed_places_only", Value("transit_routes", "RO"));
        Assert.Equal("17.8|feed_places_only", Value("transit_departures_weekday", "RO"));
        Assert.Equal(3 * 5, observations.Count);
    }

    [Fact]
    public void No_stop_no_observation()
    {
        Assert.Empty(GtfsStaticBuilder.Aggregate([], TestGeography.Create(), "2026"));
    }

    [Fact]
    public void The_committed_spec_lists_each_feed_as_a_source_with_its_licence_gap()
    {
        var spec = Assert.Single(DatasetSpecs.Embedded.GtfsStatic);
        Assert.Equal("ro-city-transit", spec.DatasetId);
        Assert.Contains(spec.Feeds, f => f.Url == "https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip");
        Assert.Contains(spec.Feeds, f => f.Url == "https://external.gtfs.ro/cluj/CLUJ.zip");
        Assert.Contains(spec.Feeds, f => f.Url == "https://external.gtfs.ro/iasi/IASI.zip");
        var all = SourceRegistry.All;
        Assert.Equal(all.Count, all.Select(s => s.Id).Distinct(StringComparer.Ordinal).Count());
        foreach (var feed in spec.Feeds)
        {
            Assert.Same(feed.Source, Assert.Single(all, s => s.Id == feed.Source.Id));
            Assert.Equal(("not-stated", CommercialUse.Unconfirmed), (feed.Source.Licence.Id, feed.Source.Licence.CommercialUse));
            Assert.Contains("licence not stated", feed.Source.Attribution, StringComparison.Ordinal);
            Assert.False(string.IsNullOrWhiteSpace(feed.Source.Publisher));
        }
    }

    [Fact]
    public void A_bad_feed_stops_the_load_naming_the_file()
    {
        var json = File.ReadAllText(Path.Combine(DatasetSpecLoaderTests.RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic",
            "Countries", "RO", "Specs", "transport", "ro-city-transit.json"));
        var node = JsonNode.Parse(json)!.AsObject();
        node["feeds"]![0]!["url"] = "http://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip";
        const string path = "Countries/RO/Specs/transport/ro-city-transit.json";
        var ex = Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([(path, node.ToJsonString())], ["ro"]));
        Assert.Equal($"Dataset spec {path}: feed gtfs-tpbi: 'url' must be an https URL.", ex.Message);

        node["feeds"]![0]!["url"] = "https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip";
        node["feeds"]![1]!["licence"]!["commercialUse"] = "maybe";
        Assert.Contains("unknown commercialUse 'maybe'", Assert.Throws<InvalidDataException>(() => DatasetSpecLoader.Load([(path, node.ToJsonString())], ["ro"])).Message, StringComparison.Ordinal);
    }

    /// <summary>The kind's branch is the last of the schema's <c>oneOf</c>; it lists the records' members (as SpecSchemaTests does for the others).</summary>
    [Theory]
    [InlineData("", typeof(GtfsStaticSpecFile))]
    [InlineData("feeds", typeof(GtfsFeedSpecFile))]
    [InlineData("feeds/licence", typeof(GtfsLicenceSpecFile))]
    public void The_schema_branch_lists_the_members_of_each_record(string member, Type record)
    {
        var schema = JsonNode.Parse(File.ReadAllText(Path.Combine(
            DatasetSpecLoaderTests.RepoRoot(), "src", "API", "LocatrixApi", "Locatrix.BusinessLogic", "Specs", "dataset-spec.schema.json")))!.AsObject();
        Assert.Contains("gtfs-static", schema["properties"]!["kind"]!["enum"]!.AsArray().Select(n => n!.GetValue<string>()));
        var shape = schema["oneOf"]!.AsArray().Last()!.AsObject();
        Assert.Equal("gtfs-static", shape["properties"]!["kind"]!["const"]!.GetValue<string>());
        foreach (var part in member.Split('/', StringSplitOptions.RemoveEmptyEntries))
        {
            shape = shape["properties"]![part]!.AsObject();
            shape = (shape["items"] ?? shape).AsObject();
        }

        var parameters = record.GetConstructors().Single().GetParameters();
        var names = parameters.ToDictionary(p => p.Name!, p => JsonName(record, p), StringComparer.Ordinal);
        Assert.Equal(names.Values.Order(StringComparer.Ordinal), shape["properties"]!.AsObject().Select(p => p.Key).Order(StringComparer.Ordinal));
        Assert.Equal(
            parameters.Where(p => !p.HasDefaultValue).Select(p => names[p.Name!]).Order(StringComparer.Ordinal),
            shape["required"]!.AsArray().Select(n => n!.GetValue<string>()).Order(StringComparer.Ordinal));
        Assert.False(shape["additionalProperties"]!.GetValue<bool>());
    }

    private static string JsonName(Type record, ParameterInfo parameter) =>
        record.GetProperty(parameter.Name!)?.GetCustomAttribute<JsonPropertyNameAttribute>()?.Name
        ?? JsonNamingPolicy.CamelCase.ConvertName(parameter.Name!);
}
