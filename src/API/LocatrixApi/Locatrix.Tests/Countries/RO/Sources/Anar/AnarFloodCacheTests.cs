using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using NetTopologySuite.IO;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

/// <summary>
/// ADR-0071: the disk cache of ANAR's flood areas: a pinned result, a key that holds every input, and reuse that gives the same output,
/// issues, row count and requests. The shapes are the two real areas of the sample (once in 10 years), the same two moved by about 160 m
/// as floods of once in 100 years, so that ground is shared out, one square, and the service's small triangles.
/// </summary>
public sealed class AnarFloodCacheTests : IDisposable
{
    /// <summary>The result's hash for each version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "74425a540bc7d24e39efe7e1e89481b3a43bb27ca98e8242ddc7f1e189b37506",
    };

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-flood-cut-").FullName;
    private readonly AnarFloodService _service = new(count: 250, broken: 47);
    private readonly LoggingRawStore _places = new();

    public AnarFloodCacheTests()
    {
        var sample = JsonNode.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "anar-flood-zones-sample.json")))!["features"]!.AsArray();
        _service.Features[1] = Area(sample[0]!, 1, 10, 0);
        _service.Features[2] = Area(sample[1]!, 2, 10, 0);
        _service.Features[3] = Area(sample[0]!, 3, 1, 0.002);
        _service.Features[4] = Area(sample[1]!, 4, 1, 0.002);
        _service.Features[5] = Square(5, 0.05);

        // Aiud's "UAT" holds the middle of the area without a shape (21.25, 45.75).
        _places.Bodies["returnCountOnly=true"] = """{"count":3}"""u8.ToArray();
        _places.Bodies["f=geojson"] = Encoding.UTF8.GetBytes(
            $$"""{"type":"FeatureCollection","features":[{{Uat("179132", 26, 44)}},{{Uat("1017", 23, 46)}},{{Uat("1213", 21, 45.5)}}]}""");
    }

    public void Dispose()
    {
        _service.Dispose();
        _places.Dispose();
        Directory.Delete(_dir, recursive: true);
    }

    [Fact]
    public async Task The_cut_of_the_sample_is_the_one_pinned_for_its_version()
    {
        var cut = await AnarFloodCut.GetAsync(null, await Source(), AnarFloodZonesOverlayBuilder.Spec, new IssueLog(), TestContext.Current.CancellationToken);

        Assert.Equal((249, 1, "2026-05-15"), (cut.Areas, cut.Missing.Count, cut.LoadedOn));
        Assert.Equal(["10-year river flood", "10-year flash flood", "10-year rain flood", "100-year river flood", "100-year flash flood", "1000-year river flood"],
            cut.Parts.Select(p => $"{p.Scenario.Value} {p.Cause.Value}"));
        Assert.Contains(cut.Parts, p => p.Outline is not null);
        var hash = Hash(cut);
        Assert.True(Pinned.GetValueOrDefault(AnarFloodCut.AnalysisVersion) == hash,
            $"The result on the sample is {hash}, pinned for version {AnarFloodCut.AnalysisVersion}: {Pinned.GetValueOrDefault(AnarFloodCut.AnalysisVersion, "nothing")}. " +
            "If it may change, bump the AnalysisVersion and pin the new hash under it, in the same change (ADR-0071).");
    }

    [Fact]
    public async Task The_file_gives_back_every_member_as_it_was_and_refuses_a_damaged_copy()
    {
        var cut = await AnarFloodCut.GetAsync(null, await Source(), AnarFloodZonesOverlayBuilder.Spec, new IssueLog(), TestContext.Current.CancellationToken);
        using var stream = new MemoryStream();
        AnarFloodCutFile.Write(stream, cut, DateTimeOffset.UnixEpoch, 12.5);
        var bytes = stream.ToArray();

        var (read, computedAt, seconds) = AnarFloodCutFile.Read(new MemoryStream(bytes));

        Assert.Equal((DateTimeOffset.UnixEpoch, 12.5), (computedAt, seconds));
        Assert.Equal(Hash(cut), Hash(read));
        Assert.Equal(cut.Parts.Select(p => p.Km2), read.Parts.Select(p => p.Km2));
        foreach (var length in new[] { 0, 5, bytes.Length / 2, bytes.Length - 1 })
        {
            Assert.Throws<InvalidDataException>(() => AnarFloodCutFile.Read(new MemoryStream(bytes[..length])));
        }
    }

    [Fact]
    public async Task The_key_changes_with_every_input_of_the_cut_and_with_nothing_else()
    {
        var spec = AnarFloodZonesOverlayBuilder.Spec;
        var key = AnarFloodCut.CacheKey(await Source(), spec);
        _service.Climate = 3; // reported on every build, not stored
        Assert.Equal(key, AnarFloodCut.CacheKey(await Source(), spec));

        List<string> others =
        [
            AnarFloodCut.CacheKey(await Source(), spec with { Layer = "other" }),
            AnarFloodCut.CacheKey(await Source(), spec with { MaxZoom = 8 }),
            AnarFloodCut.CacheKey(await Source(), spec with { OutlineZoom = 6 }),
        ];
        _service.Features[5] = Square(5, 0.0500001);
        others.Add(AnarFloodCut.CacheKey(await Source(), spec));
        _service.BoxEast = 21.4;
        others.Add(AnarFloodCut.CacheKey(await Source(), spec));
        using var fewer = new AnarFloodService(count: 249, broken: 47);
        others.Add(AnarFloodCut.CacheKey(await Source(fewer), spec));
        using var whole = new AnarFloodService(count: 249, broken: 0);
        others.Add(AnarFloodCut.CacheKey(await Source(whole), spec));
        Assert.Equal(others.Count + 1, others.Append(key).Distinct().Count());
    }

    [Fact]
    public async Task The_overlay_from_the_cache_is_the_computed_one_with_its_issues_rows_and_requests()
    {
        var plain = await Overlay(null);
        var cold = await Overlay(Cache());
        var warm = await Overlay(Cache());

        Assert.DoesNotContain(plain.Issues, i => i.Code == IssueCodes.CacheReused);
        Assert.Contains("written to the disk cache", CacheIssue(cold).Message, StringComparison.Ordinal);
        Assert.Contains("read from the disk cache", CacheIssue(warm).Message, StringComparison.Ordinal);
        Assert.Contains(plain.Issues, i => i.Code == "source.incomplete" && i.Message.Contains("47 (10-year rain flood, Municipiul Aiud, Alba)", StringComparison.Ordinal));
        Assert.Contains(plain.Issues, i => i.Code == "source.excluded");
        Assert.Equal(250, plain.Rows);
        Assert.All([cold, warm], built => AssertSame(plain, built));

        _service.Features[5] = Square(5, 0.1);
        var changed = await Overlay(Cache());
        Assert.Contains("written to the disk cache", CacheIssue(changed).Message, StringComparison.Ordinal);
        Assert.NotEqual(plain.GeoJson, changed.GeoJson);
    }

    [Fact]
    public async Task A_damaged_entry_is_reported_and_computed_again()
    {
        var cold = await Overlay(Cache());
        var entry = Assert.Single(Directory.GetFiles(Path.Combine(_dir, DiskComputeCache.Folder, AnarFloodCut.CacheArea)));
        var good = await File.ReadAllBytesAsync(entry, TestContext.Current.CancellationToken);
        await File.WriteAllBytesAsync(entry, good[..(good.Length / 2)], TestContext.Current.CancellationToken);

        var repaired = await Overlay(Cache());

        Assert.Contains(repaired.Issues, i => i.Severity == IssueSeverity.Warning && i.Code == IssueCodes.CacheReused && i.Message.Contains("could not be read", StringComparison.Ordinal));
        AssertSame(cold, repaired);
        Assert.Contains("read from the disk cache", CacheIssue(await Overlay(Cache())).Message, StringComparison.Ordinal);
    }

    private sealed record Built(byte[] GeoJson, byte[] Archive, int Published, int Rows, IReadOnlyList<BuildIssue> Issues, IReadOnlyList<string> Requests);

    private static void AssertSame(Built expected, Built built)
    {
        Assert.Equal(expected.GeoJson, built.GeoJson);
        Assert.Equal(expected.Archive, built.Archive);
        Assert.Equal((expected.Published, expected.Rows), (built.Published, built.Rows));
        Assert.Equal(expected.Issues.Where(i => i.Code != IssueCodes.CacheReused), built.Issues.Where(i => i.Code != IssueCodes.CacheReused));
        Assert.Equal(expected.Requests, built.Requests);
    }

    private static BuildIssue CacheIssue(Built built) => Assert.Single(built.Issues, i => i.Code == IssueCodes.CacheReused);

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private Task<AnarFloodSource> Source(AnarFloodService? service = null) =>
        AnarFloodZones.RequestAsync(service ?? _service, new IssueLog(), TestContext.Current.CancellationToken);

    private async Task<Built> Overlay(IComputeCache? cache)
    {
        using var scope = RawRequestLog.Begin();
        using var uats = new UatBoundaryBuilder(_places);
        using var placing = new LowestLevelPlacing([new RomaniaPack(null!, null!, uats)]);
        var context = new OverlayContext(_service, TestGeography.Create(), new IssueLog(), null, DateTimeOffset.UnixEpoch);
        var output = await new AnarFloodZonesOverlayBuilder(placing, cache).BuildAsync(context, TestContext.Current.CancellationToken);
        return new Built(
            OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(output.Overlay, SourceRegistry.All, new IssueLog())), output.Archive!, output.FeatureCount ?? 0,
            context.RowsRead, context.Issues.Issues, [.. scope.Log.Requests.Select(r => $"{r.Url} {r.File.Sha256}").Order(StringComparer.Ordinal)]);
    }

    /// <summary>A feature of the sample as area <paramref name="id"/> of another likelihood, moved to the east.</summary>
    private static string Area(JsonNode feature, int id, double percent, double east)
    {
        var copy = feature.DeepClone();
        copy["attributes"]!["nzHazardAreaS.OBJECTID"] = id;
        copy["attributes"]!["nzHazardAreaS.loo_qtLikelihood_probOfO"] = percent;
        foreach (var point in copy["geometry"]!["rings"]!.AsArray().SelectMany(r => r!.AsArray()))
        {
            point![0] = point[0]!.GetValue<double>() + east;
        }

        return copy.ToJsonString();
    }

    /// <summary>A river flood of once in 1,000 years, over the triangles.</summary>
    private static string Square(int id, double size) => string.Create(CultureInfo.InvariantCulture, $$$"""
        {"attributes":{"nzHazardAreaS.OBJECTID":{{{id}}},"nzHazardAreaS.toh_hazardCategory":"flood","nzHazardAreaS.toh_specificHazardType_code":"Inundații fluviale",
        "nzHazardAreaS.loo_qtLikelihood_probOfO":0.1,"nzHazardAreaS.beginLifespanVersion":1778811260000},"geometry":{"rings":[[[25,45],[25,{{{45 + size}}}],[{{{25 + size}}},{{{45 + size}}}],[{{{25 + size}}},45],[25,45]]]}}
        """);

    private static string Uat(string code, double x, double y)
    {
        string P(double a, double b) => string.Create(CultureInfo.InvariantCulture, $"[{a},{b}]");
        var ring = string.Join(",", P(x, y), P(x + 0.5, y), P(x + 0.5, y + 0.5), P(x, y + 0.5), P(x, y));
        return "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[" + ring + "]]},\"properties\":{\"nationalCode\":\"" + code + "\"}}";
    }

    /// <summary>SHA-256 of every member; the km² with nine digits, since the tiles are added up in the order in which they are ready.</summary>
    private static string Hash(AnarFloodCut cut)
    {
        var text = new StringBuilder();
        static string D(double v) => v.ToString("R", CultureInfo.InvariantCulture);
        text.AppendLine(CultureInfo.InvariantCulture, $"{cut.Areas} {cut.Repaired} {cut.LoadedOn} {string.Join(' ', cut.Bounds.Select(D))}");
        foreach (var m in cut.Missing)
        {
            text.AppendLine(CultureInfo.InvariantCulture, $"missing {m.Id} {m.Scenario} {m.Cause} {D(m.Middle.X)} {D(m.Middle.Y)}");
        }

        foreach (var p in cut.Parts)
        {
            text.AppendLine(CultureInfo.InvariantCulture, $"part {p.Scenario} {p.Cause} {p.Km2:G9} {(p.Outline is null ? "" : Sha(new WKBWriter().Write(p.Outline)))}");
        }

        foreach (var ((z, x, y), bytes) in cut.Tiles.OrderBy(t => t.Key))
        {
            text.AppendLine(CultureInfo.InvariantCulture, $"tile {z}/{x}/{y} {Sha(bytes)}");
        }

        return Sha(Encoding.UTF8.GetBytes(text.Replace("\r", "").ToString()));
    }

    private static string Sha(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes));
}
