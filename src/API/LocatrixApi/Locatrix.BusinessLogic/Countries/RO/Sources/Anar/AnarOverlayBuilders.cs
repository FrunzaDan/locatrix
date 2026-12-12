using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// ANAR's rivers (cadastre watercourses) as a line overlay (ADR-0045): the map draws vector tiles cut from the source
/// lines; the GeoJSON download is simplified (it would be far above 5 MB at full detail).
/// </summary>
public sealed class AnarRiversOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public const string FileName = "cursuriaparauri.zip";
    public const string ShapeName = "CursuriApaRauri";

    public static readonly IReadOnlyList<OverlayCategory> Kinds =
    [
        new("river", "River or stream"),
        new("canal", "Canal"),
        new("derivation", "Diversion channel"),
    ];

    public string OverlayId => "ro-rivers";

    /// <summary>Highest tile zoom: one tile unit is about 6.8 m on the ground in Romania; the map over-zooms beyond it.</summary>
    public const int MaxTileZoom = 10;

    /// <summary>Simplification while reading, in Stereo70 metres: under half a tile unit at <see cref="MaxTileZoom"/>.</summary>
    public double ReadToleranceMetres { get; init; } = 3;

    /// <summary>GeoJSON simplification tolerance in degrees (about 150 m).</summary>
    public double ToleranceDegrees { get; init; } = 0.0015;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, FileName, ShapeName, ReadToleranceMetres, ct);
        context.RowsRead = layer.Records.Count;
        var features = new List<OverlayFeature>(layer.Records.Count);
        var unnamed = 0;
        foreach (var record in layer.Records)
        {
            var row = record.Attributes;
            var code = AnarHydrography.Text(row, "codcadas_1");
            var id = code ?? $"record-{record.Number}";
            var name = AnarHydrography.Text(row, "denumire");
            if (name is null)
            {
                unnamed++;
            }

            var length = AnarHydrography.Number(row, "st_length_");
            features.Add(new OverlayFeature(id, name ?? code ?? id, AnarHydrography.Simplify(record.Geometry!, ToleranceDegrees),
                new Dictionary<string, object?>
                {
                    ["kind"] = Kind(row),
                    ["code"] = code,
                    ["order"] = AnarHydrography.Number(row, "ordin") is { } order ? (long)order : null,
                    ["lengthKm"] = length is { } l ? Math.Round(l / 1000, 1, MidpointRounding.AwayFromZero) : null,
                    ["basinAuthority"] = AnarHydrography.Text(row, "denumireab"),
                }, DetailGeometry: record.Geometry));
        }

        // Longer rivers first, so the short ones are drawn on top of them.
        features = [.. features.OrderByDescending(f => f.Properties["lengthKm"] as double? ?? 0).ThenBy(f => f.Id, StringComparer.Ordinal)];
        var duplicates = features.GroupBy(f => f.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"River cadastre codes are not unique: {string.Join(", ", duplicates.Take(10))}");
        }

        if (unnamed > 0)
        {
            context.Issues.Info("source.unnamed", $"{unnamed} watercourses have no name; their cadastre code is shown instead.", layer.SourceUrl);
        }

        var counts = features.GroupBy(f => (string)f.Properties["kind"]!).ToDictionary(g => g.Key, g => g.Count());
        context.Issues.Info("overlay.groups", string.Join(", ", Kinds.Select(k => $"{k.Label}: {counts.GetValueOrDefault(k.Value)}")));

        var draft = new OverlayDraft(
            OverlayId,
            "Rivers (water cadastre)",
            "Rivers, streams and canals of the water cadastre, as published by the National Administration \"Romanian Waters\" (ANAR).",
            Categories.Environment,
            OverlayGeometry.Line,
            [SourceRegistry.AnarHydrography.Id],
            AnarHydrography.Period(layer.SourceUpdatedAt),
            [
                new OverlayProperty("kind", "Kind", OverlayPropertyKind.Text),
                new OverlayProperty("code", "Cadastre code", OverlayPropertyKind.Text),
                new OverlayProperty("order", "Order in the cadastre coding", OverlayPropertyKind.Number, Decimals: 0),
                new OverlayProperty("lengthKm", "Length as mapped", OverlayPropertyKind.Number, "km", 1),
                new OverlayProperty("basinAuthority", "Basin water administration", OverlayPropertyKind.Text),
            ],
            new OverlayStyle(ColorBy: "kind", Categories: Kinds, SizeBy: "lengthKm", SizeDomain: [10, 500]),
            [layer.SourceUrl],
            layer.RetrievedAt,
            layer.SourceUpdatedAt,
            [
                "The map draws vector tiles cut from the source lines, simplified by Locatrix to one tile unit (about 7 m on the ground at zoom 10, the most detailed level; coarser when zoomed out). The downloadable GeoJSON is simplified to about 150 m; use the source for exact courses.",
                "The source is in the Stereo70 grid (EPSG:3844); Locatrix converts it to WGS 84 with the EPSG transformation 15995 (accuracy about 3 m).",
                "The length is the length of the source's line in Romania (its field st_length_); it can differ from published river lengths.",
                "Lengths are ANAR's attribute values as published, not measured by Locatrix. For a river along the border or with several branches, such as the Danube, the value can differ much from the length usually quoted for the river.",
                "Lines are drawn wider for longer watercourses. The order is the watercourse's level in ANAR's cadastre coding, as published (the Danube, Mureș, Prut, Olt and Siret have order 1).",
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));

        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>The source's flags <c>canal</c> and <c>derivatie</c> (1 = yes), else a river or stream.</summary>
    public static string Kind(IReadOnlyDictionary<string, string?> row) =>
        AnarHydrography.Number(row, "canal") == 1 ? "canal"
        : AnarHydrography.Number(row, "derivatie") == 1 ? "derivation"
        : "river";
}

