using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Sources.Eurostat;

/// <summary>Configuration for one Eurostat regional (NUTS) dataset, read from its spec file (ADR-0031).</summary>
/// <param name="Indicators">In file order; each is a code of <paramref name="IndicatorDimension"/> plus its own filters.</param>
public sealed record EurostatDatasetSpec(
    string DatasetId,
    string EurostatCode,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyDictionary<string, string> FixedFilters,
    string IndicatorDimension,
    IReadOnlyList<EurostatIndicator> Indicators,
    int SinceYear,
    IReadOnlyList<string> GeoLevels,
    IReadOnlyList<string>? Notes = null,
    IReadOnlyList<PlaceFlag>? PlaceFlags = null,
    bool SumCounties = false);

/// <summary>
/// One published indicator of a Eurostat table: a code of the spec's indicator dimension and, for tables with more than
/// one breakdown, its codes of the other dimensions (ADR-0035).
/// </summary>
/// <param name="AllowNegative">Values below zero are valid (a change or a balance); otherwise they are reported and left out.</param>
/// <param name="SeriesBreaks">
/// Breaks Eurostat's metadata states but its data do not flag: the indicator's values of the year without a flag of
/// Eurostat's own get the break's flag (<see cref="EurostatRegionalBuilder.FlagSeriesBreaks"/>).
/// </param>
public sealed record EurostatIndicator(
    string Code, IReadOnlyDictionary<string, string> Filters, IndicatorDefinition Definition, bool AllowNegative = false,
    IReadOnlyList<SeriesBreak>? SeriesBreaks = null)
{
    /// <summary>The cell key of an indicator: its code, then its filters ordered by dimension ("F|age=Y65|sex=F").</summary>
    public static string KeyOf(string code, IReadOnlyDictionary<string, string>? filters) =>
        string.Join('|', [code, .. (filters ?? new Dictionary<string, string>()).OrderBy(f => f.Key, StringComparer.Ordinal).Select(f => $"{f.Key}={f.Value}")]);
}

/// <summary>
/// Generic builder for annual Eurostat datasets at NUTS level (the <c>eurostat-regional</c> spec files, ADR-0031). Geo codes
/// are requested explicitly from the geography reference (the spec's levels: country, NUTS 2, NUTS 3), so no country is
/// hard-coded here. Each value keeps the status flag Eurostat gives it (JSON-stat <c>status</c>), with Eurostat's label
/// from <c>extension.status.label</c> (ADR-0009 amendment). A dimension the spec does not fix that comes back with more
/// than one code fails the build: its values would otherwise be published under one indicator.
/// </summary>
public sealed class EurostatRegionalBuilder(EurostatDatasetSpec spec) : IDatasetBuilder
{
    private const string ApiBase = "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";

    /// <summary>
    /// The source table of a value read from the Eurostat dataset <paramref name="code"/> (ADR-0084), with its page in
    /// Eurostat's data browser (verified 2026-12-11 for bd_hgnace2_r3 and demo_r_pjanaggr3).
    /// </summary>
    public static SourceTable Table(string code) => new(code, $"https://ec.europa.eu/eurostat/databrowser/view/{code}/default/table");

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var geography = context.Geography;
        var geoCodes = geography.Entities
            .Where(e => spec.GeoLevels.Contains(e.Level))
            .Select(e => e.Codes.Code(GeoCodeSchemes.Nuts) ?? e.Id)
            .ToList();

        var url = new StringBuilder($"{ApiBase}/{spec.EurostatCode}?format=JSON&lang=EN&sinceTimePeriod={spec.SinceYear}");
        foreach (var (dim, value) in spec.FixedFilters)
        {
            url.Append('&').Append(dim).Append('=').Append(value);
        }

        foreach (var code in spec.Indicators.Select(i => i.Code).Distinct(StringComparer.Ordinal))
        {
            url.Append('&').Append(spec.IndicatorDimension).Append('=').Append(code);
        }

        var breakdowns = spec.Indicators.SelectMany(i => i.Filters.Keys).Distinct(StringComparer.Ordinal).ToList();
        foreach (var dim in breakdowns)
        {
            foreach (var code in spec.Indicators.Select(i => i.Filters[dim]).Distinct(StringComparer.Ordinal))
            {
                url.Append('&').Append(dim).Append('=').Append(code);
            }
        }

        foreach (var geo in geoCodes)
        {
            url.Append("&geo=").Append(geo);
        }

        var file = await context.Raw.GetAsync(SourceRegistry.Eurostat.Id, url.ToString(), ct);
        var data = JsonStatReader.Read(file.ReadAllBytes());
        context.RowsRead = data.Cells.Count;
        CheckDimensions(data, breakdowns);

