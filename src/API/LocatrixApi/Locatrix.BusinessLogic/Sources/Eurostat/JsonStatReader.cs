using System.Text.Json;

namespace Locatrix.BusinessLogic.Sources.Eurostat;

/// <summary>One decoded JSON-stat cell: category code per dimension + value.</summary>
public sealed record JsonStatCell(IReadOnlyDictionary<string, string> Categories, double Value);

public sealed record JsonStatDataset(string Label, string? Updated, IReadOnlyList<JsonStatCell> Cells);

/// <summary>
/// Decodes JSON-stat 2.0 datasets as returned by the Eurostat dissemination API. Values are stored in a sparse
/// object keyed by the row-major linear index over all dimensions.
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

                cells.Add(new JsonStatCell(categories, value.GetDouble()));
            }
        }

        return new JsonStatDataset(
            root.TryGetProperty("label", out var label) ? label.GetString() ?? "" : "",
            root.TryGetProperty("updated", out var updated) ? updated.GetString() : null,
            cells);
    }
}
