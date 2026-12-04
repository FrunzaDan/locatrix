using System.Reflection;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Schema;
using System.Text.Json.Serialization;
using System.Text.Json.Serialization.Metadata;

namespace Locatrix.Cli.Schema;

/// <summary>
/// Builds the <c>$defs</c> of one artifact schema (JSON Schema draft 2020-12) from the <c>Locatrix.Domain</c> records with
/// .NET's <see cref="JsonSchemaExporter"/>, serialised as the publisher writes them: camelCase names (web defaults), and
/// nulls either written (<c>catalog.json</c>, <c>build-report.json</c>) or left out (every other file). Each record becomes
/// a named definition referenced with <c>$ref</c>, closed to members it does not declare; a member is required unless it
/// may be left out (a null the writer skips). <see cref="ArtifactSchemas"/> adds what the records do not say (value
/// lists, patterns, fixed lengths) and the hand-written parts.
/// </summary>
public sealed class SchemaBuilder
{
    private readonly JsonSerializerOptions options;
    private readonly bool omitsNull;
    private readonly DocComments docs;
    private readonly IReadOnlyDictionary<(Type Type, string Property), Func<SchemaBuilder, JsonNode, JsonNode>> rules;
    private readonly SortedDictionary<string, JsonNode?> defs = new(StringComparer.Ordinal);

    /// <param name="omitsNull">Whether the file is written with <c>JsonIgnoreCondition.WhenWritingNull</c> for every member.</param>
    /// <param name="docs">The doc comments that describe the records and their members.</param>
    /// <param name="rules">Per record member (CLR type and property name): a change to the exported member schema.</param>
    public SchemaBuilder(
        bool omitsNull,
        DocComments docs,
        IReadOnlyDictionary<(Type Type, string Property), Func<SchemaBuilder, JsonNode, JsonNode>> rules)
    {
        this.omitsNull = omitsNull;
        this.docs = docs;
        this.rules = rules;
        options = new JsonSerializerOptions(JsonSerializerDefaults.Web)
        {
            // The files never hold numbers as strings (the web defaults only allow reading them).
            NumberHandling = JsonNumberHandling.Strict,
            RespectNullableAnnotations = true,
            DefaultIgnoreCondition = omitsNull ? JsonIgnoreCondition.WhenWritingNull : JsonIgnoreCondition.Never,
            TypeInfoResolver = new DefaultJsonTypeInfoResolver(),
        };
        options.MakeReadOnly();
    }

    public DocComments Docs => docs;

    /// <summary>A reference to the definition of <paramref name="type"/>, exported on first use.</summary>
    public JsonObject Ref(Type type)
    {
        ArgumentNullException.ThrowIfNull(type);
        if (!defs.ContainsKey(type.Name))
        {
            defs[type.Name] = null;
            defs[type.Name] = Export(type);
        }

        return RefTo(type.Name);
    }

    /// <summary>A reference to a hand-written definition, added with <paramref name="create"/> on first use.</summary>
    public JsonObject Ref(string name, Func<JsonNode> create)
    {
        ArgumentNullException.ThrowIfNull(create);
        if (!defs.ContainsKey(name))
        {
            defs[name] = create();
        }

        return RefTo(name);
    }

    /// <summary>A string definition with the values of a class's <c>const string</c> fields, described by their doc comments.</summary>
    public JsonObject EnumRef(string name, Type constants) => Ref(name, () =>
    {
        var fields = constants.GetFields(BindingFlags.Public | BindingFlags.Static)
            .Where(f => f.IsLiteral && f.FieldType == typeof(string))
            .ToList();
        var notes = fields
            .Select(f => docs.OfField(constants, f.Name) is { } doc ? $"`{f.GetRawConstantValue()}`: {doc}" : null)
            .OfType<string>();
        var description = string.Join(" ", new[] { docs.OfType(constants) }.Concat(notes).OfType<string>());
        return Described(
            description.Length > 0 ? description : null,
            new JsonObject { ["enum"] = new JsonArray([.. fields.Select(f => (JsonNode?)(string)f.GetRawConstantValue()!)]) });
    });

    /// <summary>A copy of an already built definition.</summary>
    public JsonObject Definition(string name) =>
        defs.GetValueOrDefault(name)?.DeepClone().AsObject() ?? throw new InvalidOperationException($"No definition '{name}'.");

    /// <summary>The <c>$defs</c> object, sorted by name.</summary>
    public JsonObject Defs()
    {
        var result = new JsonObject();
        foreach (var (name, node) in defs)
        {
            result[name] = node?.DeepClone() ?? throw new InvalidOperationException($"Definition '{name}' is unfinished.");
        }

        return result;
    }

    /// <summary><paramref name="schema"/> with a leading <c>description</c> (unchanged when there is none).</summary>
    public static JsonObject Described(string? description, JsonObject schema)
    {
        ArgumentNullException.ThrowIfNull(schema);
        if (description is null)
        {
            return schema;
        }

        var result = new JsonObject { ["description"] = description };
        foreach (var (key, value) in schema.ToList())
        {
            schema.Remove(key);
            if (key != "description")
            {
                result[key] = value;
            }
        }

        return result;
    }

    public static bool IsNullable(JsonNode? schema) => schema is JsonObject o && (
        (o["type"] is JsonArray types && types.Any(t => t?.GetValue<string>() == "null"))
        || (o["type"] is JsonValue single && single.GetValue<string>() == "null")
        || (o["anyOf"] is JsonArray any && any.Any(a => a is JsonObject { Count: 1 } alt && alt["type"]?.GetValue<string>() == "null")));

