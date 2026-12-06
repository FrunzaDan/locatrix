using System.Text.Json;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Puts credits into a boundary level's GeoJSON as foreign members (RFC 7946 §6.1) between <c>type</c> and
/// <c>features</c>, as the overlay GeoJSON has them, after the contract's <c>schemaVersion</c> (ADR-0063). The country packs write the polygons; the publisher adds the credits.
/// </summary>
public static class BoundaryCredits
{
    private static readonly byte[] Head = """{"type":"FeatureCollection","""u8.ToArray();

    public static byte[] Add(byte[] geoJson, ArtifactCredits credits, JsonSerializerOptions options)
    {
        ArgumentNullException.ThrowIfNull(geoJson);
        ArgumentNullException.ThrowIfNull(options);
        if (!geoJson.AsSpan().StartsWith(Head) || !geoJson.AsSpan(Head.Length).StartsWith("\"features\":"u8))
        {
            throw new InvalidDataException("A boundary GeoJSON must start with {\"type\":\"FeatureCollection\",\"features\": to take its credits.");
        }

        using var buffer = new MemoryStream(geoJson.Length + 4096);
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = options.Encoder }))
        {
            writer.WriteStartObject();
            writer.WriteString("type", "FeatureCollection");
            writer.WriteNumber("schemaVersion", ContractVersion.Current);
            PublishedCredits.WriteMembers(writer, credits, options);
            writer.WriteEndObject();
        }

        // {"type":…,<credits>} → drop the closing brace, then a comma and the original "features":[…]}.
        buffer.SetLength(buffer.Length - 1);
        buffer.WriteByte((byte)',');
        buffer.Write(geoJson, Head.Length, geoJson.Length - Head.Length);
        return buffer.ToArray();
    }
}
