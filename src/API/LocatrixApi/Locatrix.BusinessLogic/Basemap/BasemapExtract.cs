using System.Diagnostics;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Microsoft.Extensions.Logging;
using NetTopologySuite.Features;
using NetTopologySuite.IO.Converters;
using NetTopologySuite.Operation.Union;

namespace Locatrix.BusinessLogic.Basemap;

/// <summary>Options of the <c>basemap</c> command.</summary>
/// <param name="Box">Overrides the region's box.</param>
/// <param name="Build">A Protomaps build key (<c>20261202</c>); default the latest.</param>
/// <param name="Clip">Keep high-zoom tiles only near the country's outline (<see cref="BasemapRegion"/>).</param>
public sealed record BasemapOptions(
    string OutDir,
    string CountryCode,
    GeoBox? Box = null,
    int MaxZoom = 15,
    bool Clip = true,
    string? Build = null,
    string AssetsRef = BasemapAssets.DefaultRef,
    bool SkipArchive = false,
    bool SkipAssets = false,
    bool DryRun = false,
    int Parallel = 8);

/// <summary>What is in a basemap folder, written next to it as <c>manifest.json</c>.</summary>
public sealed record BasemapManifest(
    string Description,
    DateTimeOffset CreatedAt,
    BasemapManifestRegion Region,
    BasemapManifestArchive? Archive,
    AssetFolder? Fonts,
    AssetFolder? Sprites,
    IReadOnlyList<string> Attribution);

public sealed record BasemapManifestRegion(string Country, double[] Bbox, string? ClipOutline, double? ClipMarginKm, int? ClipFromZoom);

public sealed record BasemapManifestArchive(
    string Path,
    long Bytes,
    string Sha256,
    int MinZoom,
    int MaxZoom,
    ulong AddressedTiles,
    ulong TileEntries,
    ulong TileContents,
    IReadOnlyDictionary<string, ZoomStats> PerZoom,
    string SourceUrl,
    string SourceVersion,
    DateTimeOffset SourceUploaded,
    string? SourceETag,
    string SourceLicence);

/// <summary>
/// The <c>basemap</c> command: cuts the country out of the latest Protomaps planet build into one PMTiles archive
/// (zoom 0 to 15 by default: the Detailed view's 3D buildings need zoom 15), fetches the fonts and sprites of the
/// style, and writes <c>manifest.json</c>. The output folder is git-ignored and served as static files (ADR-0019).
/// </summary>
/// <param name="packs">The country packs: the region of <see cref="BasemapOptions.CountryCode"/> is its pack's (<see cref="ICountryPack.Basemap"/>).</param>
public sealed class BasemapExtract(IRemoteFiles remote, IArtifactStore artifacts, ILogger<BasemapExtract> logger, IEnumerable<ICountryPack> packs)
{
    public const string ArchiveName = "basemap.pmtiles";
    public const string ManifestName = "manifest.json";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private static readonly JsonSerializerOptions GeoJson = new() { Converters = { new GeoJsonConverterFactory() } };

    public async Task<int> RunAsync(BasemapOptions options, CancellationToken ct)
    {
        var region = BasemapRegions.Find(packs, options.CountryCode);
        var box = (options.Box ?? region.Box).Validated();
        Directory.CreateDirectory(options.OutDir);
        var manifestPath = Path.Combine(options.OutDir, ManifestName);
        var previous = File.Exists(manifestPath)
            ? JsonSerializer.Deserialize<BasemapManifest>(await File.ReadAllTextAsync(manifestPath, ct), Json)
            : null;

        var (mask, outline) = options.Clip ? LoadMask(region) : (null, null);
        BasemapManifestArchive? archive = previous?.Archive;
        if (!options.SkipArchive)
        {
            archive = await ExtractAsync(options, box, mask, ct);
            if (archive is null)
            {
                return 0; // dry run
            }
        }

        AssetFolder? fonts = previous?.Fonts, sprites = previous?.Sprites;
        if (!options.SkipAssets)
        {
            (fonts, sprites) = await new BasemapAssets(remote, logger).FetchAsync(options.OutDir, options.AssetsRef, options.Parallel, ct);
        }

        var manifest = new BasemapManifest(
            $"Basemap of {region.Name}: an extract of the Protomaps daily build, with the fonts and sprites of its style.",
            DateTimeOffset.UtcNow,
            new BasemapManifestRegion(region.CountryCode, box.ToArray(), outline, mask?.MarginKm, mask?.FromZoom),
            archive,
            fonts,
            sprites,
            [
                "© OpenStreetMap contributors (ODbL 1.0; the tiles are a Produced Work): https://www.openstreetmap.org/copyright",
                "Landcover at zoom 0–7 from ESA WorldCover (CC BY 4.0) when the style shows the landcover layer",
                "Natural Earth (public domain)",
            ]);
        await File.WriteAllTextAsync(manifestPath + ".tmp", JsonSerializer.Serialize(manifest, Json), ct);
        File.Move(manifestPath + ".tmp", manifestPath, overwrite: true);
        logger.LogInformation("Wrote {Manifest}", manifestPath);
        return 0;
    }

