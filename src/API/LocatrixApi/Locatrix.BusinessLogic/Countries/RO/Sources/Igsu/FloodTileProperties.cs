using System.Globalization;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Igsu;

/// <summary>
/// What the flood analysis bakes into its tiles and outlines: the layer name, the outline zoom and each depth class's tile
/// properties. Kept with the analysis code (not in the overlay builder) so the analysis's disk cache key covers it (ADR-0038).
/// </summary>
public static class FloodTileProperties
{
    /// <summary>The vector tile layer, which is also the overlay's id.</summary>
    public const string Layer = "ro-flood-zones";

    /// <summary>The GeoJSON outlines are simplified by one tile unit of this zoom (about 210 m on the ground in Romania).</summary>
    public const int OutlineZoom = 5;

    /// <summary>The properties of each depth class's tile feature (MVT has no null: every value is set).</summary>
    public static Func<byte, IReadOnlyList<KeyValuePair<string, object>>> For(FloodScanStats stats)
    {
        ArgumentNullException.ThrowIfNull(stats);
        var validUntil = stats.ValidTo.Count > 0 ? stats.ValidTo.Max.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;
        var returnPeriod = stats.ReturnPeriods.Count == 1 ? stats.ReturnPeriods.Keys.Single() : double.NaN;
        var cache = FloodZonesSource.Depths.ToDictionary(d => d.Code, d =>
        {
            var list = new List<KeyValuePair<string, object>>
            {
                new("id", $"flood-{d.Value}"),
                new("name", $"{d.Label} (10-year flood)"),
                new("depth", d.Value),
            };
            if (double.IsFinite(returnPeriod))
            {
                list.Add(new("returnPeriod", returnPeriod));
            }

            if (validUntil is not null)
            {
                list.Add(new("validUntil", validUntil));
            }

            return (IReadOnlyList<KeyValuePair<string, object>>)list;
        });
        return depth => cache[depth];
    }
}
