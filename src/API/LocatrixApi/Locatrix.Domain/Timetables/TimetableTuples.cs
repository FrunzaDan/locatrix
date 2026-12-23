using System.Text.Json;
using System.Text.Json.Serialization;

namespace Locatrix.Domain.Timetables;

/// <summary>Writes and reads a <see cref="TimetablePass"/> as an array: there are tens of thousands of them.</summary>
public sealed class TimetablePassConverter : JsonConverter<TimetablePass>
{
    public override TimetablePass Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        TupleReader.Start(ref reader);
        var after = TupleReader.Int(ref reader);
        var station = TupleReader.String(ref reader);
        var arrival = TupleReader.Int(ref reader);
        reader.Read();
        int? departure = null;
        if (reader.TokenType == JsonTokenType.Number)
        {
            departure = reader.GetInt32();
            reader.Read();
        }

        TupleReader.End(ref reader);
        return new TimetablePass(after, station, arrival, departure);
    }

    public override void Write(Utf8JsonWriter writer, TimetablePass value, JsonSerializerOptions options)
    {
        ArgumentNullException.ThrowIfNull(writer);
        writer.WriteStartArray();
        writer.WriteNumberValue(value.After);
        writer.WriteStringValue(value.Station);
        writer.WriteNumberValue(value.Arrival);
        if (value.Departure is { } departure)
        {
            writer.WriteNumberValue(departure);
        }

        writer.WriteEndArray();
    }
}

/// <summary>Writes and reads a <see cref="TimetableVia"/> as an array.</summary>
public sealed class TimetableViaConverter : JsonConverter<TimetableVia>
{
    public override TimetableVia Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        TupleReader.Start(ref reader);
        var via = new TimetableVia(TupleReader.String(ref reader), TupleReader.Int(ref reader));
        reader.Read();
        TupleReader.End(ref reader);
        return via;
    }

    public override void Write(Utf8JsonWriter writer, TimetableVia value, JsonSerializerOptions options)
    {
        ArgumentNullException.ThrowIfNull(writer);
        writer.WriteStartArray();
        writer.WriteStringValue(value.Station);
        writer.WriteNumberValue(value.Metres);
        writer.WriteEndArray();
    }
}

/// <summary>The steps of reading an array of fixed members.</summary>
internal static class TupleReader
{
    public static void Start(ref Utf8JsonReader reader) => Expect(ref reader, JsonTokenType.StartArray);

    public static void End(ref Utf8JsonReader reader) => Expect(ref reader, JsonTokenType.EndArray);

    public static int Int(ref Utf8JsonReader reader)
    {
        reader.Read();
        Expect(ref reader, JsonTokenType.Number);
        return reader.GetInt32();
    }

    public static string String(ref Utf8JsonReader reader)
    {
        reader.Read();
        Expect(ref reader, JsonTokenType.String);
        return reader.GetString()!;
    }

    private static void Expect(ref Utf8JsonReader reader, JsonTokenType type)
    {
        if (reader.TokenType != type)
        {
            throw new JsonException($"Expected {type}, found {reader.TokenType}.");
        }
    }
}
