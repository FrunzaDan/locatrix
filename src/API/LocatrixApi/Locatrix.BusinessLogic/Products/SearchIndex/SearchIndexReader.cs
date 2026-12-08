using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Search;

namespace Locatrix.BusinessLogic.Products.SearchIndex;

/// <summary>What one overlay's GeoJSON gives the search index: its named points and what was left out.</summary>
/// <param name="Features">Points with an id and a real name, in file order.</param>
/// <param name="Placeholders">Features named by the overlay's placeholder for "no name" (<see cref="SearchIndexReader.PlaceholderPrefix"/>).</param>
/// <param name="Unusable">Features without an id, a name or a point position.</param>
/// <param name="DistinctNames">How many different names <paramref name="Features"/> have.</param>
public sealed record SearchIndexLayerRead(IReadOnlyList<SearchIndexFeature> Features, int Placeholders, int Unusable, int DistinctNames)
{
    /// <summary>
    /// Whether the names tell features apart: at least <see cref="SearchIndexReader.MinDistinctShare"/> different names
    /// per feature. A layer of generated labels ("VIIRS fire detection" for every point) is not searchable by name.
    /// </summary>
    public bool Distinctive => Features.Count > 0 && DistinctNames >= Features.Count * SearchIndexReader.MinDistinctShare;
}

/// <summary>Reads a published point overlay's GeoJSON into search index entries (ADR-0075).</summary>
public static class SearchIndexReader
{
    /// <summary>
    /// The start of the name the overlay builders give an element its source leaves unnamed ("Unnamed pharmacy",
    /// "Unnamed bus or trolleybus stop"): not a name, never indexed.
    /// </summary>
    public const string PlaceholderPrefix = "Unnamed ";

    /// <summary>The fewest different names per feature for a layer's names to count as names (1 in 100).</summary>
    public const double MinDistinctShare = 0.01;

    /// <summary>Decimals of a position: 5, about a metre.</summary>
    public const int Decimals = 5;

    /// <summary>
    /// The named points of an RFC 7946 FeatureCollection as the overlay step publishes it: the feature's <c>id</c>, its
    /// <c>name</c> property, its Point coordinates and its <c>uat</c> property (the lowest-level place holding it, as
    /// Core's placing adds it) when it has one.
    /// </summary>
    /// <exception cref="InvalidDataException">Not an overlay file of the current contract.</exception>
    public static SearchIndexLayerRead Read(byte[] geojson)
    {
        ArgumentNullException.ThrowIfNull(geojson);
        using var doc = JsonDocument.Parse(geojson);
        PublishedFileVersion.Check(doc.RootElement, "an overlay GeoJSON");
        if (!doc.RootElement.TryGetProperty("features", out var all) || all.ValueKind != JsonValueKind.Array)
        {
            throw new InvalidDataException("The overlay GeoJSON has no features array.");
        }

        var features = new List<SearchIndexFeature>();
        int placeholders = 0, unusable = 0;
        foreach (var feature in all.EnumerateArray())
        {
            var id = IdOf(feature);
            var properties = feature.TryGetProperty("properties", out var p) && p.ValueKind == JsonValueKind.Object ? p : default;
            var name = Text(properties, "name")?.Trim();
            var position = PointOf(feature);
            if (id is null || string.IsNullOrEmpty(name) || position is null)
            {
                unusable++;
                continue;
            }

            if (name.StartsWith(PlaceholderPrefix, StringComparison.Ordinal))
            {
                placeholders++;
                continue;
            }

            features.Add(new SearchIndexFeature(id, name, position, Text(properties, "uat")));
        }

        var distinct = features.Select(f => f.Name).Distinct(StringComparer.Ordinal).Count();
        return new SearchIndexLayerRead(features, placeholders, unusable, distinct);
    }

    private static string? IdOf(JsonElement feature)
    {
        if (!feature.TryGetProperty("id", out var id))
        {
            return null;
        }

        return id.ValueKind switch
        {
            JsonValueKind.String => id.GetString() is { Length: > 0 } s ? s : null,
            JsonValueKind.Number => id.GetRawText(),
            _ => null,
        };
    }

    private static string? Text(JsonElement properties, string name) =>
        properties.ValueKind == JsonValueKind.Object && properties.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    private static double[]? PointOf(JsonElement feature)
    {
        if (!feature.TryGetProperty("geometry", out var geometry) || geometry.ValueKind != JsonValueKind.Object
            || !geometry.TryGetProperty("type", out var type) || type.GetString() != "Point"
            || !geometry.TryGetProperty("coordinates", out var coordinates) || coordinates.ValueKind != JsonValueKind.Array
            || coordinates.GetArrayLength() < 2)
        {
            return null;
        }

        var lon = coordinates[0];
        var lat = coordinates[1];
        if (lon.ValueKind != JsonValueKind.Number || lat.ValueKind != JsonValueKind.Number)
        {
            return null;
        }

        var x = lon.GetDouble();
        var y = lat.GetDouble();
        return double.IsFinite(x) && double.IsFinite(y) && Math.Abs(x) <= 180 && Math.Abs(y) <= 90
            ? [Math.Round(x, Decimals, MidpointRounding.AwayFromZero), Math.Round(y, Decimals, MidpointRounding.AwayFromZero)]
            : null;
    }
}
