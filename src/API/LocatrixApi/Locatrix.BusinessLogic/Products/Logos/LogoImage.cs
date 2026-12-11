using System.Buffers.Binary;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Text;

namespace Locatrix.BusinessLogic.Products.Logos;

/// <summary>What a downloaded file is as an image: its extension and size in pixels (0 × 0: scalable, an SVG).</summary>
public sealed record LogoImageInfo(string Extension, int Width, int Height)
{
    /// <summary>An SVG: drawn sharp at any size.</summary>
    public bool Scalable => Extension == "svg";

    /// <summary>The longer side's length over the shorter's; 1 for an SVG without a view box.</summary>
    public double Aspect => Width <= 0 || Height <= 0 ? 1 : Math.Max(Width, Height) / (double)Math.Min(Width, Height);

    public string Describe() => Scalable ? "SVG" : $"{Width}×{Height} {Extension.ToUpperInvariant()}";
}

/// <summary>
/// Reads a downloaded file as an image by its first bytes, never by the server's content type or the URL's extension
/// (ADR-0085): PNG, JPEG, GIF, WebP, ICO (its largest entry) or SVG. A portal's "not found" page sent with HTTP 200 is
/// HTML, not an image, and is refused. An SVG with scripts, event handlers, <c>javascript:</c> links, embedded documents,
/// entity declarations or references to other sites is refused: the file is served from the app's own origin.
/// </summary>
public static partial class LogoImage
{
    /// <summary>Larger files are not logos (a photo, a banner).</summary>
    public const int MaxBytes = 1024 * 1024;

    /// <summary>The smallest side a raster image may have.</summary>
    public const int MinSide = 16;

    /// <summary>The image the bytes hold, or null with the reason in <paramref name="problem"/>.</summary>
    public static LogoImageInfo? Read(ReadOnlySpan<byte> bytes, out string? problem)
    {
        problem = null;
        if (bytes.Length == 0)
        {
            problem = "empty file";
            return null;
        }

        if (bytes.Length > MaxBytes)
        {
            problem = $"{bytes.Length:N0} bytes, over {MaxBytes:N0}";
            return null;
        }

        var info = Raster(bytes) ?? Svg(bytes, out problem);
        if (info is null)
        {
            problem ??= "not an image (PNG, JPEG, GIF, WebP, ICO or SVG)";
            return null;
        }

        if (!info.Scalable && (info.Width < MinSide || info.Height < MinSide))
        {
            problem = $"{info.Describe()}, smaller than {MinSide} px";
            return null;
        }

        return info;
    }

    private static LogoImageInfo? Raster(ReadOnlySpan<byte> b)
    {
        if (b.Length >= 24 && b[..8].SequenceEqual(Png))
        {
            return new("png", (int)BinaryPrimitives.ReadUInt32BigEndian(b[16..]), (int)BinaryPrimitives.ReadUInt32BigEndian(b[20..]));
        }

        if (b.Length >= 10 && (b[..6].SequenceEqual("GIF87a"u8) || b[..6].SequenceEqual("GIF89a"u8)))
        {
            return new("gif", BinaryPrimitives.ReadUInt16LittleEndian(b[6..]), BinaryPrimitives.ReadUInt16LittleEndian(b[8..]));
        }

        if (b.Length >= 4 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF)
        {
            return Jpeg(b);
        }

        if (b.Length >= 30 && b[..4].SequenceEqual("RIFF"u8) && b[8..12].SequenceEqual("WEBP"u8))
        {
            return Webp(b);
        }

        if (b.Length >= 22 && b[0] == 0 && b[1] == 0 && b[2] == 1 && b[3] == 0)
        {
            return Ico(b);
        }

        return null;
    }

    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

