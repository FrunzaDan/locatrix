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
/// Reads the single feature table of an OGC GeoPackage (a SQLite file). Geometry blobs are a GeoPackage header
/// (magic "GP", version, flags, SRS id, optional envelope) followed by standard WKB.
/// </summary>
public static class GeoPackageReader
{
    public static GeoPackageTable ReadFeatures(string path, IReadOnlyList<string> columns)
    {
        var builder = new SqliteConnectionStringBuilder { DataSource = path, Mode = SqliteOpenMode.ReadOnly, Pooling = false };
        using var connection = new SqliteConnection(builder.ToString());
        connection.Open();

        var tables = new List<(string Table, string Column, int Srs, string? LastChange)>();
        using (var cmd = connection.CreateCommand())
        {
            cmd.CommandText = """
                SELECT c.table_name, g.column_name, g.srs_id, c.last_change
                FROM gpkg_contents c JOIN gpkg_geometry_columns g ON g.table_name = c.table_name
                WHERE c.data_type = 'features'
                """;
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                tables.Add((reader.GetString(0), reader.GetString(1), reader.GetInt32(2), reader.IsDBNull(3) ? null : reader.GetString(3)));
            }
        }

        if (tables.Count != 1)
        {
            throw new InvalidDataException($"Expected one feature table in the GeoPackage, found {tables.Count}.");
        }

        var (table, geometryColumn, srs, lastChange) = tables[0];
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

        var rows = new List<GeoPackageRow>();
        var wkb = new WKBReader();
        using (var cmd = connection.CreateCommand())
        {
            cmd.CommandText = $"SELECT {string.Join(", ", columns.Select(Quote))}, {Quote(geometryColumn)} FROM {Quote(table)} ORDER BY rowid";
            using var reader = cmd.ExecuteReader();
            while (reader.Read())
            {
                var attributes = new Dictionary<string, string?>(StringComparer.Ordinal);
                for (var i = 0; i < columns.Count; i++)
                {
                    attributes[columns[i]] = reader.IsDBNull(i) ? null : Convert.ToString(reader.GetValue(i), CultureInfo.InvariantCulture);
                }

                var blob = reader.IsDBNull(columns.Count) ? null : (byte[])reader.GetValue(columns.Count);
                rows.Add(new GeoPackageRow(attributes, blob is null ? null : ParseGeometry(blob, wkb)));
            }
        }

        return new GeoPackageTable(table, srs, lastChange, rows);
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
