using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace Locatrix.Tests.Schema;

/// <summary>
/// Validates JSON against the subset of JSON Schema draft 2020-12 the artifact schemas use (ADR-0033), without a
/// package: <c>$ref</c> to <c>#/$defs/…</c>, <c>type</c>, <c>enum</c>, <c>const</c>, <c>properties</c>, <c>required</c>,
/// <c>additionalProperties</c>, <c>propertyNames</c>, <c>items</c>, <c>prefixItems</c>, <c>minItems</c>, <c>maxItems</c>,
/// <c>anyOf</c>, <c>pattern</c>, <c>minimum</c>, <c>maximum</c> and <c>format: date-time</c>. A schema with any other
/// keyword is refused when loaded, so a schema can never rely on a rule this validator would skip.
/// </summary>
public sealed class JsonSchemaValidator
{
    private static readonly HashSet<string> Annotations = ["$schema", "title", "description", "$defs"];

    private static readonly HashSet<string> Assertions =
    [
        "$ref", "type", "enum", "const", "properties", "required", "additionalProperties", "propertyNames", "items",
        "prefixItems", "minItems", "maxItems", "anyOf", "pattern", "minimum", "maximum", "format",
    ];

    private readonly Dictionary<string, Node> definitions = new(StringComparer.Ordinal);
    private readonly Node root;

    public JsonSchemaValidator(JsonElement schema)
    {
        if (schema.TryGetProperty("$defs", out var defs))
        {
            foreach (var def in defs.EnumerateObject())
            {
                definitions[def.Name] = new Node();
            }

            foreach (var def in defs.EnumerateObject())
            {
                Compile(def.Value, definitions[def.Name], $"#/$defs/{def.Name}");
            }
        }

        root = Compile(schema, new Node(), "#");
    }

    /// <summary>The errors of <paramref name="instance"/>, each with its JSON Pointer; at most <paramref name="limit"/>.</summary>
    public IReadOnlyList<string> Validate(JsonElement instance, int limit = 20)
    {
        var errors = new List<string>();
        var path = new List<(string? Name, int Index)>();
        Check(instance, root, path, errors, limit);
        return errors;
    }

    private sealed class Node
    {
        public bool Never;
        public Node? Ref;
        public HashSet<string>? Types;
        public JsonElement[]? Enum;
        public JsonElement? Const;
        public Dictionary<string, Node>? Properties;
        public string[] Required = [];
        public Node? Additional;
        public Node? PropertyNames;
        public Node? Items;
        public Node[]? PrefixItems;
        public int? MinItems;
        public int? MaxItems;
        public Node[]? AnyOf;
        public Regex? Pattern;
        public double? Minimum;
        public double? Maximum;
        public bool DateTime;
    }

