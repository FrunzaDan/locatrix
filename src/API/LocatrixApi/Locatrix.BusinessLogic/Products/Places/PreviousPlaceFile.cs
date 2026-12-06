using System.Text.Json;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>One dataset's entry in a published place file: its version, its exact bytes and its indicators' ids.</summary>
public sealed record PreviousEntry(string Version, byte[] Bytes, IReadOnlyList<string> IndicatorIds);

/// <summary>
/// What an incremental run takes from a published place file (ADR-0037, incremental amendment): its version, population
/// band and neighbours, and the entries of the datasets it copies, each as the bytes it was written with (the entries are
/// written raw and compact, so the bytes are what serializing the entry again would give).
/// </summary>
public sealed record PreviousPlaceFile(string Version, PopulationBand? Band, IReadOnlyList<string> Neighbours, IReadOnlyDictionary<string, PreviousEntry> Entries)
{
    private static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web);

    /// <summary>
    /// Reads a place file, keeping the entries of <paramref name="keep"/>; null when it is damaged, incomplete or of
    /// another contract version than the current (ADR-0063: it is then recomputed, never copied from).
    /// </summary>
    public static PreviousPlaceFile? Read(byte[] file, IReadOnlySet<string> keep)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(keep);
        try
        {
            var reader = new Utf8JsonReader(file);
            if (!reader.Read() || reader.TokenType != JsonTokenType.StartObject)
            {
                return null;
            }

            string? version = null;
            var current = false;
            PlacePeers? peers = null;
            List<string>? neighbours = null;
            Dictionary<string, PreviousEntry>? entries = null;
            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                if (reader.ValueTextEquals("version"u8))
                {
                    reader.Read();
                    version = reader.GetString();
                }
                else if (reader.ValueTextEquals("schemaVersion"u8))
                {
                    // A file of another contract is recomputed, never copied from (ADR-0063).
                    reader.Read();
                    current = reader.TryGetInt32(out var schemaVersion) && schemaVersion == ContractVersion.Current;
                }
                else if (reader.ValueTextEquals("peers"u8))
                {
                    peers = JsonSerializer.Deserialize<PlacePeers>(Value(file, ref reader), Web);
                }
                else if (reader.ValueTextEquals("neighbours"u8))
                {
                    neighbours = JsonSerializer.Deserialize<List<string>>(Value(file, ref reader), Web);
                }
                else if (reader.ValueTextEquals("datasets"u8))
                {
                    entries = ReadEntries(file, ref reader, keep);
                }
                else
                {
                    reader.Read();
                    reader.Skip();
                }
            }

            return current && version is not null && peers is not null && neighbours is not null && entries is not null
                ? new PreviousPlaceFile(version, peers.Band, neighbours, entries)
                : null;
        }
        catch (Exception ex) when (ex is JsonException or InvalidOperationException)
        {
            return null;
        }
    }

    /// <summary>The bytes of the value after the property name the reader is on.</summary>
    private static ReadOnlySpan<byte> Value(byte[] file, ref Utf8JsonReader reader)
    {
        reader.Read();
        var start = (int)reader.TokenStartIndex;
        reader.Skip();
        return file.AsSpan(start, (int)reader.BytesConsumed - start);
    }

    private static Dictionary<string, PreviousEntry>? ReadEntries(byte[] file, ref Utf8JsonReader reader, IReadOnlySet<string> keep)
    {
        reader.Read();
        if (reader.TokenType != JsonTokenType.StartArray)
        {
            return null;
        }

        var entries = new Dictionary<string, PreviousEntry>(StringComparer.Ordinal);
        while (reader.Read() && reader.TokenType == JsonTokenType.StartObject)
        {
            var start = (int)reader.TokenStartIndex;
            string? id = null, version = null;
            var indicators = new List<string>();
            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                if (reader.ValueTextEquals("id"u8))
                {
                    reader.Read();
                    id = reader.GetString();
                }
                else if (reader.ValueTextEquals("version"u8))
                {
                    reader.Read();
                    version = reader.GetString();
                }
                else if (reader.ValueTextEquals("indicators"u8))
                {
                    reader.Read();
                    while (reader.Read() && reader.TokenType == JsonTokenType.StartObject)
                    {
                        while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
                        {
                            var isId = reader.ValueTextEquals("id"u8);
                            reader.Read();
                            if (isId)
                            {
                                indicators.Add(reader.GetString()!);
                            }
                            else
                            {
                                reader.Skip();
                            }
                        }
                    }
                }
                else
                {
                    reader.Read();
                    reader.Skip();
                }
            }

            if (id is null || version is null)
            {
                return null;
            }

            if (keep.Contains(id))
            {
                entries[id] = new PreviousEntry(version, file[start..(int)reader.BytesConsumed], indicators);
            }
        }

        return reader.TokenType == JsonTokenType.EndArray ? entries : null;
    }
}
