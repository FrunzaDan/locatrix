using System.Buffers.Binary;
using System.Globalization;
using System.IO.Compression;
using System.Text;
using System.Text.RegularExpressions;

namespace Locatrix.BusinessLogic.Products.Logos;

/// <summary>
/// How much of an image's outline is light on a transparent background (ADR-0085): the part a light page loses, as in a
/// header logo made for a dark bar. For a PNG (decoded here: 8- and 16-bit truecolour and grey, with or without alpha,
/// and palettes with <c>tRNS</c>; interlaced only at 8 and 16 bits), the share of its visible pixels next to a transparent one that are
/// light: white text inside a coloured badge does not count, a white name on transparency does. For an SVG, the share of
/// the fill and stroke colours it names that are light (a gradient's stops are mostly highlights, and are not counted). Other formats, and an image without transparent pixels
/// (it carries its own background), have none.
/// </summary>
public static partial class LogoLightness
{
    /// <summary>A pixel or colour at least this light (relative luminance, 0–1) is light.</summary>
    public const double LightLuminance = 0.85;

    /// <summary>An icon this light is refused: nearly all its outline is light.</summary>
    public const double IconLightShare = 0.9;

    /// <summary>A PNG logo this light is drawn with a dark contour on light pages (<see cref="Domain.Catalog.SourceInfo.LogoLight"/>).</summary>
    public const double LogoLightShare = 0.25;

    /// <summary>
    /// An SVG logo this light is drawn with a contour. Higher than a PNG's: a colour count is not an outline, and an SVG
    /// whose fills are half white is most often white detail inside coloured shapes (as SEAP's emblems, 0.49 on 2026-12-11).
    /// </summary>
    public const double SvgLogoLightShare = 0.6;

    /// <summary>Larger PNGs are not decoded (a logo this big is not a header's white wordmark).</summary>
    public const long MaxPixels = 16_000_000;

    /// <summary>
    /// Whether the image is light enough to be lost on a light page (<see cref="LightShare"/>): as an icon, at
    /// <see cref="IconLightShare"/>; as a logo, at <see cref="LogoLightShare"/> or, an SVG, <see cref="SvgLogoLightShare"/>.
    /// </summary>
    public static bool Light(ReadOnlySpan<byte> bytes, LogoImageInfo info, bool icon)
    {
        ArgumentNullException.ThrowIfNull(info);
        return LightShare(bytes, info) >= (icon ? IconLightShare : info.Extension == "svg" ? SvgLogoLightShare : LogoLightShare);
    }

    /// <summary>The share of the image's outline (PNG) or named colours (SVG) that is light; 0 when it has none or cannot be read.</summary>
    public static double LightShare(ReadOnlySpan<byte> bytes, LogoImageInfo info)
    {
        ArgumentNullException.ThrowIfNull(info);
        return info.Extension switch
        {
            "png" => PngLightShare(bytes),
            "svg" => SvgLightShare(Encoding.UTF8.GetString(bytes)),
            _ => 0,
        };
    }

    /// <summary>The share of an SVG's named fill and stroke colours that are light (an SVG naming none is drawn in black: 0).</summary>
    public static double SvgLightShare(string svg)
    {
        ArgumentNullException.ThrowIfNull(svg);
        var colours = SvgColour().Matches(svg).Select(m => m.Groups["value"].Value.Trim().Trim('"', '\''))
            .Where(v => v.Length > 0 && !v.Equals("none", StringComparison.OrdinalIgnoreCase) && !v.Equals("transparent", StringComparison.OrdinalIgnoreCase)
                && !v.StartsWith("url(", StringComparison.OrdinalIgnoreCase) && !v.Equals("inherit", StringComparison.OrdinalIgnoreCase))
            .ToList();
        // An unlisted colour (currentColor, a named one) is not known to be light.
        return colours.Count == 0 ? 0 : colours.Count(c => Luminance(c) is >= LightLuminance) / (double)colours.Count;
    }