    private Node Compile(JsonElement schema, Node node, string at)
    {
        if (schema.ValueKind == JsonValueKind.False)
        {
            node.Never = true;
            return node;
        }

        if (schema.ValueKind == JsonValueKind.True)
        {
            return node;
        }

        if (schema.ValueKind != JsonValueKind.Object)
        {
            throw new InvalidDataException($"{at}: a schema must be an object or a boolean.");
        }

        foreach (var keyword in schema.EnumerateObject())
        {
            var value = keyword.Value;
            var here = $"{at}/{keyword.Name}";
            switch (keyword.Name)
            {
                case "$ref":
                    var target = value.GetString()!;
                    node.Ref = target.StartsWith("#/$defs/", StringComparison.Ordinal) && definitions.TryGetValue(target[8..], out var def)
                        ? def
                        : throw new InvalidDataException($"{here}: only references to #/$defs/<name> are supported ('{target}').");
                    break;
                case "type":
                    node.Types = value.ValueKind == JsonValueKind.Array
                        ? [.. value.EnumerateArray().Select(t => t.GetString()!)]
                        : [value.GetString()!];
                    break;
                case "enum":
                    node.Enum = [.. value.EnumerateArray().Select(e => e.Clone())];
                    break;
                case "const":
                    node.Const = value.Clone();
                    break;
                case "properties":
                    node.Properties = value.EnumerateObject()
                        .ToDictionary(p => p.Name, p => Compile(p.Value, new Node(), $"{here}/{p.Name}"), StringComparer.Ordinal);
                    break;
                case "required":
                    node.Required = [.. value.EnumerateArray().Select(r => r.GetString()!)];
                    break;
                case "additionalProperties":
                    node.Additional = Compile(value, new Node(), here);
                    break;
                case "propertyNames":
                    node.PropertyNames = Compile(value, new Node(), here);
                    break;
                case "items":
                    node.Items = Compile(value, new Node(), here);
                    break;
                case "prefixItems":
                    node.PrefixItems = [.. value.EnumerateArray().Select((p, i) => Compile(p, new Node(), $"{here}/{i}"))];
                    break;
                case "minItems":
                    node.MinItems = value.GetInt32();
                    break;
                case "maxItems":
                    node.MaxItems = value.GetInt32();
                    break;
                case "anyOf":
                    node.AnyOf = [.. value.EnumerateArray().Select((p, i) => Compile(p, new Node(), $"{here}/{i}"))];
                    break;
                case "pattern":
                    node.Pattern = new Regex(value.GetString()!, RegexOptions.CultureInvariant | RegexOptions.Compiled);
                    break;
                case "minimum":
                    node.Minimum = value.GetDouble();
                    break;
                case "maximum":
                    node.Maximum = value.GetDouble();
                    break;
                case "format":
                    node.DateTime = value.GetString() == "date-time"
                        ? true
                        : throw new InvalidDataException($"{here}: only the date-time format is supported.");
                    break;
                default:
                    if (!Annotations.Contains(keyword.Name))
                    {
                        throw new InvalidDataException($"{here}: the keyword '{keyword.Name}' is not supported by this validator.");
                    }

                    break;
            }
        }

        return node;
    }

    private static bool Check(JsonElement value, Node node, List<(string? Name, int Index)> path, List<string> errors, int limit)
    {
        if (errors.Count >= limit)
        {
            return false;
        }

        var before = errors.Count;
        if (node.Never)
        {
            Fail("is not allowed here");
            return false;
        }

        if (node.Ref is { } target)
        {
            Check(value, target, path, errors, limit);
        }

        if (node.Types is { } types && !types.Any(t => IsType(value, t)))
        {
            Fail($"is {Kind(value)}, expected {string.Join(" or ", types)}");
            return false;
        }

        if (node.Const is { } constant && !JsonElement.DeepEquals(value, constant))
        {
            Fail($"is {Short(value)}, expected {constant.GetRawText()}");
        }

        if (node.Enum is { } values && !values.Any(v => JsonElement.DeepEquals(value, v)))
        {
            Fail($"is {Short(value)}, expected one of {string.Join(", ", values.Select(v => v.GetRawText()))}");
        }

        if (node.AnyOf is { } alternatives && !alternatives.Any(a => Check(value, a, path, [], 1)))
        {
            Fail($"matches none of the {alternatives.Length} alternatives");
        }

        switch (value.ValueKind)
        {
            case JsonValueKind.Object:
                CheckObject(value, node, path, errors, limit);
                break;
            case JsonValueKind.Array:
                CheckArray(value, node, path, errors, limit);
                break;
            case JsonValueKind.String:
                var text = value.GetString()!;
                if (node.Pattern is { } pattern && !pattern.IsMatch(text))
                {
                    Fail($"is {Short(value)}, which does not match {pattern}");
                }

                if (node.DateTime && !DateTimeOffset.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out _))
                {
                    Fail($"is {Short(value)}, not a date-time");
                }

                break;
            case JsonValueKind.Number:
                var number = value.GetDouble();
                if (number < node.Minimum || number > node.Maximum)
                {
                    Fail($"is {number.ToString(CultureInfo.InvariantCulture)}, outside {node.Minimum}–{node.Maximum}");
                }

                break;
        }

        return errors.Count == before;

