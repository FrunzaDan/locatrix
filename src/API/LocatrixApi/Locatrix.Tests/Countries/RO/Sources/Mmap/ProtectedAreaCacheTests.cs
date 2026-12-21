using System.Buffers.Binary;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mmap;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Common;
using Microsoft.Data.Sqlite;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;
using NetTopologySuite.IO.Converters;

namespace Locatrix.Tests.Countries.RO.Sources.Mmap;

/// <summary>
/// ADR-0071: the protected areas' two disk caches (the area inside each UAT; the simplified sites and tiles): pinned
/// results, keys that hold every input, and reuse that gives the same output and reports the source's problems again.
/// The fixture holds three real sites as read from the ministry's GeoPackage (data.gov.ro, CC BY 4.0) and the UAT Fundeni
/// they lie in (ANCPI, CC BY 4.0), at full resolution: two of them cover the same dunes and are counted once.
/// </summary>
public sealed class ProtectedAreaCacheTests : IDisposable
{
    /// <summary>The results' hash for each version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> PinnedAreas = new()
    {
        [1] = "227abffc743fe6d4996ed95db4c1ce2eff38dfa6dab5587e237632862ea78e53",
    };

    private static readonly Dictionary<int, string> PinnedCut = new()
    {
        [1] = "50b54dd177cbe937e2f5165e88d8d906d61b89d854d4d475442c2c7d8f39dc1f",
    };

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-protected-cache-").FullName;
    private readonly LoggingRawStore _raw = new();

    public void Dispose()
    {
        _raw.Dispose();
        Directory.Delete(_dir, recursive: true);
    }

    [Fact]
    public void The_areas_and_the_cut_of_the_sample_are_the_ones_pinned_for_their_versions()
    {
        var (sites, uats) = Sample();
        var areas = ProtectedAreaOverlap.Compute(uats, sites)["RO_76353"];
        static string D(double v) => v.ToString("R", CultureInfo.InvariantCulture);
        AssertPinned(PinnedAreas, ProtectedAreaOverlap.AnalysisVersion, Sha($"{D(areas.Total)} {D(areas.Any)} {D(areas.Natura2000)}"));

        // The dunes are a national reserve and a Natura 2000 site: 5.9 % of Fundeni, counted once.
        Assert.Equal(5.9, areas.Any / areas.Total * 100, 1);

        var cut = ProtectedAreaCut.Compute(Draft(), Features(sites), 0.0005);
        AssertPinned(PinnedCut, ProtectedAreaCut.AnalysisVersion, Sha(string.Join('\n',
            [.. cut.Outlines.Select(o => Convert.ToHexStringLower(SHA256.HashData(o))), .. cut.Tiles.Select(t => $"{t.Z}/{t.X}/{t.Y} {Convert.ToHexStringLower(SHA256.HashData(t.Mvt))}")])));
    }

