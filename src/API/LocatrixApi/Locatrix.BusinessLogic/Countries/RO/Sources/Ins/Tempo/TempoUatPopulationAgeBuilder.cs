using System.Collections.Concurrent;
using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Problem = Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo.TempoLocalityBuilder.Problem;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <summary>
/// The age groups and sexes of INS TEMPO matrix POP107D as the pivot labels them: index 0 of <see cref="Ages"/> is "Total"
/// (all ages), 1–18 the 5-year groups 0–4 … 80–84 and 85 and over; index 0 of <see cref="Sexes"/> is "Total", 1 male, 2
/// female. Read from the matrix metadata and checked: a matrix whose groups are not exactly these fails the build.
/// </summary>
public sealed class PopulationAgeLayout(IReadOnlyList<TempoOption> ages, IReadOnlyList<TempoOption> sexes)
{
    private readonly LabelIndex _ages = new(ages);
    private readonly LabelIndex _sexes = new(sexes);

    public IReadOnlyList<TempoOption> Ages => ages;

    public IReadOnlyList<TempoOption> Sexes => sexes;

    public const int AgeCells = 1 + TempoUatPopulationAgeBuilder.AgeGroups;
    public const int SexCells = 3;

    /// <summary>The age and sex options of POP107D: "Total" and the 5-year groups (the single years are left out).</summary>
    public static PopulationAgeLayout Of(TempoDimension age, TempoDimension sex)
    {
        var ages = new List<TempoOption> { Find(age, "TOTAL") };
        var groups = age.Options.Select(o => (Option: o, Band: TempoUatPopulationAgeBuilder.BandOf(o.Label))).Where(g => g.Band is not null).ToList();
        var expected = Enumerable.Range(0, TempoUatPopulationAgeBuilder.AgeGroups).Select(TempoUatPopulationAgeBuilder.BandLabel).ToList();
        if (!groups.Select(g => g.Band).SequenceEqual(expected))
        {
            throw new InvalidDataException(
                $"POP107D: the age groups are not 0–4 … 80–84 and 85 and over; found {string.Join(", ", groups.Select(g => g.Option.Label.Trim()))}.");
        }

        ages.AddRange(groups.Select(g => g.Option));
        return new PopulationAgeLayout(ages, [Find(sex, "TOTAL"), Find(sex, "MASCULIN"), Find(sex, "FEMININ")]);
    }

    /// <summary>The age cell (0 = all ages, 1–18 = groups) of a pivot label, or -1 for anything else.</summary>
    public int AgeIndex(string label) => _ages.Of(label);

    /// <summary>The sex cell (0 = both, 1 = male, 2 = female) of a pivot label, or -1 for anything else.</summary>
    public int SexIndex(string label) => _sexes.Of(label);

    private static TempoOption Find(TempoDimension dim, string key) =>
        dim.Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == key)
        ?? throw new InvalidDataException($"POP107D: option '{key}' not found in '{dim.Label.Trim()}'.");

    /// <summary>
    /// The index of the option with a label's key. The matrix has 6 million rows with 22 labels, so each label as written is
    /// normalised once.
    /// </summary>
    private sealed class LabelIndex(IReadOnlyList<TempoOption> options)
    {
        private readonly string[] _keys = [.. options.Select(o => NameNormalizer.Key(o.Label))];
        private readonly ConcurrentDictionary<string, int> _found = new(StringComparer.Ordinal);

        public int Of(string label) => _found.GetOrAdd(label, static (l, keys) => Array.IndexOf(keys, NameNormalizer.Key(l)), _keys);
    }
}

