using System.Globalization;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>
/// A label of a TEMPO matrix's place dimension that is no county name (INS's "Mun. Bucuresti -incl. SAI": Bucharest and
/// Ilfov together), the place its values stand for, and the note published with the dataset saying why.
/// </summary>
public sealed record TempoPlaceLabel(string Label, string GeoId, string Note);

/// <param name="FirstYear">First year published; null = every year the matrix gives.</param>
/// <param name="SeriesBreaks">As in <see cref="TempoLocalitySpec.SeriesBreaks"/>: every value of the year gets the flag.</param>
/// <param name="Places">Labels that are no county name and the place each stands for (<see cref="TempoPlaceLabel"/>).</param>
/// <remarks>Read from a <c>tempo-county</c> spec file (<see cref="Specs.TempoCountySpecFile"/>).</remarks>
public sealed record TempoCountySpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicator> Indicators,
    IReadOnlyList<string> Notes,
    int? FirstYear = null,
    IReadOnlyList<TempoSeriesBreak>? SeriesBreaks = null,
    IReadOnlyList<TempoPlaceLabel>? Places = null);

/// <summary>
/// A dataset from INS TEMPO matrices laid out "by [category,] county" per year, the place dimension holding the counties
/// ("Judete") or INS's macroregions, development regions and counties ("Macroregiuni, regiuni de dezvoltare si judete"),
/// with INS's national TOTAL. The generic builder of the <c>tempo-county</c> spec files: one instance per file.
///
/// Counties are matched by name (<see cref="GeoMatcher.MatchName"/>, level NUTS 3), INS's development regions by name
/// without the word "Regiunea" (NUTS 2); macroregions are not published (no NUTS 1 places). A label that names no county
/// (Bucharest with Ilfov) is published for the place the spec names. INS's own rows are published as given (country,
/// regions, counties). Locatrix adds up only additive indicators, and only where INS gives no row: a region's value is
/// the sum of its counties when every one has a value (NUTS codes nest: RO121 is in RO12); the national value likewise,
/// when the matrix has no TOTAL. Annual periods only ("Anul …"; quarters of the same dimension are left out).
///
/// The pivot leaves zero values out (as in the locality matrices), though some matrices write explicit zeros (AGR306A).
/// A county with no row for an additive whole-number indicator is published as 0 only when the national total equals the
/// sum of the rows given, and only within the years the county has rows (Ilfov has none before 1997 in PNS101D, being
/// part of "Mun. Bucuresti -incl. SAI"). Decimal values (thousand hectares) round, so their sum never proves a 0: a
/// missing county is left without a value there.
/// </summary>
public sealed class TempoCountyBuilder(TempoClient tempo, TempoCountySpec spec) : IDatasetBuilder
{
    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public TempoCountySpec Spec => spec;

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var observations = new List<Observation>();
        var urls = new List<string>();
        var notes = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var firstYear = spec.FirstYear ?? 0;
        var additive = spec.Indicators.Where(i => i.Definition.Aggregation == Aggregation.Sum).Select(i => i.Definition.Id).ToHashSet(StringComparer.Ordinal);
        var regionSummed = new HashSet<string>(StringComparer.Ordinal);
        var countrySummed = new HashSet<string>(StringComparer.Ordinal);
        var zeros = 0;

