using System.Text.Json;

namespace Locatrix.BusinessLogic.Sources.Eurostat;

/// <summary>One decoded JSON-stat cell: category code per dimension + value, and its status code if it has one.</summary>
public sealed record JsonStatCell(IReadOnlyDictionary<string, string> Categories, double Value, string? Status = null);

/// <param name="StatusLabels">
/// Status code → label, from Eurostat's <c>extension.status.label</c> (JSON-stat gives status codes no standard
/// meaning; providers describe them in <c>extension</c>). Empty when the response has none.
/// </param>
public sealed record JsonStatDataset(
    string Label,
    string? Updated,
    IReadOnlyList<JsonStatCell> Cells,
    IReadOnlyDictionary<string, string> StatusLabels);

/// <summary>
/// Decodes JSON-stat 2.0 datasets as returned by the Eurostat dissemination API. Values are stored in a sparse
/// object keyed by the row-major linear index over all dimensions. <c>status</c> (https://json-stat.org/full/#status)
/// is a string (every value), an array (by position) or an object (by index), the same way as <c>value</c>.
/// </summary>
public static class JsonStatReader
{
    public static JsonStatDataset Read(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        var root = doc.RootElement;

        if (root.TryGetProperty("error", out var error))
        {
            throw new InvalidDataException("Eurostat API error: " + error.ToString());
        }

        var ids = root.GetProperty("id").EnumerateArray().Select(e => e.GetString()!).ToArray();
        var sizes = root.GetProperty("size").EnumerateArray().Select(e => e.GetInt32()).ToArray();
        var dimension = root.GetProperty("dimension");

        // For each dimension: position → category code.
        var codesByDim = new string[ids.Length][];
        for (var d = 0; d < ids.Length; d++)
        {
            var index = dimension.GetProperty(ids[d]).GetProperty("category").GetProperty("index");
            var codes = new string[sizes[d]];
            foreach (var p in index.EnumerateObject())
            {
                codes[p.Value.GetInt32()] = p.Name;
            }

            codesByDim[d] = codes;
        }

        var status = ReadStatus(root);
        var cells = new List<JsonStatCell>();
        if (root.TryGetProperty("value", out var values))
        {
            var entries = values.ValueKind == JsonValueKind.Array
                ? values.EnumerateArray().Select((v, i) => (Index: i, Value: v))
                : values.EnumerateObject().Select(p => (Index: int.Parse(p.Name, System.Globalization.CultureInfo.InvariantCulture), Value: p.Value));

            foreach (var (linear, value) in entries)
            {
                if (value.ValueKind != JsonValueKind.Number)
                {
                    continue;
                }

                var categories = new Dictionary<string, string>(ids.Length, StringComparer.Ordinal);
                var remainder = linear;
                for (var d = ids.Length - 1; d >= 0; d--)
                {
                    categories[ids[d]] = codesByDim[d][remainder % sizes[d]];
                    remainder /= sizes[d];
                }

                cells.Add(new JsonStatCell(categories, value.GetDouble(), status(linear)));
            }
        }

        return new JsonStatDataset(
            root.TryGetProperty("label", out var label) ? label.GetString() ?? "" : "",
            root.TryGetProperty("updated", out var updated) ? updated.GetString() : null,
            cells,
            ReadStatusLabels(root));
    }

    /// <summary>Status code of the value at a linear index, or null; blank codes count as none.</summary>
    private static Func<int, string?> ReadStatus(JsonElement root)
    {
        if (!root.TryGetProperty("status", out var status))
        {
            return _ => null;
        }

        static string? Code(JsonElement e) =>
            e.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(e.GetString()) ? e.GetString() : null;

        switch (status.ValueKind)
        {
            case JsonValueKind.String:
                var all = Code(status);
                return _ => all;
            case JsonValueKind.Array:
                var byPosition = status.EnumerateArray().Select(Code).ToArray();
                // A one-element array is the deprecated form of "the same status for every value".
                return byPosition.Length == 1 ? _ => byPosition[0] : i => i < byPosition.Length ? byPosition[i] : null;
            case JsonValueKind.Object:
                var byIndex = status.EnumerateObject().ToDictionary(
                    p => int.Parse(p.Name, System.Globalization.CultureInfo.InvariantCulture), p => Code(p.Value));
                return i => byIndex.GetValueOrDefault(i);
            default:
                return _ => null;
        }
    }

    private static Dictionary<string, string> ReadStatusLabels(JsonElement root)
    {
        var labels = new Dictionary<string, string>(StringComparer.Ordinal);
        if (root.TryGetProperty("extension", out var extension)
            && extension.ValueKind == JsonValueKind.Object
            && extension.TryGetProperty("status", out var status)
            && status.ValueKind == JsonValueKind.Object
            && status.TryGetProperty("label", out var label)
            && label.ValueKind == JsonValueKind.Object)
        {
            foreach (var p in label.EnumerateObject())
            {
                if (p.Value.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(p.Value.GetString()))
                {
                    labels[p.Name] = p.Value.GetString()!;
                }
            }
        }

        return labels;
    }
}
