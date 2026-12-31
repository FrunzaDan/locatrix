using System.Text;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// The disk cache format of <see cref="AnarFloodCut"/> (ADR-0071): a binary file with every member exactly (doubles as their bits, outlines as
/// WKB, tiles by zoom, x and y), so the overlay is written from it byte for byte as from a fresh cut.
/// </summary>
public static class AnarFloodCutFile
{
    private const string Magic = "LXANARFL1";

    /// <summary>More bytes than any tile or outline has: a length above it is a damaged file.</summary>
    private const int LargestBlock = 64 * 1024 * 1024;

    public static void Write(Stream stream, AnarFloodCut cut, DateTimeOffset computedAt, double seconds)
    {
        ArgumentNullException.ThrowIfNull(cut);
        using var w = new BinaryWriter(stream, Encoding.UTF8, leaveOpen: true);
        w.Write(Magic);
        w.Write(computedAt.UtcTicks);
        w.Write(seconds);
        w.Write(cut.Areas);
        w.Write(cut.Repaired);
        w.Write(cut.LoadedOn);
        w.Write(cut.Missing.Count);
        foreach (var m in cut.Missing)
        {
            w.Write(m.Id);
            w.Write(m.Scenario.Value);
            w.Write(m.Cause.Value);
            w.Write(m.Middle.X);
            w.Write(m.Middle.Y);
        }

        var wkb = new WKBWriter();
        w.Write(cut.Parts.Count);
        foreach (var p in cut.Parts)
        {
            w.Write(p.Scenario.Value);
            w.Write(p.Cause.Value);
            w.Write(p.Km2);
            WriteBlock(w, p.Outline is null ? [] : wkb.Write(p.Outline));
        }

        w.Write(cut.Bounds.Length);
        foreach (var b in cut.Bounds)
        {
            w.Write(b);
        }

        w.Write(cut.Tiles.Count);
        foreach (var ((z, x, y), bytes) in cut.Tiles.OrderBy(t => t.Key))
        {
            w.Write(z);
            w.Write(x);
            w.Write(y);
            WriteBlock(w, bytes);
        }

        w.Write(Magic);
    }

    /// <exception cref="InvalidDataException">The file is not a complete cut of this format.</exception>
    public static (AnarFloodCut Cut, DateTimeOffset ComputedAt, double Seconds) Read(Stream stream)
    {
        using var r = new BinaryReader(stream, Encoding.UTF8, leaveOpen: true);
        try
        {
            if (r.ReadString() != Magic)
            {
                throw new InvalidDataException("not a file of flood areas");
            }

            var computedAt = new DateTimeOffset(r.ReadInt64(), TimeSpan.Zero);
            var seconds = r.ReadDouble();
            var (areas, repaired, loadedOn) = (r.ReadInt32(), r.ReadInt32(), r.ReadString());
            var missing = new List<MissingFloodArea>();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                missing.Add(new MissingFloodArea(r.ReadInt32(), Scenario(r.ReadString()), Cause(r.ReadString()), new Point(r.ReadDouble(), r.ReadDouble()) { SRID = 4326 }));
            }

            var wkb = new WKBReader();
            var parts = new List<FloodPartCut>();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                parts.Add(new FloodPartCut(Scenario(r.ReadString()), Cause(r.ReadString()), r.ReadDouble(),
                    ReadBlock(r) is { Length: > 0 } outline ? (MultiPolygon)wkb.Read(outline) : null));
            }

            var bounds = new List<double>();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                bounds.Add(r.ReadDouble());
            }

            var tiles = new Dictionary<(int Z, int X, int Y), byte[]>();
            for (var i = r.ReadInt32(); i > 0; i--)
            {
                tiles.Add((r.ReadInt32(), r.ReadInt32(), r.ReadInt32()), ReadBlock(r));
            }

            return r.ReadString() == Magic
                ? (new AnarFloodCut(areas, missing, repaired, loadedOn, parts, [.. bounds], tiles), computedAt, seconds)
                : throw new InvalidDataException("it does not end where expected");
        }
        catch (EndOfStreamException ex)
        {
            throw new InvalidDataException("it is cut short", ex);
        }
        catch (Exception ex) when (ex is ArgumentException or FormatException or OverflowException or InvalidCastException or ParseException)
        {
            throw new InvalidDataException($"it is damaged: {ex.Message}", ex);
        }
    }

    private static FloodScenario Scenario(string value) =>
        AnarFloodZones.Scenarios.FirstOrDefault(s => s.Value == value) ?? throw new InvalidDataException($"unknown likelihood '{value}'");

    private static FloodCause Cause(string value) =>
        AnarFloodZones.Causes.FirstOrDefault(c => c.Value == value) ?? throw new InvalidDataException($"unknown kind '{value}'");

    private static void WriteBlock(BinaryWriter w, byte[] bytes)
    {
        w.Write(bytes.Length);
        w.Write(bytes);
    }

    private static byte[] ReadBlock(BinaryReader r)
    {
        var length = r.ReadInt32();
        if (length is < 0 or > LargestBlock)
        {
            throw new InvalidDataException($"a block of {length} bytes");
        }

        var bytes = r.ReadBytes(length);
        return bytes.Length == length ? bytes : throw new EndOfStreamException();
    }
}
