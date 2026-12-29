using System.Buffers.Binary;
using System.Globalization;
using Microsoft.Data.Sqlite;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Core.Formats;

/// <summary>A feature table of a GeoPackage: its SRS, the date it last changed and its rows.</summary>
public sealed record GeoPackageTable(string Name, int SrsId, string? LastChange, IReadOnlyList<GeoPackageRow> Rows);

public sealed record GeoPackageRow(IReadOnlyDictionary<string, string?> Attributes, Geometry? Geometry);

/// <summary>
/// Reads the feature tables of an OGC GeoPackage (a SQLite file). Geometry blobs are a GeoPackage header
/// (magic "GP", version, flags, SRS id, optional envelope) followed by standard WKB.
/// </summary>
public static class GeoPackageReader
{
    /// <summary>The only feature table of the file, read whole; throws when there are several (<see cref="StreamFeatures"/> reads one of them).</summary>
    public static GeoPackageTable ReadFeatures(string path, IReadOnlyList<string> columns) =>
        FeatureTables(path) is [var (name, srs, lastChange)]
            ? new GeoPackageTable(name, srs, lastChange, [.. StreamFeatures(path, name, columns)])
            : throw new InvalidDataException($"Expected one feature table in the GeoPackage, found {FeatureTables(path).Count}.");

    /// <summary>The feature tables of the file: name, spatial reference system and the date of the last change.</summary>
    public static IReadOnlyList<(string Name, int SrsId, string? LastChange)> FeatureTables(string path)
    {
        using var connection = Open(path);
        using var cmd = connection.CreateCommand();
        cmd.CommandText = """
            SELECT c.table_name, g.srs_id, c.last_change
            FROM gpkg_contents c JOIN gpkg_geometry_columns g ON g.table_name = c.table_name
            WHERE c.data_type = 'features'
            """;
        using var reader = cmd.ExecuteReader();
        var tables = new List<(string, int, string?)>();
        while (reader.Read())
        {
            tables.Add((reader.GetString(0), reader.GetInt32(1), reader.IsDBNull(2) ? null : reader.GetString(2)));
        }

        return tables;
    }

    /// <summary>The rows of one feature table, one at a time, so a file of hundreds of megabytes is never in memory whole.</summary>
    public static IEnumerable<GeoPackageRow> StreamFeatures(string path, string table, IReadOnlyList<string> columns)
    {
        using var connection = Open(path);
        string geometryColumn;
        using (var cmd = connection.CreateCommand())
        {
            cmd.CommandText = "SELECT column_name FROM gpkg_geometry_columns WHERE table_name = $table";
            cmd.Parameters.AddWithValue("$table", table);
            geometryColumn = cmd.ExecuteScalar() as string ?? throw new InvalidDataException($"The GeoPackage has no feature table {table}.");
        }

        var available = new HashSet<string>(StringComparer.Ordinal);
        using (var cmd = connection.CreateCommand())
        {
            cmd.CommandText = $"SELECT name FROM pragma_table_info('{table.Replace("'", "''", StringComparison.Ordinal)}')";
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                available.Add(reader.GetString(0));
            }
        }

        var missing = columns.Where(c => !available.Contains(c)).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"GeoPackage table {table} has no column(s) {string.Join(", ", missing)}; the source schema changed.");
        }

        var wkb = new WKBReader();
        using var select = connection.CreateCommand();
        select.CommandText = $"SELECT {string.Join(", ", columns.Append(geometryColumn).Select(Quote))} FROM {Quote(table)} ORDER BY rowid";
        using var rows = select.ExecuteReader();
        while (rows.Read())
        {
            var attributes = new Dictionary<string, string?>(StringComparer.Ordinal);
            for (var i = 0; i < columns.Count; i++)
            {
                attributes[columns[i]] = rows.IsDBNull(i) ? null : Convert.ToString(rows.GetValue(i), CultureInfo.InvariantCulture);
            }

            var blob = rows.IsDBNull(columns.Count) ? null : (byte[])rows.GetValue(columns.Count);
            yield return new GeoPackageRow(attributes, blob is null ? null : ParseGeometry(blob, wkb));
        }
    }

    private static SqliteConnection Open(string path)
    {
        var builder = new SqliteConnectionStringBuilder { DataSource = path, Mode = SqliteOpenMode.ReadOnly, Pooling = false };
        var connection = new SqliteConnection(builder.ToString());
        connection.Open();
        return connection;
    }

    /// <summary>Parses a GeoPackage geometry blob; null for an empty geometry.</summary>
    public static Geometry? ParseGeometry(byte[] blob, WKBReader? reader = null)
    {
        if (blob.Length < 8 || blob[0] != (byte)'G' || blob[1] != (byte)'P')
        {
            throw new InvalidDataException("Not a GeoPackage geometry blob.");
        }

        var flags = blob[3];
        var envelopeBytes = ((flags >> 1) & 0b111) switch
        {
            0 => 0,
            1 => 32,
            2 or 3 => 48,
            4 => 64,
            var code => throw new InvalidDataException($"Invalid GeoPackage envelope code {code}."),
        };
        var empty = (flags & 0b1_0000) != 0;
        if (empty)
        {
            return null;
        }

        var srs = (flags & 1) == 1 ? BinaryPrimitives.ReadInt32LittleEndian(blob.AsSpan(4)) : BinaryPrimitives.ReadInt32BigEndian(blob.AsSpan(4));
        var geometry = (reader ?? new WKBReader()).Read(blob.AsSpan(8 + envelopeBytes).ToArray());
        geometry.SRID = srs;
        return geometry;
    }

    private static string Quote(string identifier) => "\"" + identifier.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
}
