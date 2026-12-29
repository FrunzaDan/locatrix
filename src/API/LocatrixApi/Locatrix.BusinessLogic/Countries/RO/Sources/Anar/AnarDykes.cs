using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>The dykes of ANAR's water cadastre (package <c>hidrografie</c>, <c>diguri.zip</c>).</summary>
public static class AnarDykes
{
    public const string FileName = "diguri.zip";
    public const string ShapeName = "Diguri";

    public static Task<AnarLayer> LoadAsync(OverlayContext context, CancellationToken ct) =>
        AnarHydrography.LoadAsync(context.Raw, context.Issues, FileName, ShapeName, 0, ct);

    /// <summary>A unique id per record: the source's own, with a suffix (-2) where it repeats one.</summary>
    public static IReadOnlyList<string> Ids(AnarLayer layer, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(layer);
        ArgumentNullException.ThrowIfNull(issues);
        var seen = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var ids = new List<string>(layer.Records.Count);
        foreach (var record in layer.Records)
        {
            var id = AnarHydrography.Text(record.Attributes, "dig_id") ?? $"record-{record.Number}";
            seen[id] = seen.GetValueOrDefault(id) + 1;
            ids.Add(seen[id] == 1 ? id : $"{id}-{seen[id]}");
        }

        var repeated = seen.Where(s => s.Value > 1).Select(s => s.Key).ToList();
        if (repeated.Count > 0)
        {
            issues.Info("source.duplicate-id", $"{repeated.Count} dyke ids appear more than once in the source ({string.Join(", ", repeated.Take(10))}); the repeats get a suffix (-2).", layer.SourceUrl);
        }

        return ids;
    }

    /// <summary>The bank of the river the dyke is on (the source writes MS, md, "mal drept"); null for anything else.</summary>
    public static string? Bank(string? value) => value?.Trim().ToUpperInvariant() switch
    {
        "MS" or "MAL STANG" => "left bank",
        "MD" or "MAL DREPT" => "right bank",
        "MD, MS" => "both banks",
        _ => null,
    };

    /// <summary>The year the dyke was taken into use; the source writes 0 where it does not know it.</summary>
    public static int? Year(double? value) => value is >= 1700 and <= 2100 and var year ? (int)year : null;
}

/// <summary><c>ro-dykes</c>: the dykes along Romania's rivers as a line overlay.</summary>
public sealed class AnarDykesOverlayBuilder : IOverlayBuilder, IRomaniaSpecific, IRareStep
{
    public string OverlayId => "ro-dykes";

    /// <summary>GeoJSON simplification in degrees (about 10 m).</summary>
    public double ToleranceDegrees { get; init; } = 0.0001;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var layer = await AnarDykes.LoadAsync(context, ct);
        context.RowsRead = layer.Records.Count;
        var ids = AnarDykes.Ids(layer, context.Issues);
        var otherClass = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var features = new List<OverlayFeature>(layer.Records.Count);
        var (noYear, noClass) = (0, 0);
        foreach (var (record, id) in layer.Records.Zip(ids))
        {
            var row = record.Attributes;
            var rawClass = AnarHydrography.Text(row, "cls_imp_p");
            var importance = AnarDamsOverlayBuilder.ImportanceClass(rawClass);
            if (importance is null)
            {
                noClass++;
                if (rawClass is not null)
                {
                    otherClass[rawClass] = otherClass.GetValueOrDefault(rawClass) + 1;
                }
            }

            var year = AnarDykes.Year(AnarHydrography.Number(row, "pif_recept"));
            noYear += year is null ? 1 : 0;
            features.Add(new OverlayFeature(id, AnarHydrography.Text(row, "den_dig") ?? id, AnarHydrography.Simplify(record.Geometry!, ToleranceDegrees),
                new Dictionary<string, object?>
                {
                    ["river"] = AnarHydrography.Text(row, "curs_apa"),
                    ["bank"] = AnarDykes.Bank(AnarHydrography.Text(row, "poz_dig")),
                    ["year"] = year?.ToString(CultureInfo.InvariantCulture),
                    ["importanceClass"] = importance,
                    ["lengthKm"] = WaterStatusLayers.Rounded(AnarHydrography.Number(row, "st_length_") / 1000, 1),
                }));
        }

        features = [.. features.OrderByDescending(f => f.Properties["lengthKm"] as double? ?? 0).ThenBy(f => f.Id, StringComparer.Ordinal)];
        context.Issues.Info("source.not_stated", $"Of {features.Count} dykes, {noYear} have no year and {noClass} no importance class I–V.", layer.SourceUrl);
        if (otherClass.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"Importance classes other than I–V, shown as not stated: {string.Join(", ", otherClass.Select(p => $"'{p.Key}' ({p.Value})"))}", layer.SourceUrl);
        }

        var draft = new OverlayDraft(
            OverlayId,
            "Dykes (water cadastre)",
            "Dykes that keep rivers from flooding the land beside them, as published by the National Administration \"Romanian Waters\" (ANAR).",
            Categories.Hazards,
            OverlayGeometry.Line,
            [SourceRegistry.AnarHydrography.Id],
            AnarHydrography.Period(layer.SourceUpdatedAt),
            [
                new OverlayProperty("river", "Watercourse", OverlayPropertyKind.Text),
                new OverlayProperty("bank", "Bank of the river", OverlayPropertyKind.Text),
                new OverlayProperty("year", "In use since", OverlayPropertyKind.Text),
                new OverlayProperty("importanceClass", "Importance class", OverlayPropertyKind.Text),
                new OverlayProperty("lengthKm", "Length as mapped", OverlayPropertyKind.Number, "km", 1),
            ],
            new OverlayStyle(),
            [layer.SourceUrl],
            layer.RetrievedAt,
            layer.SourceUpdatedAt,
            [
                "The layer shows where dykes are, not what state they are in or how high a flood they hold.",
                "The year is the one the dyke was taken into use; later repairs are not in the source. Where the source has no year or no class from I to V, none is shown.",
                "Only dykes in the water authority's register are here. Dykes of other owners can be missing.",
                "Lines are simplified by Clar to about 10 m.",
                WaterStatusLayers.AboutProjection,
            ],
            Decimals: 5);
        return new OverlayBuildOutput(draft, features);
    }
}

