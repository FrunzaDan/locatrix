using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Basemap;

/// <summary>A folder of downloaded assets: file count, bytes, a SHA-256 over every file's path and hash, and terms.</summary>
public sealed record AssetFolder(string Path, int Files, long Bytes, string Sha256, string Source, string Licence);

/// <summary>
/// The glyphs and sprites the basemap style needs, copied from github.com/protomaps/basemaps-assets at a fixed
/// commit: fonts (PBF glyph ranges of the fonts in its <c>fonts.json</c>, SIL Open Font License, kept with
/// <c>OFL.txt</c>) and the v4 sprites of every flavor (derived from MIT-licensed tangrams/icons, kept with its
/// licence). Files already present are kept, so an interrupted run resumes.
/// </summary>
public sealed class BasemapAssets(IRemoteFiles remote, ILogger logger)
{
    /// <summary>basemaps-assets main on 2025-10-31 (latest on 2026-12-02); sprites v4 match @protomaps/basemaps 5.x.</summary>
    public const string DefaultRef = "028c18f713baecad011301ff7a69acc39bcc2ae7";

    public static readonly string[] Flavors = ["light", "dark", "white", "grayscale", "black"];

    private const string Repository = "https://raw.githubusercontent.com/protomaps/basemaps-assets/";
    private const string TangramsLicence = "https://raw.githubusercontent.com/tangrams/icons/master/LICENSE.md";

    public async Task<(AssetFolder Fonts, AssetFolder Sprites)> FetchAsync(string outDir, string gitRef, int parallel, CancellationToken ct)
    {
        var root = Repository + gitRef + "/";
        var fontNames = JsonSerializer.Deserialize<string[]>(await remote.GetAsync(root + "fonts.json", ct))
            ?? throw new InvalidDataException("basemaps-assets fonts.json is empty.");

        var files = new List<(string Url, string Path)> { (root + "fonts/OFL.txt", "fonts/OFL.txt") };
        foreach (var font in fontNames)
        {
            if (font.Length == 0 || font.Contains('/', StringComparison.Ordinal) || font.Contains("..", StringComparison.Ordinal))
            {
                throw new InvalidDataException($"Unexpected font name in basemaps-assets fonts.json: '{font}'.");
            }

            for (var start = 0; start < 65536; start += 256)
            {
                var name = $"fonts/{font}/{start}-{start + 255}.pbf";
                files.Add((root + "fonts/" + Uri.EscapeDataString(font) + $"/{start}-{start + 255}.pbf", name));
            }
        }

        files.Add((TangramsLicence, "sprites/LICENSE-tangrams-icons.md"));
        foreach (var flavor in Flavors)
        {
            foreach (var file in new[] { flavor + ".json", flavor + ".png", flavor + "@2x.json", flavor + "@2x.png" })
            {
                files.Add((root + "sprites/v4/" + file, "sprites/v4/" + file));
            }
        }

        var missing = files.Where(f => !File.Exists(Path.Combine(outDir, f.Path))).ToList();
        logger.LogInformation("Basemap assets: {Missing} of {Total} files to download from basemaps-assets@{Ref}", missing.Count, files.Count, gitRef[..7]);
        await Parallel.ForEachAsync(missing, new ParallelOptions { MaxDegreeOfParallelism = parallel, CancellationToken = ct }, async (f, token) =>
        {
            var bytes = await remote.GetAsync(f.Url, token);
            var target = Path.Combine(outDir, f.Path);
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            await File.WriteAllBytesAsync(target + ".tmp", bytes, token);
            File.Move(target + ".tmp", target, overwrite: true);
        });

        var fonts = Summarise(outDir, "fonts", files, $"{Repository}{gitRef}/fonts ({string.Join(", ", fontNames)})",
            "SIL Open Font License 1.1 (fonts/OFL.txt)");
        var sprites = Summarise(outDir, "sprites", files, $"{Repository}{gitRef}/sprites/v4",
            "MIT, derived from tangrams/icons (sprites/LICENSE-tangrams-icons.md)");
        return (fonts, sprites);
    }

    private static AssetFolder Summarise(string outDir, string folder, List<(string Url, string Path)> files, string source, string licence)
    {
        var listing = new StringBuilder();
        long bytes = 0;
        var mine = files.Where(f => f.Path.StartsWith(folder + "/", StringComparison.Ordinal)).OrderBy(f => f.Path, StringComparer.Ordinal).ToList();
        foreach (var f in mine)
        {
            var content = File.ReadAllBytes(Path.Combine(outDir, f.Path));
            bytes += content.Length;
            listing.Append(f.Path).Append('\t').Append(Convert.ToHexStringLower(SHA256.HashData(content))).Append('\n');
        }

        var sha = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(listing.ToString())));
        return new AssetFolder(folder, mine.Count, bytes, sha, source, licence);
    }
}
