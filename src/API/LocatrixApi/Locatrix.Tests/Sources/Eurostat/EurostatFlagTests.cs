using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Sources.Eurostat;

/// <summary>Eurostat status flags carried from the JSON-stat response to the published artifacts (ADR-0009 amendment).</summary>
public sealed class EurostatFlagTests : IDisposable
{
    private static readonly JsonSerializerOptions WebJson = new(JsonSerializerDefaults.Web);

    /// <summary>Where the sample raw store writes its files; deleted after each test.</summary>
    private readonly string _rawDirectory = Directory.CreateTempSubdirectory("locatrix-test-").FullName;

    // Cut from the real nama_10r_3gdp response cached on 2026-12-02 (Eurostat update 2026-02-10): the country and three
    // counties, 2012/2023/2024, both units, re-indexed for the smaller cube. Values, status codes and the
    // extension.status.label object are as Eurostat published them.
    private const string GdpSample = """
        {"label":"Gross domestic product (GDP) at current market prices by NUTS 3 region","updated":"2026-02-10T11:00:00+0100",
         "id":["freq","unit","geo","time"],"size":[1,2,4,3],
         "dimension":{"freq":{"category":{"index":{"A":0}}},"unit":{"category":{"index":{"EUR_HAB":0,"MIO_EUR":1}}},
                      "geo":{"category":{"index":{"RO":0,"RO121":1,"RO321":2,"RO422":3}}},
                      "time":{"category":{"index":{"2012":0,"2023":1,"2024":2}}}},
         "value":{"0":6900,"1":16900,"2":18600,"3":7000,"4":15500,"5":16800,"6":17400,"7":48900,"8":54800,"9":5500,"10":13600,
                  "11":15000,"12":139307.67,"13":321577.9,"14":353633.12,"15":2378.27,"16":5047.79,"17":5474.49,"18":32769.37,
                  "19":84230.36,"20":94002.78,"21":1599.91,"22":3312.77,"23":3655.44},
         "status":{"2":"p","3":"b","5":"p","6":"b","8":"p","9":"b","11":"p","14":"p","17":"p","20":"p","23":"p"},
         "extension":{"status":{"label":{"p":"provisional","b":"break in time series"}}}}
        """;

    [Fact]
    public void Reader_keeps_each_cells_status_and_eurostats_labels()
    {
        var data = JsonStatReader.Read(Encoding.UTF8.GetBytes(GdpSample));

        Assert.Equal(24, data.Cells.Count);
        Assert.Equal(11, data.Cells.Count(c => c.Status is not null));
        var alba2012 = data.Cells.Single(c => c.Categories["geo"] == "RO121" && c.Categories["time"] == "2012" && c.Categories["unit"] == "EUR_HAB");
        Assert.Equal((7000d, "b"), (alba2012.Value, alba2012.Status));
        Assert.Null(data.Cells.Single(c => c.Categories["geo"] == "RO121" && c.Categories["time"] == "2023" && c.Categories["unit"] == "EUR_HAB").Status);
        Assert.Equal("provisional", data.StatusLabels["p"]);
        Assert.Equal("break in time series", data.StatusLabels["b"]);
    }

    [Theory]
    [InlineData("\"e\"", "e", "e")]               // a string: every value
    [InlineData("[\"e\"]", "e", "e")]             // a one-element array (deprecated form of the string)
    [InlineData("[null,\"p\"]", null, "p")]       // an array: by position
    [InlineData("{\"1\":\"p\",\"0\":\"\"}", null, "p")] // an object: by index; a blank code is no flag
    public void Reader_accepts_every_json_stat_form_of_status(string status, string? first, string? second)
    {
        var json = """{"id":["geo"],"size":[2],"dimension":{"geo":{"category":{"index":{"RO121":0,"RO321":1}}}},"value":[377800,1716961],"status":"""
            + status + "}";

        var data = JsonStatReader.Read(Encoding.UTF8.GetBytes(json));

        Assert.Equal([first, second], data.Cells.Select(c => c.Status));
        Assert.Empty(data.StatusLabels);
    }

