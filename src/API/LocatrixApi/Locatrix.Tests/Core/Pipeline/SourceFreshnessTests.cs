using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Core.Pipeline;

/// <summary>
/// Change detection (ADR-0034) over answers recorded from the live sources (trimmed; values as served on 2026-12-02/04).
/// </summary>
public sealed class SourceFreshnessTests : IDisposable
{
    private const string CkanShowUrl = "https://data.gov.ro/api/3/action/package_show?id=resurse-unitatipaturi";
    private const string CkanResourceUrl =
        "https://data.gov.ro/dataset/f571c031-7e2c-4fa5-a2c0-be406675c50e/resource/d7b8fa11-5fc4-479f-bc53-d39f417942de/download/unitati-paturi.xls";

    private const string CkanShow = """
        {"help": "https://data.gov.ro/api/3/action/help_show?name=package_show", "success": true, "result": {
          "license_id": "uk-ogl", "metadata_modified": "2015-10-15T11:31:46.695307", "name": "resurse-unitatipaturi",
          "resources": [{"format": "XLS", "last_modified": "2015-10-15T09:54:48.976225", "url": "https://data.gov.ro/dataset/f571c031-7e2c-4fa5-a2c0-be406675c50e/resource/d7b8fa11-5fc4-479f-bc53-d39f417942de/download/unitati-paturi.xls"}]}}
        """;

    private const string CkanSearchUrl = "https://data.gov.ro/api/3/action/package_search?q=retea%20scolara&rows=50&fq=organization%3Aministerul-educatiei";

    private const string CkanSearch = """
        {"success": true, "result": {"count": 111, "results": [
          {"name": "a", "metadata_modified": "2026-11-09T11:19:17.800492", "resources": [{"url": "https://data.gov.ro/a.csv"}]},
          {"name": "b", "metadata_modified": "2026-04-16T12:42:27.770150", "resources": []}]}}
        """;

    private const string TempoMatrixUrl = "http://statistici.insse.ro:8077/tempo-ins/matrix/GOS106B";

    private const string TempoMatrix = """
        {"ancestors": [], "matrixName": "Lungimea totala  a retelei  simple de distributie a apei potabile, pe judete si localitati",
         "ultimaActualizare": "27-08-2026", "dimensionsMap": [], "details": {"nomJud": 1, "nomLoc": 2, "matMaxDim": 4, "matUMSpec": 0, "matRegJ": 0}}
        """;

    private const string TempoPivotUrl = "http://statistici.insse.ro:8077/tempo-ins/pivot";
    private const string TempoPivotBody = """{"language":"ro","encQuery":"1:2:3:4","matCode":"GOS106B","matMaxDim":4,"matUMSpec":0,"matRegJ":0}""";

    private const string EurostatUrl =
        "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/demo_r_pjanaggr3?format=JSON&lang=EN&sinceTimePeriod=2014&sex=T&age=TOTAL&freq=A&unit=NR&geo=RO";

    private const string Eurostat = """
        {"version": "2.0", "class": "dataset", "label": "Population on 1 January by broad age group, sex and NUTS 3 region",
         "source": "ESTAT", "updated": "2026-11-19T23:00:00+0100", "value": {"0": 1}, "id": [], "size": [], "dimension": {}}
        """;

    private const string GeofabrikUrl = "https://download.geofabrik.de/europe/romania-latest.osm.pbf";

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-freshness-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public void Each_kind_of_source_is_dated_from_its_own_answer()
    {
        Assert.Equal(SourceKinds.Ckan, SourceVersions.KindOf(CkanShowUrl, null));
        Assert.Equal(SourceKinds.CkanSearch, SourceVersions.KindOf(CkanSearchUrl, null));
        Assert.Equal(SourceKinds.Tempo, SourceVersions.KindOf(TempoMatrixUrl, null));
        Assert.Equal(SourceKinds.Eurostat, SourceVersions.KindOf(EurostatUrl, null));
        Assert.Null(SourceVersions.KindOf(TempoPivotUrl, TempoPivotBody));
        Assert.Null(SourceVersions.KindOf(GeofabrikUrl, null));

        Assert.Equal("2015-10-15T11:31:46.695307", SourceVersions.MarkerOf(SourceKinds.Ckan, Encoding.UTF8.GetBytes(CkanShow)));
        Assert.Equal("111 packages, latest 2026-11-09T11:19:17.800492", SourceVersions.MarkerOf(SourceKinds.CkanSearch, Encoding.UTF8.GetBytes(CkanSearch)));
        Assert.Equal("27-08-2026", SourceVersions.MarkerOf(SourceKinds.Tempo, Encoding.UTF8.GetBytes(TempoMatrix)));
        Assert.Equal("2026-11-19T23:00:00+0100", SourceVersions.MarkerOf(SourceKinds.Eurostat, Encoding.UTF8.GetBytes(Eurostat)));
        Assert.Null(SourceVersions.MarkerOf(SourceKinds.Ckan, "<html>busy</html>"u8));
        Assert.Null(SourceVersions.MarkerOf(SourceKinds.Tempo, "{}"u8));

        Assert.Equal("data.gov.ro:resurse-unitatipaturi", SourceVersions.IdOf(SourceKinds.Ckan, CkanShowUrl));
        Assert.Equal("GOS106B", SourceVersions.IdOf(SourceKinds.Tempo, TempoMatrixUrl));
        Assert.Equal("demo_r_pjanaggr3", SourceVersions.IdOf(SourceKinds.Eurostat, EurostatUrl));
    }

