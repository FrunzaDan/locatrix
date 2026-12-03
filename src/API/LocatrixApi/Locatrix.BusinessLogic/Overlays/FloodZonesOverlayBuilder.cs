using System.Globalization;
using Locatrix.BusinessLogic.Overlays.FloodZones;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>
/// IGSU's 10-year flood areas (RORISK, INSPIRE natural risk zones) as a tiled polygon overlay classed by water depth
/// (ADR-0017). The tiles hold every source area wider than about one tile unit at their zoom (about 13 m at zoom 9, the
/// most detailed); the GeoJSON file holds only a generalised outline per depth class. The other hazards of the file are reported
/// and left out.
/// </summary>
public sealed class FloodZonesOverlayBuilder(FloodZoneAnalysis analysis) : IOverlayBuilder
{
    public const string OverlayIdValue = "ro-flood-zones";

    /// <summary>The GeoJSON outlines are simplified by one tile unit of this zoom (about 210 m on the ground in Romania).</summary>
    public const int OutlineZoom = 5;

    public string OverlayId => OverlayIdValue;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var (file, result) = await analysis.GetAsync(context.Raw, context.Geography, context.Issues, ct);
        context.RowsRead = result.Catalog.HazardRows;
        var facts = FloodZonesReport.Report(result, context.Issues);
        context.Issues.Info("overlay.flood.build",
            $"{result.Tiles.Count} tiles, zoom 0–{analysis.Spec.MaxZoom}, from {result.Passes} passes over the zip in {result.Elapsed.TotalSeconds:F0} s (peak working set {result.PeakWorkingSet / (1024 * 1024)} MB).");

        var properties = TileProperties(result.Stats);
        var latitude = (result.Bounds[1] + result.Bounds[3]) / 2;
        var detail = FloodGround.Words(FloodGround.UnitMetres(analysis.Spec.MaxZoom, latitude));
        var outline = FloodGround.Words(FloodGround.UnitMetres(OutlineZoom, latitude));
        var features = result.Outlines
            .OrderBy(o => o.Key)
            .Select(o =>
            {
                var depth = FloodZonesSource.Depths[o.Key - 1];
                var values = properties(o.Key).ToDictionary(p => p.Key, p => (object?)p.Value, StringComparer.Ordinal);
                return new OverlayFeature((string)values["id"]!, (string)values["name"]!, o.Value,
                    values.Where(v => v.Key is not ("id" or "name")).ToDictionary(v => v.Key, v => v.Value, StringComparer.Ordinal));
            })
            .ToList();

        var draft = new OverlayDraft(
            OverlayIdValue,
            "Flood zones (10-year flood)",
            $"Areas the General Inspectorate for Emergency Situations (IGSU) expects to be flooded by a flood with a 10-year return period (a 10 % chance each year), by water depth: low, medium or high. Hydraulic modelling or simplified methods; valid from {facts.ValidFrom} until {facts.ValidUntil}.",
            Categories.Environment,
            OverlayGeometry.Polygon,
            [SourceRegistry.IgsuRiskZones.Id],
            $"{facts.DataYear} (valid until {facts.ValidUntil})",
            [
                new OverlayProperty("depth", "Water depth", OverlayPropertyKind.Text),
                new OverlayProperty("returnPeriod", "Return period", OverlayPropertyKind.Number, "years", 0),
                new OverlayProperty("validUntil", "Valid until", OverlayPropertyKind.Date),
            ],
            new OverlayStyle(ColorBy: "depth", Categories: FloodZonesSource.Depths
                .Select(d => new OverlayCategory(d.Value, $"{d.Label} (10-year flood)", d.Code))
                .ToList()),
            [file.Url],
            file.RetrievedAt,
            file.SourceUpdatedAt,
            [
                $"IGSU's flood areas for a 10-year return period (probability 0.1 a year), valid from {facts.ValidFrom} to {facts.ValidUntil} (as stated in the file). The file was loaded into the geodatabase on {facts.LoadedOn}; it is the edition on data.gov.ro, resource updated {file.SourceUpdatedAt?[..Math.Min(10, file.SourceUpdatedAt.Length)] ?? "(unknown)"}.",
                "Water depth is IGSU's class (low, medium, high), \"calculated by hydraulic modelling or simplified methods\"; the file gives no depth thresholds for the classes. IGSU notes that national coverage does not mean all rivers flood at the same time with the same probability.",
                $"Drawn from vector tiles cut by Locatrix from the {facts.Areas:N0} source areas, simplified by one tile unit per zoom: about {detail} on the ground at zoom {analysis.Spec.MaxZoom}, the most detailed level (zooming in further enlarges it), and coarser when zoomed out. An area narrower than about one tile unit is left out at that zoom, so the smallest areas (a few metres across) are not drawn at all; the shares by municipality are measured on the full-resolution areas. The source coordinates are ETRS89, used as WGS 84 (they differ by well under a metre).",
                $"The downloadable GeoJSON holds one outline per depth class, generalised to about {outline} (zoom {OutlineZoom}): an overview only. Use IGSU's file for exact zones.",
                "Only the flood areas of the file are published. Its other layers (earthquake, drought, meteorological, epidemic, avian-influenza, forest-fire and the risk zones) are listed in the build report with the reason each is left out.",
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: analysis.Spec.MaxZoom));

