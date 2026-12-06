using System.Text;
using Locatrix.Domain.Build;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>A flood analysis read back from the disk cache, with what it was computed from.</summary>
/// <param name="ComputedAt">When the analysis ran.</param>
/// <param name="Inputs">The source files it read besides the zip (the UAT polygon pages), to check against the raw cache.</param>
public sealed record StoredFloodResult(FloodZoneResult Result, DateTimeOffset ComputedAt, IReadOnlyList<InputFile> Inputs);

/// <summary>
/// The flood analysis's disk cache format (ADR-0038): a binary file holding every member of <see cref="FloodZoneResult"/>
/// exactly (doubles as their bits, dictionaries in their order, outlines as WKB), so both flood artifacts are written from
/// it byte for byte as from a fresh analysis.
/// </summary>
public static class FloodResultFile
{
    private const string Magic = "LXFLOOD1";

    public static void Write(Stream stream, FloodZoneResult result, DateTimeOffset computedAt, IReadOnlyList<InputFile> inputs)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(inputs);
        using var w = new BinaryWriter(stream, Encoding.UTF8, leaveOpen: true);
        w.Write(Magic);
        w.Write(computedAt.UtcTicks);
        w.Write(inputs.Count);
        foreach (var f in inputs)
        {
            w.Write(f.Source);
            w.Write(f.Url);
            w.Write(f.Sha256);
            w.Write(f.Body is not null);
            if (f.Body is not null)
            {
                w.Write(f.Body);
            }
        }

        var catalog = result.Catalog;
        w.Write(catalog.FloodCode);
        WriteMap(w, catalog.HazardLabels, (k) => w.Write(k), (v) => w.Write(v));
        WriteMap(w, catalog.DepthByRid, (k) => w.Write(k), (v) => w.Write(v));
        w.Write(catalog.HazardRows);
        w.Write(catalog.RiskZoneRows);

        var stats = result.Stats;
        WriteMap(w, stats.RowsByCategory, (k) => w.Write(k), (v) => w.Write(v));
        WriteLongs(w, stats.AreasByDepth);
        WriteLongs(w, stats.PointsByDepth);
        w.Write(stats.WithoutDepth);
        w.Write(stats.Empty);
        WriteMap(w, stats.ReturnPeriods, (k) => w.Write(k), (v) => w.Write(v));
        WriteDates(w, stats.ValidFrom);
        WriteDates(w, stats.ValidTo);
        w.Write(stats.LoadedOn is not null);
        if (stats.LoadedOn is { } loaded)
        {
            w.Write(loaded.ToBinary());
        }

        w.Write(result.Tiles.Count);
        foreach (var ((z, x, y), bytes) in result.Tiles)
        {
            w.Write(z);
            w.Write(x);
            w.Write(y);
            w.Write(bytes.Length);
            w.Write(bytes);
        }

        w.Write(result.Bounds.Length);
        foreach (var b in result.Bounds)
        {
            w.Write(b);
        }

        var wkb = new WKBWriter();
        w.Write(result.Outlines.Count);
        foreach (var (depth, geometry) in result.Outlines)
        {
            w.Write(depth);
            w.Write(geometry.SRID);
            var bytes = wkb.Write(geometry);
            w.Write(bytes.Length);
            w.Write(bytes);
        }

        w.Write(result.Uats.Count);
        foreach (var (id, uat) in result.Uats)
        {
            w.Write(id);
            w.Write(uat.Total);
            w.Write(uat.Weight);
            w.Write(uat.Measure.ByDepth.Length);
            foreach (var d in uat.Measure.ByDepth)
            {
                w.Write(d);
            }

            w.Write(uat.Measure.Any);
            w.Write(uat.Measure.Merged);
            w.Write(uat.Measure.Repaired);
        }

