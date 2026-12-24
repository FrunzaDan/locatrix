using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// Pharmacies mapped in OpenStreetMap (<c>amenity=pharmacy</c>, nodes, buildings and areas), as a separate ODbL point
/// overlay (ADR-0018). Published: name, brand, operator (organisations only), opening hours, municipality, OSM link.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-osm-pharmacies-points</c>, ADR-0063).</param>
public sealed class OsmPharmacies(OsmPoiSource source, string countryCode) : IOverlayBuilder, ICountrySpecific
{
    /// <summary>
    /// The id without its country's prefix; "-points" keeps it apart from the count dataset of the same elements
    /// (<c>ro-osm-pharmacies</c>): datasets and overlays share one id space.
    /// </summary>
    public const string LocalId = "osm-pharmacies-points";

    public string OverlayId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    public static bool Matches(OsmTags tags) => tags.Is("amenity", "pharmacy");

    public static bool Matches(IReadOnlyDictionary<string, string> tags) => tags.TryGetValue("amenity", out var v) && v == "pharmacy";

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var snapshot = await source.LoadAsync(context.Raw, context.Geography, context.Issues, ct);
        var all = snapshot.Where(Matches).ToList();
        context.RowsRead = all.Count;
        var unplaced = snapshot.Unplaced.Where(u => Matches(u.Tags)).ToList();
        var pharmacies = OsmLayers.InsideCountry(all, unplaced, snapshot, context.Issues, "pharmacies");

        var operators = OsmLayers.PublishableOperators(pharmacies.Select(p => OsmLayers.Tag(p, "operator")));
        var withheld = pharmacies.Count(p => OsmLayers.Tag(p, "operator") is { } o && !operators.Contains(o));
        if (withheld > 0)
        {
            context.Issues.Info("osm.operator-withheld",
                $"{withheld} operator values are not published: they name no company or public body and recur fewer than {OsmLayers.RecurringOperator} times, so they could be a person's name.");
        }

        var features = pharmacies.Select(p =>
        {
            var properties = new Dictionary<string, object?>
            {
                ["brand"] = OsmLayers.Tag(p, "brand"),
                ["operator"] = OsmLayers.Tag(p, "operator") is { } o && operators.Contains(o) ? o : null,
                ["openingHours"] = OsmLayers.Tag(p, "opening_hours"),
            };
            OsmLayers.AddPlace(properties, p, context.Geography);
            return new OverlayFeature(p.Poi.Key, OsmLayers.Tag(p, "name") ?? OsmLayers.Tag(p, "brand") ?? "Unnamed pharmacy",
                p.Poi.Location, properties);
        }).ToList();

        var areas = pharmacies.Count(p => p.Poi.Shape != OsmShape.Point);
        context.Issues.Info("osm.summary",
            $"{OsmLayers.CountText(all.Count)} elements tagged amenity=pharmacy in the extract ({OsmLayers.CountText(all.Count(p => p.Poi.Type == OsmElementType.Node))} nodes); {OsmLayers.CountText(features.Count)} inside the country's UATs published, {OsmLayers.CountText(areas)} of them mapped as areas.",
            snapshot.ExtractUrl);

        var draft = new OverlayDraft(
            OverlayId,
            "Pharmacies (OpenStreetMap)",
            "Pharmacies as mapped by OpenStreetMap's volunteers. A separate layer under the Open Database License (ODbL): © OpenStreetMap contributors.",
            Categories.Health,
            OverlayGeometry.Point,
            [SourceRegistry.OpenStreetMap.Id],
            OsmLayers.Period(snapshot),
            [
                new OverlayProperty("brand", "Brand", OverlayPropertyKind.Text),
                new OverlayProperty("operator", "Operator", OverlayPropertyKind.Text),
                new OverlayProperty("openingHours", "Opening hours (as written in OpenStreetMap)", OverlayPropertyKind.Text),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
                OsmLayers.OsmProperty,
            ],
            new OverlayStyle(),
            [snapshot.ExtractUrl],
            snapshot.File.RetrievedAt,
            snapshot.SnapshotTime,
            [
                .. OsmLayers.SourceNotes(snapshot),
                OsmLayers.CoordinatesNote,
                "Pharmacies are elements tagged amenity=pharmacy. A pharmacy without a name is labelled with its brand, else as having no name.",
                $"Operators are shown only when they name a company or public body, or recur in {OsmLayers.RecurringOperator} or more pharmacies; other values could be a person's name.",
            ],
            Decimals: 5,
            Licence: OsmLayers.Licence);

        return new OverlayBuildOutput(draft, features);
    }
}