/// <summary>
/// Population by domicile on 1 January per municipality (UAT) in INS's 5-year age groups, and the totals of men and
/// women, from INS TEMPO matrix POP107D, 1992 to the latest year (<c>ro-population-age-uat</c>). UATs by the SIRUTA code
/// in the locality label; counties and the country are INS's own TOTAL rows, checked against the sum of the localities.
/// The pivot leaves zero values out: a UAT's missing cell is 0 only when the cells it does give add up to its own total
/// for that year and sex (checked per UAT, year and sex); otherwise it stays without a value and is reported. A UAT with
/// no row at all in a year did not exist yet and has no value. Every query asks for all 19 × 3 age and sex cells, so the
/// age groups by sex can be published from the same cached answers (<see cref="AgeGroupsBySex"/>).
/// </summary>
public sealed partial class TempoUatPopulationAgeBuilder(TempoClient tempo, string datasetId, IReadOnlyList<TempoUatPopulationAgeBuilder.Cell> cells) : IDatasetBuilder, IRomaniaSpecific
{
    private const string Matrix = "POP107D";

    /// <summary>INS's 5-year age groups: 0–4 … 80–84 and 85 and over.</summary>
    public const int AgeGroups = 18;

    /// <summary>One published indicator and the POP107D cell it comes from (<see cref="Age"/> 0 = all ages; <see cref="Sex"/> 0 = both).</summary>
    public sealed record Cell(IndicatorDefinition Indicator, int Age, int Sex);

    /// <summary>
    /// The 18 age groups (both sexes) and the totals of men and women: <c>ro-population-age-uat</c>. The 36 groups by sex
    /// would add about 150 MB to the published data, so they wait for the owner's decision (wave 9 report).
    /// </summary>
    public static TempoUatPopulationAgeBuilder AgeGroupsBothSexes(TempoClient tempo) =>
        new(tempo, "ro-population-age-uat",
        [
            .. Enumerable.Range(0, AgeGroups).Select(g => new Cell(GroupIndicator(g), 1 + g, 0)),
            new Cell(Men, 0, 1),
            new Cell(Women, 0, 2),
        ]);

    /// <summary>The age groups for men and women separately (36 indicators); not registered (size, see <see cref="AgeGroupsBothSexes"/>).</summary>
    public static IReadOnlyList<Cell> AgeGroupsBySex =>
    [
        .. Enumerable.Range(0, AgeGroups).Select(g => new Cell(SexGroupIndicator(g, 1), 1 + g, 1)),
        .. Enumerable.Range(0, AgeGroups).Select(g => new Cell(SexGroupIndicator(g, 2), 1 + g, 2)),
    ];

    public static readonly IndicatorDefinition Men = new(
        "population_male", "Men",
        "Men by domicile on 1 January, all ages (INS: Masculin).",
        "persons", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Women = new(
        "population_female", "Women",
        "Women by domicile on 1 January, all ages (INS: Feminin).",
        "persons", Aggregation.Sum, 0, []);

    public string DatasetId => datasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. cells.Select(c => c.Indicator.Id)];

    public IReadOnlyList<Cell> Cells => cells;

    /// <summary>"0–4" … "80–84", "85+" for group 0 … 17.</summary>
    public static string BandLabel(int group) =>
        group == AgeGroups - 1 ? $"{5 * group}+" : string.Create(CultureInfo.InvariantCulture, $"{5 * group}–{5 * group + 4}");

    /// <summary>The id part of a group: "0_4" … "80_84", "85_plus".</summary>
    public static string BandId(int group) =>
        group == AgeGroups - 1 ? $"{5 * group}_plus" : string.Create(CultureInfo.InvariantCulture, $"{5 * group}_{5 * group + 4}");

    /// <summary>The band of an INS age label ("   0- 4 ani" → "0–4", "85 ani si peste" → "85+"), or null for "Total" and single years.</summary>
    public static string? BandOf(string label)
    {
        var key = NameNormalizer.Key(label);
        if (GroupLabel().Match(key) is { Success: true } m)
        {
            return $"{m.Groups[1].Value}–{m.Groups[2].Value}";
        }

        return OpenGroupLabel().Match(key) is { Success: true } open ? $"{open.Groups[1].Value}+" : null;
    }

