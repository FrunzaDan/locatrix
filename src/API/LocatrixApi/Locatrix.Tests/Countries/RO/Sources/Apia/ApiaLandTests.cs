using System.Buffers.Binary;
using System.Text;
using Locatrix.BusinessLogic.Core.Formats.Shapefile;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Apia;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Apia;

/// <summary>
/// APIA's LPIS layers read from the attribute table alone (ADR-0049): the samples are the first 15 rows of the real
/// 2026 reference-block and 2025 declared-parcel tables (downloaded 2026-12-04), zipped with their .cpg and .prj and no
/// .shp, so a test that passes proves no geometry is read.
/// </summary>
public sealed class ApiaLandTests : IDisposable
{
    private static readonly string Blocks = Path.Combine(AppContext.BaseDirectory, "Fixtures", "apia-blocks-2026-sample.zip");
    private static readonly string Parcels = Path.Combine(AppContext.BaseDirectory, "Fixtures", "apia-ipa-2025-sample.zip");

    private readonly string _dir = Path.Combine(Path.GetTempPath(), "locatrix-apia-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_dir))
        {
            Directory.Delete(_dir, recursive: true);
        }
    }

    [Fact]
    public void Reads_the_asked_columns_of_the_dbf_member_without_the_shapes()
    {
        using var zip = File.OpenRead(Blocks);
        using var table = DbfTable.OpenZip(zip);

        Assert.Equal("strat_referinta_2026.dbf", table.Name);
        Assert.Equal(15, table.Count);
        Assert.Equal(["fbid", "fol_pr_trn", "fol_sec_tr", "judet", "nume_com", "siruta", "a0_aria", "fol_sec_cp"], table.Fields.Select(f => f.Name));
        var rows = table.Rows(["siruta", "FOL_PR_TRN", "a0_aria", "nume_com"]).ToList();
        Assert.Equal(15, rows.Count);
        Assert.Equal(["65011", "PP", "4.1552", "ZAGON"], rows[0]);
        Assert.Equal(["142881", "TA", "6.4514", "SARMASAG"], rows[1]);
        Assert.Equal(0, table.DeletedRows);
    }