    private static double? Luminance(string colour)
    {
        if (colour.Equals("white", StringComparison.OrdinalIgnoreCase))
        {
            return 1;
        }

        if (colour.StartsWith('#'))
        {
            var hex = colour[1..];
            if (hex.Length is 3 or 4)
            {
                hex = string.Concat(hex[..3].Select(c => $"{c}{c}"));
            }

            return hex.Length >= 6 && int.TryParse(hex[..6], NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var rgb)
                ? Luminance((rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF) : null;
        }

        var match = RgbFunction().Match(colour);
        return match.Success
            && byte.TryParse(match.Groups["r"].Value, CultureInfo.InvariantCulture, out var r)
            && byte.TryParse(match.Groups["g"].Value, CultureInfo.InvariantCulture, out var g)
            && byte.TryParse(match.Groups["b"].Value, CultureInfo.InvariantCulture, out var b)
            ? Luminance(r, g, b) : null;
    }

    private static double Luminance(int r, int g, int b) => ((0.2126 * r) + (0.7152 * g) + (0.0722 * b)) / 255;

    private static double PngLightShare(ReadOnlySpan<byte> bytes)
    {
        if (Png.Read(bytes) is not { } png)
        {
            return 0;
        }

        // At most ~250,000 pixels are looked at: every n-th row and column; a neighbour is the next one looked at.
        var step = Math.Max(1, (int)Math.Sqrt((double)png.Width * png.Height / 250_000));
        bool Transparent(int x, int y) => x < 0 || y < 0 || x >= png.Width || y >= png.Height || png.Pixel(x, y).A <= 32;
        long edge = 0, light = 0;
        for (var y = 0; y < png.Height; y += step)
        {
            for (var x = 0; x < png.Width; x += step)
            {
                var (r, g, b, a) = png.Pixel(x, y);
                var inside = x - step >= 0 && y - step >= 0 && x + step < png.Width && y + step < png.Height;
                if (a <= 32 || !inside || !(Transparent(x - step, y) || Transparent(x + step, y) || Transparent(x, y - step) || Transparent(x, y + step)))
                {
                    continue;
                }

                edge++;
                if (Luminance(r, g, b) >= LightLuminance)
                {
                    light++;
                }
            }
        }

        return edge == 0 ? 0 : light / (double)edge;
    }

    /// <summary>A decoded PNG: its unfiltered scanlines and how to read a pixel.</summary>
    private sealed class Png
    {
        private byte[] _rows = [];
        private byte[] _palette = [];
        private byte[] _paletteAlpha = [];

        public int Width { get; private init; }

        public int Height { get; private init; }

        private int BitDepth { get; init; }

        private int ColourType { get; init; }

        private int Channels { get; init; }

        private int Stride { get; init; }

        private bool Interlaced { get; init; }

        /// <summary>Adam7's passes: first column and row, then column and row steps.</summary>
        private static readonly (int X, int Y, int Dx, int Dy)[] Passes =
            [(0, 0, 8, 8), (4, 0, 8, 8), (0, 4, 4, 8), (2, 0, 4, 4), (0, 2, 2, 4), (1, 0, 2, 2), (0, 1, 1, 2)];

        public static Png? Read(ReadOnlySpan<byte> b)
        {
            if (b.Length < 33)
            {
                return null;
            }

            int width = (int)BinaryPrimitives.ReadUInt32BigEndian(b[16..]), height = (int)BinaryPrimitives.ReadUInt32BigEndian(b[20..]);
            int depth = b[24], colour = b[25], interlace = b[28];
            var channels = colour switch { 0 => 1, 2 => 3, 3 => 1, 4 => 2, 6 => 4, _ => 0 };
            if (channels == 0 || interlace > 1 || (interlace == 1 && depth < 8) || width <= 0 || height <= 0 || (long)width * height > MaxPixels || depth is not (1 or 2 or 4 or 8 or 16))
            {
                return null;
            }

            var png = new Png { Width = width, Height = height, BitDepth = depth, ColourType = colour, Channels = channels, Stride = (int)(((long)width * channels * depth + 7) / 8), Interlaced = interlace == 1 };
            using var data = new MemoryStream();
            for (var at = 8; at + 12 <= b.Length;)
            {
                var length = (int)BinaryPrimitives.ReadUInt32BigEndian(b[at..]);
                if (length < 0 || at + 12 + length > b.Length)
                {
                    return null;
                }

                var type = Encoding.ASCII.GetString(b.Slice(at + 4, 4));
                var body = b.Slice(at + 8, length);
                switch (type)
                {
                    case "PLTE":
                        png._palette = body.ToArray();
                        break;
                    case "tRNS":
                        png._paletteAlpha = body.ToArray();
                        break;
                    case "IDAT":
                        data.Write(body);
                        break;
                }

                at += 12 + length;
            }

            return png.Inflate(data.ToArray()) ? png : null;
        }

        private bool Inflate(byte[] compressed)
        {
            var bpp = Math.Max(1, Channels * BitDepth / 8);
            var passes = Interlaced
                ? Passes.Select(p => (p, W: (Width - p.X + p.Dx - 1) / p.Dx, H: (Height - p.Y + p.Dy - 1) / p.Dy))
                    .Where(p => p.W > 0 && p.H > 0).ToList()
                : [((0, 0, 1, 1), Width, Height)];
            // Interlacing is read only at 8 and 16 bits, where a pass's row is its width in whole pixels.
            int StrideOf(int w) => Interlaced ? w * bpp : Stride;
            var raw = new byte[passes.Sum(p => (long)(StrideOf(p.W) + 1) * p.H)];
            try
            {
                using var zlib = new ZLibStream(new MemoryStream(compressed), CompressionMode.Decompress);
                zlib.ReadExactly(raw);
            }
            catch (Exception ex) when (ex is InvalidDataException or EndOfStreamException)
            {
                return false;
            }

            _rows = new byte[(long)Stride * Height];
            var at = 0;
            foreach (var ((x0, y0, dx, dy), w, h) in passes)
            {
                // A pass is a small image of its own: unfiltered alone, then its pixels put in their places.
                var stride = StrideOf(w);
                var block = Interlaced ? new byte[stride * h] : _rows;
                Unfilter(raw.AsSpan(at, (stride + 1) * h), block, stride, h, bpp);
                at += (stride + 1) * h;
                if (!Interlaced)
                {
                    continue;
                }

                for (var y = 0; y < h; y++)
                {
                    for (var x = 0; x < w; x++)
                    {
                        block.AsSpan((y * stride) + (x * bpp), bpp).CopyTo(_rows.AsSpan(((y0 + (y * dy)) * Stride) + ((x0 + (x * dx)) * bpp)));
                    }
                }
            }

            return true;
        }

        private static void Unfilter(ReadOnlySpan<byte> raw, Span<byte> rows, int stride, int height, int bpp)
        {
            for (var y = 0; y < height; y++)
            {
                var filter = raw[y * (stride + 1)];
                var line = raw.Slice((y * (stride + 1)) + 1, stride);
                var row = rows.Slice(y * stride, stride);
                var prior = y > 0 ? rows.Slice((y - 1) * stride, stride) : default;
                for (var i = 0; i < stride; i++)
                {
                    int left = i >= bpp ? row[i - bpp] : 0, up = y > 0 ? prior[i] : 0, corner = y > 0 && i >= bpp ? prior[i - bpp] : 0;
                    row[i] = (byte)(line[i] + filter switch
                    {
                        1 => left,
                        2 => up,
                        3 => (left + up) / 2,
                        4 => Paeth(left, up, corner),
                        _ => 0,
                    });
                }
            }
        }

        private static int Paeth(int a, int b, int c)
        {
            int p = a + b - c, pa = Math.Abs(p - a), pb = Math.Abs(p - b), pc = Math.Abs(p - c);
            return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        }

        /// <summary>A pixel as 8-bit red, green, blue and alpha.</summary>
        public (int R, int G, int B, int A) Pixel(int x, int y)
        {
            var start = y * Stride;
            int Sample(int index)
            {
                if (BitDepth == 16)
                {
                    return _rows[start + (index * 2)];
                }

                if (BitDepth == 8)
                {
                    return _rows[start + index];
                }

                var perByte = 8 / BitDepth;
                var value = (_rows[start + (index / perByte)] >> (8 - (BitDepth * ((index % perByte) + 1)))) & ((1 << BitDepth) - 1);
                return ColourType == 3 ? value : value * 255 / ((1 << BitDepth) - 1);
            }

            switch (ColourType)
            {
                case 0:
                    var grey = Sample(x);
                    return (grey, grey, grey, 255);
                case 2:
                    return (Sample(x * 3), Sample((x * 3) + 1), Sample((x * 3) + 2), 255);
                case 3:
                    var index = Sample(x);
                    return index * 3 + 2 < _palette.Length
                        ? (_palette[index * 3], _palette[(index * 3) + 1], _palette[(index * 3) + 2], index < _paletteAlpha.Length ? _paletteAlpha[index] : 255)
                        : (0, 0, 0, 255);
                case 4:
                    var g = Sample(x * 2);
                    return (g, g, g, Sample((x * 2) + 1));
                default:
                    return (Sample(x * 4), Sample((x * 4) + 1), Sample((x * 4) + 2), Sample((x * 4) + 3));
            }
        }
    }

    [GeneratedRegex(@"(?:\b(?<!-)(?:fill|stroke)\s*=\s*(?<value>""[^""]*""|'[^']*')|\b(?<!-)(?:fill|stroke)\s*:\s*(?<value>[^;""'}]+))", RegexOptions.IgnoreCase)]
    private static partial Regex SvgColour();

    [GeneratedRegex(@"rgba?\(\s*(?<r>\d+)\s*,\s*(?<g>\d+)\s*,\s*(?<b>\d+)", RegexOptions.IgnoreCase)]
    private static partial Regex RgbFunction();
}