    [Fact]
    public void The_areas_key_changes_with_every_input()
    {
        var (sites, uats) = Sample();
        var geography = TestGeography.Create();
        var key = ProtectedAreaOverlap.CacheKey(uats, sites, geography);
        Assert.Equal(key, ProtectedAreaOverlap.CacheKey(uats, [.. sites], TestGeography.Create()));

        var otherEdition = new GeographyReference(
            "RO", "TEST-2", geography.SourceUrl, geography.Entities, new Dictionary<string, string>(), RomanianGeoAliases.Create(),
            codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        string[] others =
        [
            ProtectedAreaOverlap.CacheKey(uats, sites, otherEdition),
            ProtectedAreaOverlap.CacheKey(uats.ToDictionary(u => u.Key, u => Nudged(u.Value)), sites, geography),
            ProtectedAreaOverlap.CacheKey(uats.ToDictionary(u => "RO_1", u => u.Value), sites, geography),
            ProtectedAreaOverlap.CacheKey(uats, [sites[0] with { Geometry = Nudged(sites[0].Geometry) }, .. sites.Skip(1)], geography),
            ProtectedAreaOverlap.CacheKey(uats, [sites[0] with { Group = "natura2000-birds" }, .. sites.Skip(1)], geography),
            ProtectedAreaOverlap.CacheKey(uats, [.. sites.Skip(1)], geography),
            ProtectedAreaOverlap.CacheKey(uats, [.. Enumerable.Reverse(sites)], geography),
        ];
        Assert.Equal(others.Length + 1, others.Append(key).Distinct().Count());
    }

    [Fact]
    public void The_cut_key_changes_with_every_input()
    {
        var features = Features(Sample().Sites);
        var draft = Draft();
        var key = ProtectedAreaCut.CacheKey(draft, features, 0.0005);
        Assert.Equal(key, ProtectedAreaCut.CacheKey(draft with { Title = "Another title" }, [.. features], 0.0005)); // the archive's metadata is not stored

        string[] others =
        [
            ProtectedAreaCut.CacheKey(draft, features, 0.001),
            ProtectedAreaCut.CacheKey(draft with { Tiles = new OverlayTileSpec(0, 10) }, features, 0.0005),
            ProtectedAreaCut.CacheKey(draft with { Id = "other" }, features, 0.0005),
            ProtectedAreaCut.CacheKey(draft, [features[0] with { Name = "Other" }, .. features.Skip(1)], 0.0005),
            ProtectedAreaCut.CacheKey(draft, [features[0] with { Properties = new Dictionary<string, object?> { ["group"] = "international" } }, .. features.Skip(1)], 0.0005),
            ProtectedAreaCut.CacheKey(draft, [features[0] with { DetailGeometry = Nudged(features[0].DetailGeometry!) }, .. features.Skip(1)], 0.0005),
            ProtectedAreaCut.CacheKey(draft, [.. Enumerable.Reverse(features)], 0.0005),
        ];
        Assert.Equal(others.Length + 1, others.Append(key).Distinct().Count());
    }

    [Fact]
    public async Task The_overlay_from_the_cache_is_the_computed_one_and_a_changed_source_misses()
    {
        AddSources(Sample().Sites);
        var plain = await Overlay(null);
        var first = await Overlay(Cache());
        var second = await Overlay(Cache());

        Assert.DoesNotContain(plain.Issues, i => i.Code == IssueCodes.CacheReused);
        Assert.Contains("written to the disk cache", CacheIssue(first.Issues), StringComparison.Ordinal);
        Assert.Contains("read from the disk cache", CacheIssue(second.Issues), StringComparison.Ordinal);
        Assert.All([first, second], built =>
        {
            Assert.Equal(GeoJson(plain.Output), GeoJson(built.Output));
            Assert.Equal(plain.Output.Archive ?? OverlayTiling.Archive(plain.Output), built.Output.Archive);
            // The source's problems are reported on a hit as on a miss.
            Assert.Equal(plain.Issues.Select(i => (i.Code, i.Message)), built.Issues.Where(i => i.Code != IssueCodes.CacheReused).Select(i => (i.Code, i.Message)));
            Assert.Contains(built.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("No code", StringComparison.Ordinal));
        });

        AddSources([.. Sample().Sites.Skip(1)]);
        var changed = await Overlay(Cache());
        Assert.Contains("written to the disk cache", CacheIssue(changed.Issues), StringComparison.Ordinal);
        Assert.Equal(2, changed.Output.Features.Count);
    }

    [Fact]
    public async Task The_shares_from_the_cache_are_the_computed_ones_and_other_UAT_polygons_miss()
    {
        AddSources(Sample().Sites);
        AddUats(0.1);
        var plain = await Share(null);
        var first = await Share(Cache());
        var second = await Share(Cache());

        Assert.Contains(plain.Output.Observations, o => o is { GeoId: "RO_1017", IndicatorId: "protected_area_share", Value: > 0 });
        Assert.Contains("written to the disk cache", CacheIssue(first.Issues), StringComparison.Ordinal);
        Assert.Contains("read from the disk cache", CacheIssue(second.Issues), StringComparison.Ordinal);
        Assert.All([first, second], built =>
        {
            Assert.Equal(plain.Output.Observations, built.Output.Observations);
            Assert.Equal(plain.Issues.Select(i => (i.Code, i.Message)), built.Issues.Where(i => i.Code != IssueCodes.CacheReused).Select(i => (i.Code, i.Message)));
            Assert.Contains(built.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("No code", StringComparison.Ordinal));
        });

        AddUats(0.2);
        var changed = await Share(Cache());
        Assert.Contains("written to the disk cache", CacheIssue(changed.Issues), StringComparison.Ordinal);
        Assert.NotEqual(plain.Output.Observations, changed.Output.Observations);
    }

    private DiskComputeCache Cache() => new(new RawStoreOptions { Directory = _dir });

    private async Task<(OverlayBuildOutput Output, IReadOnlyList<BuildIssue> Issues)> Overlay(IComputeCache? cache)
    {
        var issues = new IssueLog();
        var context = new OverlayContext(_raw, TestGeography.Create(), issues, null, DateTimeOffset.UnixEpoch);
        return (await new ProtectedAreasOverlayBuilder(cache).BuildAsync(context, TestContext.Current.CancellationToken), issues.Issues);
    }

    private async Task<(DatasetBuildOutput Output, IReadOnlyList<BuildIssue> Issues)> Share(IComputeCache? cache)
    {
        var issues = new IssueLog();
        using var uats = new UatBoundaryBuilder(_raw);
        return (await new ProtectedAreaShareBuilder(uats, cache).BuildAsync(new BuildContext(_raw, TestGeography.Create(), issues), TestContext.Current.CancellationToken), issues.Issues);
    }

    private static string CacheIssue(IReadOnlyList<BuildIssue> issues) => Assert.Single(issues, i => i.Code == IssueCodes.CacheReused).Message;

    private static byte[] GeoJson(OverlayBuildOutput output) =>
        OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(output.Overlay, SourceRegistry.All, new IssueLog()));

