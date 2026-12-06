using System.Text.Json;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Writes an artifact as one JSON object whose members come in a fixed order: the leading ones (ids, version), the
/// credits, then the data. Null members are left out.
/// </summary>
internal static class ArtifactJson
{
    public static byte[] Write(
        JsonSerializerOptions options,
        IEnumerable<(string Name, object? Value)> head,
        ArtifactCredits credits,
        IEnumerable<(string Name, object? Value)> data)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = options.Encoder }))
        {
            writer.WriteStartObject();
            WriteAll(writer, head, options);
            PublishedCredits.WriteMembers(writer, credits, options);
            WriteAll(writer, data, options);
            writer.WriteEndObject();
        }

        return buffer.ToArray();
    }

    private static void WriteAll(Utf8JsonWriter writer, IEnumerable<(string Name, object? Value)> members, JsonSerializerOptions options)
    {
        foreach (var (name, value) in members)
        {
            if (value is null)
            {
                continue;
            }

            writer.WritePropertyName(name);
            JsonSerializer.Serialize(writer, value, value.GetType(), options);
        }
    }
}