        foreach (var group in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
        {
            var code = group.Key;
            var matrix = await tempo.GetMatrixAsync(code, ct);
            var layout = CountyLayout.Of(code, matrix, group.Any(i => i.Option is not null));
            var options = Options(code, layout, [.. group]);
            var years = layout.Years.Options
                .Where(o => NameNormalizer.Key(o.Label).StartsWith("ANUL ", StringComparison.Ordinal) && TempoLocalityBuilder.ParseYear(o.Label) >= firstYear)
                .Select(o => o.Id)
                .ToList();
            if (years.Count == 0)
            {
                throw new InvalidDataException($"{code}: no annual period ('Anul …') from {firstYear} in '{layout.Years.Label.Trim()}'.");
            }

            List<IReadOnlyList<int>> prefix = layout.Category is null
                ? []
                : [layout.Category.Options.Where(o => options.ContainsKey(o.Label.Trim())).Select(o => o.Id).ToList()];
            var places = layout.Places.Options.Select(o => o.Id).ToList();
            var unit = layout.Unit.Options.Select(o => o.Id).Take(1).ToList();

            urls.Add($"{TempoClient.BaseUrl}/matrix/{code}");
            notes.Add($"INS TEMPO matrix {code}: {matrix.MatrixName.Trim()}");
            updated = Later(updated, ToIsoDate(matrix.LastUpdate));

            var rows = new List<string[]>();
            foreach (var (chunkPrefix, chunkYears) in TempoLocalityBuilder.Chunks(prefix, layout.Category is not null, places.Count, years))
            {
                var table = await tempo.QueryAsync(code, matrix,
                    layout.CategoryAfterPlaces ? [places, .. chunkPrefix, chunkYears, unit] : [.. chunkPrefix, places, chunkYears, unit], ct);
                retrievedAt = table.RetrievedAt > retrievedAt ? table.RetrievedAt : retrievedAt;
                context.RowsRead += table.Rows.Count;
                rows.AddRange(layout.Category is null
                    ? table.Rows.Select(r => (string[])["", .. r])
                    : layout.CategoryAfterPlaces ? table.Rows.Select(CategoryFirst) : table.Rows);
            }

            var result = ReadTable(rows, [.. layout.Places.Options.Select(o => o.Label)], options, additive, context.Geography, spec.Places ?? [], firstYear);
            foreach (var problem in result.Problems)
            {
                if (problem.Warning)
                {
                    context.Issues.Warning(problem.Code, problem.Message, code);
                }
                else
                {
                    context.Issues.Info(problem.Code, problem.Message, code);
                }
            }

            observations.AddRange(result.Observations);
            regionSummed.UnionWith(result.RegionSummed);
            countrySummed.UnionWith(result.CountrySummed);
            zeros += result.ZerosWritten;
        }

        foreach (var indicator in spec.Indicators.Where(i => !observations.Any(o => o.IndicatorId == i.Definition.Id)))
        {
            context.Issues.Info("source.no_values",
                $"{indicator.Matrix}: INS gives no value for '{indicator.Option ?? indicator.Definition.Name}'{(spec.FirstYear is { } y ? $" from {y}" : "")}; the indicator has no values.");
        }

        var breaks = spec.SeriesBreaks ?? [];
        foreach (var breakFlag in breaks)
        {
            observations = TempoLocalityBuilder.FlagSeriesBreak(observations, breakFlag);
            context.Issues.Info("value.series_break",
                $"{observations.Count(o => o.Flag == breakFlag.Code && o.Period == Periods.Annual(breakFlag.Year))} values of {breakFlag.Year} carry the flag '{breakFlag.Code}' ({breakFlag.Label}).");
        }

        var breakLabels = breaks.DistinctBy(b => b.Code, StringComparer.Ordinal).ToDictionary(b => b.Code, b => b.Label, StringComparer.Ordinal);
        var indicators = spec.Indicators
            .Select(i => i.Definition with
            {
                DerivedLevels = [.. regionSummed.Contains(i.Definition.Id) ? [GeoLevels.Nuts2] : Array.Empty<string>(), .. countrySummed.Contains(i.Definition.Id) ? [GeoLevels.Country] : Array.Empty<string>()],
            })
            .ToList();

        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.InsTempo.Id], TemporalResolution.Annual, "Annual", indicators, urls, retrievedAt, updated,
            [
                .. notes,
                .. spec.Notes,
                .. (spec.Places ?? []).Select(p => p.Note),
                CountyNote,
                .. regionSummed.Count > 0 ? [RegionSumNote] : Array.Empty<string>(),
                .. countrySummed.Count > 0 ? [CountrySumNote] : Array.Empty<string>(),
                .. zeros > 0 ? [ZeroNote] : Array.Empty<string>(),
            ],
            FlagLabels: breakLabels.Count == 0 ? null : breakLabels,
            SeriesBreakFlags: breakLabels.Count == 0 ? null : [.. breakLabels.Keys]);

        return new DatasetBuildOutput(draft, observations);
    }

    public const string CountyNote =
        "Counties and development regions are matched by name. County, regional and national values are INS's own where the matrix gives them.";

    public const string RegionSumNote =
        "Where the matrix has no row for a development region, its value is the sum of its counties, published only when every county of the region has a value.";

    public const string CountrySumNote =
        "The matrix has no national total: the national value is the sum of the counties, published only when every county has a value.";

    public const string ZeroNote =
        "TEMPO leaves zero values out of its tables. A county INS lists but gives no value for is shown as 0 when the national total equals the sum of the values given (checked for every year).";

    /// <param name="RegionSummed">Indicators with at least one region value added up by Locatrix.</param>
    /// <param name="CountrySummed">Indicators with at least one national value added up by Locatrix.</param>
    public sealed record TableResult(
        IReadOnlyList<Observation> Observations, IReadOnlyList<TempoLocalityBuilder.Problem> Problems, int ZerosWritten,
        IReadOnlySet<string> RegionSummed, IReadOnlySet<string> CountrySummed);

    /// <summary>What a label of the place dimension is.</summary>
    public enum PlaceRole
    {
        /// <summary>INS's national total.</summary>
        Country,

        /// <summary>INS's own row for a development region: published, not part of any sum.</summary>
        Region,

        /// <summary>A county, or a label the spec names (a part of the country with no overlap): published and added up.</summary>
        Part,

        /// <summary>A macroregion: no place to publish it for.</summary>
        Skipped,

        /// <summary>No place found: its values are left out and reported.</summary>
        Unmatched,
    }

    public sealed record PlaceLabel(string Label, PlaceRole Role, string? GeoId);

    /// <summary>
    /// Every label of the place dimension, in order, with its role and place. Spec labels first (compared by
    /// <see cref="NameNormalizer.Key"/>), then TOTAL, macroregions, "Regiunea …" (NUTS 2 by name) and counties (NUTS 3 by
    /// name; alias and wildcard matches are reported). A spec place the geography does not have stops the build.
    /// </summary>
    public static IReadOnlyList<PlaceLabel> Classify(
        IReadOnlyList<string> labels, GeographyReference geography, IReadOnlyList<TempoPlaceLabel> places, List<TempoLocalityBuilder.Problem> problems)
    {
        ArgumentNullException.ThrowIfNull(labels);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(places);
        ArgumentNullException.ThrowIfNull(problems);
        var result = new List<PlaceLabel>();
        var parts = new Dictionary<string, string>(StringComparer.Ordinal); // geo id → label
        foreach (var label in labels.Select(l => l.Trim()))
        {
            var key = NameNormalizer.Key(label);
            var named = places.FirstOrDefault(p => NameNormalizer.Key(p.Label) == key);
            PlaceLabel place;
            if (named is not null)
            {
                var entity = geography.Matcher.ById(named.GeoId)
                             ?? throw new InvalidDataException($"The spec publishes '{label}' as {named.GeoId}, which is not a place of the geography.");
                place = new PlaceLabel(label, PlaceRole.Part, entity.Id);
            }
            else if (key == "TOTAL")
            {
                place = new PlaceLabel(label, PlaceRole.Country, geography.CountryCode);
            }
            else if (key.StartsWith("MACROREGIUNEA", StringComparison.Ordinal))
            {
                place = new PlaceLabel(label, PlaceRole.Skipped, null);
            }
            else if (key.StartsWith("REGIUNEA ", StringComparison.Ordinal))
            {
                var match = geography.Matcher.MatchName(GeoLevels.Nuts2, key["REGIUNEA ".Length..]);
                place = match.IsMatch ? new PlaceLabel(label, PlaceRole.Region, match.Entity!.Id) : new PlaceLabel(label, PlaceRole.Unmatched, null);
            }
            else
            {
                var match = geography.Matcher.MatchName(GeoLevels.Nuts3, label);
                if (match.Kind is MatchKind.Alias or MatchKind.Wildcard)
                {
                    problems.Add(new(IssueCodes.GeoFuzzyMatch, $"'{label}' matched to {match.Entity!.Name} ({match.Kind}).", Warning: false));
                }

                place = match.IsMatch ? new PlaceLabel(label, PlaceRole.Part, match.Entity!.Id) : new PlaceLabel(label, PlaceRole.Unmatched, null);
            }

            if (place.Role == PlaceRole.Part && parts.TryGetValue(place.GeoId!, out var first))
            {
                problems.Add(new(IssueCodes.DuplicateObservation, $"'{label}' and '{first}' are both {place.GeoId}; '{label}' is left out."));
                place = place with { Role = PlaceRole.Unmatched, GeoId = null };
            }
            else if (place.Role == PlaceRole.Part)
            {
                parts[place.GeoId!] = label;
            }

            result.Add(place);
        }

        return result;
    }

    /// <summary>
    /// Reads a matrix's pivot rows (category, place, period, unit, value; "" as the category of a matrix without one) into
    /// observations. <paramref name="placeLabels"/> are the place dimension's labels as the metadata lists them;
    /// <paramref name="indicatorByOption"/> maps the category label to the indicator id; <paramref name="additive"/> holds
    /// the indicators whose values add up (counts, areas): only these are checked against the totals, get zeros and sums.
    /// </summary>
    public static TableResult ReadTable(
        IReadOnlyList<string[]> rows, IReadOnlyList<string> placeLabels, IReadOnlyDictionary<string, string> indicatorByOption,
        IReadOnlySet<string> additive, GeographyReference geography, IReadOnlyList<TempoPlaceLabel> places, int firstYear = 0)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(indicatorByOption);
        ArgumentNullException.ThrowIfNull(additive);
        ArgumentNullException.ThrowIfNull(geography);
        var problems = new List<TempoLocalityBuilder.Problem>();
        var classified = Classify(placeLabels, geography, places, problems);
        var byKey = classified.GroupBy(p => NameNormalizer.Key(p.Label), StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        var indicatorByKey = indicatorByOption.ToDictionary(kv => NameNormalizer.Key(kv.Key), kv => kv.Value, StringComparer.Ordinal);

        var given = new Dictionary<(string Indicator, string Geo, int Year), double>();
        var parts = new Dictionary<(string Indicator, int Year), Dictionary<string, double>>(); // part label → value
        var active = new Dictionary<string, (int First, int Last)>(StringComparer.Ordinal); // part label → years with rows
        var decimals = new Dictionary<string, int>(StringComparer.Ordinal);
        var unmatchedYears = new Dictionary<string, SortedSet<int>>(StringComparer.Ordinal);
        var skipped = new HashSet<string>(StringComparer.Ordinal);
        var duplicates = 0;

        // INS's own rows (country, regions) before the parts, so a part a spec maps onto a region never replaces INS's row.
        var malformed = rows.Count(r => r.Length != 5);
        if (malformed > 0)
        {
            problems.Add(new(IssueCodes.SourceSchemaChanged, $"{malformed} pivot rows do not have 5 columns (category, place, period, unit, value); left out."));
        }

        var ordered = rows
            .Where(r => r.Length == 5)
            .Select(r => (Row: r, Place: byKey.GetValueOrDefault(NameNormalizer.Key(r[1]))))
            .OrderBy(r => r.Place?.Role == PlaceRole.Part ? 1 : 0)
            .ToList();
        foreach (var (row, place) in ordered)
        {
            if (!indicatorByKey.TryGetValue(NameNormalizer.Key(row[0]), out var indicator))
            {
                continue;
            }

            var year = TempoLocalityBuilder.ParseYear(row[2]);
            if (year < firstYear)
            {
                continue;
            }

            if (place is null)
            {
                problems.Add(new(IssueCodes.GeoUnmatched, $"'{row[1].Trim()}' ({row[2].Trim()}) is not a place the matrix metadata lists; left out."));
                continue;
            }

            var text = row[^1].Trim();
            if (TempoLocalityBuilder.ParseValue(text) is not { } value)
            {
                problems.Add(new(IssueCodes.ValueInvalid, $"Invalid value '{text}' for '{place.Label}' ({row[2].Trim()}); left out."));
                continue;
            }

            decimals[indicator] = Math.Max(decimals.GetValueOrDefault(indicator), DecimalsOf(text));
            switch (place.Role)
            {
                case PlaceRole.Skipped:
                    skipped.Add(place.Label);
                    continue;
                case PlaceRole.Unmatched:
                    if (!unmatchedYears.TryGetValue(place.Label, out var set))
                    {
                        unmatchedYears[place.Label] = set = [];
                    }

                    set.Add(year);
                    continue;
                case PlaceRole.Part:
                    var (first, last) = active.GetValueOrDefault(place.Label, (int.MaxValue, int.MinValue));
                    active[place.Label] = (Math.Min(first, year), Math.Max(last, year));
                    if (!parts.TryGetValue((indicator, year), out var values))
                    {
                        parts[(indicator, year)] = values = new Dictionary<string, double>(StringComparer.Ordinal);
                    }

                    values[place.Label] = value;
                    break;
            }

            if (given.TryGetValue((indicator, place.GeoId!, year), out var earlier))
            {
                if (earlier != value)
                {
                    problems.Add(new(IssueCodes.DuplicateObservation,
                        $"{indicator} {year}: '{place.Label}' gives {Format(value)} for {place.GeoId}, INS's row for it {Format(earlier)}; INS's row is kept."));
                }

                duplicates++;
                continue;
            }

            given[(indicator, place.GeoId!, year)] = value;
        }

        var zeros = Zeros(classified, given, parts, active, additive, decimals, geography, problems);
        var (regionSummed, countrySummed) = Sums(given, additive, decimals, geography, problems);

        foreach (var (label, years) in unmatchedYears)
        {
            problems.Add(new(IssueCodes.GeoUnmatched, $"'{label}' matches no county or region; its values ({Years(years)}) are left out."));
        }

        foreach (var place in classified.Where(p => p.Role == PlaceRole.Unmatched && !unmatchedYears.ContainsKey(p.Label)))
        {
            problems.Add(new(IssueCodes.GeoUnmatched, $"'{place.Label}' matches no county or region; it has no values{(firstYear > 0 ? $" from {firstYear}" : "")}.", Warning: false));
        }

        if (skipped.Count > 0)
        {
            problems.Add(new("geo.level_not_published",
                $"INS's rows for {skipped.Count} macroregions ({string.Join(", ", skipped.Order(StringComparer.Ordinal))}) are not published: the geography has no NUTS 1 level.",
                Warning: false));
        }

        if (duplicates > 0)
        {
            problems.Add(new("value.same_place_twice", $"{duplicates} values given twice for one place (a label the spec maps onto a region INS also gives); one kept.", Warning: false));
        }

        var observations = given.Select(kv => new Observation(kv.Key.Indicator, kv.Key.Geo, Periods.Annual(kv.Key.Year), kv.Value)).ToList();
        return new TableResult(observations, problems, zeros, regionSummed, countrySummed);
    }

    /// <summary>
    /// Writes 0 for a part without a row in a year when the national total equals the sum of the parts given, for
    /// whole-number additive indicators, within the years the part has rows (any indicator), and never where an overlapping
    /// part has a value (POP206C gives the causes of death of Bucharest and Ilfov together in 1994–1995 but their total
    /// deaths apart: neither county is 0 there). Reports every year whose total differs from the sum.
    /// </summary>
    private static int Zeros(
        IReadOnlyList<PlaceLabel> classified, Dictionary<(string, string, int), double> given, Dictionary<(string, int), Dictionary<string, double>> parts,
        Dictionary<string, (int First, int Last)> active, IReadOnlySet<string> additive, Dictionary<string, int> decimals, GeographyReference geography,
        List<TempoLocalityBuilder.Problem> problems)
    {
        var zeros = 0;
        var country = geography.CountryCode;
        var partLabels = classified.Where(p => p.Role == PlaceRole.Part).ToList();
        var nuts = partLabels.ToDictionary(p => p.Label, p => geography.Matcher.ById(p.GeoId!) is { } e ? NutsOf(e) : p.GeoId!, StringComparer.Ordinal);
        bool Overlap(string a, string b) => a != b && (nuts[a].StartsWith(nuts[b], StringComparison.Ordinal) || nuts[b].StartsWith(nuts[a], StringComparison.Ordinal));
        var totals = given.Where(kv => kv.Key.Item2 == country && additive.Contains(kv.Key.Item1)).OrderBy(kv => kv.Key.Item1, StringComparer.Ordinal).ThenBy(kv => kv.Key.Item3).ToList();
        foreach (var ((indicator, _, year), total) in totals)
        {
            var values = parts.GetValueOrDefault((indicator, year)) ?? [];
            var sum = values.Values.Sum();
            var digits = decimals.GetValueOrDefault(indicator);
            if (Math.Abs(sum - total) > Tolerance(digits, partLabels.Count))
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{indicator} {year}: the national total ({Format(total)}) differs from the sum of the counties ({Format(sum)}); counties without a row are left without a value."));
                continue;
            }

            if (digits > 0)
            {
                continue;
            }

            foreach (var part in partLabels.Where(p => !values.ContainsKey(p.Label)
                                                       && active.TryGetValue(p.Label, out var range) && range.First <= year && year <= range.Last
                                                       && !given.ContainsKey((indicator, p.GeoId!, year))
                                                       && !values.Keys.Any(other => Overlap(p.Label, other))))
            {
                given[(indicator, part.GeoId!, year)] = 0;
                zeros++;
            }
        }

        if (zeros > 0)
        {
            problems.Add(new("value.zero_from_total", $"{zeros} county-years with no TEMPO row written as 0 (the national total equals the sum of the rows given).", Warning: false));
        }

        return zeros;
    }

    /// <summary>
    /// Adds up additive indicators where INS gives no row: each development region from its counties (NUTS codes nest),
    /// and the country from every county (or the region a spec label stands for), only when every one has a value.
    /// Where INS gives a region's row and its counties are complete, the two are compared and a difference reported.
    /// </summary>
    private static (HashSet<string> Regions, HashSet<string> Country) Sums(
        Dictionary<(string Indicator, string Geo, int Year), double> given, IReadOnlySet<string> additive, Dictionary<string, int> decimals,
        GeographyReference geography, List<TempoLocalityBuilder.Problem> problems)
    {
        var counties = geography.AtLevel(GeoLevels.Nuts3).ToList();
        var regions = geography.AtLevel(GeoLevels.Nuts2).Select(r => (Region: r, Counties: counties.Where(c => NutsOf(c).StartsWith(NutsOf(r), StringComparison.Ordinal)).ToList()))
            .Where(r => r.Counties.Count > 0)
            .ToList();
        var regionSummed = new HashSet<string>(StringComparer.Ordinal);
        var countrySummed = new HashSet<string>(StringComparer.Ordinal);
        var incomplete = 0;
        var keys = given.Keys.Where(k => additive.Contains(k.Indicator)).Select(k => (k.Indicator, k.Year)).Distinct().OrderBy(k => k.Indicator, StringComparer.Ordinal).ThenBy(k => k.Year).ToList();
        foreach (var (indicator, year) in keys)
        {
            double? ValueOf(string geo) => given.TryGetValue((indicator, geo, year), out var v) ? v : null;
            var tolerance = Tolerance(decimals.GetValueOrDefault(indicator), counties.Count);
            foreach (var (region, members) in regions)
            {
                var values = members.Select(c => ValueOf(c.Id)).ToList();
                var complete = values.All(v => v is not null);
                if (ValueOf(region.Id) is { } own)
                {
                    if (complete && Math.Abs(values.Sum(v => v!.Value) - own) > tolerance)
                    {
                        problems.Add(new(IssueCodes.ValueInvalid,
                            $"{indicator} {year}: INS's value for {region.Id} ({Format(own)}) differs from the sum of its counties ({Format(values.Sum(v => v!.Value))}); INS's value is published."));
                    }

                    continue;
                }

                if (!complete)
                {
                    incomplete++;
                    continue;
                }

                given[(indicator, region.Id, year)] = values.Sum(v => v!.Value);
                regionSummed.Add(indicator);
            }

            if (ValueOf(geography.CountryCode) is null && CountryFromParts(counties, regions, ValueOf) is { } national)
            {
                given[(indicator, geography.CountryCode, year)] = national;
                countrySummed.Add(indicator);
            }
        }

        if (incomplete > 0)
        {
            problems.Add(new("value.region_incomplete",
                $"{incomplete} region-years without INS's row are left without a value: a county of the region has none.", Warning: false));
        }

        return (regionSummed, countrySummed);
    }

    /// <summary>
    /// The national sum: each region's counties when all have a value, else the region's own value (INS's row, or the
    /// place a spec label stands for), never both; a county in no region needs its own value. Null when any is missing.
    /// </summary>
    private static double? CountryFromParts(
        List<GeoEntity> counties, List<(GeoEntity Region, List<GeoEntity> Counties)> regions, Func<string, double?> valueOf)
    {
        if (counties.Count == 0)
        {
            return null;
        }

        var sum = 0.0;
        foreach (var (region, members) in regions)
        {
            var values = members.Select(c => valueOf(c.Id)).ToList();
            if (values.All(v => v is not null))
            {
                sum += values.Sum(v => v!.Value);
            }
            else if (valueOf(region.Id) is { } own)
            {
                sum += own;
            }
            else
            {
                return null;
            }
        }

        var inRegions = regions.SelectMany(r => r.Counties).Select(c => c.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var county in counties.Where(c => !inRegions.Contains(c.Id)))
        {
            if (valueOf(county.Id) is not { } own)
            {
                return null;
            }

            sum += own;
        }

        return sum;
    }

    /// <summary>
    /// How far a sum of <paramref name="parts"/> rounded values may be from the total: half a unit for whole numbers
    /// (exact counts), else half a unit of the last decimal for each part and the total.
    /// </summary>
    public static double Tolerance(int decimals, int parts) =>
        decimals == 0 ? 0.5 : (parts + 1) * 0.5 * Math.Pow(10, -decimals);

    private static int DecimalsOf(string text) => text.IndexOf('.', StringComparison.Ordinal) is var dot and >= 0 ? text.Length - dot - 1 : 0;

    private static string NutsOf(GeoEntity entity) => entity.Codes.Nuts ?? entity.Id;

    private static string Years(SortedSet<int> years) =>
        years.Count <= 4 ? string.Join(", ", years) : $"{years.Min}–{years.Max}, {years.Count} years";

    private static string Format(double value) => value.ToString("R", CultureInfo.InvariantCulture);

    /// <summary>Category option label → indicator id; "" → the indicator of a matrix without a category dimension.</summary>
    private static Dictionary<string, string> Options(string code, CountyLayout layout, List<TempoIndicator> indicators)
    {
        if (layout.Category is null)
        {
            return indicators.Count == 1
                ? new Dictionary<string, string>(StringComparer.Ordinal) { [""] = indicators[0].Definition.Id }
                : throw new InvalidDataException($"{code} has no category dimension, so it holds one indicator; the spec asks for {indicators.Count}.");
        }

        return indicators.ToDictionary(
            i => layout.Category.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == NameNormalizer.Key(i.Option))?.Label.Trim()
                 ?? throw new InvalidDataException($"{code}: option '{i.Option}' not found in '{layout.Category.Label.Trim()}'."),
            i => i.Definition.Id,
            StringComparer.Ordinal);
    }

    /// <summary>A pivot row (place, category, period, unit, value) as (category, place, period, unit, value).</summary>
    public static string[] CategoryFirst(string[] row) =>
        row is { Length: 5 } ? [row[1], row[0], row[2], row[3], row[4]] : row;

    /// <summary>
    /// The dimensions of a "by [category,] county" matrix, checked by name: the last three are the places (a label with
    /// "Judete"), the periods ("Ani" or "Perioade") and the unit; before them at most one category. The category may also
    /// come right after the places (TFT0522: places, "Sexe", years, unit; <see cref="CategoryAfterPlaces"/>). Any other
    /// dimension (a locality dimension: the <c>tempo-locality</c> kind) is a layout this kind does not read.
    /// </summary>
    public sealed record CountyLayout(TempoDimension? Category, TempoDimension Places, TempoDimension Years, TempoDimension Unit, bool CategoryAfterPlaces = false)
    {
        public static CountyLayout Of(string code, TempoMatrix matrix, bool hasCategory)
        {
            ArgumentNullException.ThrowIfNull(matrix);
            var dims = matrix.Dimensions;
            var expected = hasCategory ? 4 : 3;
            static bool IsPlaces(TempoDimension dim) => NameNormalizer.Key(dim.Label).Contains("JUDETE", StringComparison.Ordinal);
            static bool IsLocalities(TempoDimension dim) =>
                NameNormalizer.Key(dim.Label) is var key && (key.StartsWith("LOCALITATI", StringComparison.Ordinal) || key.StartsWith("MUNICIPII", StringComparison.Ordinal));
            var after = hasCategory && dims.Count == expected && IsPlaces(dims[0]) && !IsPlaces(dims[1]) && !IsLocalities(dims[1]);
            var places = dims.Count != expected ? null : after ? dims[0] : dims[^3];
            if (places is null || !IsPlaces(places))
            {
                throw new InvalidDataException(
                    $"{code}: expected {(hasCategory ? "category, " : "")}counties, years, unit; found {string.Join(", ", dims.Select(d => d.Label.Trim()))}.");
            }

            TempoDimension Expect(TempoDimension dim, params string[] keywords) =>
                keywords.Any(k => NameNormalizer.Key(dim.Label).StartsWith(k, StringComparison.Ordinal))
                    ? dim
                    : throw new InvalidDataException($"{code}: dimension '{dim.Label.Trim()}' is not the expected '{keywords[0]}'.");

            return new CountyLayout(hasCategory ? (after ? dims[1] : dims[0]) : null, places, Expect(dims[^2], "ANI", "PERIOADE"), Expect(dims[^1], "UM", "UNITATI DE MASURA"), after);
        }
    }

    private static string? Later(string? a, string? b) => string.CompareOrdinal(a, b) >= 0 ? a : b;

    private static string? ToIsoDate(string? ddMMyyyy) =>
        DateOnly.TryParseExact(ddMMyyyy, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : ddMMyyyy;
}