    [Fact]
    public async Task Builder_publishes_the_flag_of_every_value_with_eurostats_labels()
    {
        var issues = new IssueLog();
        var context = new BuildContext(new SampleRawStore(GdpSample, _rawDirectory), TestGeography.Create(), issues);

        var output = await new EurostatRegionalBuilder(DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>("ro-gdp-nuts3")).BuildAsync(context, TestContext.Current.CancellationToken);

        Assert.Equal(24, output.Observations.Count);
        Assert.Contains(new Observation("gdp_per_inhabitant", "RO121", "2012", 7000, "b"), output.Observations);
        Assert.Contains(new Observation("gdp_total", "RO", "2024", 353633.12, "p"), output.Observations);
        Assert.Contains(new Observation("gdp_total", "RO", "2023", 321577.9), output.Observations);
        Assert.Equal(8, output.Observations.Count(o => o.Flag == "p"));
        Assert.Equal(3, output.Observations.Count(o => o.Flag == "b"));
        Assert.Equal("provisional", output.Dataset.FlagLabels!["p"]);
        Assert.DoesNotContain(output.Dataset.Notes, n => n.Contains("not yet carried over", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Severity != IssueSeverity.Info);
    }

    [Fact]
    public async Task Publisher_writes_the_flags_beside_the_values_and_with_labels_and_counts_in_the_catalog()
    {
        var issues = new IssueLog();
        var context = new BuildContext(new SampleRawStore(GdpSample, _rawDirectory), TestGeography.Create(), issues);
        var output = await new EurostatRegionalBuilder(DatasetSpecs.Embedded.Spec<EurostatDatasetSpec>("ro-gdp-nuts3")).BuildAsync(context, TestContext.Current.CancellationToken);
        var store = new MemoryArtifactStore();

        var entry = new ArtifactPublisher(store).PublishDataset(new DatasetResult("ro-gdp-nuts3", output, issues), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        Assert.Equal([new ObservationFlag("b", "break in time series", 3, SeriesBreak: true), new ObservationFlag("p", "provisional", 8)], entry.Flags);
        Assert.Equal(DatasetStatus.Published, entry.Status);
        using var doc = JsonDocument.Parse(store.Files[entry.ObservationsPath]);
        Assert.Equal(["b", "p"], doc.RootElement.GetProperty("flags").EnumerateArray().Select(c => c.GetString()));
        Assert.Contains(new Observation("gdp_total", "RO", "2023", 321577.9), new ArtifactPublisher(store).ReadObservations(entry));
        Assert.Equal(output.Observations.OrderBy(o => o.IndicatorId + o.GeoId + o.Period, StringComparer.Ordinal),
            new ArtifactPublisher(store).ReadObservations(entry).OrderBy(o => o.IndicatorId + o.GeoId + o.Period, StringComparer.Ordinal));
    }

    [Fact]
    public void Only_the_sources_break_code_is_marked_as_a_series_break_in_the_catalog()
    {
        Observation[] observations = [new("gdp", "RO121", "2012", 1, "b"), new("gdp", "RO121", "2024", 2, "p")];

        var flags = ArtifactPublisher.DescribeFlags(observations, new Dictionary<string, string> { ["b"] = "break in time series", ["p"] = "provisional" },
            new IssueLog(), [EurostatFlags.SeriesBreak])!;

        var json = JsonSerializer.Serialize(flags, WebJson);
        Assert.Equal("""[{"code":"b","label":"break in time series","count":1,"seriesBreak":true},{"code":"p","label":"provisional","count":1}]""", json);
        Assert.All(ArtifactPublisher.DescribeFlags(observations, null, new IssueLog())!, f => Assert.Null(f.SeriesBreak));
    }

    [Fact]
    public void Publisher_marks_a_coverage_gap_flag_in_the_catalog()
    {
        // Real shape: ro-osm-pharmacies, Alba Iulia counted, a UAT with none mapped (ADR-0027).
        Observation[] observations = [new("pharmacies", "RO_1017", "2026", 37), new("pharmacies", "RO_1213", "2026", 0, "unmapped")];

        var flags = ArtifactPublisher.DescribeFlags(observations, new Dictionary<string, string> { ["unmapped"] = "none mapped in OpenStreetMap" },
            new IssueLog(), coverageGaps: ["unmapped"])!;

        Assert.Equal("""[{"code":"unmapped","label":"none mapped in OpenStreetMap","count":1,"coverageGap":true}]""", JsonSerializer.Serialize(flags, WebJson));
    }

    [Fact]
    public void Publisher_reports_a_flag_the_source_does_not_describe_and_keeps_it()
    {
        var issues = new IssueLog();
        Observation[] observations = [new("population", "RO121", "2025", 1, "e"), new("population", "RO321", "2025", 2, "x"), new("population", "RO", "2025", 3)];

        var flags = ArtifactPublisher.DescribeFlags(observations, new Dictionary<string, string> { ["e"] = "estimated" }, issues);

        Assert.Equal([new ObservationFlag("e", "estimated", 1), new ObservationFlag("x", null, 1)], flags);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, IssueCodes.SourceFlagUnknown), (issue.Severity, issue.Code));
        Assert.Contains("'x'", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_dataset_without_flags_lists_none_and_older_artifacts_still_load()
    {
        var store = new MemoryArtifactStore();
        var draft = new DatasetDraft("test", "Test", "", Categories.Demographics, [], [], TemporalResolution.Annual, "Annual",
            [new IndicatorDefinition("population", "Population", "", "persons", Aggregation.Sum, 0, [])], [], DateTimeOffset.UnixEpoch, null, []);
        var output = new DatasetBuildOutput(draft, [new Observation("population", "RO", "2024", 19.5)]);

        var entry = new ArtifactPublisher(store).PublishDataset(new DatasetResult("test", output, new IssueLog()), TestGeography.Create(), null, DateTimeOffset.UnixEpoch)!;

        Assert.Null(entry.Flags);
        Assert.EndsWith("""
            "indicators":["population"],"places":["RO"],"periods":["2024"],"series":[{"indicator":0,"period":0,"values":[19.5]}]}
            """,
            Encoding.UTF8.GetString(store.Files[entry.ObservationsPath]), StringComparison.Ordinal);
        Assert.DoesNotContain("\"flags\"", JsonSerializer.Serialize(entry, JsonSerializerOptions.Web), StringComparison.Ordinal);
        var flagged = new List<Observation>();
        ObservationDecoder.ReadObservations(
            """{"schemaVersion":4,"columns":["indicator","geo","period","value","flag"],"rows":[["population","RO","2024",19.5,"e"],["population","RO121","2024",1,null]]}"""u8.ToArray(),
            "x.json", flagged);
        Assert.Equal(["e", null], flagged.Select(o => o.Flag));
    }

    public void Dispose() => Directory.Delete(_rawDirectory, recursive: true);

    private sealed class SampleRawStore(string json, string directory) : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            var path = Path.Combine(directory, $"{Guid.NewGuid():N}.json");
            File.WriteAllText(path, json);
            return Task.FromResult(new RawFile(url, path, "test", DateTimeOffset.UnixEpoch, FromCache: true));
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
            throw new NotSupportedException();
    }

    private sealed class MemoryArtifactStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) =>
            [.. Files.Keys.Where(k => k.StartsWith(relativeDirectory.TrimEnd('/') + "/", StringComparison.Ordinal)).Order(StringComparer.Ordinal)];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
