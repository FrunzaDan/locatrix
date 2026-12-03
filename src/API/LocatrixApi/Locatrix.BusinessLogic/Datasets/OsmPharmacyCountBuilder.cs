using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// Pharmacies mapped in OpenStreetMap per municipality (UAT), counted by Locatrix from the points of the
/// <c>osm-pharmacies</c> overlay (same extract, same point-in-polygon step). A database derived from OSM, so it is
/// published under ODbL 1.0 as its own dataset (ADR-0018); its ratio to population is <c>ro-osm-pharmacies-per-10k</c>.
/// </summary>
public sealed class OsmPharmacyCountBuilder(OsmPoiSource source) : IDatasetBuilder
{
    public static readonly IndicatorDefinition Pharmacies = new(
        "pharmacies", "Pharmacies mapped in OpenStreetMap",
        "Elements tagged amenity=pharmacy in OpenStreetMap whose point lies in the municipality (UAT). Counts what volunteers have mapped, not an official register.",
        "pharmacies", Aggregation.Sum, 0, [GeoLevels.Nuts3, GeoLevels.Country]);

    public string DatasetId => "ro-osm-pharmacies";

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var snapshot = await source.LoadAsync(context.Raw, context.Geography, ct);
        var all = snapshot.Where(OsmPharmacies.Matches).ToList();
        context.RowsRead = all.Count;
        var unplaced = snapshot.Unplaced.Where(u => OsmPharmacies.Matches(u.Tags)).ToList();
        var inside = OsmLayers.InsideCountry(all, unplaced, snapshot, context.Issues, "pharmacies");

        var period = snapshot.Header.ReplicationTimestamp!.Value.Year.ToString(System.Globalization.CultureInfo.InvariantCulture);
        var counts = inside.GroupBy(p => p.Uat!.Id, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        var observations = context.Geography.AtLevel(GeoLevels.Lau)
            .Select(uat => new Observation(Pharmacies.Id, uat.Id, period, counts.GetValueOrDefault(uat.Id)))
            .ToList();
        observations.AddRange(TempoUatPopulationBuilder.DeriveSums(observations, context.Geography, context.Issues));
        // A 0 is what was counted, so it stays; the flag says it means "none mapped", not "none there" (ADR-0027).
        observations = OsmLayers.FlagNoneMapped(observations);
        var uats = observations.Count(o => context.Geography.Matcher.ById(o.GeoId)?.Level == GeoLevels.Lau);
        context.Issues.Info("osm.summary",
            $"{OsmLayers.CountText(inside.Count)} pharmacies in {OsmLayers.CountText(counts.Count)} of {OsmLayers.CountText(uats)} UATs; the others have 0 mapped.",
            OsmPoiSource.ExtractUrl);
        context.Issues.Info("osm.none-mapped",
            $"{OsmLayers.CountText(observations.Count(o => o.Flag == OsmLayers.NoneMappedFlag))} values are 0 because no pharmacy is mapped there; they carry the flag '{OsmLayers.NoneMappedFlag}' ({OsmLayers.NoneMappedLabel}), so the web app does not show them as measured zeros.",
            OsmPoiSource.ExtractUrl);

        var draft = new DatasetDraft(
            DatasetId,
            "Pharmacies mapped in OpenStreetMap per municipality (UAT)",
            "Pharmacies mapped in OpenStreetMap in every municipality (UAT), with county and national totals, counted by Locatrix. A database derived from OpenStreetMap, licensed under the Open Database License: © OpenStreetMap contributors.",
            Categories.Health,
            ["health", "pharmacies", "openstreetmap", "uat"],
            [SourceRegistry.OpenStreetMap.Id, SourceRegistry.AncpiUat.Id, SourceRegistry.InsSiruta.Id],
            TemporalResolution.Snapshot,
            "When the OpenStreetMap extract is refreshed (Geofabrik publishes it daily)",
            [Pharmacies],
            [OsmPoiSource.ExtractUrl],
            snapshot.File.RetrievedAt,
            snapshot.SnapshotTime,
            [
                .. OsmLayers.SourceNotes(snapshot),
                $"The period {period} is the year of the extract ({snapshot.SnapshotDate}).",
                $"A UAT with 0 has no pharmacy mapped in OpenStreetMap, which is not proof that it has none; such values carry the flag '{OsmLayers.NoneMappedFlag}' ({OsmLayers.NoneMappedLabel}) and are left out of map colour classes and ranks.",
                "County and national values are sums of the UAT counts (derived by Locatrix).",
            ],
            FlagLabels: new Dictionary<string, string> { [OsmLayers.NoneMappedFlag] = OsmLayers.NoneMappedLabel },
            Licence: OsmLayers.Licence,
            CoverageGapFlags: [OsmLayers.NoneMappedFlag]);

        return new DatasetBuildOutput(draft, observations);
    }
}