    [Fact]
    public void A_steps_requests_become_its_sources_with_covered_files_and_queries_left_out()
    {
        var sources = SourceVersions.From(
        [
            Request(CkanShowUrl, CkanShow),
            Request(CkanResourceUrl, "xls bytes"),                       // a resource of the package: covered
            Request(TempoMatrixUrl, TempoMatrix),
            Request(TempoPivotUrl, "a,b,c", TempoPivotBody),             // a pivot of that matrix: covered
            Request(TempoMatrixUrl, TempoMatrix),                        // asked twice: once in the list
            Request(EurostatUrl, Eurostat),
            Request(GeofabrikUrl, "pbf", lastModified: "Fri, 04 Dec 2026 02:03:51 GMT"),
            Request("https://services-eu1.arcgis.com/query?f=geojson", "{}"), // a query without a date
        ])!;

        Assert.Equal(
            [
                (SourceKinds.Ckan, "data.gov.ro:resurse-unitatipaturi", "2015-10-15T11:31:46.695307"),
                (SourceKinds.Tempo, "GOS106B", "27-08-2026"),
                (SourceKinds.Eurostat, "demo_r_pjanaggr3", "2026-11-19T23:00:00+0100"),
                (SourceKinds.Http, GeofabrikUrl, "Fri, 04 Dec 2026 02:03:51 GMT"),
            ],
            sources.Versions.Select(v => (v.Kind, v.Id, v.LastModified)));
        Assert.Equal(1, sources.Unprobed);
        Assert.Equal(["https://services-eu1.arcgis.com/query?f=geojson"], sources.UnprobedExamples);
        Assert.Null(SourceVersions.From([]));
    }

    [Theory]
    [InlineData("https://raw.githubusercontent.com/vasile/data.gov.ro-gtfs-exporter/736dfa2ff7129565114425fac219d622d0282118/cfr.webgis.ro/stops.geojson", 0)]
    [InlineData("https://github.com/vasile/data.gov.ro-gtfs-exporter/raw/736dfa2ff7129565114425fac219d622d0282118/cfr.webgis.ro/stops.geojson", 0)]
    [InlineData("https://github.com/szjozsef/osm2gtfs/raw/refs/heads/master/output/gtfs/ro-ratbv.zip", 1)] // a branch moves
    [InlineData("https://raw.githubusercontent.com/a/b/736dfa2/stops.geojson", 1)] // short: could be a branch or a tag
    [InlineData("https://example.org/a/b/736dfa2ff7129565114425fac219d622d0282118/stops.geojson", 1)]
    public void A_file_pinned_to_a_commit_cannot_change_so_it_needs_no_date(string url, int unprobed)
    {
        var sources = SourceVersions.From([Request(url, "{}")])!;

        Assert.Equal((0, unprobed), (sources.Versions.Count, sources.Unprobed));
        Assert.Equal(unprobed == 0 ? FreshnessStates.No : FreshnessStates.Unknown,
            SourceFreshness.Decide(Built(new SourceVersion(SourceKinds.Http, url, url, null)) with { Sources = sources }, [], ChangedMode.UnknownRuns, DateTimeOffset.UnixEpoch).Changed);
    }