    public static IndicatorDefinition GroupIndicator(int group) => group == AgeGroups - 1
        ? new($"age_{BandId(group)}", "Aged 85 and over",
            "Population by domicile on 1 January aged 85 and over, both sexes (INS's age group \"85 ani si peste\").",
            "persons", Aggregation.Sum, 0, [])
        : new($"age_{BandId(group)}", $"Aged {BandLabel(group)}",
            $"Population by domicile on 1 January aged {BandLabel(group)} years, both sexes (one of INS's 5-year age groups).",
            "persons", Aggregation.Sum, 0, []);

    private static IndicatorDefinition SexGroupIndicator(int group, int sex)
    {
        var (id, word) = sex == 1 ? ("male", "Men") : ("female", "Women");
        var band = group == AgeGroups - 1 ? "85 and over" : BandLabel(group);
        return new($"{id}_{BandId(group)}", $"{word} aged {band}",
            $"{word} by domicile on 1 January aged {band}{(group == AgeGroups - 1 ? "" : " years")} (one of INS's 5-year age groups).",
            "persons", Aggregation.Sum, 0, []);
    }

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var matrix = await tempo.GetMatrixAsync(Matrix, ct);
        var dims = matrix.Dimensions;
        if (dims.Count != 6)
        {
            throw new InvalidDataException($"{Matrix}: expected 6 dimensions, found {dims.Count}.");
        }

        var layout = PopulationAgeLayout.Of(Dim(dims, "VARSTE"), Dim(dims, "SEXE"));
        var county = Dim(dims, "JUDETE");
        var locality = Dim(dims, "LOCALITATI");
        var years = Dim(dims, "ANI").Options
            .Where(o => TempoLocalityBuilder.ParseYear(o.Label) >= TempoUatPopulationBuilder.FirstYear)
            .Select(o => o.Id)
            .ToList();
        var unit = Dim(dims, "UM").Options.Select(o => o.Id).Take(1).ToList();
        var ages = layout.Ages.Select(o => o.Id).ToList();
        var sexes = layout.Sexes.Select(o => o.Id).ToList();
        var totalLocality = locality.Options.Single(o => NameNormalizer.Key(o.Label) == "TOTAL");

        var observations = new List<Observation>();
        var listed = new HashSet<string>(StringComparer.Ordinal);
        var countyCells = new Dictionary<int, AgeSexCells>(); // year → sum of the county TOTAL rows
        var retrievedAt = DateTimeOffset.MinValue;
        var zeros = 0;
        foreach (var countyOption in county.Options.Where(o => NameNormalizer.Key(o.Label) != "TOTAL"))
        {
            var where = $"{Matrix} {countyOption.Label.Trim()}";
            var localities = locality.Options.Where(o => o.ParentId == countyOption.Id && o.Id != totalLocality.Id).ToList();
            if (localities.Count == 0)
            {
                context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"No localities listed for county '{countyOption.Label.Trim()}'.", Matrix);
                continue;
            }

            var rows = new List<string[]>();
            var perYear = (localities.Count + 1) * ages.Count * sexes.Count;
            foreach (var chunk in years.Chunk(Math.Max(1, TempoLocalityBuilder.MaxCells / perYear)))
            {
                var table = await tempo.QueryAsync(Matrix, matrix,
                    [ages, sexes, [countyOption.Id], [totalLocality.Id, .. localities.Select(l => l.Id)], [.. chunk], unit], ct);
                retrievedAt = table.RetrievedAt > retrievedAt ? table.RetrievedAt : retrievedAt;
                context.RowsRead += table.Rows.Count;
                rows.AddRange(table.Rows);
            }

