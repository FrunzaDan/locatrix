using System.Globalization;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Sources.Osm;

/// <summary>One count of an <c>osm-count</c> spec: the indicator, the build report's words and the tag filter.</summary>
/// <param name="Items">Whether the elements behind each UAT's value are published (ADR-0083).</param>
public sealed record OsmCountIndicator(IndicatorDefinition Definition, string One, string Other, OsmTagFilter Filter, bool Items = false);

/// <summary>An <c>osm-count</c> spec file as loaded (ADR-0036): texts in English, notes after the OpenStreetMap notes.</summary>
public sealed record OsmCountSpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<OsmCountIndicator> Indicators,
    IReadOnlyList<string> Notes,
    bool MergeNested)
{
    public OsmCountIndicator Indicator(string id) => Indicators.Single(i => i.Definition.Id == id);
}

/// <summary>
/// OpenStreetMap elements with declared tags counted per municipality (UAT), one indicator per tag set of an
/// <c>osm-count</c> spec file (ADR-0036): the same extract and point-in-polygon step as the <c>ro-osm-pharmacies-points</c> layer
/// (nodes at their position, areas at an interior point, ADR-0018), a 0 kept and flagged "none mapped" (ADR-0027),
/// county and national sums. A database derived from OSM, so it is published under ODbL 1.0 as its own dataset.
/// </summary>
public sealed class OsmCountBuilder(OsmPoiSource source, OsmCountSpec spec) : IDatasetBuilder
{
    /// <summary>County and national values are sums of the UATs, derived by Locatrix.</summary>
    public static readonly IReadOnlyList<string> DerivedLevels = [GeoLevels.Nuts3, GeoLevels.Country];

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public OsmCountSpec Spec => spec;

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var snapshot = await source.LoadAsync(context.Raw, context.Geography, context.Issues, ct);
        var period = snapshot.Header.ReplicationTimestamp!.Value.Year.ToString(CultureInfo.InvariantCulture);
        var observations = new List<Observation>();
        var items = new List<ItemEntry>();
        context.RowsRead = 0;
        foreach (var indicator in spec.Indicators)
        {
            var (counted, rows) = Count(snapshot, indicator, spec.MergeNested, context.Issues, reportBoundaries: indicator == spec.Indicators[0]);
            context.RowsRead += rows;
            var counts = counted.GroupBy(p => p.Uat!.Id, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
            var values = context.Geography.AtLevel(GeoLevels.Lau)
                .Select(uat => new Observation(indicator.Definition.Id, uat.Id, period, counts.GetValueOrDefault(uat.Id)))
                .ToList();
            values.AddRange(LevelSums.Derive(values, context.Geography, context.Issues, context.Country.StatisticsOffice));
            // A 0 is what was counted, so it stays; the flag says it means "none mapped", not "none there" (ADR-0027).
            values = OsmLayers.FlagNoneMapped(values);
            var uats = values.Count(o => context.Geography.Matcher.ById(o.GeoId)?.Level == GeoLevels.Lau);
            context.Issues.Info("osm.summary",
                $"{OsmLayers.CountText(counted.Count)} {indicator.Other} in {OsmLayers.CountText(counts.Count)} of {OsmLayers.CountText(uats)} UATs; the others have 0 mapped.",
                snapshot.ExtractUrl);
            context.Issues.Info("osm.none-mapped",
                $"{OsmLayers.CountText(values.Count(o => o.Flag == OsmLayers.NoneMappedFlag))} values are 0 because no {indicator.One} is mapped there; they carry the flag '{OsmLayers.NoneMappedFlag}' ({OsmLayers.NoneMappedLabel}), so the web app does not show them as measured zeros.",
                snapshot.ExtractUrl);
            observations.AddRange(values);
            if (indicator.Items)
            {
                items.AddRange(Items(indicator, counted, period, context.Issues, snapshot.ExtractUrl));
            }
        }

        var draft = new DatasetDraft(
            spec.DatasetId,
            spec.Title,
            spec.Description,
            spec.Category,
            spec.Tags,
            [SourceRegistry.OpenStreetMap.Id, .. CountryPacks.LowestLevelPolygonsOf(snapshot.Country).SourceIds],
            TemporalResolution.Snapshot,
            "When the OpenStreetMap extract is refreshed (Geofabrik publishes it daily)",
            [.. spec.Indicators.Select(i => i.Definition)],
            [snapshot.ExtractUrl],
            snapshot.File.RetrievedAt,
            snapshot.SnapshotTime,
            [
                .. OsmLayers.SourceNotes(snapshot),
                $"The period {period} is the year of the extract ({snapshot.SnapshotDate}).",
                .. spec.Notes,
                .. spec.MergeNested ? [OsmLayers.MergedNestedNote] : Array.Empty<string>(),
                .. items.Count > 0 ? [OsmCountItems.Note] : Array.Empty<string>(),
                "County and national values are sums of the UAT counts (derived by Locatrix).",
            ],
            FlagLabels: new Dictionary<string, string> { [OsmLayers.NoneMappedFlag] = OsmLayers.NoneMappedLabel },
            Licence: OsmLayers.Licence,
            CoverageGapFlags: [OsmLayers.NoneMappedFlag]);

        return new DatasetBuildOutput(draft, observations, items.Count > 0 ? items : null);
    }