    /// <summary>The size in the first start-of-frame marker (SOF0–SOF15 but DHT, JPG and DAC).</summary>
    private static LogoImageInfo? Jpeg(ReadOnlySpan<byte> b)
    {
        var i = 2;
        while (i + 9 < b.Length)
        {
            if (b[i] != 0xFF)
            {
                return null;
            }

            var marker = b[i + 1];
            if (marker == 0xFF)
            {
                i++;
                continue;
            }

            var length = BinaryPrimitives.ReadUInt16BigEndian(b[(i + 2)..]);
            if (marker is >= 0xC0 and <= 0xCF and not 0xC4 and not 0xC8 and not 0xCC)
            {
                return new("jpg", BinaryPrimitives.ReadUInt16BigEndian(b[(i + 7)..]), BinaryPrimitives.ReadUInt16BigEndian(b[(i + 5)..]));
            }

            i += 2 + length;
        }

        return null;
    }

    private static LogoImageInfo? Webp(ReadOnlySpan<byte> b)
    {
        var chunk = Encoding.ASCII.GetString(b[12..16]);
        return chunk switch
        {
            "VP8 " => new("webp", BinaryPrimitives.ReadUInt16LittleEndian(b[26..]) & 0x3FFF, BinaryPrimitives.ReadUInt16LittleEndian(b[28..]) & 0x3FFF),
            "VP8L" => new("webp", 1 + (b[21] | ((b[22] & 0x3F) << 8)), 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0F) << 10))),
            "VP8X" => new("webp", 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))),
            _ => null,
        };
    }

    /// <summary>The largest entry of an icon directory (a width or height byte of 0 means 256).</summary>
    private static LogoImageInfo? Ico(ReadOnlySpan<byte> b)
    {
        int count = BinaryPrimitives.ReadUInt16LittleEndian(b[4..]);
        if (count == 0 || b.Length < 6 + (16 * count))
        {
            return null;
        }

        int width = 0, height = 0;
        for (var n = 0; n < count; n++)
        {
            var entry = b[(6 + (16 * n))..];
            int w = entry[0] == 0 ? 256 : entry[0], h = entry[1] == 0 ? 256 : entry[1];
            if (w * h > width * height)
            {
                (width, height) = (w, h);
            }
        }

        return new("ico", width, height);
    }

    private static LogoImageInfo? Svg(ReadOnlySpan<byte> bytes, out string? problem)
    {
        problem = null;
        var text = Encoding.UTF8.GetString(bytes);
        var start = text.TrimStart('﻿', ' ', '\t', '\r', '\n');
        if (!start.StartsWith('<'))
        {
            return null;
        }

        var root = SvgRoot().Match(text);
        if (!root.Success || HtmlRoot().IsMatch(text[..root.Index]))
        {
            return null;
        }

        if (UnsafeSvg().Match(text) is { Success: true } unsafeMatch)
        {
            problem = $"an SVG with active or outside content ({unsafeMatch.Value.Trim()})";
            return null;
        }

        var box = ViewBox().Match(root.Value);
        return box.Success
            && Numbers.TryParseFinite(box.Groups["w"].Value, out var w)
            && Numbers.TryParseFinite(box.Groups["h"].Value, out var h) && w > 0 && h > 0
            ? new("svg", (int)Math.Round(w * 100 / Math.Max(w, h)), (int)Math.Round(h * 100 / Math.Max(w, h)))
            : new("svg", 0, 0);
    }

    [GeneratedRegex(@"<svg\b[^>]*>", RegexOptions.IgnoreCase)]
    private static partial Regex SvgRoot();

    [GeneratedRegex(@"<(html|body|head)\b", RegexOptions.IgnoreCase)]
    private static partial Regex HtmlRoot();

    [GeneratedRegex(
        @"<script\b|<foreignObject\b|<iframe\b|<embed\b|<object\b|<!ENTITY|javascript:|\son[a-z]+\s*=|(?:xlink:)?href\s*=\s*[""']\s*(?:https?:|//)|url\(\s*[""']?\s*(?:https?:|//)|@import",
        RegexOptions.IgnoreCase)]
    private static partial Regex UnsafeSvg();

    [GeneratedRegex(@"viewBox\s*=\s*[""']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+(?<w>[\d.]+)[\s,]+(?<h>[\d.]+)", RegexOptions.IgnoreCase)]
    private static partial Regex ViewBox();
}