/// <summary>ANAR's natural lakes and reservoirs as one polygon overlay, coloured by kind.</summary>
public sealed class AnarLakesOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public static readonly IReadOnlyList<OverlayCategory> Kinds =
    [
        new("natural", "Natural lake"),
        new("reservoir", "Reservoir"),
    ];

    public string OverlayId => "ro-lakes";

    public const int MaxTileZoom = 11;

    /// <summary>GeoJSON simplification tolerance in degrees (about 20 m): small ponds keep their shape.</summary>
    public double ToleranceDegrees { get; init; } = 0.0002;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var natural = await AnarHydrography.LoadAsync(context.Raw, context.Issues, "lacurinaturale.zip", "LacuriNaturale", 0, ct);
        var reservoirs = await AnarHydrography.LoadAsync(context.Raw, context.Issues, "lacuriacumulare.zip", "LacuriAcumulare", 0, ct);
        context.RowsRead = natural.Records.Count + reservoirs.Records.Count;
        var features = new List<OverlayFeature>();
        foreach (var (layer, kind) in new[] { (natural, "natural"), (reservoirs, "reservoir") })
        {
            foreach (var record in layer.Records)
            {
                var row = record.Attributes;
                var id = $"{kind}-{AnarHydrography.Text(row, "id") ?? record.Number.ToString(CultureInfo.InvariantCulture)}";
                var name = AnarHydrography.Text(row, "denumire") ?? id;
                features.Add(new OverlayFeature(id, name, AnarHydrography.Simplify(record.Geometry!, ToleranceDegrees),
                    new Dictionary<string, object?>
                    {
                        ["kind"] = kind,
                        ["river"] = kind == "reservoir" ? AnarHydrography.Text(row, "den_rau") : AnarHydrography.Text(row, "den_bh"),
                        // 0 in these fields means "not filled in", not an empty lake.
                        ["areaKm2"] = Positive(AnarHydrography.Number(row, "suprafata_"), 3),
                        ["volumeMillionM3"] = Positive(AnarHydrography.Number(row, "vol_mil_m3"), 2),
                        ["regime"] = kind == "natural" ? Regime(AnarHydrography.Text(row, "regim")) : null,
                        ["basinAuthority"] = AnarHydrography.Text(row, "den_aba"),
                    }, DetailGeometry: record.Geometry));
            }
        }

        features = [.. features.OrderByDescending(f => f.DetailGeometry!.Area).ThenBy(f => f.Id, StringComparer.Ordinal)];
        var duplicates = features.GroupBy(f => f.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"Lake ids are not unique: {string.Join(", ", duplicates.Take(10))}");
        }

        context.Issues.Info("overlay.groups", $"Natural lake: {natural.Records.Count}, Reservoir: {reservoirs.Records.Count}");
        var updated = new[] { natural.SourceUpdatedAt, reservoirs.SourceUpdatedAt }.OfType<string>().Max(StringComparer.Ordinal);
        var draft = new OverlayDraft(
            OverlayId,
            "Lakes and reservoirs (water cadastre)",
            "Natural lakes and reservoirs of the water cadastre, as published by the National Administration \"Romanian Waters\" (ANAR).",
            Categories.Environment,
            OverlayGeometry.Polygon,
            [SourceRegistry.AnarHydrography.Id],
            AnarHydrography.Period(updated),
            [
                new OverlayProperty("kind", "Kind", OverlayPropertyKind.Text),
                new OverlayProperty("river", "River or basin", OverlayPropertyKind.Text),
                new OverlayProperty("areaKm2", "Surface area", OverlayPropertyKind.Number, "km²", 3),
                new OverlayProperty("volumeMillionM3", "Volume", OverlayPropertyKind.Number, "million m³", 2),
                new OverlayProperty("regime", "Regime", OverlayPropertyKind.Text),
                new OverlayProperty("basinAuthority", "Basin water administration", OverlayPropertyKind.Text),
            ],
            new OverlayStyle(ColorBy: "kind", Categories: Kinds),
            [natural.SourceUrl, reservoirs.SourceUrl],
            new[] { natural.RetrievedAt, reservoirs.RetrievedAt }.Max(),
            updated,
            [
                "The map draws vector tiles cut from the source polygons (about 3 m on the ground at zoom 11, the most detailed level). The downloadable GeoJSON is simplified to about 20 m.",
                "The source is in the Stereo70 grid (EPSG:3844); Locatrix converts it to WGS 84 with the EPSG transformation 15995 (accuracy about 3 m).",
                "Area and volume are the source's figures; where the source has 0 (not filled in), none is shown.",
            ],
            Decimals: 5,
            Tiles: new OverlayTileSpec(MinZoom: 0, MaxZoom: MaxTileZoom));
        return new OverlayBuildOutput(draft, features);
    }

    private static double? Positive(double? value, int decimals) =>
        value is > 0 and var v ? Math.Round(v, decimals, MidpointRounding.AwayFromZero) : null;

    /// <summary>The source's regime of a natural lake ("peren", "efemer") in English; other values as they are.</summary>
    public static string? Regime(string? value) => value?.ToLowerInvariant() switch
    {
        null => null,
        "peren" => "Permanent",
        "efemer" => "Ephemeral",
        _ => value,
    };
}

