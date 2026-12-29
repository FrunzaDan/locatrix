using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anrmpsg;

internal static class MiningNotes
{
    public const string WhatIsMissing =
        "The regulator leaves out gold, silver, rare metals and radioactive ores. A place without a perimeter here can still have a mine, and exploration, oil and gas are not here either.";

    public static string AsOf(string day) =>
        $"The licences in force on {day}, the date of the regulator's list. Some have ended since: look at the end date.";

    public const string Licence =
        "A licence gives the right to extract. The list does not say how much is extracted or whether work is going on. It does not name the holder.";
}

/// <summary><c>ro-mining-perimeters</c>: the perimeters licensed for extraction, coloured by what is extracted.</summary>
public sealed class MiningPerimetersOverlayBuilder : IOverlayBuilder, IRomaniaSpecific
{
    public string OverlayId => "ro-mining-perimeters";

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var list = await MiningPerimeters.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = list.Perimeters.Count;
        var today = context.BuildTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var features = list.Perimeters
            .Select(p => (Perimeter: p, Km2: Laea3035.Project(p.Area).Area / 1_000_000))
            .OrderByDescending(p => p.Km2).ThenBy(p => p.Perimeter.Id, StringComparer.Ordinal)
            .Select(p => new OverlayFeature(p.Perimeter.Id, p.Perimeter.Name, p.Perimeter.Area, new Dictionary<string, object?>
            {
                ["group"] = p.Perimeter.Group,
                ["substance"] = p.Perimeter.Substances.Count > 0 ? p.Perimeter.Substances[0] : null,
                ["alsoSubstance"] = p.Perimeter.Substances.Count > 1 ? p.Perimeter.Substances[1] : null,
                ["from"] = p.Perimeter.From,
                ["until"] = p.Perimeter.Until,
                ["areaKm2"] = Math.Round(p.Km2, 2, MidpointRounding.AwayFromZero),
            }))
            .ToList();
        context.Issues.Info("overlay.groups", string.Join(", ", MiningPerimeters.Groups.Select(g => $"{g.Label}: {list.Perimeters.Count(p => p.Group == g.Value)}")));
        context.Issues.Info("source.ended", $"{list.Perimeters.Count(p => string.CompareOrdinal(p.Until, today) < 0)} of the licences ended between the list ({list.AsOf}) and this update.", MiningPerimeters.LayerUrl);

        var draft = new OverlayDraft(
            OverlayId,
            "Mining perimeters",
            "Areas licensed for extracting minerals: stone, clay, salt, coal, copper and others, as published by the national mining regulator (ANRMPSG).",
            Categories.Land,
            OverlayGeometry.Polygon,
            [SourceRegistry.ById(MiningPerimeters.SourceId).Id],
            $"as of {list.AsOf}",
            [
                new OverlayProperty("group", "Kind of mineral", OverlayPropertyKind.Text),
                new OverlayProperty("substance", "What is extracted", OverlayPropertyKind.Text),
                new OverlayProperty("alsoSubstance", "Also extracted", OverlayPropertyKind.Text),
                new OverlayProperty("from", "Licence from", OverlayPropertyKind.Date),
                new OverlayProperty("until", "Licence until", OverlayPropertyKind.Date),
                new OverlayProperty("areaKm2", "Area", OverlayPropertyKind.Number, "km²", 2),
            ],
            new OverlayStyle(ColorBy: "group", Categories: MiningPerimeters.Groups),
            [MiningPerimeters.LayerUrl],
            list.RetrievedAt,
            list.AsOf,
            [MiningNotes.WhatIsMissing, MiningNotes.AsOf(list.AsOf), MiningNotes.Licence, "The kind of mineral is Clar's grouping of the first substance in the regulator's list."],
            Decimals: 5);
        return new OverlayBuildOutput(draft, features);
    }
}

