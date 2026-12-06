using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;
using NetTopologySuite.Index.Strtree;
using NetTopologySuite.IO.Converters;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>
/// The places of a level that share a border with each other (ADR-0037): a shared line, not just a point, from the
/// level's published polygons. Candidates come from an STR-tree of the envelopes; two polygons are neighbours when their
/// boundaries meet along a line (or, in a coverage that is not exact, their interiors overlap).
/// </summary>
public static class PlaceNeighbours
{
    private static readonly JsonSerializerOptions GeoJsonOptions = new() { Converters = { new GeoJsonConverterFactory() } };

    /// <summary>The polygons of a published boundary GeoJSON, by the feature's <c>id</c> property (else its id).</summary>
    /// <param name="repaired">Gets the ids of polygons that were invalid and were repaired with <see cref="GeometryFixer"/>.</param>
    public static IReadOnlyList<(string Id, Geometry Geometry)> ReadPolygons(byte[] geoJson, ICollection<string> repaired)
    {
        ArgumentNullException.ThrowIfNull(repaired);
        using var document = JsonDocument.Parse(geoJson);
        PublishedFileVersion.Check(document.RootElement, "a boundary GeoJSON");
        var result = new List<(string, Geometry)>();
        foreach (var feature in document.RootElement.GetProperty("features").EnumerateArray())
        {
            var id = feature.TryGetProperty("properties", out var properties) && properties.ValueKind == JsonValueKind.Object
                     && properties.TryGetProperty("id", out var idProperty) && idProperty.ValueKind == JsonValueKind.String
                ? idProperty.GetString()!
                : feature.GetProperty("id").GetString()!;
            var geometry = feature.GetProperty("geometry").Deserialize<Geometry>(GeoJsonOptions)
                ?? throw new InvalidDataException($"Boundary feature {id} has no geometry.");
            if (!geometry.IsValid)
            {
                geometry = GeometryFixer.Fix(geometry);
                repaired.Add(id);
            }

            result.Add((id, geometry));
        }

        return result;
    }

    /// <summary>Place id → the ids of its neighbours, sorted (ordinal); every id of <paramref name="polygons"/> has an entry.</summary>
    public static IReadOnlyDictionary<string, IReadOnlyList<string>> Of(IReadOnlyList<(string Id, Geometry Geometry)> polygons)
    {
        ArgumentNullException.ThrowIfNull(polygons);
        var tree = new STRtree<int>();
        for (var i = 0; i < polygons.Count; i++)
        {
            tree.Insert(polygons[i].Geometry.EnvelopeInternal, i);
        }

        tree.Build();
        var neighbours = polygons.Select(_ => new SortedSet<string>(StringComparer.Ordinal)).ToArray();
        for (var i = 0; i < polygons.Count; i++)
        {
            var (id, geometry) = polygons[i];
            foreach (var j in tree.Query(geometry.EnvelopeInternal))
            {
                // Each pair once; a place listed twice (several features) is not its own neighbour.
                if (j <= i || polygons[j].Id == id || !ShareBorder(geometry, polygons[j].Geometry))
                {
                    continue;
                }

                neighbours[i].Add(polygons[j].Id);
                neighbours[j].Add(id);
            }
        }

        var result = new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal);
        for (var i = 0; i < polygons.Count; i++)
        {
            result[polygons[i].Id] = result.TryGetValue(polygons[i].Id, out var earlier)
                ? [.. earlier.Union(neighbours[i]).Order(StringComparer.Ordinal)]
                : [.. neighbours[i]];
        }

        return result;
    }

    /// <summary>A shared line (boundaries meet in a curve) or an overlap; a single point is not a border.</summary>
    public static bool ShareBorder(Geometry a, Geometry b)
    {
        ArgumentNullException.ThrowIfNull(a);
        ArgumentNullException.ThrowIfNull(b);
        if (!a.EnvelopeInternal.Intersects(b.EnvelopeInternal))
        {
            return false;
        }

        var matrix = a.Relate(b);
        return matrix.Get(Location.Boundary, Location.Boundary) >= Dimension.Curve
               || matrix.Get(Location.Interior, Location.Interior) == Dimension.Surface;
    }
}