    [Fact]
    public void A_step_that_runs_for_its_code_alone_reads_the_cache()
    {
        static StepFreshness Checked(string changed) => new(DateTimeOffset.UnixEpoch, changed, changed != FreshnessStates.No, "", []);
        var plan = new FreshnessPlan(new Dictionary<string, StepFreshness>
        {
            ["same"] = Checked(FreshnessStates.No),
            ["newer"] = Checked(FreshnessStates.Yes),
            ["undated"] = Checked(FreshnessStates.Unknown),
        }).WithCodeChanges(new Dictionary<string, string> { ["same"] = "code", ["newer"] = "code", ["ratio"] = "code" });

        Assert.Contains("same", plan.ToRun);
        Assert.False(plan.Refreshes("same")); // its sources were just found unchanged
        Assert.True(plan.Refreshes("newer"));
        Assert.True(plan.Refreshes("undated"));
        Assert.False(plan.Refreshes("ratio")); // not checked: a dependent
    }

    [Fact]
    public void A_step_runs_when_a_source_changed_and_not_when_none_did()
    {
        var now = DateTimeOffset.Parse("2026-12-04T05:00:00Z", System.Globalization.CultureInfo.InvariantCulture);
        var step = Built(new SourceVersion(SourceKinds.Tempo, "GOS106B", TempoMatrixUrl, "27-08-2026"));

        var same = SourceFreshness.Decide(step, [SourceFreshness.Compare(step.Sources!.Versions[0], "27-08-2026", null)], ChangedMode.UnknownRuns, now);
        var newer = SourceFreshness.Decide(step, [SourceFreshness.Compare(step.Sources.Versions[0], "02-12-2026", null)], ChangedMode.Strict, now);

        Assert.Equal((FreshnessStates.No, false), (same.Changed, same.Ran));
        Assert.Equal((FreshnessStates.Yes, true), (newer.Changed, newer.Ran));
        Assert.Contains("GOS106B (27-08-2026 → 02-12-2026)", newer.Reason, StringComparison.Ordinal);
        Assert.Equal(now, newer.CheckedAt);
    }

    [Fact]
    public void Unknown_runs_unless_strict()
    {
        var now = DateTimeOffset.UnixEpoch;
        var version = new SourceVersion(SourceKinds.Ckan, "data.gov.ro:x", CkanShowUrl, "2015-10-15T11:31:46.695307");
        var failedProbe = SourceFreshness.Compare(version, null, "Source request failed with HTTP 503");
        var withQuery = Built(version) with { Sources = new StepSources([version], 2, ["https://example.org/q"]) };

        Assert.Equal(FreshnessStates.Unknown, failedProbe.Changed);
        Assert.Equal("Source request failed with HTTP 503", failedProbe.Error);
        Assert.True(SourceFreshness.Decide(Built(version), [failedProbe], ChangedMode.UnknownRuns, now).Ran);
        Assert.False(SourceFreshness.Decide(Built(version), [failedProbe], ChangedMode.Strict, now).Ran);

        var queries = SourceFreshness.Decide(withQuery, [SourceFreshness.Compare(version, version.LastModified, null)], ChangedMode.UnknownRuns, now);
        Assert.Equal((FreshnessStates.Unknown, true), (queries.Changed, queries.Ran));
        Assert.Contains("2 request(s) without a date", queries.Reason, StringComparison.Ordinal);

        var noSources = SourceFreshness.Decide(Built(version) with { Sources = null }, [], ChangedMode.Strict, now);
        Assert.Equal((FreshnessStates.Unknown, false), (noSources.Changed, noSources.Ran));

        // Never built, or failed last time: built again in both modes.
        Assert.True(SourceFreshness.Decide(null, [], ChangedMode.Strict, now).Ran);
        Assert.True(SourceFreshness.Decide(Built(version) with { Status = DatasetStatus.Stale }, [], ChangedMode.Strict, now).Ran);
    }

