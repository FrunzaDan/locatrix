using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Modules;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Gtfs;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Sources.Gtfs;

/// <summary>The <c>gtfs-static</c> kind (ADR-0054): its spec files and the counts per place (its schema shapes: SpecSchemaTests).</summary>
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
    public void Each_uats_stops_are_listed_behind_its_stop_count_and_add_up_to_it()
    {
        var geography = TestGeography.Create();
        GtfsPlacedStop[] placed =
        [
            new("gtfs-ro-iasi", new GtfsStopService("7", "Piața Unirii", 47.165551, 27.580803, 2, new HashSet<string>(StringComparer.Ordinal) { "1" }, ["SCTP Iasi"]), "RO_1017"),
            Stop("gtfs-ro-iasi", "54", 0, "RO_1017", "2"),
            new("b", new GtfsStopService("s1", "", 45, 25, 3, new HashSet<string>(StringComparer.Ordinal) { "1" }), "RO_179132"),
        ];

        var items = GtfsStaticBuilder.StopItems(placed, "2026");

        Assert.Equal(["RO_1017", "RO_179132"], items.Select(e => e.Place));
        Assert.All(items, e => Assert.Equal(GtfsStaticBuilder.Stops.Id, e.Indicator));
        var unirii = items[0].Items[0];
        Assert.Equal(("Piața Unirii", "gtfs-ro-iasi:7"), (unirii.Name, unirii.Ref));
        Assert.Equal("SCTP Iasi", unirii.Fields![Domain.Items.ItemFields.Operator]);
        Assert.Null(items[0].Items[1].Fields); // no agency known
        Assert.Null(items[1].Items[0].Name); // the feed gives no name

        // Only the stop count has records; the writer finds them adding up to every UAT's value.
        var observations = GtfsStaticBuilder.Aggregate(placed, geography, "2026");
        var draft = new BusinessLogic.Core.Pipeline.DatasetDraft("ro-city-transit", "Transit", "", Categories.Transport, [], [], TemporalResolution.Snapshot, "Every build",
            [GtfsStaticBuilder.Stops, GtfsStaticBuilder.Routes, GtfsStaticBuilder.DeparturesPerWeekday], [], DateTimeOffset.UnixEpoch, null, []);
        var issues = new BusinessLogic.Core.Pipeline.IssueLog();
        var published = BusinessLogic.Core.Publishing.ItemsWriter.Check(draft, observations, items, geography, issues);
        Assert.Equal(3, published!.Count);
        Assert.Equal([GtfsStaticBuilder.Stops.Id], published.Indicators);
        Assert.Empty(issues.Issues);
        Assert.True(Assert.Single(DatasetSpecs.Embedded.Of<GtfsStaticSpec>()).Items);
    }

    [Fact]
    public void No_stop_no_observation()
    {
        Assert.Empty(GtfsStaticBuilder.Aggregate([], TestGeography.Create(), "2026"));
    }

    [Fact]
    public void The_committed_spec_lists_each_feed_as_a_source_with_its_licence_gap()
    {
        var spec = Assert.Single(DatasetSpecs.Embedded.Of<GtfsStaticSpec>());
        Assert.Equal("ro-city-transit", spec.DatasetId);
        Assert.Contains(spec.Feeds, f => f.Url == "https://gtfs.tpbi.ro/regional/BUCHAREST-REGION.zip");
        Assert.Contains(spec.Feeds, f => f.Url == "https://external.gtfs.ro/cluj/CLUJ.zip");
        Assert.Contains(spec.Feeds, f => f.Url == "https://external.gtfs.ro/iasi/IASI.zip");
        var all = SourceRegistry.All;
        Assert.Equal(all.Count, all.Select(s => s.Id).Distinct(StringComparer.Ordinal).Count());
        // Core lists the feeds through the module seam (IPipelineModule.SpecSources), after the source files, in file order.
        Assert.Equal([.. SourceFiles.Embedded, .. GtfsFeedSources.Of(DatasetSpecs.Embedded)], all);
        Assert.Equal(["Sources/Gtfs"], PipelineModules.All.Where(m => m.SpecSources(DatasetSpecs.Embedded).Count > 0).Select(m => m.Folder));
        foreach (var feed in spec.Feeds)
        {
            Assert.Same(feed.Source, Assert.Single(all, s => s.Id == feed.Source.Id));
            // Wave 20b: the two unofficial feeds built from OpenStreetMap (Brașov, Galați) carry ODbL / CC BY 4.0; every other feed states none.
            if (feed.Source.Licence.Id is "ODbL-1.0" or "CC-BY-4.0")
            {
                Assert.Equal(CommercialUse.Allowed, feed.Source.Licence.CommercialUse);
                Assert.Contains("ODbL", feed.Source.Attribution, StringComparison.Ordinal);
            }
            else
            {
                Assert.Equal(("not-stated", CommercialUse.Unconfirmed), (feed.Source.Licence.Id, feed.Source.Licence.CommercialUse));
                Assert.Contains("licence not stated", feed.Source.Attribution, StringComparison.Ordinal);
            }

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
}
