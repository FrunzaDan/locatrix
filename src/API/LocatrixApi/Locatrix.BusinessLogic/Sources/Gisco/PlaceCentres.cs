using Locatrix.BusinessLogic.Core.Geography;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>A place's centre in degrees (WGS 84).</summary>
/// <param name="Inhabited">False: the place has no resident in the grid, and the point is only one inside its area.</param>
public sealed record PlaceCentre(string PlaceId, double Longitude, double Latitude, bool Inhabited);

/// <summary>
/// The centre of a place as its people live in it (ADR-0105): among the inhabited 1 km² cells of the census grid, the one
/// with the shortest total distance to all the place's residents (the residents' median cell). Unlike the weighted mean it
/// is always a cell where people live, never the empty field between two villages; unlike the densest cell it is not
/// drawn to one dense district at the edge of a city.
/// </summary>
public static class PlaceCentres
{
    /// <summary>Each polygon's centre, by place id. A cell crossing borders shares its residents by area, as in the grid dataset (ADR-0022).</summary>
    /// <param name="projected">Place id → polygon in EPSG:3035 metres.</param>
    public static IReadOnlyList<PlaceCentre> Of(IReadOnlyDictionary<string, Geometry> projected, IReadOnlyList<GridCell> cells)
    {
        ArgumentNullException.ThrowIfNull(projected);
        ArgumentNullException.ThrowIfNull(cells);
        var inhabited = cells.Where(c => c.Population > 0).ToDictionary(c => (c.Easting, c.Northing));
        // In a fixed order, so the sums (and a tie between two cells) come out the same in every build.
        var pieces = PopulationGridBuilder.Pieces(projected, inhabited)
            .OrderBy(p => p.Uat, StringComparer.Ordinal).ThenBy(p => p.Cell.Northing).ThenBy(p => p.Cell.Easting)
            .ToList();
        var areas = pieces.GroupBy(p => p.Cell).ToDictionary(g => g.Key, g => g.Sum(p => p.Area));
        var residents = pieces.ToLookup(p => p.Uat, p => (p.Cell, Residents: p.Cell.Population * p.Area / areas[p.Cell]), StringComparer.Ordinal);

        return
        [
            .. projected.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p =>
            {
                var own = residents[p.Key].ToList();
                var point = own.Count > 0 ? PointIn(p.Value, MedianCell(own)) : p.Value.InteriorPoint.Coordinate;
                var (longitude, latitude) = Laea3035.Inverse(point.X, point.Y);
                return new PlaceCentre(p.Key, longitude, latitude, own.Count > 0);
            }),
        ];
    }

    /// <summary>
    /// The cell with the shortest total distance to the residents (each at the middle of their cell); of equal ones the
    /// cell with more residents, then the southern and western one.
    /// </summary>
    public static GridCell MedianCell(IReadOnlyList<(GridCell Cell, double Residents)> cells)
    {
        ArgumentNullException.ThrowIfNull(cells);
        double Total(GridCell from) => cells.Sum(c => c.Residents * Math.Sqrt(Square(c.Cell.Easting - from.Easting) + Square(c.Cell.Northing - from.Northing)));
        return cells.OrderBy(c => Total(c.Cell)).ThenByDescending(c => c.Residents).ThenBy(c => c.Cell.Northing).ThenBy(c => c.Cell.Easting).First().Cell;
    }

    private static double Square(long metres) => (double)metres * metres;

    /// <summary>The middle of the cell, or a point of its part inside the place when the middle lies across the border.</summary>
    private static Coordinate PointIn(Geometry place, GridCell cell)
    {
        var square = place.Factory.ToGeometry(new Envelope(cell.Easting, cell.Easting + GridCell.Size, cell.Northing, cell.Northing + GridCell.Size));
        var middle = square.Centroid;
        return place.Covers(middle)
            ? middle.Coordinate
            : OverlayNGRobust.Overlay(place, square, SpatialFunction.Intersection).InteriorPoint.Coordinate;
    }
}
