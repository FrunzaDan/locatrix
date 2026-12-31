using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// One indicator read from a TEMPO matrix: the option of the matrix's first (category) dimension that holds it, or null
/// when the matrix has no category dimension (it starts with the county: "… pe judete si localitati").
/// <paramref name="SeriesBreaks"/>: breaks INS states for this indicator only; the spec's own hold for every indicator.
/// <paramref name="UnitOption"/>, <paramref name="ContinuedBy"/> and <paramref name="PerUnitOf"/> are read by <see cref="TempoCountyBuilder"/> only.
/// </summary>
public sealed record TempoIndicator(
    string Matrix, string? Option, IndicatorDefinition Definition, IReadOnlyDictionary<string, string>? Fixed = null, IReadOnlyList<SeriesBreak>? SeriesBreaks = null,
    string? UnitOption = null, TempoContinuationSpecFile? ContinuedBy = null, string? PerUnitOf = null);

/// <param name="SumOver">
/// Labels of dimensions between the category and the county that have no "Total" option and whose options Locatrix adds
/// up (e.g. SAN104B's "Forme de proprietate": public, mixed, private). Any other such dimension must have a "Total"
/// option, which is selected; otherwise the build fails.
/// </param>
/// <param name="FirstYear">First year published; null = <see cref="TempoLocalityBuilder.FromYear"/>.</param>
/// <param name="SeriesBreaks">
/// Breaks in the series that INS describes in words, or that its methodology implies and the data show (TEMPO has no flag
/// codes): every value of each break's year gets that break's flag.
/// </param>
/// <param name="YearOption">
/// The word that starts the yearly options of a period dimension mixing years and months ("Anul"): only options labelled
/// "&lt;word&gt; &lt;year&gt;" are read (see <see cref="TempoLocalityBuilder.YearOptions"/>). Null: every period option is a year.
/// </param>
/// <param name="PlaceFlags">What is known about the values of some places in some years only: they get that flag.</param>
/// <param name="Withheld">Values of the source known to be wrong: left out, reported and explained in a note.</param>
/// <param name="PartsCanEnd">A part of a total can go to 0 while the total stays (a hotel reclassified, public dwellings sold): its missing row is 0.</param>
/// <remarks>Read from a <c>tempo-locality</c> spec file (ADR-0031, <see cref="TempoLocalitySpecFile"/>).</remarks>
public sealed record TempoLocalitySpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicator> Indicators,
    IReadOnlyList<string> Notes,
    IReadOnlyList<string>? SumOver = null,
    int? FirstYear = null,
    IReadOnlyList<SeriesBreak>? SeriesBreaks = null,
    string? YearOption = null,
    IReadOnlyList<PlaceFlag>? PlaceFlags = null,
    IReadOnlyList<TempoWithheld>? Withheld = null,
    bool PartsCanEnd = false);

/// <summary>
/// A dataset from INS TEMPO matrices laid out "by &lt;category&gt;, county (Judete) and locality (Localitati)", per year
/// (the category is optional; extra dimensions before the county are fixed at their "Total" or, when the spec says so,
/// added up: see <see cref="TempoLocalitySpec.SumOver"/>). UATs by the SIRUTA code in the locality label, counties and
/// the country from INS's TOTAL rows (nothing is summed across places by Locatrix). The generic builder of the
/// <c>tempo-locality</c> spec files (ADR-0031): one instance per file in <c>Countries/&lt;CC&gt;/Specs/</c>.
///
/// The pivot service leaves zero values out (verified 2026-12-02 on LOC104B, TUR104E and SCL103D: no row is ever 0, and
/// in every county checked the TOTAL row equals the sum of the locality rows returned). So a locality the matrix lists for
/// a county but returns no row for is 0, and is published as 0 only when that county's total equals the sum of the rows
/// returned; otherwise it is left out and reported. A part of a total that was large and vanishes while the total stays gets
/// no 0 either (<see cref="VanishedPart"/>): the county total then misses the same row. UATs the matrix does not list at all have no value.
/// </summary>
public sealed partial class TempoLocalityBuilder(TempoClient tempo, TempoLocalitySpec spec) : IDatasetBuilder, IRomaniaSpecific
{
    public const int FromYear = 2015;

