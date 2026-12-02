using System.Globalization;
using System.Text.RegularExpressions;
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

/// <summary>One indicator read from a TEMPO matrix: the option of the matrix's first dimension that holds it.</summary>
public sealed record TempoIndicator(string Matrix, string Option, IndicatorDefinition Definition);

public sealed record TempoLocalitySpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoIndicator> Indicators,
    IReadOnlyList<string> Notes);

/// <summary>
/// A dataset from INS TEMPO matrices laid out "by &lt;category&gt;, county (Judete) and locality (Localitati)", per year.
/// Every value is INS's own: UATs by the SIRUTA code in the locality label, counties and the country from INS's TOTAL
/// rows (nothing is summed by Locatrix).
///
/// The pivot service leaves zero values out (verified 2026-12-02 on LOC104B, TUR104E and SCL103D: no row is ever 0, and
/// in every county checked the TOTAL row equals the sum of the locality rows returned). So a locality the matrix lists for
/// a county but returns no row for is 0, and is published as 0 only when that county's total equals the sum of the rows
/// returned; otherwise it is left out and reported. UATs the matrix does not list at all have no value.
/// </summary>
public sealed partial class TempoLocalityBuilder(TempoClient tempo, TempoLocalitySpec spec) : IDatasetBuilder
{
    public const int FromYear = 2015;

    public string DatasetId => spec.DatasetId;

    public TempoLocalitySpec Spec => spec;