    /// <summary>The CKAN package and a GeoPackage of the sites plus one row without a code (a problem to report).</summary>
    private void AddSources(IReadOnlyList<ProtectedSite> sites)
    {
        var path = Path.Combine(_dir, $"{Guid.NewGuid():N}.gpkg");
        using (var connection = new SqliteConnection($"Data Source={path};Pooling=False"))
        {
            connection.Open();
            using var create = connection.CreateCommand();
            create.CommandText = """
                CREATE TABLE gpkg_contents (table_name TEXT, data_type TEXT, last_change TEXT);
                CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, srs_id INTEGER);
                CREATE TABLE sites (fid INTEGER PRIMARY KEY, thematicIdentifier TEXT, siteName TEXT, designationScheme TEXT,
                                    designation TEXT, legalFoundationDate TEXT, geom BLOB);
                INSERT INTO gpkg_contents VALUES ('sites', 'features', '2025-02-06T07:22:24Z');
                INSERT INTO gpkg_geometry_columns VALUES ('sites', 'geom', 4258);
                INSERT INTO sites (siteName, designationScheme) VALUES ('No code', 'IUCN');
                """;
            create.ExecuteNonQuery();
            foreach (var site in sites)
            {
                using var insert = connection.CreateCommand();
                insert.CommandText = "INSERT INTO sites (thematicIdentifier, siteName, designationScheme, designation, geom) VALUES ($code, $name, $scheme, $designation, $geom)";
                insert.Parameters.AddWithValue("$code", site.Code);
                insert.Parameters.AddWithValue("$name", site.Name);
                insert.Parameters.AddWithValue("$scheme", site.Scheme);
                insert.Parameters.AddWithValue("$designation", site.Scheme == "natura2000" ? "specialAreaOfConservation" : "habitatSpeciesManagementArea");
                insert.Parameters.AddWithValue("$geom", GpkgBlob(site.Geometry));
                insert.ExecuteNonQuery();
            }
        }

        _raw.Bodies["package_show"] = Encoding.UTF8.GetBytes("""
            {"success":true,"result":{"name":"arii-naturale-protejate-romania","title":"Arii","license_id":"CC-BY-4.0",
             "metadata_modified":"2025-02-06T08:00:00","resources":[{"name":"gpkg","format":"GPKG","url":"https://data.gov.ro/arii.gpkg","last_modified":null}]}}
            """);
        _raw.Bodies["arii.gpkg"] = File.ReadAllBytes(path);
    }