    /// <summary>
    /// Most cells (product of the selected options) asked for in one pivot query. The largest query that worked before
    /// chunking (SAN104B, 2026-12-02) had 18,975 cells; anything up to this size is sent as one query, as before.
    /// </summary>
    public const int MaxCells = 20_000;

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public TempoLocalitySpec Spec => spec;

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var observations = new List<Observation>();
        var urls = new List<string>();
        var notes = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var partsVanished = false;
        var listed = new HashSet<string>(StringComparer.Ordinal);
        var firstYear = spec.FirstYear ?? FromYear;
        var published = new HashSet<string>(StringComparer.Ordinal);
        // Shares and rates: INS's totals are no sum of the localities, so nothing is compared and no 0 is written.
        var shares = spec.Indicators.Where(i => i.Definition.Aggregation != Aggregation.Sum).Select(i => i.Definition.Id).ToHashSet(StringComparer.Ordinal);

        foreach (var group in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
        {
            var code = group.Key;
            var matrix = await tempo.GetMatrixAsync(code, ct);
            var layout = Layout.Of(code, matrix, group.Any(i => i.Option is not null), spec.SumOver ?? []);
            var options = Options(code, layout, group.ToList());
            var prefix = layout.Prefix(options);
            var years = YearOptions(code, layout.Years, spec.YearOption).Where(o => ParseYear(o.Label) >= firstYear).Select(o => o.Id).ToList();
            var unit = layout.Unit.Options.Select(o => o.Id).Take(1).ToList();
            var totalLocality = layout.Locality.Options.Single(o => NameNormalizer.Key(o.Label) == "TOTAL");

            urls.Add($"{TempoClient.BaseUrl}/matrix/{code}");
            notes.Add($"INS TEMPO matrix {code}: {matrix.MatrixName.Trim()}");
            updated = Later(updated, ToIsoDate(matrix.LastUpdate));

            var countyTotals = new Dictionary<(string Indicator, string Period), double>();
            foreach (var county in layout.County.Options.Where(o => NameNormalizer.Key(o.Label) != "TOTAL"))
            {
                var localities = layout.Locality.Options.Where(o => o.ParentId == county.Id && o.Id != totalLocality.Id).ToList();
                if (localities.Count == 0)
                {
                    context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"{code}: no localities listed for county '{county.Label.Trim()}'.", code);
                    continue;
                }

                var rows = new List<string[]>();
                foreach (var (chunkPrefix, chunkYears) in Chunks(prefix, layout.Category is not null, localities.Count + 1, years))
                {
                    var table = await tempo.QueryAsync(code, matrix,
                        [.. chunkPrefix, [county.Id], [totalLocality.Id, .. localities.Select(l => l.Id)], chunkYears, unit], ct);
                    retrievedAt = table.RetrievedAt > retrievedAt ? table.RetrievedAt : retrievedAt;
                    context.RowsRead += table.Rows.Count;
                    rows.AddRange(table.Rows);
                }

                var result = ReadCounty(Canonical(rows, prefix.Count, layout.Category is not null), localities.Select(l => l.Label).ToList(), options, context.Geography, $"{code} {county.Label.Trim()}", firstYear, layout.TownsOnly, shares, spec.PartsCanEnd ? null : TotalOf(options));
                partsVanished |= result.Problems.Any(p => p.Code == VanishedCode);
                foreach (var problem in result.Problems)
                {
                    if (problem.Warning)
                    {
                        context.Issues.Warning(problem.Code, problem.Message, $"{code} {county.Label.Trim()}");
                    }
                    else
                    {
                        context.Issues.Info(problem.Code, problem.Message, $"{code} {county.Label.Trim()}");
                    }
                }

                observations.AddRange(result.Observations);
                listed.UnionWith(result.ListedUats);
                foreach (var o in result.Observations.Where(o => o.GeoId == result.CountyId))
                {
                    countyTotals[(o.IndicatorId, o.Period)] = countyTotals.GetValueOrDefault((o.IndicatorId, o.Period)) + o.Value;
                }

                if (result.ZerosWritten > 0)
                {
                    context.Issues.Info("value.zero_from_total",
                        $"{result.ZerosWritten} locality-years with no TEMPO row written as 0 (the county total equals the sum of the rows returned).",
                        $"{code} {county.Label.Trim()}");
                }
            }

            var countyAll = layout.County.Options.Single(o => NameNormalizer.Key(o.Label) == "TOTAL");
            var nationalRows = new List<string[]>();
            foreach (var (chunkPrefix, chunkYears) in Chunks(prefix, layout.Category is not null, 1, years))
            {
                var national = await tempo.QueryAsync(code, matrix, [.. chunkPrefix, [countyAll.Id], [totalLocality.Id], chunkYears, unit], ct);
                context.RowsRead += national.Rows.Count;
                nationalRows.AddRange(national.Rows);
            }

            var optionsByKey = ByKey(options);
            foreach (var row in Canonical(nationalRows, prefix.Count, layout.Category is not null))
            {
                if (optionsByKey.TryGetValue(NameNormalizer.Key(row[0]), out var indicator) && ParseValue(row[^1]) is { } value && ParseYear(row[3]) is var year && year >= firstYear)
                {
                    published.Add(indicator);
                    var period = Periods.Annual(year);
                    observations.Add(new Observation(indicator, context.Geography.CountryCode, period, value));
                    var sum = countyTotals.GetValueOrDefault((indicator, period));
                    if (!shares.Contains(indicator) && Math.Abs(sum - value) > 0.5)
                    {
                        context.Issues.Warning(IssueCodes.ValueInvalid,
                            $"{code} {period}: the national total ({value.ToString(CultureInfo.InvariantCulture)}) differs from the sum of the county totals ({sum.ToString(CultureInfo.InvariantCulture)}).", code);
                    }
                }
            }
        }