            var result = ReadCounty(rows, localities.Select(l => l.Label).ToList(), layout, cells, context.Geography);
            Report(context.Issues, result.Problems, where);
            observations.AddRange(result.Observations);
            listed.UnionWith(result.ListedUats);
            zeros += result.ZerosWritten;
            foreach (var (year, total) in result.CountyTotals)
            {
                countyCells[year] = countyCells.TryGetValue(year, out var sum) ? sum.Plus(total) : total;
            }
        }

        var countryOption = county.Options.Single(o => NameNormalizer.Key(o.Label) == "TOTAL");
        var national = await tempo.QueryAsync(Matrix, matrix, [ages, sexes, [countryOption.Id], [totalLocality.Id], years, unit], ct);
        context.RowsRead += national.Rows.Count;
        var country = ReadNational(national.Rows, layout, cells, context.Geography.CountryCode, countyCells);
        Report(context.Issues, country.Problems, Matrix);
        observations.AddRange(country.Observations);

        if (zeros > 0)
        {
            context.Issues.Info("value.zero_from_total",
                $"{zeros} cells with no TEMPO row written as 0 (each time the place's other age groups add up to its own total for that year and sex).", Matrix);
        }

        var unlisted = context.Geography.AtLevel(GeoLevels.Lau).Where(e => !listed.Contains(e.Id)).Select(e => e.Name).ToList();
        if (unlisted.Count > 0)
        {
            context.Issues.Warning("source.not_listed",
                $"{unlisted.Count} UATs are not listed by INS in {Matrix} and have no value: {string.Join(", ", unlisted.Take(20))}{(unlisted.Count > 20 ? ", …" : "")}");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Population by age group, men and women per municipality (UAT)",
            "Population by domicile on 1 January in INS's 5-year age groups (0–4 to 85 and over), and the numbers of men and women, for every municipality, town and commune (UAT), from 1992, with INS's county and national totals.",
            Categories.Demographics, ["population", "age", "ageing", "sex", "uat"],
            [SourceRegistry.InsTempo.Id, SirutaRegister.Source.Id], TemporalResolution.Annual, "Annual",
            cells.Select(c => c.Indicator with { Table = TempoClient.Table(Matrix) }).ToList(), [$"{TempoClient.BaseUrl}/matrix/{Matrix}"], retrievedAt, ToIsoDate(matrix.LastUpdate),
            [
                $"INS TEMPO matrix {Matrix}: {matrix.MatrixName.Trim()}",
                "UATs are joined by the SIRUTA code in TEMPO's locality labels. County and national values are INS's own totals; Clar checks that the municipalities add up to them.",
                "The age groups add up to the population by domicile of dataset “Population by domicile per municipality (UAT)” (the matrix's all-ages total), and men and women to the same total.",
                "TEMPO leaves zero values out of its tables. A missing age group is shown as 0 only when the groups INS gives add up to the place's own total for that year and sex (checked for every place, year and sex); otherwise it has no value.",
                "UATs created after 1992 have no values for the years before they existed.",
                "INS also gives single years of age and the age groups by sex in this matrix; this dataset publishes the 5-year groups for both sexes together and the totals of men and women.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>A county's result: observations (UATs and the county), the county's own cells per year, and problems.</summary>
    public sealed record CountyResult(
        IReadOnlyList<Observation> Observations, IReadOnlyDictionary<int, AgeSexCells> CountyTotals,
        IReadOnlyCollection<string> ListedUats, int ZerosWritten, IReadOnlyList<Problem> Problems);

    /// <summary>
    /// Reads one county's pivot rows (age, sex, county, locality, year, unit, value): its TOTAL rows and its localities
    /// (<paramref name="listedLocalities"/>, as the matrix metadata lists them). UATs by the SIRUTA code in the label.
    /// </summary>
    public static CountyResult ReadCounty(
        IReadOnlyList<string[]> rows, IReadOnlyList<string> listedLocalities, PopulationAgeLayout layout, IReadOnlyList<Cell> cells,
        GeographyReference geography)
    {
        var problems = new List<Problem>();
        var uats = new Dictionary<string, string>(StringComparer.Ordinal); // locality label → UAT id
        var unmatched = new List<string>();
        foreach (var label in listedLocalities.Select(l => l.Trim()))
        {
            var match = SirutaPrefix().Match(label);
            var entity = match.Success ? geography.Matcher.ByLocalCode(match.Groups[1].Value) : null;
            if (entity?.Level != GeoLevels.Lau)
            {
                unmatched.Add(label);
            }
            else if (uats.ContainsValue(entity.Id))
            {
                problems.Add(new(IssueCodes.DuplicateObservation, $"Locality '{label}' is a second TEMPO locality for {entity.Id}; left out."));
            }
            else
            {
                uats[label] = entity.Id;
            }
        }

        var parents = uats.Values.Select(id => geography.Matcher.ById(id)?.ParentId).Where(p => p is not null).Distinct(StringComparer.Ordinal).ToList();
        if (parents.Count != 1)
        {
            problems.Add(new(IssueCodes.GeoAmbiguous, $"The localities belong to {parents.Count} counties ({string.Join(", ", parents)}); county total not published."));
        }

        var countyId = parents.Count == 1 ? parents[0] : null;
        var places = Parse(rows, layout, problems);
        var observations = new List<Observation>();
        var countyTotals = new Dictionary<int, AgeSexCells>();
        var zeros = 0;
        foreach (var ((place, year), table) in places.OrderBy(p => p.Key.Year).ThenBy(p => p.Key.Place, StringComparer.Ordinal))
        {
            var isTotal = NameNormalizer.Key(place) == "TOTAL";
            var geoId = isTotal ? countyId : uats.GetValueOrDefault(place);
            if (isTotal)
            {
                countyTotals[year] = table;
            }

            if (geoId is null)
            {
                continue;
            }

            zeros += table.FillZeros(problems, $"{place} {year}");
            table.CheckSexes(problems, $"{place} {year}");
            observations.AddRange(table.Observations(cells, geoId, Periods.Annual(year)));
        }

        // The county's TOTAL rows against the sum of every locality row the pivot returned (zeros are left out, so they add nothing).
        foreach (var (year, total) in countyTotals)
        {
            var sum = places.Where(p => p.Key.Year == year && NameNormalizer.Key(p.Key.Place) != "TOTAL")
                .Aggregate(AgeSexCells.Empty, (acc, p) => acc.Plus(p.Value));
            foreach (var (age, sex) in total.Differences(sum))
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{year} {layout.Ages[age].Label.Trim()} {layout.Sexes[sex].Label.Trim()}: the county total ({Format(total[age, sex])}) differs from the sum of its localities ({Format(sum[age, sex])})."));
            }
        }

        foreach (var label in unmatched)
        {
            var years = places.Keys.Where(k => k.Place == label).Select(k => k.Year).Order().ToList();
            problems.Add(years.Count > 0
                ? new(IssueCodes.GeoUnmatched, $"Locality '{label}' has no matching UAT in the SIRUTA edition; its values ({string.Join(", ", years)}) are left out (they stay in the county total).")
                : new(IssueCodes.GeoUnmatched, $"Locality '{label}' is listed by INS but is not a UAT in the SIRUTA edition; it has no values.", Warning: false));
        }

        return new CountyResult(observations, countyTotals, uats.Values.ToHashSet(StringComparer.Ordinal), zeros, problems);
    }

    /// <summary>The national rows (county TOTAL, locality TOTAL) as observations, checked against the sum of the county totals.</summary>
    public static CountyResult ReadNational(
        IReadOnlyList<string[]> rows, PopulationAgeLayout layout, IReadOnlyList<Cell> cells, string countryCode,
        IReadOnlyDictionary<int, AgeSexCells> countySums)
    {
        var problems = new List<Problem>();
        var observations = new List<Observation>();
        var zeros = 0;
        foreach (var ((_, year), table) in Parse(rows, layout, problems).OrderBy(p => p.Key.Year))
        {
            zeros += table.FillZeros(problems, $"{countryCode} {year}");
            table.CheckSexes(problems, $"{countryCode} {year}");
            observations.AddRange(table.Observations(cells, countryCode, Periods.Annual(year)));
            if (countySums.TryGetValue(year, out var sum))
            {
                foreach (var (age, sex) in table.Differences(sum))
                {
                    problems.Add(new(IssueCodes.ValueInvalid,
                        $"{year} {layout.Ages[age].Label.Trim()} {layout.Sexes[sex].Label.Trim()}: the national total ({Format(table[age, sex])}) differs from the sum of the county totals ({Format(sum[age, sex])})."));
                }
            }
        }

        return new CountyResult(observations, new Dictionary<int, AgeSexCells>(), [], zeros, problems);
    }

    /// <summary>Pivot rows → (locality label, year) → its age × sex cells.</summary>
    private static Dictionary<(string Place, int Year), AgeSexCells> Parse(IReadOnlyList<string[]> rows, PopulationAgeLayout layout, List<Problem> problems)
    {
        var places = new Dictionary<(string, int), AgeSexCells>();
        foreach (var row in rows)
        {
            if (row.Length != 7)
            {
                throw new InvalidDataException($"{Matrix}: expected 7 columns (age, sex, county, locality, year, unit, value), found {row.Length}.");
            }

            var (age, sex, year) = (layout.AgeIndex(row[0]), layout.SexIndex(row[1]), TempoLocalityBuilder.ParseYear(row[4]));
            if (age < 0 || sex < 0 || year < 0)
            {
                throw new InvalidDataException($"{Matrix}: unexpected row '{string.Join(", ", row)}'.");
            }

            var key = (row[3].Trim(), year);
            if (!places.TryGetValue(key, out var table))
            {
                places[key] = table = new AgeSexCells();
            }

            if (TempoLocalityBuilder.ParseValue(row[^1]) is { } value)
            {
                table[age, sex] = value;
            }
            else
            {
                problems.Add(new(IssueCodes.ValueInvalid, $"Invalid value '{row[^1]}' for '{row[3].Trim()}' ({row[4].Trim()}, {row[0].Trim()}, {row[1].Trim()}); no value."));
            }
        }

        return places;
    }

    private static void Report(IssueLog issues, IEnumerable<Problem> problems, string where)
    {
        foreach (var problem in problems)
        {
            if (problem.Warning)
            {
                issues.Warning(problem.Code, problem.Message, where);
            }
            else
            {
                issues.Info(problem.Code, problem.Message, where);
            }
        }
    }

    private static TempoDimension Dim(IReadOnlyList<TempoDimension> dims, string keyword) =>
        dims.SingleOrDefault(d => NameNormalizer.Key(d.Label).StartsWith(keyword, StringComparison.Ordinal))
        ?? throw new InvalidDataException($"{Matrix}: dimension '{keyword}' not found.");

    private static string Format(double? value) => value?.ToString("0.##", CultureInfo.InvariantCulture) ?? "none";

    private static string? ToIsoDate(string? ddMMyyyy) =>
        DateOnly.TryParseExact(ddMMyyyy, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : ddMMyyyy;

    [GeneratedRegex(@"^(\d+)\s")]
    private static partial Regex SirutaPrefix();

    [GeneratedRegex(@"^(\d+) (\d+) ANI$")]
    private static partial Regex GroupLabel();

    [GeneratedRegex(@"^(\d+) ANI SI PESTE$")]
    private static partial Regex OpenGroupLabel();
}

/// <summary>
/// One place and year of POP107D: the value of each age cell (0 = all ages, 1–18 = groups) and sex cell (0 = both, 1 =
/// male, 2 = female), or null where the pivot gave no row.
/// </summary>
public sealed class AgeSexCells
{
    private static readonly string[] SexNames = ["both sexes", "men", "women"];

    private readonly double?[,] _values = new double?[PopulationAgeLayout.AgeCells, PopulationAgeLayout.SexCells];

    public static AgeSexCells Empty => new();

    public double? this[int age, int sex]
    {
        get => _values[age, sex];
        set => _values[age, sex] = value;
    }

    /// <summary>
    /// Writes 0 into the missing age groups of each sex whose given groups add up to its all-ages total (the pivot leaves
    /// zeros out); a sex whose groups do not add up keeps its gaps, reported. Returns the number of zeros written.
    /// </summary>
    public int FillZeros(List<TempoLocalityBuilder.Problem> problems, string where)
    {
        var written = 0;
        for (var sex = 0; sex < PopulationAgeLayout.SexCells; sex++)
        {
            var missing = Enumerable.Range(1, PopulationAgeLayout.AgeCells - 1).Where(a => _values[a, sex] is null).ToList();
            if (_values[0, sex] is not { } total)
            {
                if (Enumerable.Range(1, PopulationAgeLayout.AgeCells - 1).Any(a => _values[a, sex] is not null))
                {
                    problems.Add(new(IssueCodes.SourceMissingPeriod, $"{where} {SexNames[sex]}: age groups but no all-ages total; missing groups left without a value."));
                }

                continue;
            }

            if (missing.Count == 0)
            {
                continue;
            }

            var given = Enumerable.Range(1, PopulationAgeLayout.AgeCells - 1).Sum(a => _values[a, sex] ?? 0);
            if (Math.Abs(given - total) > 0.5)
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{where} {SexNames[sex]}: the age groups given add up to {given.ToString(CultureInfo.InvariantCulture)}, not to the total {total.ToString(CultureInfo.InvariantCulture)}; {missing.Count} missing groups left without a value."));
                continue;
            }

            foreach (var age in missing)
            {
                _values[age, sex] = 0;
                written++;
            }
        }

        return written;
    }

    /// <summary>Reports every age cell whose men and women do not add up to both sexes (checked where all three are known).</summary>
    public void CheckSexes(List<TempoLocalityBuilder.Problem> problems, string where)
    {
        for (var age = 0; age < PopulationAgeLayout.AgeCells; age++)
        {
            if (_values[age, 0] is { } both && _values[age, 1] is { } men && _values[age, 2] is { } women && Math.Abs(men + women - both) > 0.5)
            {
                problems.Add(new(IssueCodes.ValueInvalid,
                    $"{where} {(age == 0 ? "all ages" : "age group " + TempoUatPopulationAgeBuilder.BandLabel(age - 1))}: men ({men.ToString(CultureInfo.InvariantCulture)}) and women ({women.ToString(CultureInfo.InvariantCulture)}) do not add up to both sexes ({both.ToString(CultureInfo.InvariantCulture)})."));
            }
        }
    }

    /// <summary>The observations of the published cells that have a value.</summary>
    public IEnumerable<Observation> Observations(IReadOnlyList<TempoUatPopulationAgeBuilder.Cell> cells, string geoId, string period) =>
        cells.Where(c => _values[c.Age, c.Sex] is not null)
            .Select(c => new Observation(c.Indicator.Id, geoId, period, _values[c.Age, c.Sex]!.Value));

    /// <summary>The cell-by-cell sum with <paramref name="other"/> (a missing cell adds nothing).</summary>
    public AgeSexCells Plus(AgeSexCells other)
    {
        var sum = new AgeSexCells();
        for (var a = 0; a < PopulationAgeLayout.AgeCells; a++)
        {
            for (var s = 0; s < PopulationAgeLayout.SexCells; s++)
            {
                sum._values[a, s] = _values[a, s] is null && other._values[a, s] is null ? null : (_values[a, s] ?? 0) + (other._values[a, s] ?? 0);
            }
        }

        return sum;
    }

    /// <summary>The cells where this table and <paramref name="other"/> differ by more than 0.5 (a missing cell counts as 0).</summary>
    public IEnumerable<(int Age, int Sex)> Differences(AgeSexCells other)
    {
        for (var a = 0; a < PopulationAgeLayout.AgeCells; a++)
        {
            for (var s = 0; s < PopulationAgeLayout.SexCells; s++)
            {
                if (Math.Abs((_values[a, s] ?? 0) - (other._values[a, s] ?? 0)) > 0.5)
                {
                    yield return (a, s);
                }
            }
        }
    }
}
