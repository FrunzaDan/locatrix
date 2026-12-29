using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Formats.Shapefile;

/// <summary>One record of a shapefile: its geometry (null for a null shape) and its attribute row, values trimmed (empty = null).</summary>
public sealed record ShapeRecord(int Number, Geometry? Geometry, IReadOnlyDictionary<string, string?> Attributes);

/// <summary>A field of the attribute table (dBASE): name, type letter (C, N, F, D, L) and length.</summary>
public sealed record DbfField(string Name, char Type, int Length);

/// <summary>
/// Reads an Esri shapefile (ESRI Shapefile Technical Description, July 1998) and its dBASE attribute table in one
/// forward pass, a record at a time, so a file of hundreds of megabytes is never held in memory: points, groups of points,
/// polylines and polygons, with their Z and M variants read as two-dimensional. Coordinates are those of the file (its .prj says
/// which system); polygon rings are grouped as the format says: clockwise rings are shells, the others holes of the
/// shell that holds them.
/// </summary>
public static class ShapefileReader
{
    private const int NullShape = 0;
    private const int PointShape = 1;
    private const int PolyLineShape = 3;
    private const int PolygonShape = 5;
    private const int MultiPointShape = 8;

    /// <summary>The records of the shapefile <paramref name="name"/> (without extension) inside a zip archive.</summary>
    /// <remarks>The .cpg file names the attribute encoding; without one the table is read as UTF-8.</remarks>
    public static IEnumerable<ShapeRecord> ReadZip(Stream zip, string name, GeometryFactory factory)
    {
        ArgumentNullException.ThrowIfNull(zip);
        using var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);
        var shp = Entry(archive, name, ".shp") ?? throw new InvalidDataException($"The archive has no {name}.shp.");
        var dbf = Entry(archive, name, ".dbf") ?? throw new InvalidDataException($"The archive has no {name}.dbf.");
        var encoding = Encoding.UTF8;
        if (Entry(archive, name, ".cpg") is { } cpg)
        {
            using var reader = new StreamReader(cpg.Open());
            encoding = EncodingOf(reader.ReadToEnd());
        }

        // Entries are inflated one after the other: the attribute table first (small), then the shapes streamed.
        var rows = new List<Dictionary<string, string?>>();
        using (var dbfStream = new BufferedStream(dbf.Open(), 1 << 16))
        {
            foreach (var row in ReadDbf(dbfStream, encoding, out _))
            {
                rows.Add(row);
            }
        }

        using var shpStream = new BufferedStream(shp.Open(), 1 << 16);
        var i = 0;
        foreach (var (number, geometry) in ReadShapes(shpStream, factory))
        {
            if (i >= rows.Count)
            {
                throw new InvalidDataException($"{name}.shp has more records than {name}.dbf ({rows.Count}).");
            }

            yield return new ShapeRecord(number, geometry, rows[i]);
            rows[i] = null!; // released as soon as it is read
            i++;
        }