        w.Write(result.Passes);
        w.Write(result.Elapsed.Ticks);
        w.Write(result.PeakWorkingSet);
        w.Write(Magic);
    }

    /// <exception cref="InvalidDataException">The file is not a complete flood analysis of this format.</exception>
    public static StoredFloodResult Read(Stream stream)
    {
        using var r = new BinaryReader(stream, Encoding.UTF8, leaveOpen: true);
        try
        {
            if (r.ReadString() != Magic)
            {
                throw new InvalidDataException("Not a flood analysis cache file.");
            }

            var computedAt = new DateTimeOffset(r.ReadInt64(), TimeSpan.Zero);
            var inputs = new List<InputFile>();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                var source = r.ReadString();
                var url = r.ReadString();
                var sha = r.ReadString();
                inputs.Add(new InputFile(source, url, sha, r.ReadBoolean() ? r.ReadString() : null));
            }

            var floodCode = r.ReadInt16();
            var labels = ReadMap(r, r.ReadInt16, r.ReadString);
            var depths = ReadMap(r, r.ReadInt32, r.ReadByte);
            var catalog = new FloodZonesCatalog(floodCode, labels, depths, r.ReadInt32(), r.ReadInt32());

            var stats = new FloodScanStats();
            foreach (var (k, v) in ReadMap(r, r.ReadInt16, r.ReadInt32))
            {
                stats.RowsByCategory[k] = v;
            }

            ReadLongs(r, stats.AreasByDepth);
            ReadLongs(r, stats.PointsByDepth);
            stats.WithoutDepth = r.ReadInt32();
            stats.Empty = r.ReadInt32();
            foreach (var (k, v) in ReadMap(r, r.ReadDouble, r.ReadInt32))
            {
                stats.ReturnPeriods[k] = v;
            }

            ReadDates(r, stats.ValidFrom);
            ReadDates(r, stats.ValidTo);
            stats.LoadedOn = r.ReadBoolean() ? DateTime.FromBinary(r.ReadInt64()) : null;

            var tiles = new Dictionary<(int Z, int X, int Y), byte[]>();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                var key = (r.ReadInt32(), r.ReadInt32(), r.ReadInt32());
                tiles[key] = r.ReadBytes(r.ReadInt32());
            }

            var bounds = new double[r.ReadInt32()];
            for (var i = 0; i < bounds.Length; i++)
            {
                bounds[i] = r.ReadDouble();
            }

            var outlines = new Dictionary<byte, Geometry>();
            var reader = new WKBReader();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                var depth = r.ReadByte();
                var srid = r.ReadInt32();
                var geometry = reader.Read(r.ReadBytes(r.ReadInt32()));
                geometry.SRID = srid;
                outlines[depth] = geometry;
            }

            var uats = new Dictionary<string, FloodUatAreas>(StringComparer.Ordinal);
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                var id = r.ReadString();
                var total = r.ReadDouble();
                var weight = r.ReadDouble();
                var byDepth = new double[r.ReadInt32()];
                for (var d = 0; d < byDepth.Length; d++)
                {
                    byDepth[d] = r.ReadDouble();
                }

                uats[id] = new FloodUatAreas(total, new FloodMeasure(byDepth, r.ReadDouble(), r.ReadBoolean(), r.ReadInt32()), weight);
            }

            var result = new FloodZoneResult(catalog, stats, tiles, bounds, outlines, uats, r.ReadInt32(), TimeSpan.FromTicks(r.ReadInt64()), r.ReadInt64());
            if (r.ReadString() != Magic)
            {
                throw new InvalidDataException("The flood analysis cache file does not end where expected.");
            }

            return new StoredFloodResult(result, computedAt, inputs);
        }
        catch (EndOfStreamException ex)
        {
            throw new InvalidDataException("The flood analysis cache file is cut short.", ex);
        }
    }

    private static void WriteMap<TKey, TValue>(BinaryWriter w, IReadOnlyDictionary<TKey, TValue> map, Action<TKey> key, Action<TValue> value)
    {
        w.Write(map.Count);
        foreach (var (k, v) in map)
        {
            key(k);
            value(v);
        }
    }

    private static Dictionary<TKey, TValue> ReadMap<TKey, TValue>(BinaryReader r, Func<TKey> key, Func<TValue> value)
        where TKey : notnull
    {
        var count = r.ReadInt32();
        var map = new Dictionary<TKey, TValue>(count);
        for (var i = 0; i < count; i++)
        {
            var k = key();
            map[k] = value();
        }

        return map;
    }

    private static void WriteLongs(BinaryWriter w, long[] values)
    {
        w.Write(values.Length);
        foreach (var v in values)
        {
            w.Write(v);
        }
    }

    private static void ReadLongs(BinaryReader r, long[] into)
    {
        var count = r.ReadInt32();
        if (count != into.Length)
        {
            throw new InvalidDataException($"The flood analysis cache file has {count} depth counters, not {into.Length}.");
        }

        for (var i = 0; i < count; i++)
        {
            into[i] = r.ReadInt64();
        }
    }

    private static void WriteDates(BinaryWriter w, SortedSet<DateTime> dates)
    {
        w.Write(dates.Count);
        foreach (var d in dates)
        {
            w.Write(d.ToBinary());
        }
    }

    private static void ReadDates(BinaryReader r, SortedSet<DateTime> into)
    {
        for (var i = r.ReadInt32(); i > 0; i--)
        {
            into.Add(DateTime.FromBinary(r.ReadInt64()));
        }
    }
}