        void Fail(string message)
        {
            if (errors.Count < limit)
            {
                errors.Add($"{Pointer(path)} {message}");
            }
        }
    }

    private static void CheckObject(JsonElement value, Node node, List<(string? Name, int Index)> path, List<string> errors, int limit)
    {
        foreach (var name in node.Required)
        {
            if (!value.TryGetProperty(name, out _) && errors.Count < limit)
            {
                errors.Add($"{Pointer(path)} lacks the required member '{name}'");
            }
        }

        foreach (var member in value.EnumerateObject())
        {
            if (errors.Count >= limit)
            {
                return;
            }

            path.Add((member.Name, -1));
            if (node.PropertyNames is { } names && !NameMatches(member.Name, names) && errors.Count < limit)
            {
                errors.Add($"{Pointer(path)} is not an allowed member name");
            }

            if (node.Properties?.TryGetValue(member.Name, out var declared) == true)
            {
                Check(member.Value, declared, path, errors, limit);
            }
            else if (node.Additional is { } additional)
            {
                if (additional.Never)
                {
                    if (errors.Count < limit)
                    {
                        errors.Add($"{Pointer(path)} is not a declared member");
                    }
                }
                else
                {
                    Check(member.Value, additional, path, errors, limit);
                }
            }

            path.RemoveAt(path.Count - 1);
        }
    }

    /// <summary>A member name against a <c>propertyNames</c> schema (a string: its type, enum and pattern).</summary>
    private static bool NameMatches(string name, Node node) =>
        !node.Never
        && (node.Ref is null || NameMatches(name, node.Ref))
        && (node.Types is null || node.Types.Contains("string"))
        && (node.Enum is null || node.Enum.Any(v => v.ValueKind == JsonValueKind.String && v.GetString() == name))
        && (node.Pattern is null || node.Pattern.IsMatch(name));

    private static void CheckArray(JsonElement value, Node node, List<(string? Name, int Index)> path, List<string> errors, int limit)
    {
        var length = value.GetArrayLength();
        if ((length < node.MinItems || length > node.MaxItems) && errors.Count < limit)
        {
            errors.Add($"{Pointer(path)} has {length} items, expected {node.MinItems}–{node.MaxItems}");
        }

        var index = 0;
        foreach (var item in value.EnumerateArray())
        {
            if (errors.Count >= limit)
            {
                return;
            }

            var schema = node.PrefixItems is { } prefix && index < prefix.Length ? prefix[index] : node.Items;
            if (schema is not null)
            {
                path.Add((null, index));
                if (schema.Never)
                {
                    errors.Add($"{Pointer(path)} is beyond the allowed items");
                }
                else
                {
                    Check(item, schema, path, errors, limit);
                }

                path.RemoveAt(path.Count - 1);
            }

            index++;
        }
    }

    private static bool IsType(JsonElement value, string type) => type switch
    {
        "object" => value.ValueKind == JsonValueKind.Object,
        "array" => value.ValueKind == JsonValueKind.Array,
        "string" => value.ValueKind == JsonValueKind.String,
        "number" => value.ValueKind == JsonValueKind.Number,
        "integer" => value.ValueKind == JsonValueKind.Number && value.GetDouble() is var d && Math.Floor(d) == d,
        "boolean" => value.ValueKind is JsonValueKind.True or JsonValueKind.False,
        "null" => value.ValueKind == JsonValueKind.Null,
        _ => throw new InvalidDataException($"Unknown type '{type}'."),
    };

    private static string Kind(JsonElement value) => value.ValueKind switch
    {
        JsonValueKind.True or JsonValueKind.False => "a boolean",
        JsonValueKind.Null => "null",
        var kind => $"{(kind is JsonValueKind.Object or JsonValueKind.Array ? "an" : "a")} {kind.ToString().ToLowerInvariant()}",
    };

    private static string Short(JsonElement value)
    {
        var text = value.GetRawText();
        return text.Length > 60 ? text[..57] + "..." : text;
    }

    private static string Pointer(List<(string? Name, int Index)> path) =>
        path.Count == 0
            ? "/"
            : string.Concat(path.Select(p => "/" + (p.Name?.Replace("~", "~0", StringComparison.Ordinal).Replace("/", "~1", StringComparison.Ordinal)
                ?? p.Index.ToString(CultureInfo.InvariantCulture))));
}
