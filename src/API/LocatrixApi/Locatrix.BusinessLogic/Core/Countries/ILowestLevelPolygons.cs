using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// The full-resolution polygons of a country's lowest boundary level (municipalities), as its boundary source reads them
/// before simplifying: point placing and grid cutting run on these.
/// </summary>
public interface ILowestLevelPolygons
{
    /// <summary>Where the polygons are downloaded from: the context of issues and a source URL of what is built on them.</summary>
    string SourceUrl { get; }

    /// <summary>
    /// The sources an artifact built on the polygons cites besides its own: the polygons' source and the register their
    /// ids come from.
    /// </summary>
    IReadOnlyList<string> SourceIds { get; }

    /// <summary>
    /// Place id → polygon (WGS 84), repaired and merged. The dictionary is the caller's own; the polygons are shared and
    /// must not be changed. Problems go to <paramref name="issues"/>.
    /// </summary>
    Task<Dictionary<string, Geometry>> LoadAsync(GeographyReference geography, IssueLog issues, CancellationToken ct);
}