    [Fact]
    public void A_missing_column_stops_the_read()
    {
        using var zip = File.OpenRead(Parcels);
        using var table = DbfTable.OpenZip(zip);

        var ex = Assert.Throws<InvalidDataException>(() => table.Rows(["siruta"]));
        Assert.Contains("no column 'siruta'", ex.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Deleted_rows_are_skipped_and_counted()
    {
        using var table = DbfTable.Open(new MemoryStream(Dbf([(" ", "1017", "TA", "1.5"), ("*", "1017", "TA", "9"), (" ", "", "PP", "2")])), Encoding.UTF8);

        var rows = table.Rows(["siruta", "use", "area"]).ToList();

        Assert.Equal([["1017", "TA", "1.5"], [null, "PP", "2"]], rows);
        Assert.Equal(1, table.DeletedRows);
    }

    [Fact]
    public void Sums_the_declared_area_per_siruta_and_use_code()
    {
        using var zip = File.OpenRead(Parcels);

        var reduction = ApiaLandReader.ReduceZip(zip, new ApiaLayout("sirsup_cod", "cat_use", "area"), "sha");

        Assert.Equal(15, reduction.Rows);
        Assert.Equal("ipa_2025_f.dbf", reduction.Table);
        Assert.Equal(13, reduction.HectaresBySiruta.Count);
        // Rows 7 and 8 of the real table: SIRUTA 128221, TAn, 0.03 + 0.25 ha; rows 9 and 11: 167981, CP, 1.51 + 1.67 ha.
        Assert.Equal(0.28, reduction.HectaresBySiruta["128221"]["TAn"], 6);
        Assert.Equal(3.18, reduction.HectaresBySiruta["167981"]["CP"], 6);
        Assert.Equal(41.88, reduction.Uses.Values.Sum(u => u.Hectares), 6);
        Assert.Equal(6, reduction.Uses["TA"].Rows);
        Assert.Empty(reduction.NoSiruta);
        Assert.Empty(reduction.NoArea);
    }

    [Fact]
    public void Rows_without_a_siruta_or_an_area_are_kept_aside_with_their_area()
    {
        var rows = new[] { (" ", "1017", "TA", "1.5"), (" ", "", "PP", "2"), (" ", "abc", "PP", "3"), (" ", "1213", "CP", ""), (" ", "1213", "CP", "-1") };
        using var table = DbfTable.Open(new MemoryStream(Dbf(rows)), Encoding.UTF8);

        var reduction = ApiaLandReader.Reduce(table, new ApiaLayout("siruta", "use", "area"), "sha");

        Assert.Equal(1.5, reduction.HectaresBySiruta["1017"]["TA"]);
        Assert.Equal(new ApiaTally(1, 2), reduction.NoSiruta[ApiaLandReader.BlankUse]);
        Assert.Equal(new ApiaTally(1, 3), reduction.NoSiruta["abc"]);
        Assert.Equal(2, reduction.NoArea["1213"]);
        Assert.Equal(6.5, reduction.Uses.Values.Sum(u => u.Hectares));
    }

    [Theory]
    [InlineData("65011", "65011")]
    [InlineData(" 065011 ", "65011")]
    [InlineData("1017.0", "1017")]
    [InlineData("0", null)]
    [InlineData("", null)]
    [InlineData("12a", null)]
    [InlineData(null, null)]
    public void Reads_siruta_codes(string? value, string? expected) => Assert.Equal(expected, ApiaLandReader.Siruta(value));

    [Fact]
    public void Places_villages_on_their_uat_gives_unlisted_uats_zero_and_reports_unknown_codes()
    {
        var context = new BuildContext(new NoRawStore(), TestGeography.Create(), new IssueLog());
        var reduction = new ApiaReduction("sha", "t.dbf", 6, 0,
            new Dictionary<string, IReadOnlyDictionary<string, double>>
            {
                ["1017"] = new Dictionary<string, double> { ["TA"] = 10, ["PP"] = 2 },
                ["1026"] = new Dictionary<string, double> { ["CP"] = 1.25 }, // a village of Alba Iulia
                ["1213"] = new Dictionary<string, double> { ["PA"] = 0.5, ["TAn"] = 0.25 },
                ["999999"] = new Dictionary<string, double> { ["TA"] = 7 },
            },
            new Dictionary<string, ApiaTally> { ["TA"] = new(3, 17), ["PP"] = new(1, 2), ["CP"] = new(1, 1.25), ["PA"] = new(1, 0.5), ["TAn"] = new(1, 0.25) },
            new Dictionary<string, ApiaTally>(), new Dictionary<string, long>());

        var observations = ApiaLandBuilder.Observe(reduction, "2026", ApiaReferenceBlocksBuilder.All, context);

        double Value(string indicator, string geo) => observations.Single(o => o.IndicatorId == indicator && o.GeoId == geo).Value;
        Assert.Equal(13.25, Value("apia_blocks_total_ha", "RO_1017"));
        Assert.Equal(10, Value("apia_blocks_arable_ha", "RO_1017"));
        Assert.Equal(2, Value("apia_blocks_grassland_ha", "RO_1017"));
        Assert.Equal(1.25, Value("apia_blocks_permanent_crops_ha", "RO_1017"));
        Assert.Equal(0.75, Value("apia_blocks_other_ha", "RO_1213"));
        Assert.Equal(0, Value("apia_blocks_total_ha", "RO_179132"));
        Assert.Equal(14, Value("apia_blocks_total_ha", "RO121"));
        Assert.Equal(14, Value("apia_blocks_total_ha", "RO"));
        Assert.All(observations, o => Assert.Equal("2026", o.Period));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("SIRUTA 999999", StringComparison.Ordinal) && i.Message.Contains("7.00 ha", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "geo.village_rolled_up" && i.Message.Contains("1 SIRUTA codes", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.none_recorded" && i.Message.Contains("RO_179132", StringComparison.Ordinal));
        Assert.All(ApiaReferenceBlocksBuilder.All.Skip(1), i => Assert.Equal("apia_blocks_total_ha", i.PartOf));
    }

    [Fact]
    public void A_reduction_is_computed_once_and_read_from_the_disk_cache_afterwards()
    {
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        var issues = new IssueLog();
        var calls = 0;
        var key = ReducedCache.Key("code", ["sha-2025", "sha-2026"]);
        ApiaReductions Reduce()
        {
            calls++;
            using var zip = File.OpenRead(Parcels);
            return new ApiaReductions([ApiaLandReader.ReduceZip(zip, new ApiaLayout("sirsup_cod", "cat_use", "area"), "sha-2025")]);
        }

        var first = ReducedCache.GetOrCompute(cache, "ro-apia-test", key, Reduce, issues);
        var second = ReducedCache.GetOrCompute(cache, "ro-apia-test", key, Reduce, issues);

        Assert.Equal(1, calls);
        Assert.Equal(first.Files[0].HectaresBySiruta["167981"]["CP"], second.Files[0].HectaresBySiruta["167981"]["CP"]);
        Assert.Equal(first.Files[0].Uses["TA"], second.Files[0].Uses["TA"]);
        Assert.Single(Directory.GetFiles(Path.Combine(_dir, DiskComputeCache.Folder, "ro-apia-test")), f => f.EndsWith(key + ".bin", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.CacheReused && i.Message.Contains("read from the disk cache", StringComparison.Ordinal));

        // A new file or new reducing code is a new key: reduced again, the old entry replaced.
        var other = ReducedCache.Key("code", ["sha-2025", "sha-2026b"]);
        ReducedCache.GetOrCompute(cache, "ro-apia-test", other, Reduce, issues);
        Assert.Equal(2, calls);
        Assert.Equal([other + ".bin"], Directory.GetFiles(Path.Combine(_dir, DiskComputeCache.Folder, "ro-apia-test")).Select(Path.GetFileName));
        Assert.NotEqual(key, ReducedCache.Key("code2", ["sha-2025", "sha-2026"]));
    }

    [Fact]
    public void Refresh_removes_the_reduced_cache()
    {
        var key = ReducedCache.Key("code", ["sha"]);
        var calls = 0;
        ApiaReductions Reduce()
        {
            calls++;
            return new ApiaReductions([]);
        }

        ReducedCache.GetOrCompute(new DiskComputeCache(new RawStoreOptions { Directory = _dir }), "ro-apia-test", key, Reduce, new IssueLog());
        ReducedCache.GetOrCompute(new DiskComputeCache(new RawStoreOptions { Directory = _dir, Refresh = true }), "ro-apia-test", key, Reduce, new IssueLog());

        Assert.Equal(2, calls);
    }

    [Fact]
    public void An_unreadable_entry_is_reduced_again_and_reported()
    {
        var cache = new DiskComputeCache(new RawStoreOptions { Directory = _dir });
        var key = ReducedCache.Key("code", ["sha"]);
        cache.Write("ro-apia-test", key, s => s.Write("not json"u8));
        var issues = new IssueLog();

        var value = ReducedCache.GetOrCompute(cache, "ro-apia-test", key, () => new ApiaReductions([]), issues);

        Assert.Empty(value.Files);
        Assert.Contains(issues.Issues, i => i.Severity == IssueSeverity.Warning && i.Message.Contains("could not be read", StringComparison.Ordinal));
    }

    /// <summary>A dBASE III table with the columns siruta (N 10), use (C 4) and area (N 11.2): (deleted flag, values).</summary>
    private static byte[] Dbf((string Flag, string Siruta, string Use, string Area)[] rows)
    {
        (string Name, char Type, byte Length)[] fields = [("siruta", 'N', 10), ("use", 'C', 4), ("area", 'N', 11)];
        var recordLength = 1 + fields.Sum(f => f.Length);
        var headerLength = 32 + (32 * fields.Length) + 1;
        var bytes = new byte[headerLength + (recordLength * rows.Length) + 1];
        bytes[0] = 3;
        BinaryPrimitives.WriteUInt32LittleEndian(bytes.AsSpan(4), (uint)rows.Length);
        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(8), (ushort)headerLength);
        BinaryPrimitives.WriteUInt16LittleEndian(bytes.AsSpan(10), (ushort)recordLength);
        for (var f = 0; f < fields.Length; f++)
        {
            var at = 32 + (32 * f);
            Encoding.ASCII.GetBytes(fields[f].Name).CopyTo(bytes, at);
            bytes[at + 11] = (byte)fields[f].Type;
            bytes[at + 16] = fields[f].Length;
        }

        bytes[headerLength - 1] = 0x0D;
        for (var r = 0; r < rows.Length; r++)
        {
            var text = rows[r].Flag + rows[r].Siruta.PadLeft(10) + rows[r].Use.PadRight(4) + rows[r].Area.PadLeft(11);
            Encoding.ASCII.GetBytes(text).CopyTo(bytes, headerLength + (recordLength * r));
        }

        bytes[^1] = 0x1A;
        return bytes;
    }

    private sealed class NoRawStore : Locatrix.BusinessLogic.Core.Abstractions.IRawStore
    {
        public Task<Locatrix.BusinessLogic.Core.Abstractions.RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<Locatrix.BusinessLogic.Core.Abstractions.RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
