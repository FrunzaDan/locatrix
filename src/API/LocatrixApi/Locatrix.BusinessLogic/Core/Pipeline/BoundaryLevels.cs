using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// A country's boundary levels as the Boundaries phase publishes them, level by level: a level that fails keeps its
/// previously published file, source and tiles; the bbox is the framing level's, else the previous catalog's.
/// </summary>
public sealed class BoundaryLevels(double[]? bbox)
{
    public Dictionary<string, string> Files { get; } = new(StringComparer.Ordinal);

    public Dictionary<string, string> Sources { get; } = new(StringComparer.Ordinal);

    public Dictionary<string, BoundaryTiles> Tiles { get; } = new(StringComparer.Ordinal);

    public double[]? Bbox { get; set; } = bbox;

    public CountryBoundaries ToCountryBoundaries() => new(Files, Sources, Bbox, Tiles);
}
