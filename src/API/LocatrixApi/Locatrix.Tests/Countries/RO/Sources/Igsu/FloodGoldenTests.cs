using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;
using Locatrix.Tests.Core.Formats.FileGdb;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO;

namespace Locatrix.Tests.Countries.RO.Sources.Igsu;

/// <summary>
/// ADR-0071: the flood analysis's cache key holds <see cref="FloodZoneAnalysis.AnalysisVersion"/>, its own files and its
/// packages, not every file it reaches. This golden test pins the analysis of the real sample (<c>igsu-nz-sample.gdb.zip</c>,
/// 12 KB, 8 areas cut from IGSU's package, see <see cref="FileGdbTests"/>) with one "UAT" box and a tile spec of several
/// passes: tiles, outlines, UAT measures, statistics and catalog. A change anywhere that alters the result fails here until
/// the version is bumped and the new hash pinned under it, in the same change, so the next build computes the analysis again.
/// </summary>
public sealed class FloodGoldenTests
{
    /// <summary>The result's hash for each analysis version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "bea7105b11336f3460d8a8e0506533e0be7153155cdb258423ae6f1663893d76",
    };

    [Fact]
    public void The_analysis_of_the_sample_is_the_one_pinned_for_its_version()
    {
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var uat = factory.CreatePolygon([new(24.6, 43.69), new(24.8, 43.69), new(24.8, 43.73), new(24.6, 43.73), new(24.6, 43.69)]);
        var result = FloodZoneAnalysis.Run(FileGdbTests.Sample, new Dictionary<string, Geometry> { ["RO_TEST"] = uat },
            new FloodTileSpec(PartitionZoom: 8, MaxZoom: 11, BandPoints: 100), TestContext.Current.CancellationToken);

        var hash = Hash(result);

        Assert.True(Pinned.TryGetValue(FloodZoneAnalysis.AnalysisVersion, out var pinned),
            $"No hash pinned for AnalysisVersion {FloodZoneAnalysis.AnalysisVersion}: add [{FloodZoneAnalysis.AnalysisVersion}] = \"{hash}\".");
        Assert.True(pinned == hash,
            $"The flood analysis of the sample changed ({hash}) while AnalysisVersion is still {FloodZoneAnalysis.AnalysisVersion}: " +
            "bump it and pin the new hash under the new version, in the same change (ADR-0071).");
    }

    /// <summary>SHA-256 of every part of the result in a fixed order (the time it took and the memory it used left out).</summary>
    public static string Hash(FloodZoneResult result)
    {
        ArgumentNullException.ThrowIfNull(result);
        var text = new StringBuilder();
        void Line(string line) => text.Append(line).Append('\n');
        static string D(double v) => v.ToString("R", CultureInfo.InvariantCulture);
        var c = result.Catalog;
        Line($"catalog {c.FloodCode} {c.HazardRows} {c.RiskZoneRows}");
        foreach (var (k, v) in c.HazardLabels.OrderBy(p => p.Key))
        {
            Line($"hazard {k} {v}");
        }

        foreach (var (k, v) in c.DepthByRid.OrderBy(p => p.Key))
        {
            Line($"rid {k} {v}");
        }

        var s = result.Stats;
        Line($"stats {string.Join(',', s.AreasByDepth)} {string.Join(',', s.PointsByDepth)} {s.WithoutDepth} {s.Empty} {s.LoadedOn:O}");
        Line($"categories {string.Join(',', s.RowsByCategory.OrderBy(p => p.Key).Select(p => $"{p.Key}={p.Value}"))}");
        Line($"returns {string.Join(',', s.ReturnPeriods.OrderBy(p => p.Key).Select(p => $"{D(p.Key)}={p.Value}"))}");
        Line($"valid {string.Join(',', s.ValidFrom.Select(d => d.ToString("O", CultureInfo.InvariantCulture)))} {string.Join(',', s.ValidTo.Select(d => d.ToString("O", CultureInfo.InvariantCulture)))}");
        Line($"bounds {string.Join(',', result.Bounds.Select(D))} passes {result.Passes}");
        foreach (var ((z, x, y), bytes) in result.Tiles.OrderBy(t => t.Key))
        {
            Line($"tile {z}/{x}/{y} {Convert.ToHexStringLower(SHA256.HashData(bytes))}");
        }

        var wkb = new WKBWriter();
        foreach (var (depth, outline) in result.Outlines.OrderBy(o => o.Key))
        {
            Line($"outline {depth} {Convert.ToHexStringLower(SHA256.HashData(wkb.Write(outline)))}");
        }

        foreach (var (id, uat) in result.Uats.OrderBy(u => u.Key, StringComparer.Ordinal))
        {
            var m = uat.Measure;
            Line($"uat {id} {D(uat.Total)} {D(uat.Weight)} {string.Join(',', m.ByDepth.Select(D))} {D(m.Any)} {m.Merged} {m.Repaired}");
        }

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())));
    }
}
