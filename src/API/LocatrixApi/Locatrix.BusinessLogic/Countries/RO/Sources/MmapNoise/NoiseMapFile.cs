using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.Domain.Build;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.MmapNoise;

/// <summary>
/// The disk cache format of a <see cref="NoiseMapCut"/>: binary, doubles as their bits, geometries as WKB, so an overlay is
/// written from it byte for byte as from a fresh cut. The content's SHA-256 stands before it: a damaged entry is never used.
/// </summary>
public static class NoiseMapFile
{
    private static readonly byte[] Magic = "LXNOISE1"u8.ToArray();

    public static void Write(Stream stream, NoiseMapCut cut, DateTimeOffset computedAt, TimeSpan elapsed)
    {
        ArgumentNullException.ThrowIfNull(stream);
        ArgumentNullException.ThrowIfNull(cut);
        using var content = new MemoryStream();
        using (var w = new BinaryWriter(content, Encoding.UTF8, leaveOpen: true))
        {
            w.Write(computedAt.UtcTicks);
            w.Write(elapsed.Ticks);
            w.Write(cut.Rows);
            w.Write(cut.Issues.Count);
            foreach (var issue in cut.Issues)
            {
                w.Write(issue.Severity);
                w.Write(issue.Code);
                w.Write(issue.Message);
                w.Write(issue.Context is not null);
                w.Write(issue.Context ?? "");
            }

            var wkb = new WKBWriter();
            w.Write(cut.Features.Count);
            foreach (var f in cut.Features)
            {
                w.Write(f.Id);
                w.Write(f.Name);
                w.Write((string)f.Properties["level"]!);
                w.Write((string)f.Properties["origin"]!);
                w.Write((double)f.Properties["areaKm2"]!);
                WriteBytes(w, wkb.Write(f.Geometry));
            }

            w.Write(cut.Tiles.Count);
            foreach (var ((z, x, y), mvt) in cut.Tiles.OrderBy(t => t.Key))
            {
                w.Write(z);
                w.Write(x);
                w.Write(y);
                WriteBytes(w, mvt);
            }

            w.Write(cut.Bounds.Length);
            foreach (var bound in cut.Bounds)
            {
                w.Write(bound);
            }
        }

        var bytes = content.GetBuffer().AsSpan(0, (int)content.Length);
        stream.Write(Magic);
        stream.Write(SHA256.HashData(bytes));
        stream.Write(bytes);
    }

    /// <exception cref="InvalidDataException">The entry is not a complete, undamaged cut of this format.</exception>
    public static (NoiseMapCut Cut, DateTimeOffset ComputedAt, TimeSpan Elapsed) Read(Stream stream)
    {
        ArgumentNullException.ThrowIfNull(stream);
        var head = new byte[Magic.Length + SHA256.HashSizeInBytes];
        if (stream.ReadAtLeast(head, head.Length, throwOnEndOfStream: false) < head.Length || !head.AsSpan(0, Magic.Length).SequenceEqual(Magic))
        {
            throw new InvalidDataException("not a noise map entry");
        }

        using var content = new MemoryStream();
        stream.CopyTo(content);
        if (!SHA256.HashData(content.GetBuffer().AsSpan(0, (int)content.Length)).AsSpan().SequenceEqual(head.AsSpan(Magic.Length)))
        {
            throw new InvalidDataException("its content is damaged or cut short");
        }

        content.Position = 0;
        using var r = new BinaryReader(content, Encoding.UTF8);
        var computedAt = new DateTimeOffset(r.ReadInt64(), TimeSpan.Zero);
        var elapsed = TimeSpan.FromTicks(r.ReadInt64());
        var rows = r.ReadInt32();
        var issues = new List<BuildIssue>();
        for (var i = r.ReadInt32(); i > 0; i--)
        {
            var (severity, code, message) = (r.ReadString(), r.ReadString(), r.ReadString());
            var (hasContext, context) = (r.ReadBoolean(), r.ReadString());
            issues.Add(new BuildIssue(severity, code, message, hasContext ? context : null));
        }

        var wkb = new WKBReader();
        var features = new List<OverlayFeature>();
        for (var i = r.ReadInt32(); i > 0; i--)
        {
            var (id, name, level, origin, areaKm2) = (r.ReadString(), r.ReadString(), r.ReadString(), r.ReadString(), r.ReadDouble());
            features.Add(NoiseMapCut.Feature(id, name, wkb.Read(r.ReadBytes(r.ReadInt32())), level, origin, areaKm2));
        }

        var tiles = new Dictionary<(int Z, int X, int Y), byte[]>();
        for (var i = r.ReadInt32(); i > 0; i--)
        {
            var key = (r.ReadInt32(), r.ReadInt32(), r.ReadInt32());
            tiles[key] = r.ReadBytes(r.ReadInt32());
        }

        var bounds = new double[r.ReadInt32()];
        for (var i = 0; i < bounds.Length; i++)
        {
            bounds[i] = r.ReadDouble();
        }

        return (new NoiseMapCut(rows, issues, features, tiles, bounds), computedAt, elapsed);
    }

    private static void WriteBytes(BinaryWriter w, byte[] bytes)
    {
        w.Write(bytes.Length);
        w.Write(bytes);
    }
}