        foreach (var indicator in spec.Indicators.Where(i => !published.Contains(i.Definition.Id)))
        {
            context.Issues.Info("source.no_values",
                $"{indicator.Matrix}: INS gives no national value for '{indicator.Option ?? indicator.Definition.Name}' in {firstYear}–latest; the indicator has no values.");
        }

        var unlisted = context.Geography.AtLevel(GeoLevels.Lau).Where(e => !listed.Contains(e.Id)).Select(e => e.Name).ToList();
        if (unlisted.Count > 0)
        {
            context.Issues.Info("source.not_listed",
                $"{unlisted.Count} UATs are not listed by INS in this matrix and have no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        observations = TempoCountyBuilder.Withhold(observations, spec.Withheld, context.Issues);
        (observations, var breakLabels) = FlagSeriesBreaks(observations, spec.SeriesBreaks, spec.Indicators, context.Issues);
        (observations, var labels, var breaks) = PlaceFlags.Apply(
            observations, spec.PlaceFlags, breakLabels, breakLabels.Keys, id => context.Geography.Matcher.ById(id)?.ParentId, context.Issues);

        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.InsTempo.Id, SirutaRegister.Source.Id], TemporalResolution.Annual, "Annual",
            spec.Indicators.Select(i => i.Definition).ToList(), urls, retrievedAt, updated,
            [
                .. notes,
                .. spec.Notes,
                .. (spec.Withheld ?? []).Select(w => w.Note),
                "UATs are joined by the SIRUTA code in TEMPO's locality labels. County and national values are INS's own totals.",
                shares.Count == spec.Indicators.Count ? NoShareRowNote : ZeroNote,
                .. partsVanished ? [VanishedNote] : Array.Empty<string>(),
                .. firstYear < FromYear && shares.Count < spec.Indicators.Count
                    ? [$"Before {FromYear} such a 0 is shown only from the first year INS gives the municipality a value in this matrix, because municipalities created later have no rows for the years before they existed."]
                    : Array.Empty<string>(),
            ],
            FlagLabels: labels.Count == 0 ? null : labels,
            SeriesBreakFlags: breaks.Count == 0 ? null : breaks);