        var indicators = spec.Indicators.ToDictionary(i => EurostatIndicator.KeyOf(i.Code, i.Filters), StringComparer.Ordinal);
        var observations = new List<Observation>(data.Cells.Count);
        foreach (var cell in data.Cells)
        {
            var geoCode = cell.Categories["geo"];
            var entity = geography.Matcher.ById(geoCode);
            if (entity is null)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"Eurostat geo code '{geoCode}' is not in the geography reference.", spec.EurostatCode);
                continue;
            }

            var key = EurostatIndicator.KeyOf(cell.Categories[spec.IndicatorDimension], breakdowns.ToDictionary(d => d, d => cell.Categories[d], StringComparer.Ordinal));
            if (!indicators.TryGetValue(key, out var indicator))
            {
                continue;
            }

            if (!int.TryParse(cell.Categories["time"], out var year))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"Unexpected time code '{cell.Categories["time"]}'.", spec.EurostatCode);
                continue;
            }

            if (cell.Value < 0 && !indicator.AllowNegative)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange, $"Negative value {cell.Value} for {geoCode} {year}.", spec.EurostatCode);
                continue;
            }

            observations.Add(new Observation(indicator.Definition.Id, entity.Id, Periods.Annual(year), cell.Value, cell.Status));
        }

        observations = FlagSeriesBreaks(observations, spec.Indicators, context.Issues, spec.EurostatCode);
        var summed = new Dictionary<string, SortedSet<string>>(StringComparer.Ordinal);
        if (spec.SumCounties)
        {
            var additive = spec.Indicators.Where(i => i.Definition.Aggregation == Aggregation.Sum).Select(i => i.Definition.Id).ToHashSet(StringComparer.Ordinal);
            observations.AddRange(SumCounties(observations, additive, geography, summed));
        }

        var breaks = spec.Indicators.SelectMany(i => i.SeriesBreaks ?? []).DistinctBy(b => b.Code, StringComparer.Ordinal).ToList();
        var flagLabels = new Dictionary<string, string>(data.StatusLabels, StringComparer.Ordinal);
        foreach (var b in breaks)
        {
            flagLabels.TryAdd(b.Code, b.Label);
        }

        (observations, var labels, var breakCodes) = PlaceFlags.Apply(
            observations, spec.PlaceFlags, flagLabels,
            [.. EurostatFlags.SeriesBreaks(data.StatusLabels.Keys), .. breaks.Select(b => b.Code).Where(c => !data.StatusLabels.ContainsKey(c))],
            id => geography.Matcher.ById(id)?.ParentId, context.Issues);

        foreach (var level in spec.GeoLevels.Where(l => l != Domain.Geography.GeoLevels.Country))
        {
            var expected = geography.AtLevel(level).Count();
            var covered = observations.Select(o => o.GeoId).Distinct().Count(id => geography.Matcher.ById(id)?.Level == level);
            if (covered < expected)
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"Only {covered} of {expected} {LevelWord(level)} have data.", spec.EurostatCode);
            }
        }

        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.Eurostat.Id], TemporalResolution.Annual, "Annual (Eurostat regional statistics)",
            [.. spec.Indicators.Select(i => summed.TryGetValue(i.Definition.Id, out var levels) ? i.Definition with { DerivedLevels = [.. levels] } : i.Definition)], [url.ToString()], file.RetrievedAt, data.Updated,
            [
                $"Eurostat dataset {spec.EurostatCode}: {data.Label.Trim()}", // demo_r_gind3's label ends in a space
                "Values keep Eurostat's status flags (such as provisional or estimated), shown in Eurostat's own words; " +
                "flag codes: https://ec.europa.eu/eurostat/web/main/data/database",
                .. summed.Count > 0 ? [CountySumNote] : Array.Empty<string>(),
                .. spec.Notes ?? [],
            ],
            labels,
            SeriesBreakFlags: breakCodes);

        return new DatasetBuildOutput(draft, observations);
    }

    public const string CountySumNote =
        "The table has county rows only: a development region's value and the national one are the sum of the counties, published only when every county has a value.";

    /// <summary>
    /// Region and country values for a table that gives counties only (NUTS codes nest): the sum of the counties below, per
    /// indicator and period, when every county has a value and the table gave no row of its own. A sum that took a flagged
    /// value carries that flag. <paramref name="levels"/> receives the levels summed per indicator. Public for tests.
    /// </summary>
    public static List<Observation> SumCounties(
        IReadOnlyList<Observation> observations, IReadOnlySet<string> additive, GeographyReference geography, Dictionary<string, SortedSet<string>> levels)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(additive);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(levels);
        static string NutsOf(GeoEntity e) => e.Codes.Code(GeoCodeSchemes.Nuts) ?? e.Id;
        var counties = geography.AtLevel(Domain.Geography.GeoLevels.Nuts3).ToList();
        var parents = geography.AtLevel(Domain.Geography.GeoLevels.Nuts2).Concat(geography.AtLevel(Domain.Geography.GeoLevels.Country))
            .Select(p => (Place: p, Members: counties.Where(c => NutsOf(c).StartsWith(NutsOf(p), StringComparison.Ordinal)).Select(c => c.Id).ToList()))
            .Where(p => p.Members.Count > 0)
            .ToList();
        var result = new List<Observation>();
        foreach (var group in observations.Where(o => additive.Contains(o.IndicatorId)).GroupBy(o => (o.IndicatorId, o.Period)))
        {
            var byPlace = group.ToDictionary(o => o.GeoId, StringComparer.Ordinal);
            foreach (var (place, members) in parents)
            {
                if (byPlace.ContainsKey(place.Id) || !members.All(byPlace.ContainsKey))
                {
                    continue;
                }

                var flag = members.Select(m => byPlace[m].Flag).Where(f => f is not null).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).FirstOrDefault();
                result.Add(new Observation(group.Key.IndicatorId, place.Id, group.Key.Period, members.Sum(m => byPlace[m].Value), flag));
                if (!levels.TryGetValue(group.Key.IndicatorId, out var set))
                {
                    levels[group.Key.IndicatorId] = set = new SortedSet<string>(StringComparer.Ordinal);
                }

                set.Add(place.Level);
            }
        }

        return result;
    }

    /// <summary>
    /// The values of each indicator's break years get the break's flag, unless Eurostat flags the value itself (its flag is
    /// kept, reported once per indicator and year). Public for tests.
    /// </summary>
    public static List<Observation> FlagSeriesBreaks(IReadOnlyList<Observation> observations, IReadOnlyList<EurostatIndicator> indicators, IssueLog issues, string code)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(issues);
        var breaks = indicators
            .SelectMany(i => (i.SeriesBreaks ?? []).Select(b => (Key: (i.Definition.Id, Periods.Annual(b.Year)), Break: b)))
            .ToDictionary(x => x.Key, x => x.Break);
        var kept = new SortedSet<string>(StringComparer.Ordinal);
        var flagged = new Dictionary<(int Year, string Code), int>();
        var result = observations.Select(o =>
        {
            if (!breaks.TryGetValue((o.IndicatorId, o.Period), out var b))
            {
                return o;
            }

            if (o.Flag is not null)
            {
                kept.Add($"{o.IndicatorId} {o.Period}");
                return o;
            }

            flagged[(b.Year, b.Code)] = flagged.GetValueOrDefault((b.Year, b.Code)) + 1;
            return o with { Flag = b.Code };
        }).ToList();
        foreach (var b in breaks.Values.DistinctBy(b => (b.Year, b.Code)))
        {
            issues.Info("value.series_break", $"{flagged.GetValueOrDefault((b.Year, b.Code))} values of {b.Year} carry the flag '{b.Code}' ({b.Label}), a break stated in Eurostat's metadata.", code);
        }

        if (kept.Count > 0)
        {
            issues.Info("value.series_break", $"Eurostat flags some break-year values itself; its flag is kept: {string.Join(", ", kept.Take(10))}.", code);
        }

        return result;
    }

    /// <summary>
    /// Every dimension other than geo and time must be the indicators', one of their filters, or come back with one code:
    /// a table that gained a breakdown would otherwise publish several values as one.
    /// </summary>
    private void CheckDimensions(JsonStatDataset data, IReadOnlyList<string> breakdowns)
    {
        var open = data.Cells
            .SelectMany(c => c.Categories)
            .Where(c => c.Key is not ("geo" or "time") && c.Key != spec.IndicatorDimension && !breakdowns.Contains(c.Key))
            .GroupBy(c => c.Key, StringComparer.Ordinal)
            .Select(g => (Dimension: g.Key, Codes: g.Select(c => c.Value).Distinct(StringComparer.Ordinal).ToList()))
            .Where(d => d.Codes.Count > 1)
            .ToList();
        if (open.Count > 0)
        {
            throw new InvalidDataException(
                $"Eurostat {spec.EurostatCode}: the spec fixes no code for {string.Join("; ", open.Select(d => $"'{d.Dimension}' ({string.Join(", ", d.Codes.Take(10))})"))}; "
                + "add it to the spec's filters.");
        }
    }

    private static string LevelWord(string level) => level switch
    {
        Domain.Geography.GeoLevels.Nuts3 => "counties",
        Domain.Geography.GeoLevels.Nuts2 => "development regions",
        _ => $"places at level {level}",
    };
}
