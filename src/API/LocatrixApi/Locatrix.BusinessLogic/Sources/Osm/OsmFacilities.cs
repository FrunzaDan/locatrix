using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>
/// One kind of point in a facility layer: its style value and label, and the <c>osm-count</c> indicator it shows (its
/// dataset's id without the country's prefix, <c>osm-schools</c>).
/// </summary>
public sealed record OsmFacilityKind(string Value, string Label, string CountDataset, string CountIndicator);

/// <summary>A published tag of a facility layer: property id, label, OSM key.</summary>
public sealed record OsmFacilityTag(string Property, string Label, string Key);

/// <summary>
/// A point layer of the elements of one or more <c>osm-count</c> indicators (ADR-0036): the same tag filters and the
/// same merging of nested elements as the counts, so the map shows what was counted.
/// </summary>
/// <param name="LocalId">
/// The overlay id without its country's prefix; "-points" keeps it apart from the count dataset of the same elements
/// (<c>ro-osm-schools</c>): datasets and overlays share one id space.
/// </param>
/// <param name="Description">
/// The layer's description; it names its count dataset by its title, as visitors see it.
/// </param>
public sealed record OsmFacilityLayer(
    string LocalId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<OsmFacilityKind> Kinds,
    IReadOnlyList<OsmFacilityTag> Published,
    string Definition);

/// <summary>
/// Hospitals, schools and kindergartens, fuel and EV charging stations from OpenStreetMap as separate ODbL point
/// overlays (ADR-0018, ADR-0036), built like <see cref="OsmPharmacies"/>: name, a few declared tags, operator only when
/// it names an organisation or recurs, municipality, UAT code and OSM link; no contact or note tags.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-osm-schools-points</c>, ADR-0063).</param>
public sealed class OsmFacilities(OsmPoiSource source, OsmFacilityLayer layer, string countryCode) : IOverlayBuilder, ICountrySpecific
{
    private static readonly OsmFacilityTag Operator = new("operator", "Operator", "operator");

    public static readonly IReadOnlyList<OsmFacilityLayer> Layers =
    [
        new("osm-hospitals-points", "Hospitals (OpenStreetMap)",
            "Hospitals as mapped by OpenStreetMap's volunteers, the elements counted in “Hospitals, clinics and doctors' practices mapped in OpenStreetMap per municipality (UAT)”. A separate layer under the Open Database License (ODbL): © OpenStreetMap contributors.",
            Categories.Health,
            [new("hospital", "Hospital", "osm-health-facilities", "hospitals")],
            [Operator, new("emergency", "Emergency department (from OpenStreetMap)", "emergency"), new("speciality", "Specialities (from OpenStreetMap)", "healthcare:speciality")],
            "Hospitals are elements tagged amenity=hospital or healthcare=hospital; the emergency tag (yes or no) and the specialities are shown as mapped, often missing."),
        new("osm-schools-points", "Schools and kindergartens (OpenStreetMap)",
            "Schools and kindergartens as mapped by OpenStreetMap's volunteers, the elements counted in “Schools and kindergartens mapped in OpenStreetMap per municipality (UAT)”. A separate layer under the Open Database License (ODbL): © OpenStreetMap contributors.",
            Categories.Education,
            [new("school", "School", "osm-schools", "schools"), new("kindergarten", "Kindergarten", "osm-schools", "kindergartens")],
            [Operator],
            "Schools are elements tagged amenity=school, kindergartens amenity=kindergarten."),
        new("osm-fuel-charging-points", "Fuel and EV charging stations (OpenStreetMap)",
            "Fuel stations and charging stations for electric vehicles as mapped by OpenStreetMap's volunteers, the elements counted in “Fuel stations and EV charging stations mapped in OpenStreetMap per municipality (UAT)”. A separate layer under the Open Database License (ODbL): © OpenStreetMap contributors.",
            Categories.Transport,
            [new("fuel", "Fuel station", "osm-fuel-charging", "fuel_stations"), new("charging", "EV charging station", "osm-fuel-charging", "ev_charging_stations")],
            [new("brand", "Brand", "brand"), Operator, new("openingHours", "Opening hours (as written in OpenStreetMap)", "opening_hours"), new("capacity", "Vehicles served at once (from OpenStreetMap)", "capacity")],
            "Fuel stations are elements tagged amenity=fuel; EV charging stations amenity=charging_station, except those for bicycles only (motorcar=no) or not open to the public (access=private or access=no)."),
    ];

    public string OverlayId => CountryIds.Of(countryCode, layer.LocalId);

