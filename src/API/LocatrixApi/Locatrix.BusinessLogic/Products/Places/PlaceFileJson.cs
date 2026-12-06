using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>How one place file is serialised: the compact options, the member order, the version member and reading a version back.</summary>
public static class PlaceFileJson
{
    /// <summary>The options every place-file value is serialised with.</summary>
    internal static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>
    /// The file's JSON in the contract's member order without its version (what the version hashes);
    /// <paramref name="versionAt"/> is where <see cref="VersionMember"/> goes.
    /// </summary>
    internal static byte[] Write(
        GeoEntity place, ArtifactCredits credits, PlacePeers peers, IReadOnlyList<string> neighbours,
        List<byte[]> datasets, List<string> missing, out int versionAt)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = Compact.Encoder }))
        {
            writer.WriteStartObject();
            writer.WriteNumber("schemaVersion", ContractVersion.Current);
            writer.WriteString("id", place.Id);
            writer.WriteString("name", place.Name);
            writer.WriteString("level", place.Level);
            writer.WriteString("countryCode", place.CountryCode);
            if (place.ParentId is { } parent)
            {
                writer.WriteString("parentId", parent);
            }

            writer.Flush();
            versionAt = (int)buffer.Length;
            PublishedCredits.WriteMembers(writer, credits, Compact);
            writer.WritePropertyName("peers");
            JsonSerializer.Serialize(writer, peers, Compact);
            writer.WritePropertyName("neighbours");
            JsonSerializer.Serialize(writer, neighbours, Compact);
            writer.WriteStartArray("datasets");
            foreach (var entry in datasets)
            {
                writer.WriteRawValue(entry, skipInputValidation: true);
            }

            writer.WriteEndArray();
            writer.WritePropertyName("missing");
            JsonSerializer.Serialize(writer, missing, Compact);
            writer.WriteEndObject();
        }

        return buffer.ToArray();
    }

    /// <summary>The version member as the writer would write it after the header: <c>,"version":"…"</c>.</summary>
    internal static byte[] VersionMember(string version)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = Compact.Encoder }))
        {
            writer.WriteStartObject();
            writer.WriteString("x", "");
            writer.WriteString("version", version);
            writer.WriteEndObject();
        }

        // {"x":"","version":"…"} → ,"version":"…"
        return buffer.ToArray()[7..^1];
    }

    /// <summary>The <c>version</c> of a published place file; null when it has none or cannot be read.</summary>
    public static string? VersionOf(byte[] file)
    {
        ArgumentNullException.ThrowIfNull(file);
        try
        {
            var reader = new Utf8JsonReader(file);
            while (reader.Read())
            {
                if (reader.TokenType == JsonTokenType.PropertyName && reader.CurrentDepth == 1)
                {
                    if (reader.ValueTextEquals("version"u8))
                    {
                        reader.Read();
                        return reader.TokenType == JsonTokenType.String ? reader.GetString() : null;
                    }

                    reader.Read();
                    reader.Skip();
                }
            }
        }
        catch (JsonException)
        {
            // A damaged file gets a new version and is rewritten.
        }

        return null;
    }
}