/// <summary><c>ro-dykes-km</c>: km of dykes inside every UAT, county and the country (<see cref="LinesInPlaces"/>).</summary>
public sealed class DykesKmBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string KmId = "dykes_km";

    public string DatasetId => "ro-dykes-km";

    public IReadOnlyCollection<string> IndicatorIds => [KmId];

    public static IndicatorDefinition Indicator { get; } = new(
        KmId, "Dykes",
        "How many km of river dykes are in the place, by the water authority's register. A place without dykes has 0: it may not need any. More or fewer km is neither better nor worse.",
        "km", Aggregation.Sum, 1, [GeoLevels.Nuts3, GeoLevels.Country]);

    public DatasetChecks Checks => LengthChecks.Of(DatasetId, [KmId], 1);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var layer = await AnarHydrography.LoadAsync(context.Raw, context.Issues, AnarDykes.FileName, AnarDykes.ShapeName, 0, ct);
        context.RowsRead = layer.Records.Count;
        var (polygons, source) = await PlacePolygons.LoadAllAsync(context, ct);
        var lines = layer.Records.Zip(AnarDykes.Ids(layer, context.Issues), (r, id) => (id, KmId, r.Geometry!));
        var measured = LinesInPlaces.Measure(lines, polygons, ct);
        LengthChecks.Report(context.Issues, measured, layer, "dykes");
        var period = layer.SourceUpdatedAt is { Length: >= 4 } updated
            ? updated[..4]
            : throw new InvalidDataException("diguri.zip has no date of change: the year of the register is not known.");
        var draft = new DatasetDraft(
            DatasetId,
            "Dykes: km per place",
            "How many km of dykes along rivers there are in every municipality, town and commune, in every county and in the country. Computed by Clar from the water authority's lines (ANAR) and ANCPI's boundaries.",
            Categories.Hazards, ["dykes", "floods", "rivers", "water", "uat", "county"],
            [SourceRegistry.AnarHydrography.Id, .. source.SourceIds], TemporalResolution.Snapshot, "When ANAR publishes a new edition of its register",
            [Indicator], [layer.SourceUrl, source.SourceUrl], layer.RetrievedAt, layer.SourceUpdatedAt is { Length: >= 10 } u ? u[..10] : null,
            [
                "Each dyke's line is cut at the boundaries of the places it crosses and measured by Clar. A dyke on the boundary between two places counts where its line is drawn. County and national values are the sums of their places.",
                "The period is the year ANAR published the register.",
                "The km say nothing about the state of a dyke or how high a flood it holds. Two dykes on the same stretch, one on each bank, both count.",
                "Only dykes in the water authority's register are counted. Dykes of other owners can be missing.",
            ]);
        return new DatasetBuildOutput(draft, measured.Observations(new Dictionary<string, IReadOnlyList<string>>(StringComparer.Ordinal) { [KmId] = [KmId] }, context, period));
    }
}

/// <summary>What the two datasets of km share: their checks and what the build report says.</summary>
internal static class LengthChecks
{
    public static DatasetChecks Of(string datasetId, IReadOnlyList<string> indicators, int decimals) => new(datasetId,
        [
            new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [.. indicators], null, IssueSeverity.Error),
            new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. indicators], null, IssueSeverity.Error),
        ],
        [new RangeCheck([.. indicators], 0, null, null, IssueSeverity.Error)], [], [],
        indicators.ToDictionary(i => i, _ => decimals, StringComparer.Ordinal));

    public static void Report(IssueLog issues, LinesInPlaces measured, AnarLayer layer, string what)
    {
        var inside = measured.Metres.Values.Sum(g => g.Values.Sum());
        var stated = layer.Records.Sum(r => AnarHydrography.Number(r.Attributes, "st_length_") ?? 0);
        issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture,
            $"{layer.Records.Count} {what}: {stated / 1000:0.0} km by the source, {measured.DrawnMetres / 1000:0.0} km measured, {inside / 1000:0.0} km inside {measured.Metres.Count} UATs."), layer.SourceUrl);
        if (measured.OutsideMetres.Count > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{measured.OutsideMetres.Count} {what} run partly outside every UAT ({measured.OutsideMetres.Values.Sum() / 1000:0.0} km left out of the km per place), the longest: {string.Join("; ", measured.OutsideMetres.OrderByDescending(o => o.Value).Take(15).Select(o => string.Create(CultureInfo.InvariantCulture, $"{o.Key} {o.Value / 1000:0.0} km")))}."), layer.SourceUrl);
        }
    }
}
