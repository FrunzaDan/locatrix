using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>Finds each place's neighbours in the published boundaries (ADR-0037).</summary>
internal sealed class PlaceNeighbourReader(IArtifactStore store)
{
    /// <summary>Level → place id → neighbour ids, for the levels with published boundaries; null after an error.</summary>
    public Dictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>>? Read(
        PlaceFilesInput input, List<GeoEntity> places, IssueLog issues)
    {
        var result = new Dictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>>(StringComparer.Ordinal);
        foreach (var (level, path) in input.Boundaries.OrderBy(b => b.Key, StringComparer.Ordinal))
        {
            try
            {
                var bytes = store.Read(path) ?? throw new FileNotFoundException($"Published boundaries not found: {path}");
                var repaired = new List<string>();
                var polygons = PlaceNeighbours.ReadPolygons(bytes, repaired);
                if (repaired.Count > 0)
                {
                    issues.Info("places.polygon_repaired",
                        $"{level}: {repaired.Count} published polygons were invalid and repaired before looking for neighbours ({string.Join(", ", repaired.Take(10))}).");
                }

                var ids = places.Where(p => p.Level == level).Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
                var known = polygons.Where(p => ids.Contains(p.Id)).ToList();
                var without = ids.Except(known.Select(p => p.Id)).Order(StringComparer.Ordinal).ToList();
                if (without.Count > 0)
                {
                    issues.Warning("places.no_polygon", $"{level}: {without.Count} places have no published polygon and no neighbours ({string.Join(", ", without.Take(10))}).");
                }

                result[level] = PlaceNeighbours.Of(known);
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException
                                           or NetTopologySuite.Geometries.TopologyException)
            {
                issues.Error("places.neighbours_failed", $"{level}: {ex.Message}; place files not written.");
                return null;
            }
        }

        return result;
    }
}
