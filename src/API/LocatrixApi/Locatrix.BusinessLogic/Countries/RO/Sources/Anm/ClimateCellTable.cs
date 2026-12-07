using Locatrix.BusinessLogic.Core.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm;

/// <summary>
/// Which UAT each cell of one grid belongs to (ADR-0068): the UAT whose polygon covers the cell's centre, found with the
/// point-in-polygon index of point placing (<see cref="LowestLevelLocator"/>). A UAT that covers no cell centre (smaller
/// than a cell, or a thin strip between centres) takes the one cell nearest a point inside its polygon
/// (<see cref="Geometry.InteriorPoint"/>), so every UAT gets a value; such a UAT does not weigh in county and national means.
/// Built once per grid and boundary edition and kept in the disk cache.
/// </summary>
/// <param name="Grid">The grid's <see cref="ClimateGrid.Signature"/>.</param>
/// <param name="Places">The UAT ids, sorted; the indexes below point into this list.</param>
/// <param name="CellPlace">Per cell (row-major lat × lon): the index of its UAT in <see cref="Places"/>, −1 when its centre is in none.</param>
/// <param name="StandIn">Per UAT: −1 when it covers cell centres, else the cell that stands for it.</param>
public sealed record ClimateCellTable(string Grid, IReadOnlyList<string> Places, int[] CellPlace, int[] StandIn)
{
    /// <summary>The table of a grid over these polygons (place id → polygon, WGS 84; the grid's coordinates are read as WGS 84 too).</summary>
    public static ClimateCellTable Build(ClimateGrid grid, IReadOnlyDictionary<string, Geometry> polygons, Func<Point, string?> find)
    {
        ArgumentNullException.ThrowIfNull(grid);
        ArgumentNullException.ThrowIfNull(polygons);
        ArgumentNullException.ThrowIfNull(find);
        var places = polygons.Keys.Order(StringComparer.Ordinal).ToList();
        var index = places.Select((id, i) => (id, i)).ToDictionary(p => p.id, p => p.i, StringComparer.Ordinal);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var cellPlace = new int[grid.Cells];
        var covered = new bool[places.Count];
        for (var row = 0; row < grid.Lat.Length; row++)
        {
            for (var col = 0; col < grid.Lon.Length; col++)
            {
                var id = find(factory.CreatePoint(new Coordinate(grid.Lon[col], grid.Lat[row])));
                var cell = (row * grid.Lon.Length) + col;
                if (id is not null && index.TryGetValue(id, out var place))
                {
                    cellPlace[cell] = place;
                    covered[place] = true;
                }
                else
                {
                    cellPlace[cell] = -1;
                }
            }
        }

        var standIn = new int[places.Count];
        for (var p = 0; p < places.Count; p++)
        {
            standIn[p] = covered[p] ? -1 : NearestCell(grid, polygons[places[p]].InteriorPoint.Coordinate);
        }

        return new ClimateCellTable(grid.Signature, places, cellPlace, standIn);
    }

    /// <summary>The cell whose centre is nearest a point (clamped to the grid; the axes are evenly spaced).</summary>
    public static int NearestCell(ClimateGrid grid, Coordinate point)
    {
        ArgumentNullException.ThrowIfNull(grid);
        ArgumentNullException.ThrowIfNull(point);
        return (Nearest(grid.Lat, point.Y) * grid.Lon.Length) + Nearest(grid.Lon, point.X);
    }

    private static int Nearest(double[] axis, double value)
    {
        var step = axis[1] - axis[0];
        var i = (int)Math.Round((value - axis[0]) / step, MidpointRounding.AwayFromZero);
        return Math.Clamp(i, 0, axis.Length - 1);
    }
}
