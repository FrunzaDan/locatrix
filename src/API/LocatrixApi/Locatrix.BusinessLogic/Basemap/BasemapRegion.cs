using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Core.Tiles;

namespace Locatrix.BusinessLogic.Basemap;

/// <summary>A longitude/latitude box in degrees.</summary>
public sealed record GeoBox(double West, double South, double East, double North)
{
    public static GeoBox Parse(string text)
    {
        var parts = text.Split(',', StringSplitOptions.TrimEntries);
        var v = new double[parts.Length];
        if (parts.Length != 4 || !parts.Select((p, i) => Numbers.TryParseFinite(p, NumberStyles.Float | NumberStyles.AllowThousands, out v[i])).All(ok => ok))
        {
            throw new FormatException($"Expected a box as west,south,east,north in degrees, got '{text}'.");
        }

        return new GeoBox(v[0], v[1], v[2], v[3]).Validated();
    }

    public GeoBox Validated()
    {
        if (West is < -180 or > 180 || East is < -180 or > 180 || West >= East
            || South < -TileMath.MaxLatitude || North > TileMath.MaxLatitude || South >= North)
        {
            throw new ArgumentException($"Invalid box {this}: needs -180 ≤ west < east ≤ 180 and south < north within Web Mercator.");
        }

        return this;
    }

    public bool Contains(GeoBox other) =>
        other.West >= West && other.East <= East && other.South >= South && other.North <= North;

    public double[] ToArray() => [West, South, East, North];

    public override string ToString() => FormattableString.Invariant($"{West},{South},{East},{North}");
}

/// <summary>
/// The pipeline-side setting for a country's basemap extract (the web app never names a country: it reads the
/// archive's URL from its configuration). <paramref name="Box"/> covers the country with a small margin, so the
/// country view also shows its neighbours' edges; tiles from <paramref name="ClipFromZoom"/> up are kept only within
/// <paramref name="ClipMarginKm"/> of the country's published outline (the coarsest boundary level in the catalog).
/// </summary>
public sealed record BasemapRegion(string CountryCode, string Name, GeoBox Box, int ClipFromZoom, double ClipMarginKm);

/// <summary>The basemap regions of the country packs (<see cref="ICountryPack.Basemap"/>).</summary>
public static class BasemapRegions
{
    /// <summary>The region of the pack whose code is <paramref name="countryCode"/> (any case); throws when none has one.</summary>
    public static BasemapRegion Find(IEnumerable<ICountryPack> packs, string countryCode)
    {
        ArgumentNullException.ThrowIfNull(packs);
        var withBasemap = packs.Where(p => p.Basemap is not null).ToList();
        var pack = withBasemap.FirstOrDefault(p => string.Equals(p.Code, countryCode, StringComparison.OrdinalIgnoreCase))
            ?? throw new ArgumentException($"No basemap region for country '{countryCode}'. Known: {string.Join(", ", withBasemap.Select(p => p.Code))}.");
        var area = pack.Basemap!;
        return new BasemapRegion(pack.Code, pack.Name, new GeoBox(area.West, area.South, area.East, area.North), area.ClipFromZoom, area.ClipMarginKm);
    }
}