    public static TempoLocalityBuilder DwellingsCompleted(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-dwellings-completed",
        "Dwellings completed per municipality (UAT)",
        "New dwellings completed during the year in every municipality, town and commune (UAT), with INS's county and national totals.",
        Categories.Housing, ["housing", "dwellings", "construction", "uat"],
        [
            new("LOC104B", "Total", new IndicatorDefinition(
                "dwellings_completed", "Dwellings completed",
                "New dwellings completed and accepted by their owners during the year, all sources of funding (public and private).",
                "dwellings", Aggregation.Sum, 0, [])),
        ],
        [
            "INS definition: a dwelling completed in a year is one built entirely in that year (foundation included), not existing before, with all planned works done and accepted by its owner.",
            "Source: INS's exhaustive annual survey of dwelling construction, which also counts dwellings that people build themselves, as reported by the local councils.",
        ]));

    public static TempoLocalityBuilder Tourism(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-tourism-uat",
        "Tourist arrivals and overnight stays per municipality (UAT)",
        "Tourists (Romanian and foreign) arriving at, and nights spent in, tourist accommodation in every municipality that has some, with INS's county and national totals.",
        Categories.Tourism, ["tourism", "arrivals", "overnight stays", "accommodation", "uat"],
        [
            new("TUR104E", "Total", new IndicatorDefinition(
                "tourist_arrivals", "Tourist arrivals",
                "Tourists (Romanian and foreign) arriving at tourist accommodation with at least 5 bed places, all types of accommodation.",
                "persons", Aggregation.Sum, 0, [])),
            new("TUR105E", "Total", new IndicatorDefinition(
                "tourist_nights", "Overnight stays",
                "Nights spent by tourists in tourist accommodation with at least 5 bed places, all types of accommodation.",
                "nights", Aggregation.Sum, 0, [])),
        ],
        [
            "INS counts as tourists all people (Romanian and foreign) travelling outside the locality where they live, for less than 12 months, who stay at least one night in tourist accommodation, for a main purpose other than paid work there.",
            "INS surveys tourist accommodation with at least 5 bed places. Only municipalities that have had such accommodation are listed by INS; the others have no value here.",
            "INS notes that its territorial offices may revise locality values for the last year surveyed without changing county totals, and that 2021 and 2022 were revised to include rooms and apartments for rent.",
        ]));

    public static TempoLocalityBuilder SchoolPopulation(TempoClient tempo) => new(tempo, new TempoLocalitySpec(
        "ro-school-population",
        "School population per municipality (UAT)",
        "Children, pupils and students enrolled at the start of the school year in every municipality, town and commune (UAT), with INS's county and national totals.",
        Categories.Education, ["education", "pupils", "students", "school population", "uat"],
        [
            new("SCL103D", "Total", new IndicatorDefinition(
                "school_population", "School population (all levels)",
                "Children in crèches and kindergartens, pupils and university students enrolled, all levels and forms of education. University students are counted where their faculty is.",
                "persons", Aggregation.Sum, 0, [])),
            new("SCL103D", "Copii inscrisi in gradinite", new IndicatorDefinition(
                "children_kindergarten", "Children in kindergarten",
                "Children enrolled in kindergartens (pre-primary education, ISCED 02).",
                "persons", Aggregation.Sum, 0, [])),
            new("SCL103D", "Elevi inscrisi in invatamantul preuniversitar", new IndicatorDefinition(
                "pupils_preuniversity", "Pupils in pre-university education",
                "Pupils enrolled in primary, lower secondary, upper secondary (high school), vocational, post-secondary and foremen education; crèches and kindergartens are not included.",
                "persons", Aggregation.Sum, 0, [])),
        ],
        [
            "INS surveys every education unit at the start of each school (academic) year. Periods are INS's year labels (\"Anul 2025\" → 2025).",
            "University students are counted in the locality of their faculty, so university towns have a high total; use \"Pupils in pre-university education\" to compare places.",
            "Crèches are included in the total from the 2014/2015 school year.",
        ]));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var observations = new List<Observation>();
        var urls = new List<string>();
        var notes = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var listed = new HashSet<string>(StringComparer.Ordinal);

        foreach (var group in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
        {
            var code = group.Key;
            var matrix = await tempo.GetMatrixAsync(code, ct);
            var layout = Layout.Of(code, matrix);
            var options = group.ToDictionary(
                i => layout.Category.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == NameNormalizer.Key(i.Option))?.Label.Trim()
                     ?? throw new InvalidDataException($"{code}: option '{i.Option}' not found in '{layout.Category.Label.Trim()}'."),
                i => i.Definition.Id,
                StringComparer.Ordinal);
            var categoryIds = layout.Category.Options.Where(o => options.ContainsKey(o.Label.Trim())).Select(o => o.Id).ToList();
            var years = layout.Years.Options.Where(o => ParseYear(o.Label) >= FromYear).Select(o => o.Id).ToList();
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

                var table = await tempo.QueryAsync(code, matrix,
                    [categoryIds, [county.Id], [totalLocality.Id, .. localities.Select(l => l.Id)], years, unit], ct);
                retrievedAt = table.RetrievedAt > retrievedAt ? table.RetrievedAt : retrievedAt;
                context.RowsRead += table.Rows.Count;

                var result = ReadCounty(table.Rows, localities.Select(l => l.Label).ToList(), options, context.Geography, $"{code} {county.Label.Trim()}");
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
            var national = await tempo.QueryAsync(code, matrix, [categoryIds, [countyAll.Id], [totalLocality.Id], years, unit], ct);
            context.RowsRead += national.Rows.Count;
            foreach (var row in national.Rows)
            {
                if (options.TryGetValue(row[0], out var indicator) && ParseValue(row[^1]) is { } value && ParseYear(row[3]) is var year and >= FromYear)
                {
                    var period = Periods.Annual(year);
                    observations.Add(new Observation(indicator, context.Geography.CountryCode, period, value));
                    var sum = countyTotals.GetValueOrDefault((indicator, period));
                    if (Math.Abs(sum - value) > 0.5)
                    {
                        context.Issues.Warning(IssueCodes.ValueInvalid,
                            $"{code} {period}: the national total ({value.ToString(CultureInfo.InvariantCulture)}) differs from the sum of the county totals ({sum.ToString(CultureInfo.InvariantCulture)}).", code);
                    }
                }
            }
        }

        var unlisted = context.Geography.AtLevel(GeoLevels.Lau).Where(e => !listed.Contains(e.Id)).Select(e => e.Name).ToList();
        if (unlisted.Count > 0)
        {
            context.Issues.Info("source.not_listed",
                $"{unlisted.Count} UATs are not listed by INS in this matrix and have no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.InsTempo.Id, SourceRegistry.InsSiruta.Id], TemporalResolution.Annual, "Annual",
            spec.Indicators.Select(i => i.Definition).ToList(), urls, retrievedAt, updated,
            [
                .. notes,
                .. spec.Notes,
                "UATs are joined by the SIRUTA code in TEMPO's locality labels. County and national values are INS's own totals.",
                "TEMPO leaves zero values out of its tables. A municipality INS lists but gives no value for is shown as 0 when its county's total equals the sum of the values given (checked for every county and year).",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <param name="Warning">False for facts worth recording that do not affect any published value.</param>
    public sealed record Problem(string Code, string Message, bool Warning = true);

    public sealed record CountyResult(
        string? CountyId, IReadOnlyList<Observation> Observations, IReadOnlyCollection<string> ListedUats, int ZerosWritten, IReadOnlyList<Problem> Problems);

    /// <summary>
    /// Reads one county's pivot rows (category, county, locality, year, unit, value): the county's TOTAL row and its
    /// localities. <paramref name="listedLocalities"/> are the locality labels the matrix lists for the county;
    /// <paramref name="indicatorByOption"/> maps the category label to the indicator id.
    /// </summary>
    public static CountyResult ReadCounty(
        IReadOnlyList<string[]> rows, IReadOnlyList<string> listedLocalities, IReadOnlyDictionary<string, string> indicatorByOption,
        GeographyReference geography, string context)
    {
        var problems = new List<Problem>();
        var uats = new Dictionary<string, string>(StringComparer.Ordinal); // locality label → UAT id
        var unmatched = new List<string>();
        foreach (var label in listedLocalities.Select(l => l.Trim()))
        {
            var match = SirutaPrefix().Match(label);
            var entity = match.Success ? geography.Matcher.BySiruta(match.Groups[1].Value) : null;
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
        foreach (var row in rows)
        {
            if (row.Length < 6 || !indicatorByOption.TryGetValue(row[0].Trim(), out var indicator))
            {
                continue;
            }

            var year = ParseYear(row[3]);
            if (year < FromYear)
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
                observations.Add(new Observation(indicator, uat, Periods.Annual(year), value));
            }
            else if (!listedLocalities.Any(l => l.Trim() == locality))
            {
                problems.Add(new(IssueCodes.GeoUnmatched, $"Locality '{locality}' is not listed for the county in the matrix metadata."));
            }
        }

        var zeros = 0;
        foreach (var ((indicator, year), total) in totals)
        {
            var (sum, seen) = given.TryGetValue((indicator, year), out var g) ? g : (0, new HashSet<string>(StringComparer.Ordinal));
            if (Math.Abs(sum - total) > 0.5)
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{indicator} {year}: the county total ({total.ToString(CultureInfo.InvariantCulture)}) differs from the sum of its localities ({sum.ToString(CultureInfo.InvariantCulture)}); localities without a row are left without a value."));
                continue;
            }

            foreach (var uat in uats.Values.Where(u => !seen.Contains(u)))
            {
                observations.Add(new Observation(indicator, uat, Periods.Annual(year), 0));
                zeros++;
            }
        }

        // A locality INS still lists but that is no UAT today (e.g. a former commune) matters only if it has values.
        foreach (var label in unmatched)
        {
            var years = rows.Where(r => r.Length >= 6 && r[2].Trim() == label && ParseYear(r[3]) >= FromYear).Select(r => r[3].Trim()).Distinct().ToList();
            problems.Add(years.Count > 0
                ? new(IssueCodes.GeoUnmatched, $"Locality '{label}' has no matching UAT in the SIRUTA edition; its values ({string.Join(", ", years)}) are left out (they stay in the county total).")
                : new(IssueCodes.GeoUnmatched, $"Locality '{label}' is listed by INS but is not a UAT in the SIRUTA edition; it has no values since {FromYear}.", Warning: false));
        }

        foreach (var key in given.Keys.Where(k => !totals.ContainsKey(k)))
        {
            problems.Add(new(IssueCodes.SourceMissingPeriod, $"{key.Item1} {key.Item2}: locality values but no county total; localities without a row are left without a value."));
        }

        return new CountyResult(countyId, observations, uats.Values.ToHashSet(StringComparer.Ordinal), zeros, problems);
    }

    /// <summary>The five dimensions of a "by category, county and locality" matrix, checked by name.</summary>
    private sealed record Layout(TempoDimension Category, TempoDimension County, TempoDimension Locality, TempoDimension Years, TempoDimension Unit)
    {
        public static Layout Of(string code, TempoMatrix matrix)
        {
            var dims = matrix.Dimensions;
            if (dims.Count != 5)
            {
                throw new InvalidDataException($"{code}: expected 5 dimensions (category, county, locality, year, unit), found {dims.Count}.");
            }

            TempoDimension Expect(int index, string keyword) =>
                NameNormalizer.Key(dims[index].Label).StartsWith(keyword, StringComparison.Ordinal)
                    ? dims[index]
                    : throw new InvalidDataException($"{code}: dimension {index + 1} is '{dims[index].Label.Trim()}', expected '{keyword}'.");

            return new Layout(dims[0], Expect(1, "JUDETE"), Expect(2, "LOCALITATI"), Expect(3, "ANI"), Expect(4, "UM"));
        }
    }

    public static double? ParseValue(string text) =>
        double.TryParse(text.Trim(), NumberStyles.Number, CultureInfo.InvariantCulture, out var v) && v >= 0 ? v : null;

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
