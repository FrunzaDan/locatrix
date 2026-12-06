using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;

namespace Locatrix.BusinessLogic.Core.Formats.Shapefile;

/// <summary>
/// The attribute table (dBASE III, .dbf) of a shapefile read on its own, forward and a row at a time, decoding only the
/// columns asked for (ADR-0049): a layer that carries its place code per row (APIA's SIRUTA) needs no geometry, so a
/// 1.6 GB zip is reduced by inflating its .dbf member alone, never its .shp. Deleted rows (flag '*') are skipped and
/// counted in <see cref="DeletedRows"/>.
/// </summary>
public sealed class DbfTable : IDisposable
{
    private readonly Stream _stream;
    private readonly ZipArchive? _archive;
    private readonly int _recordLength;
    private bool _read;

    private DbfTable(Stream stream, ZipArchive? archive, string name, Encoding encoding)
    {
        _stream = stream;
        _archive = archive;
        Name = name;
        Encoding = encoding;
        var header = new byte[32];
        stream.ReadExactly(header);
        Count = BinaryPrimitives.ReadUInt32LittleEndian(header.AsSpan(4));
        var headerLength = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(8));
        _recordLength = BinaryPrimitives.ReadUInt16LittleEndian(header.AsSpan(10));
        var fields = new List<DbfField>();
        var readBytes = 32;
        var descriptor = new byte[32];
        while (true)
        {
            stream.ReadExactly(descriptor, 0, 1);
            readBytes++;
            if (descriptor[0] == 0x0D)
            {
                break;
            }

            stream.ReadExactly(descriptor, 1, 31);
            readBytes += 31;
            var nameLength = Array.IndexOf(descriptor, (byte)0, 0, 11);
            fields.Add(new DbfField(Encoding.ASCII.GetString(descriptor, 0, nameLength < 0 ? 11 : nameLength), (char)descriptor[11], descriptor[16]));
        }

        if (fields.Sum(f => f.Length) + 1 != _recordLength)
        {
            throw new InvalidDataException($"{name}: dBASE fields add up to {fields.Sum(f => f.Length) + 1} bytes, the header says {_recordLength}.");
        }

        if (headerLength > readBytes)
        {
            stream.ReadExactly(new byte[headerLength - readBytes]);
        }

        Fields = fields;
    }

    /// <summary>The table's file name (the zip member's, or the name given).</summary>
    public string Name { get; }

    public Encoding Encoding { get; }

    public IReadOnlyList<DbfField> Fields { get; }

    /// <summary>Rows the header announces, deleted ones included.</summary>
    public long Count { get; }

    /// <summary>Rows flagged deleted, skipped by <see cref="Rows"/> (known once the rows have been read).</summary>
    public long DeletedRows { get; private set; }

    /// <summary>
    /// Opens the .dbf member of a shapefile zip (the one named <paramref name="name"/>.dbf, or the only .dbf when no name is
    /// given) as a stream, with the encoding its .cpg names (UTF-8 without one). Only the zip's central directory and the
    /// .dbf member are read; <paramref name="zip"/> must be seekable and stays open.
    /// </summary>
    public static DbfTable OpenZip(Stream zip, string? name = null)
    {
        ArgumentNullException.ThrowIfNull(zip);
        var archive = new ZipArchive(zip, ZipArchiveMode.Read, leaveOpen: true);
        try
        {
            var tables = archive.Entries.Where(e => e.Name.EndsWith(".dbf", StringComparison.OrdinalIgnoreCase)
                && (name is null || Path.GetFileNameWithoutExtension(e.Name).Equals(name, StringComparison.OrdinalIgnoreCase))).ToList();
            if (tables.Count != 1)
            {
                throw new InvalidDataException(
                    $"The archive has {tables.Count} .dbf files{(name is null ? "" : $" named {name}")}: {string.Join(", ", archive.Entries.Select(e => e.FullName))}.");
            }

            var dbf = tables[0];
            var stem = dbf.FullName[..^4];
            var encoding = Encoding.UTF8;
            if (archive.Entries.FirstOrDefault(e => e.FullName.Equals(stem + ".cpg", StringComparison.OrdinalIgnoreCase)) is { } cpg)
            {
                using var reader = new StreamReader(cpg.Open());
                encoding = ShapefileReader.EncodingOf(reader.ReadToEnd());
            }

            return new DbfTable(new BufferedStream(dbf.Open(), 1 << 20), archive, dbf.Name, encoding);
        }
        catch
        {
            archive.Dispose();
            throw;
        }
    }

    /// <summary>A .dbf stream read on its own (for tests and loose files); the stream is disposed with the table.</summary>
    public static DbfTable Open(Stream dbf, Encoding encoding, string name = "table.dbf")
    {
        ArgumentNullException.ThrowIfNull(dbf);
        ArgumentNullException.ThrowIfNull(encoding);
        return new DbfTable(dbf, null, name, encoding);
    }

    /// <summary>
    /// The rows that are not deleted, read forward once: the values of <paramref name="columns"/> in that order, trimmed,
    /// null when blank. A column the table does not have stops the read (the source's schema changed).
    /// </summary>
    public IEnumerable<string?[]> Rows(IReadOnlyList<string> columns)
    {
        ArgumentNullException.ThrowIfNull(columns);
        if (_read)
        {
            throw new InvalidOperationException($"{Name} is read forward once.");
        }

        _read = true;
        var at = new (int Offset, int Length)[columns.Count];
        for (var c = 0; c < columns.Count; c++)
        {
            var offset = 1;
            var found = false;
            foreach (var field in Fields)
            {
                if (field.Name.Equals(columns[c], StringComparison.OrdinalIgnoreCase))
                {
                    at[c] = (offset, field.Length);
                    found = true;
                    break;
                }

                offset += field.Length;
            }

            if (!found)
            {
                throw new InvalidDataException($"{Name} has no column '{columns[c]}' (columns: {string.Join(", ", Fields.Select(f => f.Name))}).");
            }
        }

        return Read(at);
    }

    private IEnumerable<string?[]> Read((int Offset, int Length)[] at)
    {
        var record = new byte[_recordLength];
        for (long r = 0; r < Count; r++)
        {
            _stream.ReadExactly(record);
            if (record[0] == (byte)'*')
            {
                DeletedRows++;
                continue;
            }

            var row = new string?[at.Length];
            for (var c = 0; c < at.Length; c++)
            {
                var span = record.AsSpan(at[c].Offset, at[c].Length).Trim((byte)' ').Trim((byte)0);
                row[c] = span.IsEmpty ? null : Encoding.GetString(span);
            }

            yield return row;
        }
    }

    public void Dispose()
    {
        _stream.Dispose();
        _archive?.Dispose();
    }
}
