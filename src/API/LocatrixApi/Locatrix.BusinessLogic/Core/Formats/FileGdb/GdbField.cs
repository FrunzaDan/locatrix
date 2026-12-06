namespace Locatrix.BusinessLogic.Core.Formats.FileGdb;

/// <summary>FileGDB field types (FGDB specification, "Field description section"). Only some are read (ADR-0017).</summary>
public enum GdbFieldType : byte
{
    SmallInteger = 0,
    LongInteger = 1,
    Single32 = 2,
    Double64 = 3,
    Text = 4,
    Date = 5,
    ObjectId = 6,
    Geometry = 7,
    Blob = 8,
    Raster = 9,
    Uuid = 10,
    GlobalUuid = 11,
    Xml = 12,
    BigInteger = 13,
    DateOnly = 14,
    TimeOnly = 15,
    DateTimeOffset = 16,
}

/// <summary>
/// How a geometry field stores coordinates: <c>x = varint / XyScale + XOrigin</c> (same for y), in the spatial reference
/// given as Esri WKT.
/// </summary>
public sealed record GdbGeometryDefinition(string SpatialReferenceWkt, double XOrigin, double YOrigin, double XyScale);

/// <summary>One column of a FileGDB table, in storage order.</summary>
public sealed record GdbField(string Name, string Alias, GdbFieldType Type, bool Nullable, GdbGeometryDefinition? Geometry = null);

/// <summary>The file uses something this reader deliberately does not support (ADR-0017): fail rather than guess.</summary>
public sealed class FileGdbNotSupportedException(string message) : NotSupportedException(message);