    /// <summary>Square "UATs" for the three of the test geography; Alba Iulia's lies over the sample's sites, as wide as asked.</summary>
    private void AddUats(double size)
    {
        static string Square(string code, double x, double y, double size)
        {
            string P(double a, double b) => string.Create(CultureInfo.InvariantCulture, $"[{a},{b}]");
            var ring = string.Join(",", P(x, y), P(x + size, y), P(x + size, y + size), P(x, y + size), P(x, y));
            return "{\"type\":\"Feature\",\"geometry\":{\"type\":\"Polygon\",\"coordinates\":[[" + ring + "]]},\"properties\":{\"nationalCode\":\"" + code + "\"}}";
        }

        _raw.Bodies["returnCountOnly=true"] = """{"count":3}"""u8.ToArray();
        _raw.Bodies["f=geojson"] = Encoding.UTF8.GetBytes(
            $$"""{"type":"FeatureCollection","features":[{{Square("179132", 25.9, 44.3, 0.4)}},{{Square("1017", 27.55, 45.55, size)}},{{Square("1213", 23.6, 46.2, 0.1)}}]}""");
    }

    private static byte[] GpkgBlob(Geometry geometry)
    {
        var header = new byte[8];
        header[0] = (byte)'G';
        header[1] = (byte)'P';
        header[3] = 1;
        BinaryPrimitives.WriteInt32LittleEndian(header.AsSpan(4), 4258);
        return [.. header, .. new WKBWriter().Write(geometry)];
    }

    private static (IReadOnlyList<ProtectedSite> Sites, Dictionary<string, Geometry> Uats) Sample()
    {
        var options = new JsonSerializerOptions { Converters = { new GeoJsonConverterFactory(new GeometryFactory(new PrecisionModel(), 4326)) } };
        using var doc = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "mmap-protected-areas-sample.geojson")));
        var sites = new List<ProtectedSite>();
        var uats = new Dictionary<string, Geometry>(StringComparer.Ordinal);
        foreach (var feature in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            var id = feature.GetProperty("id").GetString()!;
            var geometry = feature.GetProperty("geometry").Deserialize<Geometry>(options)!;
            var properties = feature.GetProperty("properties");
            string Text(string name) => properties.GetProperty(name).GetString()!;
            if (id.StartsWith("RO_", StringComparison.Ordinal))
            {
                uats[id] = geometry;
                continue;
            }

            sites.Add(new ProtectedSite(id, Text("name"), Text("scheme"), Text("designation"), Text("group"), Text("designatedOn"), geometry));
        }

        return (sites, uats);
    }

    private static List<OverlayFeature> Features(IReadOnlyList<ProtectedSite> sites) =>
        [.. sites.Select(s => new OverlayFeature(s.Code, s.Name, s.Geometry, new Dictionary<string, object?> { ["group"] = s.Group }, DetailGeometry: s.Geometry))];

    private static OverlayDraft Draft() => new(
        "ro-protected-areas", "Title", "Description", Categories.Environment, OverlayGeometry.Polygon, [SourceRegistry.ProtectedAreas.Id], "current",
        [new OverlayProperty("group", "Group", OverlayPropertyKind.Text)], new OverlayStyle(ColorBy: "group", Categories: ProtectedAreasSource.Groups, Hue: OverlayHue.Green),
        [], DateTimeOffset.UnixEpoch, null, [], Decimals: 4, Tiles: new OverlayTileSpec(0, 11));

    /// <summary>The geometry with its first ring's coordinates moved by the smallest step a double has near them.</summary>
    private static Geometry Nudged(Geometry geometry)
    {
        var copy = geometry.Copy();
        copy.Apply(new Nudge());
        copy.GeometryChanged();
        return copy;
    }

    private sealed class Nudge : ICoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq, int i) => seq.SetX(i, Math.BitIncrement(seq.GetX(i)));
    }

    private static string Sha(string text) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text)));

    private static void AssertPinned(Dictionary<int, string> pinned, int version, string hash) =>
        Assert.True(pinned.GetValueOrDefault(version) == hash,
            $"The result on the sample is {hash}, pinned for version {version}: {pinned.GetValueOrDefault(version, "nothing")}. " +
            "If it may change, bump the AnalysisVersion and pin the new hash under it, in the same change (ADR-0071).");
}
