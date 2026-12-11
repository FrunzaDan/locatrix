using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Products.PointCounts;

/// <summary>
/// The points of a published overlay counted per UAT and year, one indicator per set of filters of a <c>point-count</c>
/// spec file (ADR-0045). Each feature is placed by its <c>uat</c> property (found by the overlay builder in the UAT
/// polygons, <see cref="LowestLevelPlacing"/>) and dated by the year of its date property. Every UAT gets a row for every
/// covered year: 0 where nothing was recorded (flagged under the <c>coverage-gap</c> rule, ADR-0027). County, region
/// and national values are sums of the UATs. Points without a UAT (abroad, at sea) are reported, never counted.
/// </summary>
public sealed class PointCountBuilder : IOverlayCountBuilder
{
    /// <summary>The flag of a 0 under the <c>coverage-gap</c> rule (ADR-0027).</summary>
    public const string CoverageGapFlag = "not_recorded";

    /// <summary>County, region and national values are sums of the UATs, derived by Locatrix.</summary>
    public static readonly IReadOnlyList<string> DerivedLevels = [GeoLevels.Nuts3, GeoLevels.Nuts2, GeoLevels.Country];

    private readonly PointCountSpec spec;

    /// <param name="overlays">The pipeline's overlay builders: the spec's overlay must be one of them, and every property it names one the overlay declares.</param>
    public PointCountBuilder(PointCountSpec spec, IEnumerable<IOverlayBuilder>? overlays = null)
    {
        this.spec = spec ?? throw new ArgumentNullException(nameof(spec));
        if (overlays is not null)
        {
            Check(spec, overlays);
        }
    }

    public string DatasetId => spec.DatasetId;

    public string OverlayId => spec.OverlayId;

    public PointCountSpec Spec => spec;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public IReadOnlyList<string> InputDatasetIds => [spec.OverlayId];

