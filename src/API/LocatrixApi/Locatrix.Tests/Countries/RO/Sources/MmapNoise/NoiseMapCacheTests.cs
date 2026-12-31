using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using Microsoft.Data.Sqlite;
using NetTopologySuite.IO;

namespace Locatrix.Tests.Countries.RO.Sources.MmapNoise;

/// <summary>
/// ADR-0071: the noise overlays' disk cache (merged areas and tiles): a pinned result, a key that holds every input, and
/// reuse that gives the same output, requests, rows and problems. The fixture is the real file of Henri Coandă airport
/// (data.gov.ro, CC BY 4.0); the builder tests give it for all three packages, each under its own address.
/// </summary>
public sealed class NoiseMapCacheTests : IDisposable
{
    /// <summary>The results' hash (day and night) for each version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "c5528283f9512017b63d7355e75d3a6b8007cac0d5a17e9717786602a70ef40b",
    };

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-noise-cache-").FullName;
    private readonly LoggingRawStore _raw = new();

    private static string Airport => Path.Combine(AppContext.BaseDirectory, "Fixtures", "mmap-noise-airport.gpkg");

    private static CancellationToken Ct => TestContext.Current.CancellationToken;

    public void Dispose()
    {
        _raw.Dispose();
        Directory.Delete(_dir, recursive: true);
    }

    [Fact]
    public void The_cut_of_the_sample_is_the_one_pinned_for_its_version()
    {
        var hash = Sha(string.Join('\n', new[] { NoiseMetric.WholeDay, NoiseMetric.Night }
            .Select(m => Describe(NoiseMapCut.Compute(Draft(m), Files(), m, 0.0005, new IssueLog(), Ct)))));
        Assert.True(Pinned.GetValueOrDefault(NoiseMapCut.AnalysisVersion) == hash,
            $"The result on the sample is {hash}, pinned for version {NoiseMapCut.AnalysisVersion}: {Pinned.GetValueOrDefault(NoiseMapCut.AnalysisVersion, "nothing")}. " +
            "If it may change, bump the AnalysisVersion and pin the new hash under it, in the same change (ADR-0071).");
    }

    [Fact]
    public void A_stored_cut_is_read_back_exactly()
    {
        var cut = NoiseMapCut.Compute(Draft(NoiseMetric.WholeDay), Files(), NoiseMetric.WholeDay, 0.0005, new IssueLog(), Ct);
        using var stream = new MemoryStream();
        NoiseMapFile.Write(stream, cut, DateTimeOffset.UnixEpoch, TimeSpan.FromSeconds(3));
        stream.Position = 0;

        var (read, computedAt, elapsed) = NoiseMapFile.Read(stream);

        Assert.Equal(Describe(cut), Describe(read));
        Assert.Equal((DateTimeOffset.UnixEpoch, TimeSpan.FromSeconds(3)), (computedAt, elapsed));
        Assert.NotEmpty(read.Issues);
        Assert.All(read.Features, f => Assert.Equal(["level", "origin", "areaKm2"], f.Properties.Keys));
    }

    [Fact]
    public void The_key_changes_with_every_input()
    {
        var (day, files) = (NoiseMetric.WholeDay, Files());
        var draft = Draft(day);
        var key = NoiseMapCut.CacheKey(draft, files, day, 0.0005);

        // The archive's metadata and the download date are not stored.
        Assert.Equal(key, NoiseMapCut.CacheKey(draft with { Title = "Another title" }, files with { RetrievedAt = DateTimeOffset.MaxValue }, day, 0.0005));

        NoiseFiles With(NoiseFile file) => files with { Files = [file] };
        var one = files.Files[0];
        string[] others =
        [
            NoiseMapCut.CacheKey(draft, files, day, 0.001),
            NoiseMapCut.CacheKey(draft with { Tiles = new OverlayTileSpec(0, 11) }, files, day, 0.0005),
            NoiseMapCut.CacheKey(draft with { Tiles = new OverlayTileSpec(1, 12) }, files, day, 0.0005),
            NoiseMapCut.CacheKey(draft with { Id = "other" }, files, day, 0.0005),
            NoiseMapCut.CacheKey(draft, files, day with { From = 45 }, 0.0005),
            NoiseMapCut.CacheKey(draft, files, day with { Suffix = "Lnight" }, 0.0005),
            NoiseMapCut.CacheKey(draft, With(one with { Raw = one.Raw with { Sha256 = "00" } }), day, 0.0005),
            NoiseMapCut.CacheKey(draft, With(one with { Origin = NoiseSource.Road }), day, 0.0005),
            NoiseMapCut.CacheKey(draft, With(one with { Url = "https://y" }), day, 0.0005),
            NoiseMapCut.CacheKey(draft, files with { Files = [one, one] }, day, 0.0005),
        ];
        Assert.Equal(others.Length + 1, others.Append(key).Distinct().Count());
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task The_overlay_from_the_cache_is_the_computed_one(bool night)
    {
        var metric = night ? NoiseMetric.Night : NoiseMetric.WholeDay;
        AddSources(File.ReadAllBytes(Airport));
        var plain = await Build(metric, null);
        var first = await Build(metric, Cache());
        var second = await Build(metric, Cache());

        Assert.DoesNotContain(plain.Issues, i => i.Code == IssueCodes.CacheReused);
        Assert.Contains("written to the disk cache", CacheIssue(first.Issues), StringComparison.Ordinal);
        Assert.Contains("read from the disk cache", CacheIssue(second.Issues), StringComparison.Ordinal);
        Assert.Equal(first.Issues.Select(i => i.Code), second.Issues.Select(i => i.Code));
        Assert.Equal(3 * 15, plain.Rows);
        Assert.Equal(6, plain.Requests.Count);
        Assert.All([first, second], built => AssertSame(plain, built));
        if (!night)
        {
            Assert.Equal(3, second.Issues.Count(i => i.Code == "source.excluded")); // the band 50-54 of each file
        }
    }

    [Fact]
    public async Task A_changed_file_is_read_again()
    {
        AddSources(File.ReadAllBytes(Airport));
        var before = await Build(NoiseMetric.WholeDay, Cache());

        AddSources(WithoutLoudestBand());
        var after = await Build(NoiseMetric.WholeDay, Cache());

        Assert.Contains("written to the disk cache", CacheIssue(after.Issues), StringComparison.Ordinal);
        Assert.True(after.Rows < before.Rows);
        AssertSame(await Build(NoiseMetric.WholeDay, null), after);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_damaged_entry_is_reported_and_made_again(bool cutShort)
    {
        AddSources(File.ReadAllBytes(Airport));
        var plain = await Build(NoiseMetric.WholeDay, Cache());
        var entry = Assert.Single(Directory.GetFiles(Path.Combine(_dir, DiskComputeCache.Folder, "ro-noise-day")));
        var bytes = File.ReadAllBytes(entry);
        bytes[bytes.Length / 2] ^= 1;
        File.WriteAllBytes(entry, cutShort ? bytes[..(bytes.Length / 3)] : bytes);

        var again = await Build(NoiseMetric.WholeDay, Cache());

        Assert.Contains(again.Issues, i => i.Severity == IssueSeverity.Warning && i.Message.Contains("could not be read", StringComparison.Ordinal));
        Assert.Contains(again.Issues, i => i.Message.Contains("written to the disk cache", StringComparison.Ordinal));
        AssertSame(plain, again);
        Assert.Contains("read from the disk cache", CacheIssue((await Build(NoiseMetric.WholeDay, Cache())).Issues), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Problems_found_before_a_file_fails_are_still_reported()
    {
        AddSources(File.ReadAllBytes(Airport));
        _raw.Bodies["2.gpkg"] = Encoding.UTF8.GetBytes("not a GeoPackage");
        var issues = new IssueLog();

        await Assert.ThrowsAnyAsync<Exception>(() => new NoiseOverlayBuilder(NoiseMetric.WholeDay, Cache()).BuildAsync(Context(issues), Ct));

        Assert.Equal(2, issues.Issues.Count(i => i.Code == "source.excluded"));
    }

    private sealed record Built(OverlayBuildOutput Output, IReadOnlyList<BuildIssue> Issues, int Rows, IReadOnlyList<(string Url, string Sha256)> Requests);

    private async Task<Built> Build(NoiseMetric metric, IComputeCache? cache)
    {
        var issues = new IssueLog();
        var context = Context(issues);
        using var scope = RawRequestLog.Begin();
        var output = await new NoiseOverlayBuilder(metric, cache).BuildAsync(context, Ct);
        return new Built(output, issues.Issues, context.RowsRead, [.. scope.Log.Requests.Select(r => (r.Url, r.File.Sha256))]);
    }

    private OverlayContext Context(IssueLog issues) => new(_raw, TestGeography.Create(), issues, null, DateTimeOffset.UnixEpoch);

    /// <summary>The same published files, problems, rows and requests; only where the cut came from may differ.</summary>
    private static void AssertSame(Built expected, Built actual)
    {
        Assert.Equal(GeoJson(expected.Output), GeoJson(actual.Output));
        Assert.Equal(expected.Output.Archive, actual.Output.Archive);
        Assert.NotNull(actual.Output.Archive);
        Assert.Equal(expected.Issues.Where(i => i.Code != IssueCodes.CacheReused), actual.Issues.Where(i => i.Code != IssueCodes.CacheReused));
        Assert.Equal(expected.Rows, actual.Rows);
        Assert.Equal(expected.Requests, actual.Requests);
        Assert.Equal((expected.Output.Overlay.RetrievedAt, expected.Output.Overlay.SourceUpdatedAt), (actual.Output.Overlay.RetrievedAt, actual.Output.Overlay.SourceUpdatedAt));
        Assert.Equal(expected.Output.Overlay.SourceUrls, actual.Output.Overlay.SourceUrls);
    }

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private static string CacheIssue(IReadOnlyList<BuildIssue> issues) => Assert.Single(issues, i => i.Code == IssueCodes.CacheReused).Message;

    private static byte[] GeoJson(OverlayBuildOutput output) =>
        OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(output.Overlay, SourceRegistry.All, new IssueLog()));

    /// <summary>The three CKAN packages, their GeoPackages 0.gpkg to 2.gpkg, all with this content.</summary>
    private void AddSources(byte[] geoPackage)
    {
        foreach (var (i, (_, name)) in NoiseSource.Packages.Index())
        {
            _raw.Bodies[$"package_show?id={name}"] = Encoding.UTF8.GetBytes(
                $$$"""
                {"success":true,"result":{"name":"{{{name}}}","title":"Harti","license_id":"CC-BY-4.0","metadata_modified":"2026-12-2{{{i}}}T08:00:00",
                 "resources":[{"name":"gpkg","format":"GPKG","url":"https://data.gov.ro/{{{i}}}.gpkg","last_modified":null}]}}
                """);
            _raw.Bodies[$"{i}.gpkg"] = geoPackage;
        }
    }

    private byte[] WithoutLoudestBand()
    {
        var path = Path.Combine(_dir, "changed.gpkg");
        File.Copy(Airport, path);
        var table = BusinessLogic.Core.Formats.GeoPackageReader.FeatureTables(path).Single(t => t.Name.EndsWith("_Lden", StringComparison.Ordinal)).Name;
        using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
        {
            connection.Open();
            using var drop = connection.CreateCommand();
            drop.CommandText = $"""
                DROP TRIGGER IF EXISTS "trigger_delete_feature_count_{table}";
                DROP TRIGGER IF EXISTS "rtree_{table}_geom_delete";
                DELETE FROM "{table}" WHERE category = 'LdenGreaterThan75'
                """;
            drop.ExecuteNonQuery();
        }

        return File.ReadAllBytes(path);
    }

    private static NoiseFiles Files() => new(
        [new NoiseFile(NoiseSource.Air, "https://x", new RawFile("https://x", Airport, Convert.ToHexStringLower(SHA256.HashData(File.ReadAllBytes(Airport))), DateTimeOffset.UnixEpoch, FromCache: true))],
        DateTimeOffset.UnixEpoch, null);

    private static OverlayDraft Draft(NoiseMetric metric) => new(
        metric.OverlayId, "Title", "Description", Categories.Environment, OverlayGeometry.Polygon, [SourceRegistry.MmapNoiseMaps.Id], NoiseSource.Period,
        [], new OverlayStyle(ColorBy: "level", Categories: metric.Categories), [], DateTimeOffset.UnixEpoch, null, [], Decimals: 4, Tiles: new OverlayTileSpec(0, 12));

    /// <summary>Every value of a cut, exactly.</summary>
    private static string Describe(NoiseMapCut cut)
    {
        var wkb = new WKBWriter();
        return string.Join('\n',
        [
            $"rows {cut.Rows}",
            .. cut.Issues.Select(i => i.ToString()),
            .. cut.Features.Select(f => $"{f.Id} {f.Name} {string.Join(' ', f.Properties.Select(p => FormattableString.Invariant($"{p.Key}={p.Value:R}")))} {Sha(Convert.ToHexString(wkb.Write(f.Geometry)))}"),
            .. cut.Tiles.OrderBy(t => t.Key).Select(t => $"{t.Key.Z}/{t.Key.X}/{t.Key.Y} {Convert.ToHexStringLower(SHA256.HashData(t.Value))}"),
            string.Join(' ', cut.Bounds.Select(b => FormattableString.Invariant($"{b:R}"))),
        ]);
    }

    private static string Sha(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
}
