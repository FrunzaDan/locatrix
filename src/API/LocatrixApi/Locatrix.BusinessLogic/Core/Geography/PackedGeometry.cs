using System.Collections.Concurrent;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Implementation;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// Geometries whose rings keep their coordinates in one <c>double[]</c> (x, y, x, y, …: NTS's
/// <see cref="PackedDoubleCoordinateSequence"/>) instead of one <see cref="Coordinate"/> object and reference per point:
/// 16 bytes a point instead of 40. Used for the large polygon sets a run keeps in memory (the full-resolution UAT
/// polygons, the protected areas). The values are the same doubles, so areas, predicates and overlays give the same results.
/// </summary>
public static class PackedGeometry
{
    private static readonly ConcurrentDictionary<int, GeometryFactory> Factories = new();

    /// <summary>A factory (floating precision) whose geometries are packed: readers and operations given it build packed ones.</summary>
    public static GeometryFactory Factory(int srid) =>
        Factories.GetOrAdd(srid, s => new GeometryFactory(new PrecisionModel(), s, PackedCoordinateSequenceFactory.DoubleFactory));

    /// <summary>Whether every ring or line of the geometry keeps its coordinates packed.</summary>
    public static bool IsPacked(Geometry geometry)
    {
        ArgumentNullException.ThrowIfNull(geometry);
        var packed = true;
        geometry.Apply(new SequenceCheck(seq => packed &= seq is PackedDoubleCoordinateSequence));
        return packed;
    }

    /// <summary>
    /// A packed copy of the geometry with the same coordinates (each ordinate the sequence has, same SRID); the geometry itself
    /// when it is packed already. Another precision model is kept as it is.
    /// </summary>
    public static Geometry Pack(Geometry geometry)
    {
        ArgumentNullException.ThrowIfNull(geometry);
        if (IsPacked(geometry))
        {
            return geometry;
        }

        var factory = geometry.PrecisionModel.PrecisionModelType == PrecisionModels.Floating
            ? Factory(geometry.SRID)
            : new GeometryFactory(geometry.PrecisionModel, geometry.SRID, PackedCoordinateSequenceFactory.DoubleFactory);
        return factory.CreateGeometry(geometry);
    }

    private sealed class SequenceCheck(Action<CoordinateSequence> check) : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => false;

        public void Filter(CoordinateSequence seq) => check(seq);
    }
}