        if (i != rows.Count)
        {
            throw new InvalidDataException($"{name}.shp has {i} records, {name}.dbf {rows.Count}.");
        }
    }

    /// <summary>The encoding a .cpg file names (UTF-8 unless it names another code page .NET knows).</summary>
    public static Encoding EncodingOf(string cpg)
    {
        var text = (cpg ?? "").Trim();
        if (text.Length == 0 || text.Replace("-", "", StringComparison.Ordinal).Equals("UTF8", StringComparison.OrdinalIgnoreCase))
        {
            return Encoding.UTF8;
        }

        try
        {
            return int.TryParse(text, out var page) ? Encoding.GetEncoding(page) : Encoding.GetEncoding(text);
        }
        catch (ArgumentException)
        {
            throw new InvalidDataException($"Unknown attribute encoding '{text}' in the .cpg file.");
        }
    }

    /// <summary>The shapes of a .shp stream, read forward: (record number, geometry or null).</summary>
    public static IEnumerable<(int Number, Geometry? Geometry)> ReadShapes(Stream shp, GeometryFactory factory)
    {
        ArgumentNullException.ThrowIfNull(shp);
        ArgumentNullException.ThrowIfNull(factory);
        var header = new byte[100];
        shp.ReadExactly(header);
        if (BinaryPrimitives.ReadInt32BigEndian(header) != 9994)
        {
            throw new InvalidDataException("Not a shapefile (file code is not 9994).");
        }

        var fileBytes = BinaryPrimitives.ReadInt32BigEndian(header.AsSpan(24)) * 2L;
        long read = 100;
        var recordHeader = new byte[8];
        var content = new byte[1 << 16];
        while (read < fileBytes)
        {
            if (shp.ReadAtLeast(recordHeader, 8, throwOnEndOfStream: false) < 8)
            {
                break;
            }

            var number = BinaryPrimitives.ReadInt32BigEndian(recordHeader);
            var length = BinaryPrimitives.ReadInt32BigEndian(recordHeader.AsSpan(4)) * 2;
            if (length < 4)
            {
                throw new InvalidDataException($"Shapefile record {number} has a length of {length} bytes.");
            }

            if (content.Length < length)
            {
                content = new byte[Math.Max(length, content.Length * 2)];
            }

            shp.ReadExactly(content, 0, length);
            read += 8 + length;
            yield return (number, Shape(content.AsSpan(0, length), factory, number));
        }
    }

    /// <summary>One record's content (shape type first) as a geometry; Z and M values are skipped.</summary>
    public static Geometry? Shape(ReadOnlySpan<byte> content, GeometryFactory factory, int number = 0)
    {
        ArgumentNullException.ThrowIfNull(factory);
        var type = BinaryPrimitives.ReadInt32LittleEndian(content);
        var baseType = type switch
        {
            11 or 21 => PointShape,
            13 or 23 => PolyLineShape,
            15 or 25 => PolygonShape,
            18 or 28 => MultiPointShape,
            _ => type,
        };
        switch (baseType)
        {
            case NullShape:
                return null;
            case PointShape:
                return factory.CreatePoint(new Coordinate(Double(content, 4), Double(content, 12)));
            case MultiPointShape:
                var count = BinaryPrimitives.ReadInt32LittleEndian(content[36..]);
                if (count < 1 || 40 + (16L * count) > content.Length)
                {
                    throw new InvalidDataException($"Shapefile record {number}: {count} points do not fit its length.");
                }

                var points = new Point[count];
                for (var p = 0; p < count; p++)
                {
                    points[p] = factory.CreatePoint(new Coordinate(Double(content, 40 + (16 * p)), Double(content, 48 + (16 * p))));
                }

                return factory.CreateMultiPoint(points);
            case PolyLineShape:
            case PolygonShape:
                var numParts = BinaryPrimitives.ReadInt32LittleEndian(content[36..]);
                var numPoints = BinaryPrimitives.ReadInt32LittleEndian(content[40..]);
                var partsAt = 44;
                var pointsAt = partsAt + (4 * numParts);
                if (numParts < 1 || numPoints < 1 || pointsAt + (16L * numPoints) > content.Length)
                {
                    throw new InvalidDataException($"Shapefile record {number}: {numParts} parts and {numPoints} points do not fit its length.");
                }

                var parts = new List<Coordinate[]>(numParts);
                for (var p = 0; p < numParts; p++)
                {
                    var start = BinaryPrimitives.ReadInt32LittleEndian(content[(partsAt + (4 * p))..]);
                    var end = p + 1 < numParts ? BinaryPrimitives.ReadInt32LittleEndian(content[(partsAt + (4 * (p + 1)))..]) : numPoints;
                    if (start < 0 || end > numPoints || end < start)
                    {
                        throw new InvalidDataException($"Shapefile record {number}: part {p} runs from {start} to {end} of {numPoints} points.");
                    }

                    var coordinates = new Coordinate[end - start];
                    for (var k = start; k < end; k++)
                    {
                        coordinates[k - start] = new Coordinate(Double(content, pointsAt + (16 * k)), Double(content, pointsAt + (16 * k) + 8));
                    }

                    parts.Add(coordinates);
                }

                return baseType == PolyLineShape ? Lines(parts, factory) : Polygons(parts, factory);
            default:
                throw new NotSupportedException($"Shapefile record {number}: shape type {type} is not supported.");
        }
    }

    /// <summary>The rows of a dBASE III table (.dbf), read forward; deleted rows are returned too (the shapes keep their places).</summary>
    public static IEnumerable<Dictionary<string, string?>> ReadDbf(Stream dbf, Encoding encoding, out IReadOnlyList<DbfField> fields)
    {
        ArgumentNullException.ThrowIfNull(dbf);
        ArgumentNullException.ThrowIfNull(encoding);
        var header = new byte[32];
        dbf.ReadExactly(header);
        var count = BinaryPrimitives.ReadInt32LittleEndian(header.AsSpan(4));
        var headerLength = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(8));
        var recordLength = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(10));
        var list = new List<DbfField>();
        var readBytes = 32;
        var descriptor = new byte[32];
        while (true)
        {
            dbf.ReadExactly(descriptor, 0, 1);
            readBytes++;
            if (descriptor[0] == 0x0D)
            {
                break;
            }

            dbf.ReadExactly(descriptor, 1, 31);
            readBytes += 31;
            var nameLength = Array.IndexOf(descriptor, (byte)0, 0, 11);
            var name = Encoding.ASCII.GetString(descriptor, 0, nameLength < 0 ? 11 : nameLength);
            list.Add(new DbfField(name, (char)descriptor[11], descriptor[16]));
        }

        if (list.Sum(f => f.Length) + 1 != recordLength)
        {
            throw new InvalidDataException($"dBASE fields add up to {list.Sum(f => f.Length) + 1} bytes, the header says {recordLength}.");
        }

        if (headerLength > readBytes)
        {
            dbf.ReadExactly(new byte[headerLength - readBytes]);
        }

        fields = list;
        return Rows(dbf, encoding, list, count, recordLength);
    }

    private static IEnumerable<Dictionary<string, string?>> Rows(Stream dbf, Encoding encoding, List<DbfField> fields, int count, int recordLength)
    {
        var record = new byte[recordLength];
        for (var r = 0; r < count; r++)
        {
            dbf.ReadExactly(record);
            var row = new Dictionary<string, string?>(fields.Count, StringComparer.Ordinal);
            var at = 1;
            foreach (var field in fields)
            {
                var text = encoding.GetString(record, at, field.Length).Trim('\0', ' ');
                row[field.Name] = text.Length == 0 ? null : text;
                at += field.Length;
            }

            yield return row;
        }
    }

    private static Geometry Lines(List<Coordinate[]> parts, GeometryFactory factory)
    {
        var lines = parts.Where(p => p.Length >= 2).Select(factory.CreateLineString).ToArray();
        return lines.Length == 1 ? lines[0] : factory.CreateMultiLineString(lines);
    }

    private static Geometry Polygons(List<Coordinate[]> parts, GeometryFactory factory)
    {
        var shells = new List<(LinearRing Shell, List<LinearRing> Holes)>();
        var holes = new List<LinearRing>();
        foreach (var part in parts.Where(p => p.Length >= 4))
        {
            var ring = factory.CreateLinearRing(Closed(part));
            // Shapefile shells run clockwise (y up); NTS's IsCCW tells the other way round.
            if (!NetTopologySuite.Algorithm.Orientation.IsCCW(ring.CoordinateSequence))
            {
                shells.Add((ring, []));
            }
            else
            {
                holes.Add(ring);
            }
        }

        foreach (var hole in holes)
        {
            var point = hole.Coordinates[0];
            var owner = shells.FindIndex(s => factory.CreatePolygon(s.Shell).Contains(factory.CreatePoint(point)));
            if (owner >= 0)
            {
                shells[owner].Holes.Add(hole);
            }
            else
            {
                // A hole outside every shell: the file's orientation is off; keep the ring as an area of its own.
                shells.Add(((LinearRing)hole.Reverse(), []));
            }
        }

        var polygons = shells.Select(s => factory.CreatePolygon(s.Shell, [.. s.Holes])).ToArray();
        return polygons.Length == 1 ? polygons[0] : factory.CreateMultiPolygon(polygons);
    }

    private static Coordinate[] Closed(Coordinate[] ring) =>
        ring[0].Equals2D(ring[^1]) ? ring : [.. ring, ring[0].Copy()];

    private static double Double(ReadOnlySpan<byte> content, int at) => BinaryPrimitives.ReadDoubleLittleEndian(content[at..]);

    private static ZipArchiveEntry? Entry(ZipArchive archive, string name, string extension) =>
        archive.Entries.FirstOrDefault(e => e.Name.Equals(name + extension, StringComparison.OrdinalIgnoreCase));
}