/// <summary>
/// <c>ro-mining-area</c>: the number and the km² of the perimeters in every UAT, county and the country. A UAT without one has no
/// value, not 0: the regulator's list leaves out gold, silver, rare metals and radioactive ores.
/// </summary>
public sealed class MiningAreaBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string CountId = "mining_perimeters";
    public const string AreaId = "mining_area_km2";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        new(CountId, "Mining perimeters",
            "How many areas with a licence to extract minerals the place has. An area that lies in several places counts where the largest part of it is. More or fewer is neither better nor worse.",
            "perimeters", Aggregation.Sum, 0, Derived),
        new(AreaId, "Area of mining perimeters",
            "How many km² of the place are inside an area with a licence to extract minerals. The licence covers more ground than the pit itself. More or fewer is neither better nor worse.",
            "km²", Aggregation.Sum, 2, Derived),
    ];

    public string DatasetId => "ro-mining-area";

    public IReadOnlyCollection<string> IndicatorIds => [CountId, AreaId];

    public DatasetChecks Checks => new(DatasetId,
        [
            new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [CountId, AreaId], null, IssueSeverity.Error),
            new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [CountId, AreaId], null, IssueSeverity.Error),
        ],
        [new RangeCheck([CountId, AreaId], 0, null, null, IssueSeverity.Error)], [], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var list = await MiningPerimeters.LoadAsync(context.Raw, context.Issues, ct);
        context.RowsRead = list.Perimeters.Count;
        var (polygons, source) = await PlacePolygons.LoadAllAsync(context, ct);
        var areas = list.Perimeters.Select(p => (p.Id, p.Name, Area: Laea3035.Project(p.Area))).ToList();
        var places = PlacePolygons.ToLaea(polygons);
        var km2 = PlacePolygons.SquareKmInside([.. areas.Select(a => a.Area)], places, ct);
        var counts = new Dictionary<string, double>(StringComparer.Ordinal);
        var outside = new List<string>();
        foreach (var (id, name, area) in areas)
        {
            var best = PlacePolygons.SquareKmInside([area], places.Where(p => p.Value.EnvelopeInternal.Intersects(area.EnvelopeInternal)).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal), ct)
                .OrderByDescending(p => p.Value).ThenBy(p => p.Key, StringComparer.Ordinal).FirstOrDefault();
            if (best.Key is null)
            {
                outside.Add($"{id} ({name})");
                continue;
            }

            counts[best.Key] = counts.GetValueOrDefault(best.Key) + 1;
        }

        if (outside.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"{outside.Count} mining perimeters lie outside every UAT and are not counted: {string.Join(", ", outside)}.", MiningPerimeters.LayerUrl);
        }

        context.Issues.Info("value.totals", string.Create(CultureInfo.InvariantCulture,
            $"{areas.Count} perimeters of {areas.Sum(a => a.Area.Area) / 1_000_000:0.0} km² in all, {km2.Values.Sum():0.0} km² inside {km2.Count} UATs (overlaps once); {counts.Count} UATs have the largest part of one."), MiningPerimeters.LayerUrl);

        // A place with only a smaller part of a perimeter has an area and the count 0, which the source does say.
        foreach (var place in km2.Keys)
        {
            counts.TryAdd(place, 0);
        }

        var period = list.AsOf[..4];
        var draft = new DatasetDraft(
            DatasetId,
            "Mining perimeters per place",
            "How many areas with a licence to extract minerals there are in every municipality, town and commune, in every county and in the country, and how many km² they cover. Computed by Clar from the regulator's list (ANRMPSG) and ANCPI's boundaries.",
            Categories.Land, ["mining", "quarries", "minerals", "coal", "salt", "uat", "county"],
            [MiningPerimeters.SourceId, .. source.SourceIds], TemporalResolution.Snapshot, "When the regulator publishes a new list",
            Indicators, [MiningPerimeters.LayerUrl, source.SourceUrl], list.RetrievedAt, list.AsOf,
            [
                "A place without a value has no perimeter in the regulator's list.",
                MiningNotes.WhatIsMissing,
                MiningNotes.AsOf(list.AsOf),
                MiningNotes.Licence,
                "Where two perimeters overlap, the ground counts once.",
            ]);
        return new DatasetBuildOutput(draft,
            [.. PlaceSums.Observations(CountId, period, counts, context.Geography, 0), .. PlaceSums.Observations(AreaId, period, km2, context.Geography, 4)]);
    }
}