        return new DatasetBuildOutput(draft, observations);
    }

    public const string ZeroNote =
        "TEMPO leaves zero values out of its tables. A municipality INS lists but gives no value for is shown as 0 when its county's total equals the sum of the values given (checked for every county and year).";

    public const string NoShareRowNote =
        "TEMPO leaves zero values out of its tables. A share cannot be checked against a total, so a municipality INS lists but gives no value for has no value here: it is not shown as 0.";

    /// <param name="Warning">False for facts worth recording that do not affect any published value.</param>
    public sealed record Problem(string Code, string Message, bool Warning = true);

    public sealed record CountyResult(
        string? CountyId, IReadOnlyList<Observation> Observations, IReadOnlyCollection<string> ListedUats, int ZerosWritten, IReadOnlyList<Problem> Problems);

    /// <summary>
    /// Reads one county's pivot rows (category, county, locality, year, unit, value): the county's TOTAL row and its
    /// localities. <paramref name="listedLocalities"/> are the locality labels the matrix lists for the county;
    /// <paramref name="indicatorByOption"/> maps the category label to the indicator id. In a <paramref name="townsOnly"/>
    /// matrix a missing row of a UAT that is not urban in the geography means it was no town that year (Băneasa, Constanța: rows
    /// in GOS104A until 2018, a commune in SIRUTA), so it gets no 0 and is reported. The indicators in
    /// <paramref name="shares"/> do not add up: no comparison with the county total, no 0. <paramref name="totalIndicator"/>: the
    /// indicator of the matrix's "Total" option, which the others are parts of (<see cref="VanishedPart"/>).
    /// </summary>
    public static CountyResult ReadCounty(
        IReadOnlyList<string[]> rows, IReadOnlyList<string> listedLocalities, IReadOnlyDictionary<string, string> indicatorByOption,
        GeographyReference geography, string context, int fromYear = FromYear, bool townsOnly = false,
        IReadOnlySet<string>? shares = null, string? totalIndicator = null)
    {
        var problems = new List<Problem>();
        var indicatorByKey = ByKey(indicatorByOption);
        var uats = new Dictionary<string, string>(StringComparer.Ordinal); // locality label → UAT id
        var unmatched = new List<string>();
        foreach (var label in listedLocalities.Select(l => l.Trim()))
        {
            var match = SirutaPrefix().Match(label);
            var entity = match.Success ? geography.Matcher.ByLocalCode(match.Groups[1].Value) : null;
            if (entity?.Level != GeoLevels.Lau)
            {
                unmatched.Add(label);
                continue;
            }

            if (uats.ContainsValue(entity.Id))
            {
                problems.Add(new(IssueCodes.DuplicateObservation, $"Locality '{label}' is a second TEMPO locality for {entity.Id}; left out."));
                continue;
            }

            uats[label] = entity.Id;
        }

        var parents = uats.Values.Select(id => geography.Matcher.ById(id)?.ParentId).Where(p => p is not null).Distinct(StringComparer.Ordinal).ToList();
        if (parents.Count != 1)
        {
            problems.Add(new(IssueCodes.GeoAmbiguous, $"The localities of {context} belong to {parents.Count} counties ({string.Join(", ", parents)}); county total not published."));
        }

        var countyId = parents.Count == 1 ? parents[0] : null;
        var observations = new List<Observation>();
        var totals = new Dictionary<(string, int), double>();
        var given = new Dictionary<(string, int), (double Sum, HashSet<string> Uats)>();
        var firstRow = new Dictionary<string, int>(StringComparer.Ordinal); // UAT → first year with a row (any indicator)
        foreach (var row in rows)
        {
            if (row.Length < 6 || !indicatorByKey.TryGetValue(NameNormalizer.Key(row[0]), out var indicator))
            {
                continue;
            }

            var year = ParseYear(row[3]);
            if (year < fromYear)
            {
                continue;
            }

            if (ParseValue(row[^1]) is not { } value)
            {
                problems.Add(new(IssueCodes.ValueInvalid, $"Invalid value '{row[^1]}' for '{row[2]}' ({row[3]})."));
                continue;
            }

            var locality = row[2].Trim();
            if (NameNormalizer.Key(locality) == "TOTAL")
            {
                totals[(indicator, year)] = value;
                if (countyId is not null)
                {
                    observations.Add(new Observation(indicator, countyId, Periods.Annual(year), value));
                }

                continue;
            }

            var (sum, seen) = given.TryGetValue((indicator, year), out var g) ? g : (0, new HashSet<string>(StringComparer.Ordinal));
            given[(indicator, year)] = (sum + value, seen);
            if (uats.TryGetValue(locality, out var uat))
            {
                seen.Add(uat);
                firstRow[uat] = Math.Min(firstRow.GetValueOrDefault(uat, int.MaxValue), year);
                observations.Add(new Observation(indicator, uat, Periods.Annual(year), value));
            }
            else if (!listedLocalities.Any(l => l.Trim() == locality))
            {
                problems.Add(new(IssueCodes.GeoUnmatched, $"Locality '{locality}' is not listed for the county in the matrix metadata."));
            }
        }

        var notTowns = townsOnly
            ? uats.Values.Where(u => geography.Matcher.ById(u)?.Urban != true).ToHashSet(StringComparer.Ordinal)
            : [];
        var zeros = 0;
        var notTownGaps = 0;
        var values = new Dictionary<(string Indicator, string Geo, int Year), double>();
        foreach (var o in observations)
        {
            values.TryAdd((o.IndicatorId, o.GeoId, int.Parse(o.Period, CultureInfo.InvariantCulture)), o.Value);
        }

        var vanished = new List<string>();
        foreach (var ((indicator, year), total) in totals.Where(t => shares?.Contains(t.Key.Item1) != true))
        {
            var (sum, seen) = given.TryGetValue((indicator, year), out var g) ? g : (0, new HashSet<string>(StringComparer.Ordinal));
            if (Math.Abs(sum - total) > 0.5)
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{indicator} {year}: the county total ({total.ToString(CultureInfo.InvariantCulture)}) differs from the sum of its localities ({sum.ToString(CultureInfo.InvariantCulture)}); localities without a row are left without a value."));
                continue;
            }

            // Before FromYear a UAT may not have existed yet (created later, its area counted elsewhere): 0 only from its
            // first row in the matrix. From FromYear on, every listed UAT existed (SIRUTA edition of the build).
            foreach (var uat in uats.Values.Where(u => !seen.Contains(u) && (year >= FromYear || firstRow.GetValueOrDefault(u, int.MaxValue) <= year)))
            {
                if (notTowns.Contains(uat))
                {
                    notTownGaps++;
                    continue;
                }

                if (VanishedPart(values, totalIndicator, indicator, uat, year, fromYear) is { } last)
                {
                    vanished.Add(string.Create(CultureInfo.InvariantCulture, $"{geography.Matcher.ById(uat)!.Name} {year} ({indicator}, {last.Value} in {last.Year})"));
                    continue;
                }

                observations.Add(new Observation(indicator, uat, Periods.Annual(year), 0));
                zeros++;
            }
        }

        if (vanished.Count > 0)
        {
            problems.Add(new(VanishedCode,
                $"{vanished.Count} locality-years without a row are left without a value, not 0: the part was large before and the place's total stays, so its row seems to be missing, and the county total lacks it too: {string.Join("; ", vanished)}."));
        }

        if (notTownGaps > 0)
        {
            problems.Add(new("value.not_a_town",
                $"{notTownGaps} locality-years without a row are left without a value, not 0: the matrix covers towns only, and these UATs are not towns in the SIRUTA edition: {string.Join(", ", notTowns.Order(StringComparer.Ordinal))}.",
                Warning: false));
        }

        // A locality INS still lists but that is no UAT today (e.g. a former commune) matters only if it has values.
        foreach (var label in unmatched)
        {
            var years = rows.Where(r => r.Length >= 6 && r[2].Trim() == label && ParseYear(r[3]) >= fromYear).Select(r => r[3].Trim()).Distinct().ToList();
            problems.Add(years.Count > 0
                ? new(IssueCodes.GeoUnmatched, $"Locality '{label}' has no matching UAT in the SIRUTA edition; its values ({string.Join(", ", years)}) are left out (they stay in the county total).")
                : new(IssueCodes.GeoUnmatched, $"Locality '{label}' is listed by INS but is not a UAT in the SIRUTA edition; it has no values since {fromYear}.", Warning: false));
        }

        foreach (var key in given.Keys.Where(k => !totals.ContainsKey(k)))
        {
            problems.Add(new(IssueCodes.SourceMissingPeriod, $"{key.Item1} {key.Item2}: locality values but no county total; localities without a row are left without a value."));
        }

        return new CountyResult(countyId, observations, uats.Values.ToHashSet(StringComparer.Ordinal), zeros, problems);
    }

    /// <summary>
    /// Rows of a pivot whose first <paramref name="prefixColumns"/> columns are the category and the extra dimensions,
    /// rewritten as (category, county, locality, year, unit, value): extra dimensions are added up (the pivot leaves
    /// zeros out, so a missing option adds nothing). A sum with an invalid part is passed on as that invalid text, so
    /// <see cref="ReadCounty"/> reports it. Without a category the first column is "".
    /// </summary>
    public static IReadOnlyList<string[]> Canonical(IReadOnlyList<string[]> rows, int prefixColumns, bool hasCategory)
    {
        var extras = prefixColumns - (hasCategory ? 1 : 0);
        if (extras == 0 && hasCategory)
        {
            return rows;
        }

        var sums = new Dictionary<string, (string[] Row, double Sum, string? Invalid)>(StringComparer.Ordinal);
        var order = new List<string>();
        foreach (var row in rows.Where(r => r.Length == prefixColumns + 5))
        {
            var category = hasCategory ? row[0].Trim() : "";
            var rest = row.Skip(prefixColumns).Select(c => c.Trim()).ToArray(); // county, locality, year, unit, value
            var key = string.Join('\u001f', [category, .. rest[..4]]);
            if (!sums.TryGetValue(key, out var acc))
            {
                order.Add(key);
                acc = ([category, .. rest[..4], ""], 0, null);
            }

            sums[key] = ParseValue(rest[4]) is { } value ? acc with { Sum = acc.Sum + value } : acc with { Invalid = acc.Invalid ?? rest[4] };
        }

        return order.Select(k =>
        {
            var (row, sum, invalid) = sums[k];
            row[^1] = invalid ?? sum.ToString("R", CultureInfo.InvariantCulture);
            return row;
        }).ToList();
    }

    /// <summary>
    /// Splits one selection (categories and extra dimensions in <paramref name="prefix"/>, <paramref name="places"/>
    /// locality options, <paramref name="years"/>) into queries of at most <paramref name="maxCells"/> cells: by
    /// category first, then by year. A selection that fits is returned unchanged, as one query.
    /// </summary>
    public static IEnumerable<(List<IReadOnlyList<int>> Prefix, List<int> Years)> Chunks(
        IReadOnlyList<IReadOnlyList<int>> prefix, bool hasCategory, int places, IReadOnlyList<int> years, int maxCells = MaxCells)
    {
        var extras = prefix.Skip(hasCategory ? 1 : 0).ToList();
        var perYear = (long)places * extras.Aggregate(1L, (n, ids) => n * ids.Count);
        var perCategory = perYear * years.Count;
        var categoriesPerQuery = perCategory <= maxCells ? (int)Math.Max(1, maxCells / Math.Max(1, perCategory)) : 1;
        var yearsPerQuery = perCategory <= maxCells ? years.Count : (int)Math.Max(1, maxCells / Math.Max(1, perYear));
        var categoryChunks = hasCategory ? prefix[0].Chunk(categoriesPerQuery).Select(c => new List<IReadOnlyList<int>> { c }) : [[]];
        foreach (var categories in categoryChunks)
        {
            foreach (var chunk in years.Chunk(Math.Max(1, yearsPerQuery)))
            {
                yield return ([.. categories, .. extras], [.. chunk]);
            }
        }
    }

    /// <summary>
    /// Category labels compared by <see cref="NameNormalizer.Key"/>: the pivot writes a comma inside a label as a space
    /// ("In spitale  inclusiv in centre …" for the metadata's "In spitale, inclusiv in centre …", SAN102C, 2026-12-03).
    /// </summary>
    private static Dictionary<string, string> ByKey(IReadOnlyDictionary<string, string> indicatorByOption) =>
        indicatorByOption.ToDictionary(kv => NameNormalizer.Key(kv.Key), kv => kv.Value, StringComparer.Ordinal);

    /// <summary>Category option label → indicator id; "" → the indicator of a matrix without a category dimension.</summary>
    private static Dictionary<string, string> Options(string code, Layout layout, List<TempoIndicator> indicators)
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

    /// <summary>
    /// The dimensions of a "by [category,] [other dimensions,] county and locality" matrix, checked by name: the last
    /// four are county, locality, year and unit; before them an optional category and extra dimensions. Matrices that
    /// cover towns only name the locality dimension "Municipii si orase" (GOS102A–GOS105A, 2026-12-04).
    /// </summary>
    public sealed record Layout(
        TempoDimension? Category, IReadOnlyList<(TempoDimension Dimension, IReadOnlyList<int> Ids)> Extras,
        TempoDimension County, TempoDimension Locality, TempoDimension Years, TempoDimension Unit)
    {
        /// <summary>The locality dimension lists municipalities and towns only ("Municipii si orase").</summary>
        public bool TownsOnly => NameNormalizer.Key(Locality.Label).StartsWith("MUNICIPII SI ORASE", StringComparison.Ordinal);

        public static Layout Of(string code, TempoMatrix matrix, bool hasCategory, IReadOnlyList<string> sumOver)
        {
            var dims = matrix.Dimensions;
            var county = dims.ToList().FindIndex(d => NameNormalizer.Key(d.Label).StartsWith("JUDETE", StringComparison.Ordinal));
            if (county < (hasCategory ? 1 : 0) || county != dims.Count - 4)
            {
                throw new InvalidDataException(
                    $"{code}: expected [category,] [other dimensions,] county, locality, year, unit; found {string.Join(", ", dims.Select(d => d.Label.Trim()))}.");
            }

            TempoDimension Expect(int index, params string[] keywords) =>
                keywords.Any(k => NameNormalizer.Key(dims[index].Label).StartsWith(k, StringComparison.Ordinal))
                    ? dims[index]
                    : throw new InvalidDataException($"{code}: dimension {index + 1} is '{dims[index].Label.Trim()}', expected '{keywords[0]}'.");

            var extras = new List<(TempoDimension, IReadOnlyList<int>)>();
            foreach (var dim in dims.Take(county).Skip(hasCategory ? 1 : 0))
            {
                var total = dim.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == "TOTAL");
                if (total is not null)
                {
                    extras.Add((dim, [total.Id]));
                }
                else if (sumOver.Any(s => NameNormalizer.Key(s) == NameNormalizer.Key(dim.Label)))
                {
                    extras.Add((dim, dim.Options.Select(o => o.Id).ToList()));
                }
                else
                {
                    throw new InvalidDataException($"{code}: dimension '{dim.Label.Trim()}' has no Total option and is not one the spec adds up.");
                }
            }

            return new Layout(hasCategory ? dims[0] : null, extras,
                dims[county], Expect(county + 1, "LOCALITATI", "MUNICIPII SI ORASE"), Expect(county + 2, "ANI", "PERIOADE"), Expect(county + 3, "UM", "UNITATI DE MASURA"));
        }

        /// <summary>The selection of every dimension before the county: the indicators' categories, then the extras.</summary>
        public List<IReadOnlyList<int>> Prefix(Dictionary<string, string> options) =>
        [
            .. Category is null ? [] : new[] { (IReadOnlyList<int>)Category.Options.Where(o => options.ContainsKey(o.Label.Trim())).Select(o => o.Id).ToList() },
            .. Extras.Select(e => e.Ids),
        ];
    }

    /// <summary>
    /// The options of the period dimension that are years, one per year. Without <paramref name="yearOption"/> every
    /// option must name a different year (a dimension that also lists months, "Luna ianuarie 2010", fails: the spec must
    /// say which options are the years). With it, only options labelled exactly "&lt;yearOption&gt; &lt;year&gt;" are
    /// read ("Anul 2010"), and there must be at least one. Public for tests.
    /// </summary>
    public static IReadOnlyList<TempoOption> YearOptions(string code, TempoDimension periods, string? yearOption)
    {
        var chosen = yearOption is null
            ? periods.Options
            : periods.Options.Where(o => Regex.IsMatch(o.Label.Trim(), $"^{Regex.Escape(yearOption)} (19|20)\\d{{2}}$", RegexOptions.CultureInvariant)).ToList();
        if (chosen.Count == 0)
        {
            throw new InvalidDataException($"{code}: no option of '{periods.Label.Trim()}' is labelled '{yearOption} <year>'.");
        }

        var repeated = chosen.GroupBy(o => ParseYear(o.Label)).Where(g => g.Key < 0 || g.Count() > 1).Select(g => g.First().Label.Trim()).ToList();
        return repeated.Count == 0
            ? chosen
            : throw new InvalidDataException(
                $"{code}: the options of '{periods.Label.Trim()}' do not name one year each (e.g. '{repeated[0]}'); a matrix that mixes years and months needs the spec's 'yearOption'.");
    }

    public static double? ParseValue(string text) =>
        Numbers.TryParseFinite(text.Trim(), NumberStyles.Number, out var v) && v >= 0 ? v : null;

    public static int ParseYear(string label) =>
        YearRegex().Match(label) is { Success: true } m ? int.Parse(m.Value, CultureInfo.InvariantCulture) : -1;

    private static string? Later(string? a, string? b) => string.CompareOrdinal(a, b) >= 0 ? a : b;

    private static string? ToIsoDate(string? ddMMyyyy) =>
        DateOnly.TryParseExact(ddMMyyyy, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : ddMMyyyy;

    [GeneratedRegex(@"^(\d+)\s")]
    private static partial Regex SirutaPrefix();

    [GeneratedRegex(@"\b(19|20)\d{2}\b")]
    private static partial Regex YearRegex();
}
