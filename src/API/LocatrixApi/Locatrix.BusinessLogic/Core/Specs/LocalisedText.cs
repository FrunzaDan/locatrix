using System.Text.Json;
using System.Text.Json.Serialization;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>
/// A text of a spec file in English and every catalog language, side by side (ADR-0031):
/// <c>{"en": "Dwellings", "ro": "Locuințe"}</c>. A text that needs no translation (no letters, such as "%", or a unit
/// the web app words itself, such as "persons") may be a plain string. English is what the catalog publishes; the other
/// languages feed the <c>catalog-texts</c> step (ADR-0029).
/// </summary>
[JsonConverter(typeof(LocalisedTextConverter))]
public sealed class LocalisedText(IReadOnlyDictionary<string, string> byLanguage)
{
    public const string English = "en";

    /// <summary>Language code → text, as written in the file.</summary>
    public IReadOnlyDictionary<string, string> ByLanguage { get; } = byLanguage;

    /// <summary>The English text (empty when the file has none; the loader rejects that).</summary>
    public string En => ByLanguage.GetValueOrDefault(English) ?? "";

    public override string ToString() => En;
}

/// <summary>Reads a <see cref="LocalisedText"/> from a string or from an object of language → string.</summary>
public sealed class LocalisedTextConverter : JsonConverter<LocalisedText>
{
    public override LocalisedText Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        if (reader.TokenType == JsonTokenType.String)
        {
            return new LocalisedText(new Dictionary<string, string>(StringComparer.Ordinal) { [LocalisedText.English] = reader.GetString()! });
        }

        if (reader.TokenType != JsonTokenType.StartObject)
        {
            throw new JsonException("A text is a string or an object of language → text, such as {\"en\": \"…\", \"ro\": \"…\"}.");
        }

        var texts = new Dictionary<string, string>(StringComparer.Ordinal);
        while (reader.Read() && reader.TokenType != JsonTokenType.EndObject)
        {
            var language = reader.GetString()!;
            if (!reader.Read() || reader.TokenType != JsonTokenType.String)
            {
                throw new JsonException($"The '{language}' text must be a string.");
            }

            if (!texts.TryAdd(language, reader.GetString()!))
            {
                throw new JsonException($"The '{language}' text is given twice.");
            }
        }

        return new LocalisedText(texts);
    }

    public override void Write(Utf8JsonWriter writer, LocalisedText value, JsonSerializerOptions options)
    {
        ArgumentNullException.ThrowIfNull(writer);
        ArgumentNullException.ThrowIfNull(value);
        writer.WriteStartObject();
        foreach (var (language, text) in value.ByLanguage)
        {
            writer.WriteString(language, text);
        }

        writer.WriteEndObject();
    }
}
