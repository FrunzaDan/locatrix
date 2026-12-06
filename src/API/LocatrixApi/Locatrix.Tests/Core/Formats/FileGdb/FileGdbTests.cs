using System.Buffers.Binary;
using System.IO.Compression;
using Locatrix.BusinessLogic.Core.Formats.FileGdb;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Core.Formats.FileGdb;

/// <summary>
/// The FileGDB reader (ADR-0017) on a small real sample of IGSU's <c>NZ.gdb.zip</c> (CC BY 4.0), cut on 2026-12-02 from
/// the cached file (SHA-256 74f2e00d…94d4): <c>GDB_SystemCatalog</c> whole; <c>GDB_Items</c> with the rows of
/// <c>dNaturalHazardCategoryValue</c>, <c>nzHazardAreaS_moi</c> and <c>nzHazardAreaS</c>; and 8 rows of
/// <c>nzHazardAreaS</c> (fids 7, 13871, 14065, 792581, 793460, 793654, 1557626, 1557820) with their intensity rows. The
/// header and field sections are copied byte for byte; rows keep their bytes, renumbered 1–n; the offsets files are new.
/// </summary>
public class FileGdbTests
{
    public static readonly string Sample = Path.Combine(AppContext.BaseDirectory, "Fixtures", "igsu-nz-sample.gdb.zip");

    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4258);

    [Fact]
    public void Reads_the_catalog_and_the_coded_value_domains()
    {
        using var gdb = FileGdbArchive.Open(Sample);

        Assert.Equal(345, gdb.Catalog.Count);
        Assert.Equal(20, gdb.Catalog["nzHazardAreaS"]);
        Assert.Equal(12, gdb.Catalog["nzHazardAreaS_moi"]);

        var items = gdb.ReadItems();
        var domain = items.DomainOf("nzHazardAreaS", "toh_hazardCategory");
        Assert.Equal("dNaturalHazardCategoryValue", domain.Name);
        Assert.Equal("flood", domain.LabelOf(8));
        Assert.Equal("earthquake", domain.LabelOf(4));
        Assert.Null(domain.LabelOf(99));
        Assert.Throws<InvalidDataException>(() => items.DomainOf("nzHazardAreaS", "IFCID"));
    }

    [Fact]
    public void Reads_fields_rows_and_polygons_of_the_hazard_table()
    {
        using var gdb = FileGdbArchive.Open(Sample);
        var table = gdb.OpenTable("nzHazardAreaS");

        Assert.Equal(8, table.ValidRows);
        Assert.Equal(4, table.LayerGeometryType);
        var shapeField = table.Fields[table.FieldIndex("shape")];
        Assert.StartsWith("GEOGCS[\"GCS_ETRS_1989\"", shapeField.Geometry!.SpatialReferenceWkt, StringComparison.Ordinal);

        var rows = table.Rows("Shape", "toh_hazardCategory", "IFCID", "validPeriod_to", "loo_qlLikelihood").ToList();
        Assert.Equal([1, 8, 8, 8, 8, 8, 8, 8], rows.Select(r => (int)r.SmallInteger("toh_hazardCategory")!.Value));
        Assert.Equal([6, 13870, 14064, 792580, 793459, 793653, 1557625, 1557819], rows.Select(r => r.LongInteger("IFCID")!.Value));
        Assert.Equal(new DateTime(2027, 2, 24), rows[3].Date("validPeriod_to"));
        Assert.Equal("Medie", rows[3].Text("loo_qlLikelihood"));
        Assert.Throws<InvalidOperationException>(() => rows[0].Text("id_localId"));

        foreach (var row in rows)
        {
            var shape = row.Shape("Shape")!;
            var polygon = shape.ToPolygonal(Factory)!;
            var (points, box) = shape.ReadHeader();
            Assert.Equal(points, polygon.NumPoints);
            var grown = box!.Copy();
            grown.ExpandBy(1e-8);
            Assert.True(grown.Contains(polygon.EnvelopeInternal));
            Assert.InRange(polygon.EnvelopeInternal.MinX, 20.2, 29.8);
            Assert.InRange(polygon.EnvelopeInternal.MinY, 43.6, 48.3);
            Assert.True(polygon.Area > 0);
        }

        var withHole = (Polygon)rows[3].Shape("Shape")!.ToPolygonal(Factory)!;
        Assert.Equal(1, withHole.NumInteriorRings);
        Assert.Equal(77, withHole.NumPoints);
        Assert.True(withHole.IsValid);
    }

    [Fact]
    public void Joins_flood_areas_to_their_depth_class_and_counts_the_rest()
    {
        using var gdb = FileGdbArchive.Open(Sample);
        var catalog = FloodZonesSource.ReadCatalog(gdb);
        var stats = new FloodScanStats();

        var areas = FloodZonesSource.Scan(gdb, catalog, stats).ToList();

        Assert.Equal(8, catalog.FloodCode);
        Assert.Equal(7, areas.Count);
        Assert.Equal([1, 1, 2, 2, 2, 3, 3], areas.Select(a => (int)a.Depth));
        Assert.Equal(1, stats.RowsByCategory[1]);
        Assert.Equal(7, stats.RowsByCategory[8]);
        Assert.Equal(10, Assert.Single(stats.ReturnPeriods).Key);
        Assert.Equal(new DateTime(2017, 2, 24), Assert.Single(stats.ValidFrom));
        Assert.Equal(new DateTime(2027, 2, 24), Assert.Single(stats.ValidTo));
        Assert.Equal(0, stats.WithoutDepth);

        // The box filter reads only the bounding box of each shape.
        var east = FloodZonesSource.Scan(gdb, catalog, null, box => box.MinX > 24.5).ToList();
        Assert.Equal([1, 2, 2, 2], east.Select(a => (int)a.Depth));
    }

    [Fact]
    public void Fails_on_64_bit_object_ids() =>
        Assert.Throws<FileGdbNotSupportedException>(() => OpenPatched("a00000014.gdbtable", b => BinaryPrimitives.WriteInt32LittleEndian(b, 4)));

    [Fact]
    public void Fails_when_the_header_and_the_offsets_disagree_on_the_row_count() =>
        Assert.Throws<InvalidDataException>(() => OpenPatched("a00000014.gdbtable", b => BinaryPrimitives.WriteInt32LittleEndian(b.AsSpan(4), 9)));

    [Fact]
    public void Fails_on_shapes_with_z_values()
    {
        // Layer flags: bit 31 = Z, at the field section (offset 40) + size (4) + version (4).
        Assert.Throws<FileGdbNotSupportedException>(() => OpenPatched("a00000014.gdbtable", b => b[40 + 8 + 3] |= 0x80));
    }

    [Fact]
    public void Fails_on_compressed_tables()
    {
        using var zip = Patched("a00000014.cdf", null);
        using var gdb = FileGdbArchive.Open(zip);
        Assert.Throws<FileGdbNotSupportedException>(() => gdb.OpenTable("nzHazardAreaS"));
    }

    [Fact]
    public void Fails_on_shapes_other_than_2d_polygons()
    {
        using var gdb = FileGdbArchive.Open(Sample);
        var shape = gdb.OpenTable("nzHazardAreaS").Rows("Shape").First().Shape("Shape")!;
        var polyline = shape.Blob.ToArray();
        polyline[0] = 3;

        Assert.Throws<FileGdbNotSupportedException>(() => new GdbShape(polyline, shape.Definition).ToPolygonal(Factory));
        Assert.Throws<FileGdbNotSupportedException>(() => new GdbShape(new byte[] { 0xb3, 0x80, 0x80, 0x80, 0x02 }, shape.Definition).ReadHeader());
        Assert.NotNull(new GdbShape(shape.Blob, shape.Definition).ToPolygonal(Factory));
    }

    [Fact]
    public void Reads_row_offsets_with_a_block_bitmap()
    {
        // Two blocks of 1,024 rows, only the second stored: rows 1025 and 1030 at offsets 100 and 200.
        var x = new byte[16 + (1024 * 4) + 16 + 128];
        BinaryPrimitives.WriteInt32LittleEndian(x, 3);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(4), 1);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(8), 2048);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(12), 4);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(16), 100);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(16 + (5 * 4)), 200);
        var trailer = 16 + (1024 * 4);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(trailer), 32);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(trailer + 4), 2);
        BinaryPrimitives.WriteInt32LittleEndian(x.AsSpan(trailer + 8), 1);
        x[trailer + 16] = 0b10;

        var rows = GdbTable.ReadOffsets("t", x);

        Assert.Equal([(1025, 100L), (1030, 200L)], rows);
    }

    private static void OpenPatched(string entry, Action<byte[]> patch)
    {
        using var zip = Patched(entry, patch);
        using var gdb = FileGdbArchive.Open(zip);
        gdb.OpenTable("nzHazardAreaS");
    }

    /// <summary>The sample with one entry changed (or added, empty, when <paramref name="patch"/> is null).</summary>
    private static MemoryStream Patched(string entry, Action<byte[]>? patch)
    {
        var output = new MemoryStream();
        using (var source = ZipFile.OpenRead(Sample))
        using (var target = new ZipArchive(output, ZipArchiveMode.Create, leaveOpen: true))
        {
            foreach (var e in source.Entries)
            {
                using var buffer = new MemoryStream();
                using (var s = e.Open())
                {
                    s.CopyTo(buffer);
                }

                var bytes = buffer.ToArray();
                if (e.Name == entry)
                {
                    patch?.Invoke(bytes);
                }

                using var w = target.CreateEntry(e.FullName).Open();
                w.Write(bytes);
            }

            if (patch is null)
            {
                target.CreateEntry("NZ.gdb/" + entry);
            }
        }

        output.Position = 0;
        return output;
    }
}
