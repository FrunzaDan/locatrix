using System.Buffers.Binary;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Tiles;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.PointCounts;

/// <summary>
/// Reads the features of a published point overlay for a count (ADR-0045): from its GeoJSON file, or, when the overlay is
/// tiled, from the tiles of its deepest zoom, where every point lies in exactly one tile (<see cref="VectorTiler"/>): a
/// large layer's GeoJSON may hold only an overview. Only the properties are read; a count needs no geometry.
/// </summary>
public static class PointCountOverlayReader
{
    /// <param name="read">Reads a published file (relative path), null when it does not exist.</param>
    public static IReadOnlyList<IReadOnlyDictionary<string, object?>> Read(OverlayInfo overlay, Func<string, byte[]?> read)
    {
        ArgumentNullException.ThrowIfNull(overlay);
        ArgumentNullException.ThrowIfNull(read);
        if (overlay.Geometry != OverlayGeometry.Point)
        {
            throw new InvalidDataException($"Overlay {overlay.Id} is a {overlay.Geometry} layer; only points are counted.");
        }

        if (overlay.Tiles is { } tiles)
        {
            var archive = read(tiles.Path) ?? throw new InvalidDataException($"The tiles of overlay {overlay.Id} ({tiles.Path}) are not published.");
            return FromTiles(archive, tiles.Layer, tiles.MaxZoom);
        }

        var geojson = read(overlay.Path) ?? throw new InvalidDataException($"Overlay {overlay.Id} ({overlay.Path}) is not published.");
        return FromGeoJson(geojson);
    }

    /// <summary>Each feature's properties from an RFC 7946 FeatureCollection: strings, doubles, null.</summary>
    public static List<IReadOnlyDictionary<string, object?>> FromGeoJson(byte[] geojson)
    {
        using var doc = JsonDocument.Parse(geojson);
        PublishedFileVersion.Check(doc.RootElement, "an overlay GeoJSON");
        var features = new List<IReadOnlyDictionary<string, object?>>();
        foreach (var feature in doc.RootElement.GetProperty("features").EnumerateArray())
        {
            var properties = new Dictionary<string, object?>(StringComparer.Ordinal);
            if (feature.TryGetProperty("properties", out var p) && p.ValueKind == JsonValueKind.Object)
            {
                foreach (var property in p.EnumerateObject())
                {
                    properties[property.Name] = property.Value.ValueKind switch
                    {
                        JsonValueKind.String => property.Value.GetString(),
                        JsonValueKind.Number => property.Value.GetDouble(),
                        JsonValueKind.True => "true",
                        JsonValueKind.False => "false",
                        _ => null,
                    };
                }
            }

            features.Add(properties);
        }

        return features;
    }

    /// <summary>
    /// Each feature's properties from the tiles of zoom <paramref name="zoom"/> of a PMTiles v3 archive of MVT tiles, layer
    /// <paramref name="layer"/>; a feature id seen twice (a tile written for two ids) is read once.
    /// </summary>
    public static List<IReadOnlyDictionary<string, object?>> FromTiles(byte[] archive, string layer, int zoom)
    {
        ArgumentNullException.ThrowIfNull(archive);
        var header = PmTilesReader.ReadHeader(archive);
        if (header.TileType != PmTilesReader.TileTypeMvt)
        {
            throw new InvalidDataException("The archive does not hold vector (MVT) tiles.");
        }

        var first = ((1UL << (2 * zoom)) - 1) / 3;
        var last = ((1UL << (2 * (zoom + 1))) - 1) / 3;
        var entries = new List<PmTilesEntry>();
        Collect(archive, header, header.RootOffset, header.RootLength, first, last, entries);

        var features = new List<IReadOnlyDictionary<string, object?>>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in entries.DistinctBy(e => e.Offset))
        {
            var bytes = archive.AsSpan(checked((int)(header.DataOffset + entry.Offset)), checked((int)entry.Length)).ToArray();
            foreach (var feature in MvtProperties(PmTilesReader.Decompress(bytes, header.TileCompression), layer))
            {
                if (feature.GetValueOrDefault("id") is not string id || seen.Add(id))
                {
                    features.Add(feature);
                }
            }
        }