    public string CountryCode => countryCode;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var snapshot = await source.LoadAsync(context.Raw, context.Geography, context.Issues, ct);
        var points = new List<(LocatedPoi Poi, OsmFacilityKind Kind)>();
        context.RowsRead = 0;
        foreach (var kind in layer.Kinds)
        {
            var spec = DatasetSpecs.Embedded.Spec<OsmCountSpec>(CountryIds.Of(countryCode, kind.CountDataset));
            var (counted, matched) = OsmCountBuilder.Count(snapshot, spec.Indicator(kind.CountIndicator), spec.MergeNested, context.Issues, reportBoundaries: points.Count == 0);
            context.RowsRead += matched;
            points.AddRange(counted.Select(p => (p, kind)));
        }

        // An element both a school and a kindergarten (or fuel and charging) is shown once, as its first kind.
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var shown = points.Where(p => seen.Add(p.Poi.Poi.Key)).ToList();
        if (shown.Count < points.Count)
        {
            context.Issues.Info("osm.duplicate", $"{points.Count - shown.Count} elements match two kinds of this layer and are shown once, as the first.");
        }

        var publishesOperator = layer.Published.Contains(Operator);
        var operators = OsmLayers.PublishableOperators(shown.Select(s => OsmLayers.Tag(s.Poi, "operator")));
        var withheld = shown.Count(s => OsmLayers.Tag(s.Poi, "operator") is { } o && !operators.Contains(o));
        if (publishesOperator && withheld > 0)
        {
            context.Issues.Info("osm.operator-withheld",
                $"{withheld} operator values are not published: they name no company or public body and recur fewer than {OsmLayers.RecurringOperator} times, so they could be a person's name.");
        }

        var several = layer.Kinds.Count > 1;
        var features = shown.Select(s =>
        {
            var properties = new Dictionary<string, object?>();
            if (several)
            {
                properties["kind"] = s.Kind.Value;
            }

            foreach (var tag in layer.Published)
            {
                var value = OsmLayers.Tag(s.Poi, tag.Key);
                properties[tag.Property] = tag == Operator && value is not null && !operators.Contains(value) ? null : value;
            }

            OsmLayers.AddPlace(properties, s.Poi, context.Geography);
            return new OverlayFeature(s.Poi.Poi.Key, OsmLayers.Tag(s.Poi, "name") ?? OsmLayers.Tag(s.Poi, "brand") ?? $"Unnamed {s.Kind.Label.ToLowerInvariant()}",
                s.Poi.Poi.Location, properties);
        }).ToList();

        context.Issues.Info("osm.summary",
            $"{OsmLayers.CountText(features.Count)} points published: " +
            string.Join(", ", layer.Kinds.Select(k => $"{k.Label} {OsmLayers.CountText(shown.Count(s => s.Kind == k))}")) +
            $"; {OsmLayers.CountText(shown.Count(s => s.Poi.Poi.Area is not null))} of them mapped as areas.",
            snapshot.ExtractUrl);

        var mergeNested = layer.Kinds.Any(k => DatasetSpecs.Embedded.Spec<OsmCountSpec>(CountryIds.Of(countryCode, k.CountDataset)).MergeNested);
        var draft = new OverlayDraft(
            OverlayId,
            layer.Title,
            layer.Description,
            layer.Category,
            OverlayGeometry.Point,
            [SourceRegistry.OpenStreetMap.Id],
            OsmLayers.Period(snapshot),
            [
                .. several ? [new OverlayProperty("kind", "Kind", OverlayPropertyKind.Text)] : Array.Empty<OverlayProperty>(),
                .. layer.Published.Select(t => new OverlayProperty(t.Property, t.Label, OverlayPropertyKind.Text)),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
                OsmLayers.OsmProperty,
            ],
            several ? new OverlayStyle(ColorBy: "kind", Categories: [.. layer.Kinds.Select(k => new OverlayCategory(k.Value, k.Label))]) : new OverlayStyle(),
            [snapshot.ExtractUrl],
            snapshot.File.RetrievedAt,
            snapshot.SnapshotTime,
            [
                .. OsmLayers.SourceNotes(snapshot),
                OsmLayers.CoordinatesNote,
                layer.Definition,
                .. mergeNested ? [OsmLayers.MergedNestedNote] : Array.Empty<string>(),
                "A place without a name is labelled with its brand, else as having no name.",
                .. publishesOperator
                    ? [$"Operators are shown only when they name a company or public body, or recur in {OsmLayers.RecurringOperator} or more places of the layer; other values could be a person's name."]
                    : Array.Empty<string>(),
            ],
            Decimals: 5,
            Licence: OsmLayers.Licence);

        return new OverlayBuildOutput(draft, features);
    }
}