/// <summary>ANAR's dams as a point overlay, with the municipality (UAT) each lies in.</summary>
public sealed class AnarDamsOverlayBuilder(LowestLevelPlacing placing) : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public static readonly IReadOnlyList<OverlayCategory> ImportanceCategories =
    [
        new("A", "Category A"),
        new("B", "Category B"),
        new("C", "Category C"),
        new("D", "Category D"),
    ];

    public string OverlayId => "ro-dams";

    /// <summary>
    /// Degrees added on every side of the country's bounding box (about 40-55 km) before a dam's position counts as
    /// impossible: a dam on a border river (Iron Gates II on the Danube) stays, a placeholder far away is left out.
    /// </summary>
    public const double FrameMarginDegrees = 0.5;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, "baraje.zip", "Baraje", 0, ct);
        context.RowsRead = layer.Records.Count;
        var locator = await placing.LocatorAsync(context.Geography, ct);
        if (context.Bbox is null)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, "The country's bounding box is not known (county boundaries missing): dam positions are not checked against it.", layer.SourceUrl);
        }

        var ids = new Dictionary<string, int>(StringComparer.Ordinal);
        var outside = 0;
        var leftOut = 0;
        var otherCategory = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var otherClass = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var features = new List<OverlayFeature>(layer.Records.Count);
        foreach (var record in layer.Records)
        {
            var row = record.Attributes;
            var point = (Point)record.Geometry!;
            var baseId = AnarHydrography.Text(row, "rebar_id") ?? $"record-{record.Number}";
            if (OutsideCountry(point, context.Bbox) is { } reason)
            {
                // Seen: CD_1185 "Pozitie lipsa în REBAR" (position missing in REBAR) at 46.2° S, a placeholder, not a dam's position.
                leftOut++;
                context.Issues.Warning(IssueCodes.ValueInvalid,
                    $"Dam {baseId} ('{AnarHydrography.Text(row, "denumire") ?? "no name"}') is left out: {reason}.", layer.SourceUrl);
                continue;
            }

            // The source repeats some ids; the later ones get a suffix so every feature can be selected.
            var seen = ids.GetValueOrDefault(baseId);
            ids[baseId] = seen + 1;
            var id = seen == 0 ? baseId : $"{baseId}-{seen + 1}";
            var category = AnarHydrography.Text(row, "categ_imp");
            if (category is not null && ImportanceCategories.All(c => c.Value != category))
            {
                otherCategory[category] = otherCategory.GetValueOrDefault(category) + 1;
                category = null;
            }

            var rawClass = AnarHydrography.Text(row, "clasaimp");
            var importanceClass = ImportanceClass(rawClass);
            if (rawClass is not null && importanceClass is null)
            {
                otherClass[rawClass] = otherClass.GetValueOrDefault(rawClass) + 1;
            }

            var properties = new Dictionary<string, object?>
            {
                ["category"] = category,
                ["importanceClass"] = importanceClass,
                ["river"] = AnarHydrography.Text(row, "curs_apa"),
                ["reservoir"] = Reservoir(AnarHydrography.Text(row, "tipacumula")),
                ["basinAuthority"] = AnarHydrography.Text(row, "denaba"),
            };
            if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
            {
                outside++;
            }

            features.Add(new OverlayFeature(id, AnarHydrography.Text(row, "denumire") ?? id, point, properties));
        }

        var repeated = ids.Where(p => p.Value > 1).Select(p => p.Key).ToList();
        if (repeated.Count > 0)
        {
            context.Issues.Info("source.duplicate-id", $"{repeated.Count} dam ids appear more than once in the source ({string.Join(", ", repeated.Take(10))}{(repeated.Count > 10 ? ", …" : "")}); the repeats are published with a suffix (-2, -3).", layer.SourceUrl);
        }

        if (otherCategory.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"Importance categories other than A–D, shown as not stated: {string.Join(", ", otherCategory.Select(p => $"'{p.Key}' ({p.Value})"))}", layer.SourceUrl);
        }

        if (otherClass.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"Importance classes other than I–V, shown as not stated: {string.Join(", ", otherClass.Select(p => $"'{p.Key}' ({p.Value})"))}", layer.SourceUrl);
        }

        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "dams", UatBoundaryBuilder.ServiceUrl);
        var leftOutNotes = leftOut == 0
            ? []
            : new[] { string.Create(CultureInfo.InvariantCulture, $"Dams left out because their position lies far outside the country (more than {FrameMarginDegrees}° beyond its bounding box): {leftOut}; the build report lists them.") };

        var draft = new OverlayDraft(
            OverlayId,
            "Dams (water cadastre)",
            "Dams of the water cadastre, as published by the National Administration \"Romanian Waters\" (ANAR), with their importance category.",
            Categories.Environment,
            OverlayGeometry.Point,
            [SourceRegistry.AnarHydrography.Id],
            AnarHydrography.Period(layer.SourceUpdatedAt),
            [
                new OverlayProperty("category", "Importance category", OverlayPropertyKind.Text),
                new OverlayProperty("importanceClass", "Importance class", OverlayPropertyKind.Text),
                new OverlayProperty("river", "Watercourse", OverlayPropertyKind.Text),
                new OverlayProperty("reservoir", "Reservoir", OverlayPropertyKind.Text),
                new OverlayProperty("basinAuthority", "Basin water administration", OverlayPropertyKind.Text),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
            ],
            new OverlayStyle(ColorBy: "category", Categories: ImportanceCategories),
            [layer.SourceUrl],
            layer.RetrievedAt,
            layer.SourceUpdatedAt,
            [
                "The importance category (A to D) and class (I to V) are the source's; the source's other values are shown as not stated (see the build report).",
                "The source is in the Stereo70 grid (EPSG:3844); Locatrix converts it to WGS 84 with the EPSG transformation 15995 (accuracy about 3 m).",
                "Each dam's municipality (UAT) is found by Locatrix in ANCPI's UAT polygons.",
                "The dam's holder is not shown.",
                .. leftOutNotes,
            ],
            Decimals: 5);
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>
    /// Why a dam's position cannot be in the country: it lies more than <see cref="FrameMarginDegrees"/> outside the
    /// country's bounding box <paramref name="bbox"/> [west, south, east, north]. Null when it can, or no box is known.
    /// </summary>
    public static string? OutsideCountry(Point point, double[]? bbox)
    {
        ArgumentNullException.ThrowIfNull(point);
        if (bbox is not [var west, var south, var east, var north])
        {
            return null;
        }

        var inside = point.X >= west - FrameMarginDegrees && point.X <= east + FrameMarginDegrees
            && point.Y >= south - FrameMarginDegrees && point.Y <= north + FrameMarginDegrees;
        return inside
            ? null
            : string.Create(CultureInfo.InvariantCulture,
                $"its position ({point.X:0.#####}, {point.Y:0.#####}) is more than {FrameMarginDegrees}° outside the country's bounding box [{west}, {south}, {east}, {north}]");
    }

    /// <summary>The source's importance class as a Roman numeral I–V (it writes some as digits or in lower case); null otherwise.</summary>
    public static string? ImportanceClass(string? value) => value?.Trim().ToUpperInvariant() switch
    {
        "I" or "1" => "I",
        "II" or "2" => "II",
        "III" or "3" => "III",
        "IV" or "4" => "IV",
        "V" or "5" => "V",
        _ => null,
    };

    /// <summary>The reservoir behind the dam: permanent, non-permanent or a polder (the source writes some as P or N).</summary>
    public static string? Reservoir(string? value) => value?.Trim() switch
    {
        null or "" => null,
        "Permanentă" or "P" or "p" => "Permanent",
        "Nepermanentă" or "N" or "n" => "Non-permanent",
        "Polder" => "Polder",
        var other => other,
    };
}