    /// <summary>A point count reads an overlay, not datasets: the runner calls the other overload.</summary>
    public DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues) =>
        throw new InvalidOperationException($"{spec.DatasetId} counts the points of overlay {spec.OverlayId}; it is built from the published overlay.");

    /// <summary>
    /// The start-up check (ADR-0045): the overlay is built by the pipeline and declares its properties; the date
    /// property is a <c>date</c>, each filter's property exists, number tests are on numbers; the overlay has <c>uat</c>.
    /// </summary>
    public static void Check(PointCountSpec spec, IEnumerable<IOverlayBuilder> overlays)
    {
        ArgumentNullException.ThrowIfNull(spec);
        ArgumentNullException.ThrowIfNull(overlays);
        var builder = overlays.FirstOrDefault(o => o.OverlayId == spec.OverlayId)
            ?? throw DatasetSpecLoader.Problem(spec.File, $"overlay '{spec.OverlayId}' is not built by the pipeline.");
        if (builder is not IDeclaredOverlayProperties declared)
        {
            throw DatasetSpecLoader.Problem(spec.File, $"overlay '{spec.OverlayId}' does not declare its properties before it runs, so it cannot be counted.");
        }

        var properties = declared.DeclaredProperties.ToDictionary(p => p.Id, StringComparer.Ordinal);
        if (!properties.ContainsKey(OsmLayers.UatProperty.Id))
        {
            throw DatasetSpecLoader.Problem(spec.File, $"overlay '{spec.OverlayId}' has no '{OsmLayers.UatProperty.Id}' property to place its points.");
        }

        if (spec.DateProperty is { } date && (!properties.TryGetValue(date, out var dateProperty) || dateProperty.Kind != OverlayPropertyKind.Date))
        {
            throw DatasetSpecLoader.Problem(spec.File, $"dateProperty '{date}' is not a date property of overlay '{spec.OverlayId}'.");
        }

        if (spec.Items is { } items)
        {
            if (items.Url is { } url && (!properties.TryGetValue(url, out var link) || link.Kind != OverlayPropertyKind.Url))
            {
                throw DatasetSpecLoader.Problem(spec.File, $"items: url '{url}' is not a url property of overlay '{spec.OverlayId}'.");
            }

            foreach (var (field, property) in items.Fields)
            {
                if (!properties.ContainsKey(property))
                {
                    throw DatasetSpecLoader.Problem(spec.File,
                        $"items: the field '{field}' shows '{property}', which is not a property of overlay '{spec.OverlayId}' (it has: {string.Join(", ", properties.Keys.Order(StringComparer.Ordinal))}).");
                }
            }
        }

        foreach (var indicator in spec.Indicators)
        {
            foreach (var filter in indicator.Filters)
            {
                if (!properties.TryGetValue(filter.Property, out var property))
                {
                    throw DatasetSpecLoader.Problem(spec.File,
                        $"indicator {indicator.Definition.Id}: '{filter.Property}' is not a property of overlay '{spec.OverlayId}' (it has: {string.Join(", ", properties.Keys.Order(StringComparer.Ordinal))}).");
                }

                if ((filter.AtLeast is not null || filter.AtMost is not null) && property.Kind != OverlayPropertyKind.Number)
                {
                    throw DatasetSpecLoader.Problem(spec.File,
                        $"indicator {indicator.Definition.Id}: atLeast/atMost need a number property; '{filter.Property}' is {property.Kind}.");
                }
            }
        }
    }

    /// <summary>The overlay's features, from its GeoJSON or its deepest tiles (<see cref="PointCountOverlayReader"/>).</summary>
    public IReadOnlyList<IReadOnlyDictionary<string, object?>> ReadFeatures(OverlayInfo overlay, Func<string, byte[]?> read) =>
        PointCountOverlayReader.Read(overlay, read);

    public DatasetBuildOutput Build(PublishedOverlay overlay, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(overlay);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var info = overlay.Info;
        switch (info.Status)
        {
            case DatasetStatus.Stale:
                issues.Warning("derived.input-stale", $"Overlay {info.Id} failed to build this time; its previous version {info.Version} is counted.", info.Id);
                break;
            case DatasetStatus.Partial:
                issues.Info("derived.input-partial", $"Overlay {info.Id} is partial; see its build report for the gaps.", info.Id);
                break;
        }

        var uats = geography.AtLevel(GeoLevels.Lau).ToList();
        var uatIds = uats.Select(u => u.Id).ToHashSet(StringComparer.Ordinal);
        var located = Locate(overlay.Features, uatIds, issues, info.Id);

        // Years end before the source was read: a year still in progress would count part of a year as if whole.
        var lastEnded = info.Provenance.RetrievedAt.UtcDateTime.Year - 1;
        var observations = new List<Observation>();
        var entries = new List<ItemEntry>();
        var counted = new List<string>();
        foreach (var indicator in spec.Indicators)
        {
            var matched = located.Where(p => indicator.Matches(p.Properties)).ToList();
            var periods = Periods(indicator, matched, lastEnded, issues);
            if (periods.Count == 0)
            {
                issues.Warning(IssueCodes.SourceMissingPeriod, $"{indicator.Definition.Id}: no year to count ({matched.Count} {indicator.Other} matched).", info.Id);
                continue;
            }

            var inPeriods = matched.Where(p => periods.Contains(p.Period)).ToList();
            var counts = inPeriods.GroupBy(p => (p.Uat, p.Period)).ToDictionary(g => g.Key, g => g.Count());
            var values = new List<Observation>(uats.Count * periods.Count);
            foreach (var period in periods)
            {
                values.AddRange(uats.Select(u => new Observation(indicator.Definition.Id, u.Id, period, counts.GetValueOrDefault((u.Id, period)))));
            }

            values.AddRange(Sums(values, geography));
            if (spec.Zero == PointCountZero.CoverageGap)
            {
                values = [.. values.Select(o => o.Value == 0 ? o with { Flag = CoverageGapFlag } : o)];
            }

            var filters = indicator.Filters.Count == 0 ? "every feature" : string.Join(" and ", indicator.Filters.Select(f => f.Describe()));
            issues.Info("count.summary",
                $"{indicator.Definition.Id}: {Count(inPeriods.Count)} {indicator.Other} ({filters}) in {Count(counts.Keys.Select(k => k.Uat).Distinct(StringComparer.Ordinal).Count())} of {Count(uats.Count)} UATs, {Describe(periods)}; the other UAT-years have 0.",
                info.Id);
            counted.Add($"{indicator.Definition.Name}: counted for {Describe(periods)}.");
            observations.AddRange(values);
            if (spec.Items is { } listed)
            {
                entries.AddRange(inPeriods
                    .GroupBy(p => (p.Uat, p.Period))
                    .Select(g => new ItemEntry(indicator.Definition.Id, g.Key.Uat, g.Key.Period, [.. g.Select(p => Item(listed, p.Properties))])));
            }
        }

        var zeroNote = spec.Zero == PointCountZero.NoneRecorded
            ? "A municipality with no point in a year has 0: none recorded by the source, which covers the whole country in every year counted."
            : $"A 0 means none recorded by the source, whose coverage is incomplete: it carries the flag '{CoverageGapFlag}' ({spec.ZeroLabel}) and is never ranked.";
        var draft = new DatasetDraft(
            spec.DatasetId,
            spec.Title,
            spec.Description,
            spec.Category,
            spec.Tags,
            info.SourceIds,
            spec.DateProperty is null ? TemporalResolution.Snapshot : TemporalResolution.Annual,
            "When the overlay it counts is rebuilt",
            [.. spec.Indicators.Select(i => i.Definition)],
            info.Provenance.SourceUrls,
            info.Provenance.RetrievedAt,
            info.Provenance.SourceUpdatedAt,
            [
                spec.DateProperty is null
                    ? $"Counted by Locatrix from the map layer {info.Id} (version {info.Version}): each point in the municipality (UAT) it lies in."
                    : $"Counted by Locatrix from the map layer {info.Id} (version {info.Version}): each point in the municipality (UAT) it lies in, by the year of its date.",
                .. counted,
                zeroNote,
                .. spec.Notes,
                .. entries.Count > 0 ? [ItemsNote] : Array.Empty<string>(),
                "Points outside every municipality (abroad or at sea) are not counted.",
                "County, development region and national values are sums of the municipalities (derived by Locatrix).",
            ],
            FlagLabels: spec.Zero == PointCountZero.CoverageGap ? new Dictionary<string, string> { [CoverageGapFlag] = spec.ZeroLabel! } : null,
            Licence: info.Licence,
            CoverageGapFlags: spec.Zero == PointCountZero.CoverageGap ? [CoverageGapFlag] : null);
        if (entries.Count > 0)
        {
            issues.Info("count.items", $"{Count(entries.Sum(e => e.Items.Count))} points listed behind the counts of {Count(entries.Select(e => e.Place).Distinct(StringComparer.Ordinal).Count())} UATs.", info.Id);
        }

        return new DatasetBuildOutput(draft, observations, entries.Count > 0 ? entries : null);
    }

    /// <summary>The note of a count that lists its points (ADR-0083).</summary>
    public const string ItemsNote =
        "The list behind each municipality's count gives the points counted, with what the map layer says about each of them and a link to its source.";

    /// <summary>
    /// A counted point as its record (ADR-0083): its <c>id</c> as the reference, its <c>name</c> when the spec says the
    /// name is one, its page (http or https only) and the spec's fields, as the overlay publishes them (a number in
    /// invariant culture, "4.1"); a property without a value gives no field.
    /// </summary>
    public static CountedItem Item(PointCountItems items, IReadOnlyDictionary<string, object?> properties)
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(properties);
        var fields = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (field, property) in items.Fields)
        {
            if (Text(properties.GetValueOrDefault(property)) is { } value)
            {
                fields[field] = value;
            }
        }

        var url = items.Url is null ? null : Text(properties.GetValueOrDefault(items.Url));
        if (url is not null && !url.StartsWith("https://", StringComparison.OrdinalIgnoreCase) && !url.StartsWith("http://", StringComparison.OrdinalIgnoreCase))
        {
            url = null;
        }

        return new CountedItem(
            items.Name ? Text(properties.GetValueOrDefault("name")) : null,
            fields.Count > 0 ? fields : null,
            url,
            Text(properties.GetValueOrDefault("id")));
    }

    private static string? Text(object? value) => value switch
    {
        string s when s.Trim().Length > 0 => s,
        double d when double.IsFinite(d) => d.ToString(CultureInfo.InvariantCulture),
        long l => l.ToString(CultureInfo.InvariantCulture),
        int i => i.ToString(CultureInfo.InvariantCulture),
        _ => null,
    };

    /// <summary>A feature placed in a UAT and a period.</summary>
    private sealed record LocatedPoint(string Uat, string Period, IReadOnlyDictionary<string, object?> Properties);

    /// <summary>
    /// The features with a UAT of the geography and a period; the others are reported in one issue each: outside every
    /// UAT (info), a UAT the geography does not have (warning), no readable date (warning).
    /// </summary>
    private List<LocatedPoint> Locate(IReadOnlyList<IReadOnlyDictionary<string, object?>> features, HashSet<string> uatIds, IssueLog issues, string overlayId)
    {
        var located = new List<LocatedPoint>(features.Count);
        int outside = 0, unknownUat = 0, undated = 0;
        foreach (var properties in features)
        {
            if (properties.GetValueOrDefault(OsmLayers.UatProperty.Id) is not string uat)
            {
                outside++;
                continue;
            }

            if (!uatIds.Contains(uat))
            {
                unknownUat++;
                continue;
            }

            if (Period(properties) is not { } period)
            {
                undated++;
                continue;
            }

            located.Add(new LocatedPoint(uat, period, properties));
        }

        if (outside > 0)
        {
            issues.Info("geo.outside", $"{Count(outside)} of {Count(features.Count)} points of {overlayId} lie outside every UAT (abroad or at sea): not counted.", overlayId);
        }

        if (unknownUat > 0)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"{Count(unknownUat)} points of {overlayId} name a UAT this geography does not have: not counted.", overlayId);
        }

        if (undated > 0)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"{Count(undated)} points of {overlayId} have no readable '{spec.DateProperty}': not counted.", overlayId);
        }

        return located;
    }

    /// <summary>The year of the date property ("2019-07-14", "2019-07-14T10:00:00Z"), or the snapshot period.</summary>
    private string? Period(IReadOnlyDictionary<string, object?> properties)
    {
        if (spec.DateProperty is null)
        {
            return spec.SnapshotPeriod;
        }

        return properties.GetValueOrDefault(spec.DateProperty) is string { Length: >= 4 } date
               && int.TryParse(date.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year) && year is >= 1800 and <= 2200
            ? year.ToString(CultureInfo.InvariantCulture)
            : null;
    }

    /// <summary>
    /// The years an indicator covers: from the indicator's, else the file's <c>fromYear</c>, else its first matching
    /// point; to the indicator's, else the file's <c>toYear</c>, else the last year that ended before the source was
    /// read. Points of other years are reported. A snapshot has its one period.
    /// </summary>
    private List<string> Periods(PointCountIndicator indicator, List<LocatedPoint> matched, int lastEnded, IssueLog issues)
    {
        if (spec.DateProperty is null)
        {
            return [spec.SnapshotPeriod!];
        }

        var years = matched.Select(p => int.Parse(p.Period, CultureInfo.InvariantCulture)).ToList();
        if (years.Count == 0 && (indicator.FromYear ?? spec.FromYear) is null)
        {
            return [];
        }

        var from = indicator.FromYear ?? spec.FromYear ?? years.Min();
        var to = indicator.ToYear ?? spec.ToYear ?? lastEnded;
        var before = years.Count(y => y < from);
        var after = years.Count(y => y > to);
        if (before > 0)
        {
            issues.Info("count.years", $"{indicator.Definition.Id}: {Count(before)} {indicator.Other} before {from} are not counted.");
        }

        if (after > 0)
        {
            issues.Info("count.years",
                $"{indicator.Definition.Id}: {Count(after)} {indicator.Other} after {to} are not counted{((indicator.ToYear ?? spec.ToYear) is null ? " (a year still in progress when the source was read)" : "")}.");
        }

        return [.. Enumerable.Range(from, Math.Max(0, to - from + 1)).Select(y => y.ToString(CultureInfo.InvariantCulture))];
    }

    /// <summary>
    /// County sums of the UAT rows (every UAT has one, so each is complete), development-region sums of the counties (the
    /// region whose NUTS code starts the county's), national sums of the UATs.
    /// </summary>
    public static IEnumerable<Observation> Sums(IReadOnlyList<Observation> uatValues, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(uatValues);
        ArgumentNullException.ThrowIfNull(geography);
        var countyOf = geography.AtLevel(GeoLevels.Lau).ToDictionary(u => u.Id, u => u.ParentId, StringComparer.Ordinal);
        var regionByNuts = geography.AtLevel(GeoLevels.Nuts2).Where(r => r.Codes.Code(GeoCodeSchemes.Nuts) is not null)
            .ToDictionary(r => r.Codes.Code(GeoCodeSchemes.Nuts)!, r => r.Id, StringComparer.Ordinal);
        var counties = geography.AtLevel(GeoLevels.Nuts3).ToList();
        var regionOf = counties.ToDictionary(
            c => c.Id,
            c => (c.Codes.Code(GeoCodeSchemes.Nuts) ?? c.Id) is { Length: > 4 } nuts && regionByNuts.TryGetValue(nuts[..4], out var region) ? region : null,
            StringComparer.Ordinal);

        var result = new List<Observation>();
        foreach (var group in uatValues.GroupBy(o => (o.IndicatorId, o.Period)))
        {
            var countySums = group.Where(o => countyOf.GetValueOrDefault(o.GeoId) is not null)
                .GroupBy(o => countyOf[o.GeoId]!, StringComparer.Ordinal)
                .ToDictionary(g => g.Key, g => g.Sum(o => o.Value), StringComparer.Ordinal);
            result.AddRange(counties.Where(c => countySums.ContainsKey(c.Id))
                .Select(c => new Observation(group.Key.IndicatorId, c.Id, group.Key.Period, countySums[c.Id])));
            foreach (var region in counties.Where(c => regionOf[c.Id] is not null).GroupBy(c => regionOf[c.Id]!, StringComparer.Ordinal))
            {
                if (region.All(c => countySums.ContainsKey(c.Id)))
                {
                    result.Add(new Observation(group.Key.IndicatorId, region.Key, group.Key.Period, region.Sum(c => countySums[c.Id])));
                }
            }

            result.Add(new Observation(group.Key.IndicatorId, geography.CountryCode, group.Key.Period, group.Sum(o => o.Value)));
        }

        return result;
    }

    private static string Describe(List<string> periods) => periods.Count == 1 ? periods[0] : $"{periods[0]}–{periods[^1]}";

    private static string Count(int count) => count.ToString("N0", CultureInfo.InvariantCulture);
}
