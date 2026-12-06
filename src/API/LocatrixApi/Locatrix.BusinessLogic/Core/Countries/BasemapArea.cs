namespace Locatrix.BusinessLogic.Core.Countries;

/// <summary>
/// A country's basemap extract: the box (degrees) covering the country with a small margin, and the zoom from which tiles
/// are kept only within <paramref name="ClipMarginKm"/> of the country's outline.
/// </summary>
public sealed record BasemapArea(double West, double South, double East, double North, int ClipFromZoom, double ClipMarginKm);