    [Fact]
    public void A_rare_step_is_decided_by_its_probed_package_alone()
    {
        // The flood share: its CKAN package (which covers the zip) and nine UAT polygon queries nothing can date (ADR-0038).
        var now = DateTimeOffset.UnixEpoch;
        var version = new SourceVersion(SourceKinds.Ckan, "data.gov.ro:zone-de-risc-natural", CkanShowUrl, "2026-11-27T10:35:17.595864");
        var step = Built(version) with { Sources = new StepSources([version], 9, ["https://services-eu1.arcgis.com/query?f=json"]) };
        var same = SourceFreshness.Compare(version, version.LastModified, null);
        var newer = SourceFreshness.Compare(version, "2027-03-01T08:00:00.000000", null);

        var ordinary = SourceFreshness.Decide(step, [same], ChangedMode.UnknownRuns, now);
        var rare = SourceFreshness.Decide(step, [same], ChangedMode.UnknownRuns, now, rare: true);
        var release = SourceFreshness.Decide(step, [newer], ChangedMode.UnknownRuns, now, rare: true);
        var failedProbe = SourceFreshness.Decide(step, [SourceFreshness.Compare(version, null, "HTTP 503")], ChangedMode.UnknownRuns, now, rare: true);

        Assert.Equal((FreshnessStates.Unknown, true), (ordinary.Changed, ordinary.Ran));
        Assert.Equal((FreshnessStates.No, false), (rare.Changed, rare.Ran));
        Assert.Contains("rarely changing", rare.Reason, StringComparison.Ordinal);
        Assert.Equal((FreshnessStates.Yes, true), (release.Changed, release.Ran));
        Assert.Equal((FreshnessStates.Unknown, true), (failedProbe.Changed, failedProbe.Ran));
    }

    [Fact]
    public async Task The_check_probes_each_source_once_with_the_same_request()
    {
        var remote = new FakeRemote(new Dictionary<string, string>
        {
            [TempoMatrixUrl] = TempoMatrix.Replace("27-08-2026", "02-12-2026", StringComparison.Ordinal),
            [EurostatUrl] = Eurostat,
        });
        var tempo = new SourceVersion(SourceKinds.Tempo, "GOS106B", TempoMatrixUrl, "27-08-2026");
        var eurostat = new SourceVersion(SourceKinds.Eurostat, "demo_r_pjanaggr3", EurostatUrl, "2026-11-19T23:00:00+0100");
        var geofabrik = new SourceVersion(SourceKinds.Http, GeofabrikUrl, GeofabrikUrl, "Thu, 03 Dec 2026 02:00:00 GMT");
        var report = new BuildReport(ContractVersion.Current, DateTimeOffset.UnixEpoch,
        [
            Built(tempo) with { Id = "water" },
            Built(tempo) with { Id = "sewer" },
            Built(eurostat) with { Id = "population" },
            Built(geofabrik) with { Id = "pharmacies" },
        ]);

        var plan = await new SourceFreshness(remote).CheckAsync(["water", "sewer", "population", "pharmacies", "new"], report,
            ChangedMode.UnknownRuns, DateTimeOffset.UnixEpoch, TestContext.Current.CancellationToken);

        Assert.Equal(["new", "sewer", "water"], plan.ToRun.Order(StringComparer.Ordinal));
        Assert.Equal(FreshnessStates.No, plan.For("population")!.Changed);
        Assert.Equal(FreshnessStates.No, plan.For("pharmacies")!.Changed);
        Assert.Equal("Thu, 03 Dec 2026 02:00:00 GMT", plan.For("pharmacies")!.Sources[0].Live);
        Assert.Equal(1, remote.Gets[TempoMatrixUrl]);
    }

    private RawRequest Request(string url, string content, string? body = null, string? lastModified = null)
    {
        var path = Path.Combine(_dir, Guid.NewGuid().ToString("N"));
        File.WriteAllText(path, content);
        return new RawRequest("test", url, body, new RawFile(url, path, "sha", DateTimeOffset.UnixEpoch, FromCache: true) { LastModified = lastModified });
    }

    private static BuildStepResult Built(SourceVersion version) =>
        new("step", "dataset", DatasetStatus.Published, DateTimeOffset.UnixEpoch, 1, 1, 1, [])
        {
            Sources = new StepSources([version], 0, []),
        };

    private sealed class FakeRemote(Dictionary<string, string> answers) : IRemoteFiles
    {
        public Dictionary<string, int> Gets { get; } = [];

        public Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct) =>
            Task.FromResult(new RemoteFileInfo(1, null, true, "Thu, 03 Dec 2026 02:00:00 GMT"));

        public Task<byte[]> GetAsync(string url, CancellationToken ct)
        {
            Gets[url] = Gets.GetValueOrDefault(url) + 1;
            return answers.TryGetValue(url, out var json)
                ? Task.FromResult(Encoding.UTF8.GetBytes(json))
                : throw new SourceUnavailableException(url, 404);
        }

        public Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct) =>
            throw new NotSupportedException();
    }
}
