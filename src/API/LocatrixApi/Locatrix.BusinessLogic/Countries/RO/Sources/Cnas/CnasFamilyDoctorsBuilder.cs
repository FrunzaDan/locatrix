using System.Globalization;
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
/// Family doctors under contract with the health insurance houses and their average gross income, per county and
/// quarter, from CNAS's quarterly income tables on data.gov.ro ("Veniturile medicilor de familie tr I 2021", "Venituri
/// medici de medicina primara[, pe judete] in trim II 2022", "… -trim II 2026"). Verified layouts (2021 Q1 – 2026 Q2):
/// a header row with "Judet" or "CAS" in the second column and one group of columns per class of enrolled insured persons
/// ("Sub 500 asigurati" … "PESTE 4000" or "PESTE 4500"), a row below with "Nr. Medici", minimum, mean ("mediu"), from
/// 2022 Q4 the class's total income, and maximum income per doctor and quarter; 43 numbered rows (41 counties, Bucharest,
/// and the national house AOPSNAJ, "OPSNAJ" in 2021); a TOTAL row (none in 2022 Q1); footnotes. Some quarters also have
/// a national-only table (classes as rows), which has no county and is not read.
/// </summary>
public sealed class CnasFamilyDoctorsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public static readonly IndicatorDefinition Doctors = new(
        "family_doctors_full_quarter", "Family doctors paid for the whole quarter (CNAS)",
        "Family doctors under contract with the county health insurance house who were paid for the whole quarter (CNAS's footnote: only they are classified), summed over the classes of list size.",
        "doctors", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition MeanIncome = new(
        "family_doctor_mean_income", "Average gross income per family doctor per quarter (CNAS)",
        "Average gross income per family doctor and quarter, computed at the guaranteed value of the points, over the doctors paid for the whole quarter. Computed by Clar from CNAS's mean income and number of doctors in each class of list size.",
        "lei per quarter", Aggregation.None, 0, [],
        "Σ (doctors in a list-size class × the class's mean income) ÷ Σ doctors");

    public string DatasetId => "ro-cnas-family-doctors";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Doctors, MeanIncome];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(CnasOutpatientDoctorsBuilder.Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);

        // Quarter → county rows (as read) of the first per-county table found for it.
        var tables = new SortedDictionary<string, FamilyDoctorTable>(StringComparer.Ordinal);
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        var nationalOnly = new List<string>();
        foreach (var resource in package.Resources.Where(IsIncomeTable))
        {
            var period = CnasOutpatientDoctorsBuilder.QuarterOf(resource.Name ?? "") ?? CnasOutpatientDoctorsBuilder.QuarterOf(Uri.UnescapeDataString(resource.Url));
            if (period is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"No quarter in '{resource.Name}'; skipped.", resource.Url);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceRegistry.CnasDoctors.Id, resource.Url, ct);
            var sheet = XlsReader.ReadSheets(file.ReadAllBytes()).FirstOrDefault(s => HeaderRow(s.Rows) >= 0);
            if (sheet is null)
            {
                nationalOnly.Add($"{resource.Name?.Trim()} ({period})");
                continue;
            }

            if (tables.ContainsKey(period))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one per-county table for {period}; '{resource.Name}' skipped.", period);
                continue;
            }

            urls.Add(resource.Url);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            tables[period] = ReadTable(sheet.Rows, period, context.Issues);
        }

        if (tables.Count == 0)
        {
            throw new InvalidDataException($"No per-county family doctor income table read from {CnasOutpatientDoctorsBuilder.Package}.");
        }

        if (nationalOnly.Count > 0)
        {
            context.Issues.Info("source.resource_skipped", $"{nationalOnly.Count} family doctor income tables have no county breakdown (national classes only); not read: {string.Join("; ", nationalOnly)}");
        }

        var observations = new List<Observation>();
        FamilyDoctorTable? previous = null;
        foreach (var (period, table) in tables)
        {
            observations.AddRange(Observations(table, previous, period, context));
            previous = table;
        }

        CnasOutpatientDoctorsBuilder.ReportMissingQuarters(new SortedSet<string>(tables.Keys, StringComparer.Ordinal), context.Issues);
        var draft = new DatasetDraft(
            DatasetId,
            "Family doctors under health insurance contract and their average income, by county",
            "Family doctors under contract with the county health insurance houses who were paid for the whole quarter, and their average gross income per quarter, by county, from the National Health Insurance House (CNAS)'s quarterly tables of family doctors' incomes by list size (how many people are registered with the doctor).",
            Categories.Health, ["health", "family doctors", "primary care", "health insurance", "income", "county", "quarterly"],
            [SourceRegistry.CnasDoctors.Id], TemporalResolution.Quarterly, "Quarterly, published a few months after the quarter",
            DraftIndicators,
            urls, retrievedAt, package.MetadataModified,
            [
                "CNAS puts only the family doctors paid for the whole quarter into its classes of list size, so the count is lower than the number of family doctors under contract (INS's yearly count is in “Medical staff per municipality (UAT)”).",
                "Income is the gross income computed at the guaranteed value of the points (CNAS's wording), before the practice's costs; the average is weighted by the number of doctors in each class of list size.",
                "Some rows of the source are inconsistent (a mean income of 0, or outside the class's minimum–maximum range). A county's average income is published only when every class with doctors has a mean inside its range (within max(1 leu, 0.5 %), taken as rounding); otherwise only its doctor count is published and the problem is in the update report.",
                "The national value is the sum of the 41 county houses and of Bucharest's in every quarter. The national house AOPSNAJ (\"OPSNAJ\" in 2021), for the staff of defence, public order, national security and the judiciary, is in no value: it sent data only in some quarters (about 640 doctors in 2021), so a sum with it would jump.",
                "A county whose house sent no data in a quarter (CNAS prints 0 doctors in every class) has no value for it, and neither has the country. The update report names them.",
                "A quarter (\"2026-Q2\") stands for the quarter as a whole (income) and the doctors paid throughout it.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The family doctor income tables (any layout; the national-only ones are recognised when read).</summary>
    public static bool IsIncomeTable(CkanResource resource)
    {
        var name = NameNormalizer.Key(resource.Name);
        return name.Contains("VENIT", StringComparison.Ordinal) &&
               (name.Contains("MEDICINA PRIMARA", StringComparison.Ordinal) || name.Contains("MEDICILOR DE FAMILIE", StringComparison.Ordinal));
    }

    /// <summary>
    /// One house's row: name, doctors and mean income per class, the table's own total column if any, and each class's
    /// minimum and maximum income (null when not a number).
    /// </summary>
    public sealed record FamilyDoctorRow(string Name, IReadOnlyList<double> Doctors, IReadOnlyList<double> MeanIncome, double? TotalColumn,
        IReadOnlyList<double?>? MinIncome = null, IReadOnlyList<double?>? MaxIncome = null)
    {
        /// <summary>Whether class <paramref name="i"/>'s mean is above 0 and inside its minimum–maximum range (rounding allowed).</summary>
        public bool MeanIsConsistent(int i) =>
            MeanIncome[i] > 0 && (MinIncome is null || MaxIncome is null ||
                                  CnasOutpatientIncomeBuilder.InRange(MinIncome[i], MeanIncome[i], MaxIncome[i]) != CnasOutpatientIncomeBuilder.RangeCheck.Outside);
    }

    /// <summary>A table's house rows and its TOTAL row's doctor count (null when there is none).</summary>
    public sealed record FamilyDoctorTable(IReadOnlyList<FamilyDoctorRow> Rows, double? TotalDoctors);

    /// <summary>Reads one per-county table (rows as <see cref="XlsReader"/> returns them). Public for tests.</summary>
    public static FamilyDoctorTable ReadTable(IReadOnlyList<string[]> rows, string period, IssueLog issues)
    {
        var header = HeaderRow(rows);
        if (header < 0 || header + 1 >= rows.Count)
        {
            throw new InvalidDataException($"Family doctor table {period}: no header row with 'Judet' or 'CAS'.");
        }

        // Each class starts at a "Nr. Medici" column, then the minimum; its mean and maximum are the next columns whose
        // labels say "mediu" and "maxim".
        var labels = rows[header + 1].Select(NameNormalizer.Key).ToArray();
        var doctorColumns = Enumerable.Range(0, labels.Length).Where(i => labels[i].StartsWith("NR MEDICI", StringComparison.Ordinal) && !labels[i].Contains("TOTAL", StringComparison.Ordinal)).ToList();
        int After(int c, string word) => Enumerable.Range(c + 1, Math.Max(0, labels.Length - c - 1)).FirstOrDefault(i => labels[i].Contains(word, StringComparison.Ordinal), -1);
        var meanColumns = doctorColumns.Select(c => After(c, "MEDIU")).ToList();
        var maxColumns = doctorColumns.Select(c => After(c, "MAXIM")).ToList();
        if (doctorColumns.Count == 0 || meanColumns.Any(c => c < 0) || maxColumns.Any(c => c < 0) ||
            doctorColumns.Any(c => c + 1 >= labels.Length || !labels[c + 1].Contains("MIN", StringComparison.Ordinal)))
        {
            throw new InvalidDataException($"Family doctor table {period}: 'Nr. Medici' / 'Venit minim' / 'Venit mediu' / 'Venit maxim' columns not found.");
        }

        var headerLabels = rows[header].Select(NameNormalizer.Key).ToArray();
        var totalColumn = Enumerable.Range(0, Math.Max(headerLabels.Length, labels.Length))
            .FirstOrDefault(i => i > doctorColumns[^1] && IsTotalLabel(i < headerLabels.Length ? headerLabels[i] : "", i < labels.Length ? labels[i] : ""), -1);

        var result = new List<FamilyDoctorRow>();
        double? totalDoctors = null;
        foreach (var row in rows.Skip(header + 2))
        {
            string Cell(int i) => i < row.Length ? row[i].Trim() : "";
            var first = NameNormalizer.Key(Cell(0));
            var name = Cell(1);
            // "TOTAL" in the first column (2022 Q2 on) or, numbered like a house, in the second (2021).
            if (first == "TOTAL" || NameNormalizer.Key(name) == "TOTAL")
            {
                var totals = doctorColumns.Select(c => Number(Cell(c))).ToList();
                totalDoctors = totals.All(t => t is not null) ? totals.Sum() : null;
                continue;
            }

            if (!int.TryParse(first, NumberStyles.None, CultureInfo.InvariantCulture, out _) || name.Length == 0)
            {
                continue;
            }

            var doctors = doctorColumns.Select(c => Number(Cell(c))).ToList();
            var means = meanColumns.Select(c => Number(Cell(c))).ToList();
            if (doctors.Any(d => d is null) || means.Any(m => m is null))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"'{name}': a doctor count or mean income is not a number; row not read.", period);
                continue;
            }

            result.Add(new FamilyDoctorRow(name, doctors.Select(d => d!.Value).ToList(), means.Select(m => m!.Value).ToList(),
                totalColumn >= 0 ? Number(Cell(totalColumn)) : null,
                doctorColumns.Select(c => Number(Cell(c + 1))).ToList(), maxColumns.Select(c => Number(Cell(c))).ToList()));
        }

        return new FamilyDoctorTable(result, totalDoctors);
    }

    /// <summary>
    /// County and national observations of one quarter. A house with doctors in a class whose mean income is 0 keeps its
    /// count but gets no average income (nor does the country). A county without a doctor in any class sent no data: it gets
    /// no value. The country is the sum of the county houses, only when every one has a value; the national house
    /// (AOPSNAJ), which sends data in some quarters only, is compared with CNAS's TOTAL row and is in no value. Public for tests.
    /// </summary>
    public static List<Observation> Observations(FamilyDoctorTable table, FamilyDoctorTable? previous, string period, BuildContext context)
    {
        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        double nationalDoctors = 0, nationalIncome = 0, otherHouseDoctors = 0;
        var nationalComplete = true;
        var nationalIncomeComplete = true;
        var countiesWithoutData = new List<string>();
        foreach (var row in table.Rows)
        {
            context.RowsRead++;
            var doctors = row.Doctors.Sum();
            var nationalHouse = NameNormalizer.Key(row.Name) is CnasOutpatientDoctorsBuilder.NonCountyHouse or "OPSNAJ";
            var inconsistent = Enumerable.Range(0, row.Doctors.Count).Where(i => row.Doctors[i] > 0 && !row.MeanIsConsistent(i)).ToList();
            var withoutIncome = inconsistent.Sum(i => row.Doctors[i]);
            if (withoutIncome > 0)
            {
                var detail = string.Join("; ", inconsistent.Take(3).Select(i => string.Create(CultureInfo.InvariantCulture,
                    $"{row.Doctors[i]} doctors, min {row.MinIncome?[i]?.ToString("0.##", CultureInfo.InvariantCulture) ?? "?"}, mean {row.MeanIncome[i]:0.##}, max {row.MaxIncome?[i]?.ToString("0.##", CultureInfo.InvariantCulture) ?? "?"}")));
                context.Issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture, $"'{row.Name}': {withoutIncome:N0} of {doctors:N0} doctors are in classes whose mean income is 0 or outside the class's minimum–maximum range ({detail}); {(nationalHouse ? "the house is in no value" : "the count is published, the average income is not")}."), period);
            }

            if (row.TotalColumn is { } total && Math.Abs(total - doctors) > 0.5)
            {
                context.Issues.Info(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture, $"'{row.Name}': the classes add up to {doctors:N0} doctors, the table's total column says {total:N0} (classes published)."), period);
            }

            if (previous?.Rows.FirstOrDefault(p => NameNormalizer.Key(p.Name) == NameNormalizer.Key(row.Name)) is { } before &&
                doctors > 0 && before.Doctors.SequenceEqual(row.Doctors) && before.MeanIncome.SequenceEqual(row.MeanIncome))
            {
                context.Issues.Info(IssueCodes.ValueOutOfRange, $"'{row.Name}': same doctors and incomes in every class as the previous quarter (possibly copied in the source); published as given.", period);
            }

            var income = row.Doctors.Zip(row.MeanIncome).Sum(p => p.First * p.Second);
            if (nationalHouse)
            {
                otherHouseDoctors += doctors;
                context.Issues.Info(IssueCodes.SourceMissingResource, string.Create(CultureInfo.InvariantCulture,
                    $"{row.Name} {(doctors == 0 ? "reported no family doctors (no data sent)" : $"reported {doctors:N0} family doctors")}; it is no county house and is in no value."), period);
                continue;
            }

            if (CountySeries.MatchCounty(context, row.Name, period) is not { } id)
            {
                nationalComplete = false;
                continue;
            }

            if (!seen.Add(id))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate row for {id} ('{row.Name}').", period);
                continue;
            }

            // Summed only once the row is known not to repeat a county: a duplicate row is reported and left out of the
            // national total too.
            if (doctors == 0)
            {
                countiesWithoutData.Add($"{id} ('{row.Name}')");
                continue;
            }

            nationalDoctors += doctors;
            nationalIncome += income;
            nationalIncomeComplete &= withoutIncome == 0;

            result.Add(new Observation(Doctors.Id, id, period, doctors));
            if (withoutIncome == 0)
            {
                result.Add(new Observation(MeanIncome.Id, id, period, Math.Round(income / doctors, 2)));
            }
        }

        if (countiesWithoutData.Count > 0)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"{string.Join(", ", countiesWithoutData)}: 0 doctors in every class (no data sent); no value for the county and none for the country.", period);
        }

        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        if (seen.Count < counties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {seen.Count} of {counties} counties in the table.", period);
        }

        if (table.TotalDoctors is { } tableTotal && Math.Abs(tableTotal - nationalDoctors - otherHouseDoctors) > 0.5)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture, $"All the houses add up to {nationalDoctors + otherHouseDoctors:N0} doctors, CNAS's TOTAL row says {tableTotal:N0}."), period);
        }

        if (!nationalComplete || seen.Count < counties || countiesWithoutData.Count > 0)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, "A county house is missing; no national value for this quarter.", period);
            return result;
        }

        result.Add(new Observation(Doctors.Id, country, period, nationalDoctors));
        if (nationalIncomeComplete)
        {
            result.Add(new Observation(MeanIncome.Id, country, period, Math.Round(nationalIncome / nationalDoctors, 2)));
        }

        return result;
    }

    /// <summary>The header row: "Judet" / "CAS" in the second column. -1 for a national-only table.</summary>
    public static int HeaderRow(IReadOnlyList<string[]> rows)
    {
        for (var r = 0; r < Math.Min(rows.Count, 12); r++)
        {
            if (rows[r].Length > 1 && NameNormalizer.Key(rows[r][1]) is "JUDET" or "CAS" or "JUDETUL")
            {
                return r;
            }
        }

        return -1;
    }

    private static bool IsTotalLabel(string header, string sub) =>
        header is "NR MEDICI TOTAL" or "TOTAL NR MEDICI" or "TOTAL MEDICI" or "MEDICI TOTAL" ||
        sub is "NR MEDICI TOTAL" or "TOTAL NR MEDICI" or "TOTAL MEDICI" or "MEDICI TOTAL";

    private static double? Number(string cell) =>
        Numbers.TryParseFinite(cell, out var value) && value >= 0 ? value : null;
}