    /// <summary><paramref name="schema"/> allowing null too: <c>anyOf</c> with null around a reference, else an extra type.</summary>
    public static JsonObject OrNull(JsonObject schema)
    {
        ArgumentNullException.ThrowIfNull(schema);
        if (IsNullable(schema))
        {
            return schema;
        }

        if (schema["type"] is JsonValue type && schema["$ref"] is null)
        {
            schema["type"] = new JsonArray(type.GetValue<string>(), "null");
            return schema;
        }

        return new JsonObject { ["anyOf"] = new JsonArray(schema, new JsonObject { ["type"] = "null" }) };
    }

    private static JsonObject RefTo(string name) => new() { ["$ref"] = $"#/$defs/{name}" };

    private JsonNode Export(Type type) => JsonSchemaExporter.GetJsonSchemaAsNode(options, type, new JsonSchemaExporterOptions
    {
        TreatNullObliviousAsNonNullable = true,
        TransformSchemaNode = Transform,
    });

    /// <summary>
    /// The exporter writes a type it has met before in the same document as a JSON Pointer <c>$ref</c> to that place
    /// (two <c>IReadOnlyDictionary&lt;string, string&gt;</c>, say). Such a node is exported again on its own, so every
    /// member has its own schema (a rule on one must not change the other) and every <c>$ref</c> names a definition.
    /// </summary>
    private JsonNode Expand(JsonSchemaExporterContext context, JsonNode schema)
    {
        if (schema["$ref"] is not JsonValue reference || reference.GetValue<string>().StartsWith("#/$defs/", StringComparison.Ordinal))
        {
            return schema;
        }

        var expanded = Export(context.TypeInfo.Type).AsObject();
        return context.PropertyInfo is { IsGetNullable: true } && !context.TypeInfo.Type.IsValueType ? OrNull(expanded) : expanded;
    }

    private static bool IsContract(Type type) =>
        type.Namespace?.StartsWith("Locatrix.Domain", StringComparison.Ordinal) == true && type is { IsClass: true, IsArray: false };

    private JsonNode Transform(JsonSchemaExporterContext context, JsonNode schema)
    {
        var type = context.TypeInfo.Type;
        if (context.Path.IsEmpty)
        {
            return IsContract(type) ? Close(context.TypeInfo, schema.AsObject()) : schema;
        }

        schema = Expand(context, schema);
        if (IsContract(type))
        {
            var reference = Ref(type);
            schema = IsNullable(schema) ? OrNull(reference) : reference;
        }

        if (context.PropertyInfo is { AttributeProvider: PropertyInfo clr })
        {
            // A constructor default (`= null`) is how an optional member is declared, not a value readers should assume.
            schema.AsObject().Remove("default");
            if (rules.TryGetValue((clr.DeclaringType!, clr.Name), out var rule))
            {
                schema = rule(this, schema);
            }

            schema = Described(docs.OfProperty(clr.DeclaringType!, clr.Name), schema.AsObject());
        }

        return schema;
    }

    /// <summary>
    /// A record's object schema: its description, members, which are required and no others. A member the writer leaves
    /// out when null is optional and never null; a member it always leaves out (<c>[JsonIgnore]</c>) is not in the file;
    /// every other member is required (and may be null if its type allows).
    /// </summary>
    private JsonObject Close(JsonTypeInfo typeInfo, JsonObject schema)
    {
        var properties = schema["properties"]?.AsObject() ?? [];
        schema.Remove("properties");
        var required = new JsonArray();
        foreach (var property in typeInfo.Properties)
        {
            var member = properties[property.Name];
            if (member is null)
            {
                // [JsonIgnore]: an in-memory member the file never holds (ADR-0044), which the exporter left out.
                continue;
            }

            var skipsNull = omitsNull || IgnoresNull(property);
            if (skipsNull && IsNullable(member))
            {
                properties[property.Name] = NonNull(member!.AsObject());
            }
            else
            {
                required.Add(property.Name);
            }
        }

        return Described(docs.OfType(typeInfo.Type), new JsonObject
        {
            ["type"] = "object",
            ["properties"] = properties,
            ["required"] = required,
            ["additionalProperties"] = false,
        });
    }

    private static bool IgnoresNull(JsonPropertyInfo property) =>
        property.AttributeProvider?.GetCustomAttributes(typeof(JsonIgnoreAttribute), inherit: false)
            .OfType<JsonIgnoreAttribute>()
            .Any(a => a.Condition == JsonIgnoreCondition.WhenWritingNull) == true;

    private static JsonObject NonNull(JsonObject schema)
    {
        if (schema["type"] is JsonArray types)
        {
            var left = types.Select(t => t!.GetValue<string>()).Where(t => t != "null").ToList();
            schema["type"] = left.Count == 1 ? left[0] : new JsonArray([.. left.Select(t => (JsonNode?)t)]);
            return schema;
        }

        if (schema["anyOf"] is JsonArray any)
        {
            var left = any.Where(a => !(a is JsonObject { Count: 1 } alt && alt["type"]?.GetValue<string>() == "null")).ToList();
            if (left.Count == 1)
            {
                var only = left[0]!.AsObject();
                any.Clear();
                schema.Remove("anyOf");
                foreach (var (key, value) in only.ToList())
                {
                    only.Remove(key);
                    schema[key] = value;
                }
            }
            else
            {
                any.Clear();
                foreach (var alternative in left)
                {
                    any.Add(alternative);
                }
            }
        }

        return schema;
    }
}