    /// <summary>
    /// The records behind one indicator's UAT values (ADR-0083): the counted elements of each UAT, in the extract's order
    /// (by type and id). Only UATs: county and national values are their sums. Names left out are counted in the report.
    /// </summary>
    public static List<ItemEntry> Items(OsmCountIndicator indicator, IReadOnlyList<LocatedPoi> counted, string period, IssueLog issues, string source)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        ArgumentNullException.ThrowIfNull(counted);
        ArgumentNullException.ThrowIfNull(issues);
        var leftOut = 0;
        var brands = OsmCountItems.Brands(counted.Select(p => p.Poi));
        var entries = counted
            .Where(p => p.Uat is not null)
            .GroupBy(p => p.Uat!.Id, StringComparer.Ordinal)
            .Select(g => new ItemEntry(indicator.Definition.Id, g.Key, period, [.. g.Select(p =>
            {
                var item = OsmCountItems.Item(p.Poi, indicator.Filter, brands, out var dropped);
                leftOut += dropped ? 1 : 0;
                return item;
            })]))
            .ToList();
        issues.Info("osm.items",
            $"{OsmLayers.CountText(entries.Sum(e => e.Items.Count))} {indicator.Other} listed behind the counts of {OsmLayers.CountText(entries.Count)} UATs; {OsmLayers.CountText(leftOut)} of them have a name or operator that reads as a person's (a doctor's practice, a sole trader) left out.",
            source);
        return entries;
    }

    /// <summary>
    /// The elements of one count inside the country's UATs (what lies outside or could not be placed is reported), with
    /// nested elements merged when the spec asks for it (reported too). Shared with the layers and the distance builder.
    /// </summary>
    /// <returns>The counted elements and the number of elements the filter matched in the extract.</returns>
    public static (List<LocatedPoi> Counted, int Matched) Count(
        OsmPoiSnapshot snapshot, OsmCountIndicator indicator, bool mergeNested, IssueLog issues, bool reportBoundaries = true)
    {
        var all = snapshot.Where(indicator.Filter.Matches).ToList();
        var unplaced = snapshot.Unplaced.Where(u => indicator.Filter.Matches(u.Tags)).ToList();
        var inside = OsmLayers.InsideCountry(all, unplaced, snapshot, issues, indicator.Other, reportBoundaries);
        if (!mergeNested)
        {
            return (inside, all.Count);
        }

        var (kept, merged) = OsmLayers.MergeNested(inside);
        issues.Info("osm.nested",
            $"{OsmLayers.CountText(merged)} {indicator.Other} lie inside a larger area tagged the same way (the same place mapped as grounds and as a building or point) and are counted once, as that area; {OsmLayers.CountText(kept.Count)} counted.",
            snapshot.ExtractUrl);
        return (kept, all.Count);
    }
}