    private async Task<BasemapManifestArchive?> ExtractAsync(BasemapOptions options, GeoBox box, RegionMask? mask, CancellationToken ct)
    {
        var clock = Stopwatch.StartNew();
        var build = await ProtomapsBuilds.ResolveAsync(remote, options.Build, ct);
        logger.LogInformation("Source: {Url} (tiles {Version}, uploaded {Uploaded:yyyy-MM-dd HH:mm}Z, {Size:N0} bytes)", build.Url, build.Version, build.Uploaded, build.Size);
        var source = await ExtractPlanner.OpenAsync(remote, build.Url, ct);
        if (options.MaxZoom > source.Header.MaxZoom)
        {
            throw new ArgumentException($"--maxzoom {options.MaxZoom} is above the source's {source.Header.MaxZoom}.");
        }

        var tiles = TileSelection.InBox(box, 0, options.MaxZoom, mask);
        logger.LogInformation("Box {Box}, zoom 0–{MaxZoom}{Clip}: {Count:N0} tiles to look up", box, options.MaxZoom,
            mask is null ? "" : $", clipped to {mask.MarginKm} km around the outline from zoom {mask.FromZoom}", tiles.Count);
        var located = await ExtractPlanner.ResolveAsync(remote, source, tiles, options.Parallel, ct);
        var plan = ExtractPlanner.Plan(source, tiles, located, box, options.MaxZoom);
        foreach (var (z, stats) in plan.PerZoom)
        {
            logger.LogInformation("  z{Zoom,-2} {Tiles,9:N0} tiles {Bytes,15:N0} bytes", z, stats.Tiles, stats.Bytes);
        }

        logger.LogInformation("Plan: {Found:N0} of {Requested:N0} tiles in the source, {Contents:N0} distinct, archive {Archive:N0} bytes; {Ranges:N0} requests fetching {Fetched:N0} bytes ({Seconds:N0} s so far)",
            plan.Header.AddressedTiles, plan.RequestedTiles, plan.Header.TileContents, plan.ArchiveLength, plan.Ranges.Count, plan.FetchedBytes, clock.Elapsed.TotalSeconds);
        if (options.DryRun)
        {
            return null;
        }

        var drive = new DriveInfo(Path.GetFullPath(options.OutDir));
        if ((ulong)drive.AvailableFreeSpace < plan.ArchiveLength + (512UL << 20))
        {
            throw new IOException($"Not enough disk space: the archive needs {plan.ArchiveLength:N0} bytes plus 512 MB, {drive.AvailableFreeSpace:N0} free.");
        }

        var path = Path.Combine(options.OutDir, ArchiveName);
        var written = await new ExtractWriter(remote, logger).WriteAsync(plan, path, options.Parallel, ct);
        logger.LogInformation("Wrote {Path}: {Bytes:N0} bytes, sha256 {Sha} ({Seconds:N0} s)", written.Path, written.Bytes, written.Sha256, clock.Elapsed.TotalSeconds);
        var h = plan.Header;
        return new BasemapManifestArchive(
            ArchiveName, written.Bytes, written.Sha256, h.MinZoom, h.MaxZoom, h.AddressedTiles, h.TileEntries, h.TileContents,
            plan.PerZoom.ToDictionary(p => p.Key.ToString(System.Globalization.CultureInfo.InvariantCulture), p => p.Value),
            build.Url, build.Version, build.Uploaded, source.ETag,
            "ODbL 1.0 (Produced Work of OpenStreetMap); attribute © OpenStreetMap contributors");
    }

    /// <summary>The country's outline from the published catalog (its coarsest boundary level), as a clip mask.</summary>
    private (RegionMask Mask, string Outline) LoadMask(BasemapRegion region)
    {
        var catalogBytes = artifacts.Read("catalog.json")
            ?? throw new InvalidOperationException("catalog.json is not published: run the pipeline first, or pass --no-clip.");
        using var catalog = JsonDocument.Parse(catalogBytes);
        var country = catalog.RootElement.GetProperty("countries").EnumerateArray()
            .FirstOrDefault(c => c.GetProperty("code").GetString() == region.CountryCode);
        if (country.ValueKind == JsonValueKind.Undefined)
        {
            throw new InvalidOperationException($"Country {region.CountryCode} is not in the published catalog.");
        }

        var level = country.GetProperty("levels").EnumerateArray()
            .First(l => l.GetProperty("hasBoundaries").GetBoolean()).GetProperty("id").GetString()!;
        var path = country.GetProperty("boundaries").GetProperty(level).GetString()!;
        var features = JsonSerializer.Deserialize<FeatureCollection>(
            artifacts.Read(path) ?? throw new InvalidOperationException($"{path} is not published."), GeoJson)
            ?? throw new InvalidDataException($"{path} is empty.");
        var outline = CascadedPolygonUnion.Union(features.Select(f => f.Geometry).ToList());
        if (country.TryGetProperty("bbox", out var bbox) && bbox.ValueKind == JsonValueKind.Array)
        {
            var b = bbox.EnumerateArray().Select(v => v.GetDouble()).ToArray();
            if (!region.Box.Contains(new GeoBox(b[0], b[1], b[2], b[3])))
            {
                logger.LogWarning("The basemap box {Box} does not contain the country's published box {Published}", region.Box, string.Join(',', b));
            }
        }

        return (new RegionMask(outline, region.ClipMarginKm, region.ClipFromZoom), path);
    }
}