        return new OverlayBuildOutput(draft, features, OverlayTiling.Archive(draft, result.Tiles, result.Bounds), facts.Areas);
    }

    /// <summary>The properties of each depth class's tile feature (MVT has no null: every value is set).</summary>
    public static Func<byte, IReadOnlyList<KeyValuePair<string, object>>> TileProperties(FloodScanStats stats)
    {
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

/// <summary>Dates and counts of the flood layer, as the file states them, for titles and notes.</summary>
public sealed record FloodFacts(int Areas, string DataYear, string ValidFrom, string ValidUntil, string LoadedOn);

/// <summary>
/// The build-report lines shared by the flood overlay and the flood-share dataset: what the file holds, what is left out
/// and why, and source problems. A flood area with another return period, or no depth class, fails the build.
/// </summary>
public static class FloodZonesReport
{
    /// <summary>Why each other layer of the file is not published (Documentation/Research/05-gods-eye.md §4.3).</summary>
    private static readonly Dictionary<string, string> Reasons = new(StringComparer.Ordinal)
    {
        ["earthquake"] = "only a few polygons with peak-ground-acceleration classes 1–2: not a seismic hazard map, and must not be shown as one",
        ["drought"] = "one polygon per UAT with a drought-index class 1–5: a per-UAT class, not a flood area; left for a later dataset",
        ["meteorological / climatological"] = "one polygon per UAT with a consecutive-dry-days class 1–5: a per-UAT class, left for a later dataset",
        ["epidemic"] = "one polygon per UAT with an influenza-cases class 1–5: a per-UAT class, left for a later dataset",
        ["biological"] = "avian-influenza outbreak areas with head counts in the text: out of the flood scope",
        ["forest fires or wild fires"] = "burnt-area classes; out of the flood scope",
        ["geological / hydrological"] = "the class text describes a drought index, not a geological hazard (label looks wrong)",
    };

    public static FloodFacts Report(FloodZoneResult result, IssueLog issues)
    {
        var stats = result.Stats;
        var catalog = result.Catalog;
        foreach (var (code, count) in stats.RowsByCategory.Where(c => c.Key != catalog.FloodCode).OrderBy(c => c.Key))
        {
            var label = catalog.HazardLabels.GetValueOrDefault(code, $"code {code}");
            issues.Info("source.excluded",
                $"Not published: {label} ({count:N0} areas in {FloodZonesSource.HazardTable}): {Reasons.GetValueOrDefault(label, "out of the flood scope")}.");
        }

        if (catalog.RiskZoneRows > 0)
        {
            issues.Info("source.excluded",
                $"Not published: {FloodZonesSource.RiskZoneTable} ({catalog.RiskZoneRows:N0} risk zones): the risk level is 0 or a fixed sentinel value for 6 of its 7 hazards (Research/05 §4.3), so it is not a risk map.");
        }

        if (stats.WithoutDepth > 0)
        {
            throw new InvalidDataException($"{stats.WithoutDepth} flood areas have no water-depth class in {FloodZonesSource.IntensityTable}.");
        }

        if (stats.ReturnPeriods.Count != 1 || stats.ReturnPeriods.Keys.Single() != 10)
        {
            throw new InvalidDataException($"Flood return periods are {string.Join(", ", stats.ReturnPeriods.Select(r => $"{r.Key} ({r.Value})"))}; the layer is published as the 10-year flood only.");
        }

        if (stats.Empty > 0)
        {
            issues.Warning(IssueCodes.SourceSchemaChanged, $"{stats.Empty} flood areas have an empty shape and are not drawn.");
        }

        var areas = (int)stats.AreasByDepth.Sum();
        issues.Info("overlay.groups", string.Join(", ", FloodZonesSource.Depths.Select(d =>
            $"{d.Label}: {stats.AreasByDepth[d.Code]:N0} areas, {stats.PointsByDepth[d.Code]:N0} points")));

        string Date(DateTime d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        if (stats.ValidFrom.Count == 0 || stats.ValidTo.Count == 0)
        {
            throw new InvalidDataException("The flood areas carry no validity period.");
        }

        var from = stats.ValidFrom.Count == 1 ? Date(stats.ValidFrom.Min) : $"{Date(stats.ValidFrom.Min)}–{Date(stats.ValidFrom.Max)}";
        var until = Date(stats.ValidTo.Max);
        if (stats.ValidTo.Max < DateTime.UtcNow.Date)
        {
            issues.Warning("source.expired", $"The flood areas were valid until {until}; IGSU has not published a newer edition.");
        }

        var year = stats.ValidFrom.Min.Year == stats.ValidFrom.Max.Year
            ? stats.ValidFrom.Min.Year.ToString(CultureInfo.InvariantCulture)
            : $"{stats.ValidFrom.Min.Year}–{stats.ValidFrom.Max.Year}";
        return new FloodFacts(areas, year, from, until, stats.LoadedOn is { } loaded ? Date(loaded) : "an unknown date");
    }
}
