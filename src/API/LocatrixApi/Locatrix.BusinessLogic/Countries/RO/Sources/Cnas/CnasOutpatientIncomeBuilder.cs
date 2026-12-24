using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;

/// <summary>
/// Outpatient clinical specialists under contract with the health insurance houses and their average gross income, per
/// county and quarter, from CNAS's quarterly tables "Venituri medici amb clinic-cu program de 7 ore si peste- trim II
/// 2026" and "… -cu program redus-trim II 2026" on data.gov.ro. Verified layout (2023 Q2 – 2026 Q2): a title row
/// "… ÎN TRIMESTRUL II 2026", a header row "Nr. crt. | Casa de Asigurări de Sănătate | specialty | | | | specialty …"
/// (45 specialties), a row below with "Nr. medici | Venit minim/ trimestru | Venit mediu/ trimestru | Venit maxim/
/// trimestru" per specialty, 43 numbered rows (41 counties, Bucharest and the national house AOPSNAJ) and, in some
/// quarters, a "total" row and an unlabelled total column. Tables up to 2023 Q1 have specialties as rows and no county.
/// </summary>
public sealed partial class CnasOutpatientIncomeBuilder : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>CNAS's two tables: doctors working 7 hours or more, and doctors working reduced hours.</summary>
    public enum Programme
    {
        FullDay,
        Reduced,
    }

    public static readonly IndicatorDefinition DoctorsFullDay = new(
        "outpatient_doctors_7h", "Outpatient specialists working 7 hours or more (CNAS income table)",
        "Doctors of clinical specialties in outpatient specialty care under contract with the county health insurance house, working 7 hours a day or more (CNAS: \"program de activitate de 7 ore şi peste\"), summed over the specialties of CNAS's income table.",
        "doctors", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition MeanIncomeFullDay = new(
        "outpatient_doctor_mean_income_7h", "Average gross income per outpatient specialist working 7 hours or more, per quarter (CNAS)",
        "Average gross income per quarter of the outpatient clinical specialists working 7 hours a day or more. Computed by Clar from CNAS's mean income and number of doctors in each specialty.",
        "lei per quarter", Aggregation.None, 0, [],
        "Σ (doctors in a specialty × the specialty's mean income) ÷ Σ doctors");

    public static readonly IndicatorDefinition DoctorsReduced = new(
        "outpatient_doctors_reduced", "Outpatient specialists working reduced hours (CNAS income table)",
        "Doctors of clinical specialties in outpatient specialty care under contract with the county health insurance house, with a reduced working programme (CNAS: \"program de activitate redus\"), summed over the specialties of CNAS's income table.",
        "doctors", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition MeanIncomeReduced = new(
        "outpatient_doctor_mean_income_reduced", "Average gross income per outpatient specialist working reduced hours, per quarter (CNAS)",
        "Average gross income per quarter of the outpatient clinical specialists working reduced hours. Computed by Clar from CNAS's mean income and number of doctors in each specialty.",
        "lei per quarter", Aggregation.None, 0, [],
        "Σ (doctors in a specialty × the specialty's mean income) ÷ Σ doctors");

    /// <summary>A mean this close to its specialty's minimum–maximum range is taken as rounding: max(1 leu, 0.5 %).</summary>
    public const double RoundingTolerance = 0.005;

    public string DatasetId => "ro-cnas-outpatient-doctor-income";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [DoctorsFullDay, MeanIncomeFullDay, DoctorsReduced, MeanIncomeReduced];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(CnasOutpatientDoctorsBuilder.Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);

        var tables = new SortedDictionary<(Programme, string), IncomeTable>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        var nationalOnly = new List<string>();
        var withoutUrl = new List<string>();
        foreach (var resource in package.Resources.Where(IsIncomeTable))
        {
            if (string.IsNullOrWhiteSpace(resource.Url))
            {
                withoutUrl.Add(resource.Name?.Trim() ?? "");
                continue;
            }

            var period = CnasOutpatientDoctorsBuilder.QuarterOf(resource.Name ?? "") ?? CnasOutpatientDoctorsBuilder.QuarterOf(Uri.UnescapeDataString(resource.Url));
            if (period is null || ProgrammeOf(resource.Name ?? "") is not { } programme)
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"No quarter or working programme in '{resource.Name}'; skipped.", resource.Url);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceRegistry.CnasDoctors.Id, resource.Url, ct);
            var sheet = XlsReader.ReadSheets(file.ReadAllBytes()).FirstOrDefault(s => HeaderRow(s.Rows) >= 0);
            if (sheet is null)
            {
                nationalOnly.Add($"{resource.Name?.Trim()} ({period})");
                continue;
            }

            if (TitleQuarter(sheet.Rows) is { } titled && titled != period)
            {
                context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"'{resource.Name}' is named for {period} but its title says {titled}; skipped.", period);
                continue;
            }

            if (!tables.TryAdd((programme, period), ReadTable(sheet.Rows, period, context.Issues)))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one {Label(programme)} table for {period}; '{resource.Name}' skipped.", period);
                continue;
            }

            urls.Add(resource.Url);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
        }

        if (tables.Count == 0)
        {
            throw new InvalidDataException($"No per-county outpatient income table read from {CnasOutpatientDoctorsBuilder.Package}.");
        }

        if (nationalOnly.Count > 0)
        {
            context.Issues.Info("source.resource_skipped", $"{nationalOnly.Count} outpatient income tables have specialties as rows and no county breakdown; not read: {string.Join("; ", nationalOnly)}");
        }

        if (withoutUrl.Count > 0)
        {
            context.Issues.Info(IssueCodes.SourceMissingResource, $"Resources without a download link: {string.Join("; ", withoutUrl)}.");
        }

        var observations = new List<Observation>();
        var periods = tables.Keys.Select(k => k.Item2).ToHashSet(StringComparer.Ordinal);
        foreach (var programme in Enum.GetValues<Programme>())
        {
            IncomeTable? previous = null;
            string? previousPeriod = null;
            foreach (var ((_, period), table) in tables.Where(t => t.Key.Item1 == programme))
            {
                if (previous is not null && IsCopy(table, previous))
                {
                    context.Issues.Warning(IssueCodes.ValueOutOfRange, $"The {Label(programme)} table for {period} repeats the {previousPeriod} table in every row (doctors and incomes); taken as a copy in the source and not published.", period);
                    continue;
                }

                observations.AddRange(Observations(table, previous, programme, period, context));
                previous = table;
                previousPeriod = period;
            }

            var missing = periods.Where(p => !tables.ContainsKey((programme, p))).Order(StringComparer.Ordinal).ToList();
            if (missing.Count > 0)
            {
                context.Issues.Info(IssueCodes.SourceMissingPeriod, $"No per-county {Label(programme)} table on data.gov.ro for {string.Join(", ", missing)}.");
            }
        }

        CnasOutpatientDoctorsBuilder.ReportMissingQuarters(new SortedSet<string>(periods, StringComparer.Ordinal), context.Issues);
        var draft = new DatasetDraft(
            DatasetId,
            "Outpatient specialists under health insurance contract and their average income, by county",
            "Doctors of clinical specialties in outpatient specialty care under contract with the county health insurance houses, and their average gross income per quarter, by county and working programme (7 hours a day or more; reduced hours), from the National Health Insurance House (CNAS)'s quarterly income tables by specialty.",
            Categories.Health, ["health", "doctors", "outpatient care", "health insurance", "income", "county", "quarterly"],
            [SourceRegistry.CnasDoctors.Id], TemporalResolution.Quarterly, "Quarterly, published a few months after the quarter",
            DraftIndicators,
            urls, retrievedAt, package.MetadataModified,
            [
                "Doctors are summed over CNAS's 45 specialties (and competences and complementary-study certificates); the source does not say whether a doctor paid under two of them is counted twice. The quarterly headcount of outpatient doctors is in “Outpatient specialist doctors under health insurance contract, by county”.",
                "Income is CNAS's gross income per doctor and quarter, before the practice's costs; the average is weighted by the number of doctors in each specialty.",
                "Many rows of the source are inconsistent (a mean income outside the specialty's minimum–maximum range, a mean of 0 with doctors, or text in a number cell). A county's average income is published only when every specialty with doctors has a mean inside its range (within max(1 leu, 0.5 %), taken as rounding); otherwise only its doctor count is published and the problem is in the update report. The national average needs every house to pass.",
                "The national house AOPSNAJ is not a county: its doctors are in the national value only.",
                "A table that repeats the previous quarter's in every row (the reduced-hours table for 2023 Q3 repeats 2023 Q2) is taken as a copy and not published; single rows repeated from the previous quarter are published and reported.",
                "Tables with counties start in 2023 Q2; earlier tables (2021 Q1 – 2023 Q1) give specialties for the whole country only and are not read.",
                "A quarter (\"2026-Q2\") stands for the doctors paid for activity in that quarter and their income for it.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The outpatient clinical income tables (both programmes; the national-only ones are recognised when read).</summary>
    public static bool IsIncomeTable(CkanResource resource) =>
        NameNormalizer.Key(resource.Name).StartsWith("VENITURI MEDICI AMB", StringComparison.Ordinal);

    /// <summary>The working programme from a resource name or title ("7 ore si peste" or "redus"), or null.</summary>
    public static Programme? ProgrammeOf(string text)
    {
        var key = NameNormalizer.Key(text);
        var fullDay = key.Contains("7 ORE", StringComparison.Ordinal);
        var reduced = key.Contains("REDUS", StringComparison.Ordinal);
        return fullDay == reduced ? null : fullDay ? Programme.FullDay : Programme.Reduced;
    }

    /// <summary>One specialty of one house: doctors and the minimum, mean and maximum income (null when not a number).</summary>
    public sealed record IncomeGroup(string Specialty, double Doctors, double? Min, double? Mean, double? Max);

    /// <summary>One house's row.</summary>
    public sealed record IncomeRow(string Name, IReadOnlyList<IncomeGroup> Groups);

    /// <summary>A table's house rows and its total row's doctor count (null when there is none).</summary>
    public sealed record IncomeTable(IReadOnlyList<IncomeRow> Rows, double? TotalDoctors);

    /// <summary>Reads one per-county table (rows as <see cref="XlsReader"/> returns them). Public for tests.</summary>
    public static IncomeTable ReadTable(IReadOnlyList<string[]> rows, string period, IssueLog issues)
    {
        var header = HeaderRow(rows);
        if (header < 0 || header + 1 >= rows.Count)
        {
            throw new InvalidDataException($"Outpatient income table {period}: no header row with 'Casa de Asigurări de Sănătate'.");
        }

        var labels = rows[header + 1].Select(NameNormalizer.Key).ToArray();
        string Label(int i) => i < labels.Length ? labels[i] : "";
        var groups = Enumerable.Range(0, labels.Length).Where(i => Label(i).StartsWith("NR MEDICI", StringComparison.Ordinal)).ToList();
        if (groups.Count == 0 || groups.Any(c => !Label(c + 1).Contains("MINIM", StringComparison.Ordinal) ||
                                                 !Label(c + 2).Contains("MEDIU", StringComparison.Ordinal) ||
                                                 !Label(c + 3).Contains("MAXIM", StringComparison.Ordinal)))
        {
            throw new InvalidDataException($"Outpatient income table {period}: not every 'Nr. medici' column is followed by minimum, mean and maximum income.");
        }

        var specialties = groups.Select(c => c < rows[header].Length ? rows[header][c].Trim() : "").ToList();
        var result = new List<IncomeRow>();
        double? totalDoctors = null;
        foreach (var row in rows.Skip(header + 2))
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            var first = NameNormalizer.Key(Cell(0));
            var name = Cell(1);
            if (first == "TOTAL" || NameNormalizer.Key(name) == "TOTAL")
            {
                var totals = groups.Select(c => Number(Cell(c))).ToList();
                totalDoctors = totals.All(t => t is not null) ? totals.Sum() : null;
                continue;
            }

            if (!int.TryParse(first, NumberStyles.None, CultureInfo.InvariantCulture, out _) || name.Length == 0)
            {
                continue;
            }

            var doctors = groups.Select(c => Number(Cell(c))).ToList();
            if (doctors.Any(d => d is null || d != Math.Floor(d.Value)))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"'{name}': a doctor count is not a whole number; row not read.", period);
                continue;
            }

            result.Add(new IncomeRow(name, groups.Select((c, i) =>
                new IncomeGroup(specialties[i], doctors[i]!.Value, Number(Cell(c + 1)), Number(Cell(c + 2)), Number(Cell(c + 3)))).ToList()));
        }

        return new IncomeTable(result, totalDoctors);
    }

    /// <summary>
    /// County and national observations of one table. A house with a specialty whose mean income is missing, 0 or outside
    /// its minimum–maximum range keeps its doctor count but gets no average income (nor does the country). Public for tests.
    /// </summary>
    public static List<Observation> Observations(IncomeTable table, IncomeTable? previous, Programme programme, string period, BuildContext context)
    {
        var (doctorsId, incomeId) = programme == Programme.FullDay ? (DoctorsFullDay.Id, MeanIncomeFullDay.Id) : (DoctorsReduced.Id, MeanIncomeReduced.Id);
        var label = Label(programme);
        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        double nationalDoctors = 0, nationalIncome = 0;
        var nationalComplete = true;
        var nationalIncomeComplete = true;
        var rounding = 0;
        var houseWithoutData = new List<string>();
        foreach (var row in table.Rows)
        {
            context.RowsRead++;
            var withDoctors = row.Groups.Where(g => g.Doctors > 0).ToList();
            var doctors = withDoctors.Sum(g => g.Doctors);
            var problems = withDoctors.Where(g => Check(g) == RangeCheck.Outside).ToList();
            rounding += withDoctors.Count(g => Check(g) == RangeCheck.Rounding);
            if (problems.Count > 0)
            {
                nationalIncomeComplete = false;
                context.Issues.Warning(IssueCodes.ValueOutOfRange,
                    $"'{row.Name}' ({label}): for {problems.Count} specialties the mean income is missing, 0 or outside the minimum–maximum range ({string.Join("; ", problems.Take(3).Select(Describe))}{(problems.Count > 3 ? "; …" : "")}); the doctor count is published, the average income is not.",
                    period);
            }

            if (previous?.Rows.FirstOrDefault(p => NameNormalizer.Key(p.Name) == NameNormalizer.Key(row.Name)) is { } before &&
                doctors > 0 && before.Groups.SequenceEqual(row.Groups))
            {
                context.Issues.Info(IssueCodes.ValueOutOfRange, $"'{row.Name}' ({label}): same doctors and incomes in every specialty as the previous table (possibly copied in the source); published as given.", period);
            }

            var income = problems.Count == 0 ? withDoctors.Sum(g => g.Doctors * g.Mean!.Value) : 0;
            if (NameNormalizer.Key(row.Name) == CnasOutpatientDoctorsBuilder.NonCountyHouse)
            {
                if (doctors == 0)
                {
                    houseWithoutData.Add(row.Name);
                }

                nationalDoctors += doctors;
                nationalIncome += income;
                continue;
            }

            if (CountySeries.MatchCounty(context, row.Name, period) is not { } id)
            {
                nationalComplete = false;
                continue;
            }

            if (!seen.Add(id))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate row for {id} ('{row.Name}', {label}).", period);
                continue;
            }

            // Summed only once the row is known not to repeat a county: a duplicate row is reported and left out of the
            // national total too.
            nationalDoctors += doctors;
            nationalIncome += income;

            result.Add(new Observation(doctorsId, id, period, doctors));
            if (doctors > 0 && problems.Count == 0)
            {
                result.Add(new Observation(incomeId, id, period, Math.Round(income / doctors, 2)));
            }
        }

        if (rounding > 0)
        {
            context.Issues.Info(IssueCodes.ValueOutOfRange, $"{label}: {rounding} specialty means lie just outside their minimum–maximum range (within max(1 leu, 0.5 %)); taken as rounding and used.", period);
        }

        if (houseWithoutData.Count > 0)
        {
            context.Issues.Info(IssueCodes.SourceMissingResource, $"{string.Join(", ", houseWithoutData)} reported no {label} (no data sent); the national value leaves them out.", period);
        }

        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        if (seen.Count < counties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {seen.Count} of {counties} counties in the {label} table.", period);
        }

        if (!nationalComplete)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Some rows of the {label} table were left out; no national value.", period);
            return result;
        }

        if (table.TotalDoctors is { } tableTotal && Math.Abs(tableTotal - nationalDoctors) > 0.5)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture, $"{label}: the houses add up to {nationalDoctors:N0} doctors, CNAS's total row says {tableTotal:N0} (sum published)."), period);
        }

        result.Add(new Observation(doctorsId, country, period, nationalDoctors));
        if (nationalDoctors > 0 && nationalIncomeComplete)
        {
            result.Add(new Observation(incomeId, country, period, Math.Round(nationalIncome / nationalDoctors, 2)));
        }

        return result;
    }

    /// <summary>True when a table repeats the previous one row for row (same houses, doctors and incomes). Public for tests.</summary>
    public static bool IsCopy(IncomeTable table, IncomeTable previous) =>
        table.Rows.Count == previous.Rows.Count &&
        table.Rows.Zip(previous.Rows).All(p => NameNormalizer.Key(p.First.Name) == NameNormalizer.Key(p.Second.Name) && p.First.Groups.SequenceEqual(p.Second.Groups));

    /// <summary>Where a mean income lies against its minimum and maximum.</summary>
    public enum RangeCheck
    {
        Inside,
        Rounding,
        Outside,
    }

    /// <summary>
    /// Inside the minimum–maximum range, just outside it (within max(1 leu, 0.5 %), taken as rounding), or outside it; a
    /// missing number or a mean of 0 or less counts as outside.
    /// </summary>
    public static RangeCheck InRange(double? min, double? mean, double? max)
    {
        if (min is not { } low || mean is not { } m || max is not { } high || m <= 0)
        {
            return RangeCheck.Outside;
        }

        var outside = Math.Max(0, Math.Max(low - m, m - high));
        return outside == 0 ? RangeCheck.Inside
            : outside <= Math.Max(1, RoundingTolerance * m) ? RangeCheck.Rounding
            : RangeCheck.Outside;
    }

    private static RangeCheck Check(IncomeGroup group) => InRange(group.Min, group.Mean, group.Max);

    private static string Describe(IncomeGroup g) =>
        string.Create(CultureInfo.InvariantCulture, $"{g.Specialty}: {g.Doctors} doctors, min {Show(g.Min)}, mean {Show(g.Mean)}, max {Show(g.Max)}");

    private static string Show(double? value) => value?.ToString("0.##", CultureInfo.InvariantCulture) ?? "not a number";

    private static string Label(Programme programme) => programme == Programme.FullDay ? "7 hours or more" : "reduced hours";

    /// <summary>The header row: "Casa de Asigurări de Sănătate" in the second column. -1 for a national-only table.</summary>
    public static int HeaderRow(IReadOnlyList<string[]> rows)
    {
        for (var r = 0; r < Math.Min(rows.Count, 12); r++)
        {
            if (rows[r].Length > 1 && NameNormalizer.Key(rows[r][1]).StartsWith("CASA DE ASIGURARI", StringComparison.Ordinal))
            {
                return r;
            }
        }

        return -1;
    }

    /// <summary>The quarter in the table's title ("… ÎN TRIMESTRUL II 2026") as "2026-Q2", or null.</summary>
    public static string? TitleQuarter(IReadOnlyList<string[]> rows)
    {
        foreach (var cell in rows.Take(4).SelectMany(r => r))
        {
            if (TitleRegex().Match(NameNormalizer.Key(cell)) is { Success: true } m)
            {
                var quarter = m.Groups["q"].Value switch { "I" => 1, "II" => 2, "III" => 3, _ => 4 };
                return string.Create(CultureInfo.InvariantCulture, $"{m.Groups["year"].Value}-Q{quarter}");
            }
        }

        return null;
    }

    private static double? Number(string cell) =>
        Numbers.TryParseFinite(cell, out var value) && value >= 0 ? value : null;

    [GeneratedRegex(@"\bTRIMESTRUL (?<q>IV|III|II|I) (?<year>20\d{2})\b")]
    private static partial Regex TitleRegex();
}
