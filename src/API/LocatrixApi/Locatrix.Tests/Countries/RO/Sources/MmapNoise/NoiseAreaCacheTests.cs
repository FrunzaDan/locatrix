using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using Microsoft.Data.Sqlite;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.MmapNoise;

/// <summary>
/// ADR-0071: the disk cache of the noise areas: the pinned result, a key that holds every input, and reuse that gives the
/// same values, rows, requests and issues. The airport's real file stands for all three of the source's files.
/// </summary>
public sealed class NoiseAreaCacheTests : IDisposable
{
    /// <summary>The result's hash for each version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "e5ba4a77c97f17553ee40653ac1d49d5cb4b1545002acdda808d3e9ef32e8b33",
    };

    private static readonly GeometryFactory Wgs84 = new(new PrecisionModel(), 4326);

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-noise-area-cache-").FullName;
    private readonly LoggingRawStore _raw = new();

    private static string Airport => Path.Combine(AppContext.BaseDirectory, "Fixtures", "mmap-noise-airport.gpkg");

    public void Dispose()
    {
        _raw.Dispose();
        Directory.Delete(_dir, recursive: true);
    }

    [Fact]
    public void The_areas_of_the_sample_are_the_ones_pinned_for_their_version()
    {
        var measure = NoiseAreaMeasure.Compute(Files(), Polygons(), new IssueLog(), TestContext.Current.CancellationToken);

        var areas = measure.Day.Areas.Concat(measure.Night.Areas).ToDictionary(a => a.IndicatorId);
        Assert.Equal(45, measure.Day.Rows); // 15 bands, three times
        Assert.Equal(areas[NoiseAreaBuilder.AnyId].Inside["RO_1017"], areas[NoiseAreaBuilder.RoadId].Inside["RO_1017"], 6); // the same ground counts once
        Assert.True(areas[NoiseAreaBuilder.LoudId].Inside.Values.Sum() < areas[NoiseAreaBuilder.AnyId].Inside.Values.Sum());
        Assert.DoesNotContain("RO_1213", areas[NoiseAreaBuilder.AnyId].Inside.Keys); // no band touches it

        // To a thousandth of a square metre and no further: the projection's sines may differ in the last bit on another system.
        static string D(double v) => v.ToString("F9", CultureInfo.InvariantCulture);
        var text = string.Join('\n', areas.Values.Select(a =>
            $"{a.IndicatorId} {a.Pieces} {D(a.PiecesKm2)} {string.Join(' ', a.Inside.OrderBy(i => i.Key, StringComparer.Ordinal).Select(i => $"{i.Key}={D(i.Value)}"))}"));
        var hash = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));
        Assert.True(Pinned.GetValueOrDefault(NoiseAreaMeasure.AnalysisVersion) == hash,
            $"The result on the sample is {hash}, not the one pinned for version {NoiseAreaMeasure.AnalysisVersion}. " +
            "If it may change, bump the AnalysisVersion and pin the new hash under it, in the same change (ADR-0071).");
    }

    [Fact]
    public void The_key_changes_with_every_input()
    {
        var (files, polygons) = (Files(), Polygons());
        var key = NoiseAreaMeasure.CacheKey(files, polygons);
        Assert.Equal(key, NoiseAreaMeasure.CacheKey(Files(), Polygons().Reverse().ToDictionary())); // by id, not by their order

        var nudged = Polygons();
        nudged["RO_1017"] = Square(Math.BitIncrement(26.0), 44.5, 0.1);
        string[] others =
        [
            NoiseAreaMeasure.CacheKey([files[0] with { Raw = files[0].Raw with { Sha256 = "other" } }, .. files.Skip(1)], polygons),
            NoiseAreaMeasure.CacheKey([files[0] with { Origin = NoiseSource.Air }, .. files.Skip(1)], polygons),
            NoiseAreaMeasure.CacheKey([files[0] with { Url = "https://data.gov.ro/other.gpkg" }, .. files.Skip(1)], polygons),
            NoiseAreaMeasure.CacheKey([.. files.Skip(1)], polygons),
            NoiseAreaMeasure.CacheKey(files, nudged),
            NoiseAreaMeasure.CacheKey(files, polygons.ToDictionary(p => p.Key + "0", p => p.Value)),
            NoiseAreaMeasure.CacheKey(files, polygons.Skip(1).ToDictionary()),
        ];
        Assert.Equal(others.Length + 1, others.Append(key).Distinct().Count());
    }

    [Fact]
    public async Task A_warm_build_is_the_computed_one_and_changed_inputs_miss()
    {
        AddSources(File.ReadAllBytes(Airport));
        AddUats(0.1);
        var plain = await Build(null);
        var first = await Build(Cache());
        var second = await Build(Cache());

        Assert.Contains(plain.Output.Observations, o => o is { GeoId: "RO", IndicatorId: NoiseAreaBuilder.NightId, Value: > 0 });
        Assert.Equal(5, plain.Issues.Count(i => i.Code == "value.totals"));
        Assert.Equal(6, plain.Issues.Count(i => i.Code == "source.excluded")); // found while reading, so also on a warm build
        Assert.Contains("written to the disk cache", CacheIssue(first).Message, StringComparison.Ordinal);
        Assert.Contains("read from the disk cache", CacheIssue(second).Message, StringComparison.Ordinal);
        Assert.All([first, second], built => AssertSame(plain, built));

        AddUats(0.05);
        var otherUats = await Build(Cache());
        Assert.Contains("written to the disk cache", CacheIssue(otherUats).Message, StringComparison.Ordinal);
        Assert.NotEqual(plain.Output.Observations, otherUats.Output.Observations);

        AddSources(WithoutTheLoudest());
        var otherFile = await Build(Cache());
        Assert.Contains("written to the disk cache", CacheIssue(otherFile).Message, StringComparison.Ordinal);
        Assert.NotEqual(otherUats.Rows, otherFile.Rows);
    }

    [Fact]
    public async Task An_entry_that_cannot_be_read_is_measured_again_and_reported()
    {
        AddSources(File.ReadAllBytes(Airport));
        AddUats(0.1);
        var first = await Build(Cache());
        var entry = Assert.Single(Directory.GetFiles(_dir, "*.bin", SearchOption.AllDirectories));
        var bytes = await File.ReadAllBytesAsync(entry, TestContext.Current.CancellationToken);
        await File.WriteAllBytesAsync(entry, bytes[..(bytes.Length / 2)], TestContext.Current.CancellationToken);

        var again = await Build(Cache());

        Assert.Contains(again.Issues, i => i.Severity == IssueSeverity.Warning && i.Message.Contains("could not be read", StringComparison.Ordinal));
        AssertSame(first, again);
        Assert.Contains("read from the disk cache", CacheIssue(await Build(Cache())).Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_reading_that_fails_reports_what_it_found_before()
    {
        var bad = Path.Combine(_dir, "bad.gpkg");
        File.WriteAllBytes(bad, Edited("UPDATE \"{0}\" SET category = 'Lden' WHERE category = 'LdenGreaterThan75'"));
        var good = Files()[0];
        var issues = new IssueLog();

        Assert.Throws<InvalidDataException>(() => NoiseAreaMeasure.Compute(
            [good, good with { Raw = good.Raw with { Path = bad } }], Polygons(), issues, TestContext.Current.CancellationToken));

        Assert.Single(issues.Issues, i => i.Code == "source.excluded");
    }

    [Fact]
    public void Night_bands_that_cannot_be_read_do_not_hide_what_the_day_bands_reported()
    {
        var bad = Path.Combine(_dir, "bad-night.gpkg");
        File.WriteAllBytes(bad, Edited("UPDATE \"{0}\" SET category = 'Lnight' WHERE category = 'LnightGreaterThan70'", "Lnight"));
        var good = Files()[0];
        var issues = new IssueLog();

        Assert.Throws<InvalidDataException>(() => NoiseAreaMeasure.Compute(
            [good, good with { Raw = good.Raw with { Path = bad } }], Polygons(), issues, TestContext.Current.CancellationToken));

        var excluded = issues.Issues.Where(i => i.Code == "source.excluded").ToList();
        Assert.Equal(2, excluded.Count(i => i.Message.Contains("(Lden)", StringComparison.Ordinal)));
        Assert.Single(excluded, i => i.Message.Contains("(Lnight)", StringComparison.Ordinal));
    }

    private sealed record Built(DatasetBuildOutput Output, IReadOnlyList<BuildIssue> Issues, int Rows, IReadOnlyList<(string Url, string Sha256)> Requests);

    private async Task<Built> Build(IComputeCache? cache)
    {
        var issues = new IssueLog();
        using var uats = new UatBoundaryBuilder(_raw);
        var context = new BuildContext(_raw, TestGeography.Create(), issues, new RomaniaPack(null!, null!, uats));
        using var requests = RawRequestLog.Begin();
        var output = await new NoiseAreaBuilder(cache).BuildAsync(context, TestContext.Current.CancellationToken);
        return new Built(output, issues.Issues, context.RowsRead, [.. requests.Log.Requests.Select(r => (r.Url, r.File.Sha256))]);
    }

    private static void AssertSame(Built expected, Built actual)
    {
        static IEnumerable<BuildIssue> Own(Built b) => b.Issues.Where(i => i.Code != IssueCodes.CacheReused);
        Assert.Equal(expected.Output.Observations, actual.Output.Observations);
        Assert.Equal(expected.Output.Dataset.SourceUrls, actual.Output.Dataset.SourceUrls);
        Assert.Equal((expected.Output.Dataset.RetrievedAt, expected.Output.Dataset.SourceUpdatedAt), (actual.Output.Dataset.RetrievedAt, actual.Output.Dataset.SourceUpdatedAt));
        Assert.Equal(Own(expected), Own(actual));
        Assert.Equal(expected.Rows, actual.Rows);
        Assert.Equal(expected.Requests, actual.Requests);
    }

    private static BuildIssue CacheIssue(Built built) => Assert.Single(built.Issues, i => i.Code == IssueCodes.CacheReused);

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private static List<NoiseFile> Files() =>
        [.. NoiseSource.Packages.Select(p => new NoiseFile(p.Origin, "https://data.gov.ro/noise.gpkg", new RawFile("https://data.gov.ro/noise.gpkg", Airport, "sha", DateTimeOffset.UnixEpoch, FromCache: true)))];

    /// <summary>Two squares side by side over the airport, whose noise crosses their border, and one far from it.</summary>
    private static Dictionary<string, Geometry> Polygons() => new(StringComparer.Ordinal)
    {
        ["RO_1017"] = Square(26.0, 44.5, 0.1),
        ["RO_179132"] = Square(26.1, 44.5, 0.1),
        ["RO_1213"] = Square(23.6, 46.2, 0.1),
    };

    private static Geometry Square(double x, double y, double size) => Wgs84.ToGeometry(new Envelope(x, x + size, y, y + size));

    private void AddSources(byte[] geoPackage)
    {
        _raw.Bodies["package_show"] = Encoding.UTF8.GetBytes("""
            {"success":true,"result":{"name":"noise","title":"Noise","license_id":"CC-BY-4.0",
             "metadata_modified":"2025-02-06T08:00:00","resources":[{"name":"gpkg","format":"GPKG","url":"https://data.gov.ro/noise.gpkg","last_modified":null}]}}
            """);
        _raw.Bodies["noise.gpkg"] = geoPackage;
    }

    /// <summary>The UATs of <see cref="Polygons"/> as ANCPI's service sends them, the first as wide as asked.</summary>
    private void AddUats(double size)
    {
        static string Feature(string code, double x, double y, double size)
        {
            string P(double a, double b) => string.Create(CultureInfo.InvariantCulture, $"[{a},{b}]");
            var ring = string.Join(",", P(x, y), P(x + size, y), P(x + size, y + size), P(x, y + size), P(x, y));
            return "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[" + ring + "]]},\"properties\":{\"nationalCode\":\"" + code + "\"}}";
        }

        _raw.Bodies["returnCountOnly=true"] = """{"count":3}"""u8.ToArray();
        _raw.Bodies["f=geojson"] = Encoding.UTF8.GetBytes(
            $$"""{"type":"FeatureCollection","features":[{{Feature("1017", 26.0, 44.5, size)}},{{Feature("179132", 26.1, 44.5, 0.1)}},{{Feature("1213", 23.6, 46.2, 0.1)}}]}""");
    }

    private byte[] WithoutTheLoudest() => Edited("DELETE FROM \"{0}\" WHERE category = 'LdenGreaterThan75'");

    /// <summary>The airport's file after a statement on its table of one metric's bands ({0}).</summary>
    private byte[] Edited(string statement, string metric = "Lden")
    {
        var path = Path.Combine(_dir, $"{Guid.NewGuid():N}.gpkg");
        File.Copy(Airport, path);
        using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
        {
            connection.Open();
            using var command = connection.CreateCommand();
            command.CommandText = $"SELECT table_name FROM gpkg_contents WHERE table_name LIKE '%\\_{metric}' ESCAPE '\\'";
            var table = (string)command.ExecuteScalar()!;
            // The file's triggers keep its spatial index, with functions only a GeoPackage library has.
            command.CommandText = "SELECT group_concat('DROP TRIGGER \"' || name || '\";', ' ') FROM sqlite_master WHERE type = 'trigger'";
            command.CommandText = (string)command.ExecuteScalar()!;
            command.ExecuteNonQuery();
            command.CommandText = statement.Replace("{0}", table, StringComparison.Ordinal);
            Assert.True(command.ExecuteNonQuery() > 0);
        }

        return File.ReadAllBytes(path);
    }
}