        return features;
    }

    private static void Collect(byte[] archive, PmTilesHeader header, ulong offset, ulong length, ulong first, ulong last, List<PmTilesEntry> entries)
    {
        var directory = PmTilesReader.DecodeDirectory(PmTilesReader.Decompress(
            archive.AsSpan(checked((int)offset), checked((int)length)).ToArray(), header.InternalCompression));
        foreach (var entry in directory)
        {
            if (entry.RunLength == 0)
            {
                Collect(archive, header, header.LeavesOffset + entry.Offset, entry.Length, first, last, entries);
            }
            else if (entry.TileId + entry.RunLength > first && entry.TileId < last)
            {
                entries.Add(entry);
            }
        }
    }

    /// <summary>The tag values of every feature of one layer of an MVT tile (Mapbox Vector Tile 2.1): strings and numbers.</summary>
    public static List<Dictionary<string, object?>> MvtProperties(byte[] tile, string layerName)
    {
        ArgumentNullException.ThrowIfNull(tile);
        var result = new List<Dictionary<string, object?>>();
        var reader = new ProtoReader(tile);
        while (reader.Next(out var field, out var wire))
        {
            if (field == 3 && wire == 2)
            {
                ReadLayer(reader.Bytes(), layerName, result);
            }
            else
            {
                reader.Skip(wire);
            }
        }

        return result;
    }

    private static void ReadLayer(ReadOnlyMemory<byte> layer, string layerName, List<Dictionary<string, object?>> result)
    {
        string? name = null;
        var keys = new List<string>();
        var values = new List<object?>();
        var features = new List<List<ulong>>();
        var reader = new ProtoReader(layer);
        while (reader.Next(out var field, out var wire))
        {
            switch (field, wire)
            {
                case (1, 2):
                    name = Encoding.UTF8.GetString(reader.Bytes().Span);
                    break;
                case (2, 2):
                    features.Add(FeatureTags(reader.Bytes()));
                    break;
                case (3, 2):
                    keys.Add(Encoding.UTF8.GetString(reader.Bytes().Span));
                    break;
                case (4, 2):
                    values.Add(Value(reader.Bytes()));
                    break;
                default:
                    reader.Skip(wire);
                    break;
            }
        }

        if (name != layerName)
        {
            return;
        }

        foreach (var tags in features)
        {
            var properties = new Dictionary<string, object?>(StringComparer.Ordinal);
            for (var i = 0; i + 1 < tags.Count; i += 2)
            {
                properties[keys[checked((int)tags[i])]] = values[checked((int)tags[i + 1])];
            }

            result.Add(properties);
        }
    }

    private static List<ulong> FeatureTags(ReadOnlyMemory<byte> feature)
    {
        var tags = new List<ulong>();
        var reader = new ProtoReader(feature);
        while (reader.Next(out var field, out var wire))
        {
            if (field == 2 && wire == 2)
            {
                var packed = new ProtoReader(reader.Bytes());
                while (!packed.End)
                {
                    tags.Add(packed.Varint());
                }
            }
            else
            {
                reader.Skip(wire);
            }
        }

        return tags;
    }

    private static object? Value(ReadOnlyMemory<byte> value)
    {
        var reader = new ProtoReader(value);
        object? result = null;
        while (reader.Next(out var field, out var wire))
        {
            result = (field, wire) switch
            {
                (1, 2) => Encoding.UTF8.GetString(reader.Bytes().Span),
                (2, 5) => (double)BinaryPrimitives.ReadSingleLittleEndian(reader.Fixed(4).Span),
                (3, 1) => BinaryPrimitives.ReadDoubleLittleEndian(reader.Fixed(8).Span),
                (4, 0) => (double)(long)reader.Varint(),
                (5, 0) => (double)reader.Varint(),
                (6, 0) => (double)ZigZag(reader.Varint()),
                (7, 0) => reader.Varint() != 0 ? "true" : "false",
                _ => Skipped(reader, wire),
            };
        }

        return result;
    }

    private static object? Skipped(ProtoReader reader, int wire)
    {
        reader.Skip(wire);
        return null;
    }

    private static long ZigZag(ulong v) => (long)(v >> 1) ^ -(long)(v & 1);

    /// <summary>The few protobuf reads MVT needs.</summary>
    private sealed class ProtoReader(ReadOnlyMemory<byte> data)
    {
        private int pos;

        public bool End => pos >= data.Length;

        public bool Next(out int field, out int wire)
        {
            if (End)
            {
                field = wire = 0;
                return false;
            }

            var key = Varint();
            field = (int)(key >> 3);
            wire = (int)(key & 7);
            return true;
        }

        public ulong Varint()
        {
            ulong value = 0;
            for (var shift = 0; shift < 64; shift += 7)
            {
                var b = data.Span[pos++];
                value |= (ulong)(b & 0x7F) << shift;
                if (b < 0x80)
                {
                    return value;
                }
            }

            throw new InvalidDataException("A protobuf varint is too long.");
        }

        public ReadOnlyMemory<byte> Bytes()
        {
            var length = checked((int)Varint());
            var bytes = data.Slice(pos, length);
            pos += length;
            return bytes;
        }

        public ReadOnlyMemory<byte> Fixed(int length)
        {
            var bytes = data.Slice(pos, length);
            pos += length;
            return bytes;
        }

        public void Skip(int wire)
        {
            switch (wire)
            {
                case 0:
                    Varint();
                    break;
                case 1:
                    pos += 8;
                    break;
                case 2:
                    Bytes();
                    break;
                case 5:
                    pos += 4;
                    break;
                default:
                    throw new InvalidDataException($"Protobuf wire type {wire} is not supported.");
            }
        }
    }
}
