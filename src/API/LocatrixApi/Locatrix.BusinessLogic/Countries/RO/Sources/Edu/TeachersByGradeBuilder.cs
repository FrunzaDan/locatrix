using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>
/// Teachers in pre-university education by didactic grade and county, from the Ministry of Education's tables on
/// data.gov.ro (CC BY 4.0, checked 2026-12-04): school years 2020–2021 (active employment contracts on 18.08.2021, one
/// number per county and grade), 2024–2025 and 2025–2026 (the same by age, 18–90). Every table has one row per county code
/// ("AB", "B" for Bucharest) and grade ("Grad I", "Grad II", "Definitiv", "Debutant", "Fara Pregatire"); the age columns are
/// added up, and the table's own "TOTAL" rows (2020–2021, 2024–2025) give the national value. The Ministry's packages
/// describe the unit as teachers ("cadre didactice"); the 2021 package says "contracte de muncă active" (active employment
/// contracts), so one person with two contracts may count twice. Other school years' packages (2019–2020: every contract
/// since 2013) have another layout and are not read.
/// </summary>
public sealed class TeachersByGradeBuilder : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    /// <summary>
    /// A county's teachers do not change by more than a third from one school year read to the next (ADR-0055 amendment):
    /// Dolj 2025–2026 has 4,296 against 6,166 a year before (×1.44; research 2026-12-17, services.md §5), likely an
    /// incomplete submission the Ministry does not flag. The largest other step is ×1.29 (Ilfov, across the years not read).
    /// Reported, never corrected; <c>ro-pupils-per-teacher-county</c> inherits it.
    /// </summary>
    public DatasetChecks Checks => new(DatasetId, [], [], [], [],
        DraftIndicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal),
        [new StepCheck(GeoLevels.Nuts3, StepFactor, [Total.Id], null, IssueSeverity.Warning)]);

    /// <summary>The largest change of a county's teachers from one school year read to the next that passes unreported.</summary>
    public const double StepFactor = 1.35;

    /// <summary>The packages read: id and the school year (period) each describes, checked against its title and notes.</summary>
    public static IReadOnlyList<(string Package, string Period)> Packages { get; } =
    [
        ("numarul-de-cadre-didactice-per-grad-cu-contracte-de-munca-active-la-18-08-2021", "2020-2021"),
        ("cadre_didactice_24-25", "2024-2025"),
        ("numar-cadre-didactice-preuniversitar-per-grad-didactic-in-anul-scolar-2025-2026", "2025-2026"),
    ];

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Country];

    /// <summary>The grades as the tables name them (as normalised keys), with their indicator.</summary>
    public static IReadOnlyList<(string Key, IndicatorDefinition Indicator)> Grades { get; } =
    [
        ("GRAD I", Grade("grade_i", "Teachers with didactic grade I", "with didactic grade I (\"grad didactic I\")")),
        ("GRAD II", Grade("grade_ii", "Teachers with didactic grade II", "with didactic grade II (\"grad didactic II\")")),
        ("DEFINITIV", Grade("permanent", "Teachers with permanent status (definitivat)", "with permanent status without a didactic grade (\"definitivat\")")),
        ("DEBUTANT", Grade("beginners", "Beginner teachers (debutanți)", "who are beginners (\"debutant\")")),
        ("FARA PREGATIRE", Grade("untrained", "Teachers without teacher training", "without teacher training (\"fără pregătire\")") with { Direction = IndicatorDirection.LowerIsBetter }),
    ];

    public static readonly IndicatorDefinition Total = new(
        "teachers", "Teachers in pre-university education",
        "Teachers in pre-university education, the sum of the five grades the Ministry of Education's table gives (computed by Clar; the national value is the Ministry's own total row where the table has one).",
        "teachers", Aggregation.Sum, 0, Derived);

    public string DatasetId => "ro-teachers-by-grade";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Total, .. Grades.Select(g => g.Indicator)];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    private static IndicatorDefinition Grade(string id, string name, string words) => new(
        $"teachers_{id}", name,
        $"Teachers in pre-university education {words}, as the Ministry of Education counts them in the school year.",
        "teachers", Aggregation.Sum, 0, Derived);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        foreach (var (name, period) in Packages)
        {
            var package = await ckan.PackageShowAsync(name, ct);
            CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
            if (SchoolYear.Of(package.Title) is { } titled && titled != period)
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"{name}: the title names the school year {titled}, not {period}; not read.", name);
                continue;
            }

            var resource = package.Resources.FirstOrDefault(r => Path.GetExtension(Uri.UnescapeDataString(r.Url)).Equals(".xlsx", StringComparison.OrdinalIgnoreCase));
            if (resource is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingResource, $"{name} has no .xlsx resource; not read.", name);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceRegistry.EduTeachers.Id, resource.Url, ct);
            urls.Add(resource.Url);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            updated = string.CompareOrdinal(package.MetadataModified, updated) > 0 ? package.MetadataModified : updated;
            var sheet = XlsReader.ReadSheets(file.ReadAllBytes())[0];
            observations.AddRange(ReadTable(sheet.Rows, period, context));
        }

        if (observations.Count == 0)
        {
            throw new InvalidDataException("No teacher table read from the Ministry of Education's packages.");
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Teachers by didactic grade and county (Ministry of Education)",
            "Teachers in pre-university education by didactic grade, by county, for the school years the Ministry of Education publishes on data.gov.ro (2020–2021, 2024–2025, 2025–2026).",
            Categories.Education, ["education", "teachers", "county", "school year"],
            [SourceRegistry.EduTeachers.Id], TemporalResolution.Annual, "Yearly (school years 2020–2021, 2024–2025, 2025–2026; none for the years between)",
            DraftIndicators, urls, retrievedAt, updated?[..10],
            [
                "Periods are school years (\"2024-2025\"). The 2020–2021 table is the number of active employment contracts on 18.08.2021; the later two are the numbers of teachers in February 2025 and February 2026 (file names). A search of data.gov.ro (2026-12-04) found no table for 2021–2022 to 2023–2024; 2019–2020 lists every contract since 2013 and is not read.",
                "Teachers are counted by didactic grade: grade I and II, permanent (definitivat) without a grade, beginner (debutant) and without teacher training. The 2024–2025 and 2025–2026 tables also split them by age (18–90); the ages are added up here.",
                "County values are the sums of the age columns of each grade row (computed by Clar). The national value is the Ministry's own total row where the table has one (2020–2021, 2024–2025; the update report compares it with the sum of the counties); the 2025–2026 table has none, so the national value is the sum of the counties.",
                "Pupils per teacher per county are in the dataset \"Pupils per teacher per county\" (kindergarten and pre-university pupils of INS over these teachers, with INS's year label matched to the school year); the Ministry's table does not name the levels it covers and counts employment contracts in 2020–2021, so read that ratio as a rough figure only.",
                "Counts; fewer teachers without training is better, the other teaching grades are neither better nor worse.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Reads one table (rows as <see cref="XlsReader"/> returns them): the header row with "Judet" and "Grad Didactic", an
    /// optional row of ages, then rows of county code, grade, and either one total or one number per age. Returns the county
    /// values per grade and in total, and the national values. Public for tests.
    /// </summary>
    public static List<Observation> ReadTable(IReadOnlyList<string[]> rows, string period, BuildContext context)
    {
        var header = -1;
        for (var r = 0; r < Math.Min(rows.Count, 10); r++)
        {
            if (rows[r].Length > 1 && NameNormalizer.Key(rows[r][0]) == "JUDET" && NameNormalizer.Key(rows[r][1]) == "GRAD DIDACTIC")
            {
                header = r;
                break;
            }
        }

        // The tables put the age numbers in the row below the header (2024–2025), in the row above (2025–2026) or have a single total column (2020–2021).
        if (header < 0)
        {
            throw new InvalidDataException($"Teachers {period}: header 'Judeţ / Grad Didactic' not found.");
        }

        var valueColumns = ValueColumns(rows, header);
        if (valueColumns.Count == 0)
        {
            throw new InvalidDataException($"Teachers {period}: no value columns (ages or total) found.");
        }

        var counties = context.Geography.Matcher.Entities.Where(e => e.Level == GeoLevels.Nuts3).ToList();
        var counts = new Dictionary<(string Geo, string Grade), double>();
        var national = new Dictionary<string, double>(StringComparer.Ordinal);
        double? nationalAll = null;
        var unknownGrades = new SortedSet<string>(StringComparer.Ordinal);
        var nonFinite = 0;
        foreach (var row in rows.Skip(header + 1))
        {
            var code = row.Length > 0 ? row[0].Trim().ToUpperInvariant() : "";
            var grade = row.Length > 1 ? NameNormalizer.Key(row[1]) : "";
            if (code.Length == 0 || NameNormalizer.Key(code) == "TABEL")
            {
                continue;
            }

            context.RowsRead++;
            var value = valueColumns.Sum(c => c < row.Length && Numbers.TryParseFinite(row[c], out var v) ? v : 0);
            nonFinite += valueColumns.Count(c => c < row.Length && Numbers.IsNonFinite(row[c]));
            if (code == "TOTAL")
            {
                if (grade.Length == 0)
                {
                    nationalAll = value;
                }
                else if (Grades.Any(g => g.Key == grade))
                {
                    national[grade] = value;
                }

                continue;
            }

            if (!CnasContractedProvidersBuilder.Houses.TryGetValue(code, out var countyName)
                || CountySeries.MatchCounty(context, countyName, period) is not { } countyId)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"Teachers {period}: county code '{code}' matches no county; its row is left out.", period);
                continue;
            }

            var county = (Id: countyId, Name: countyName);

            if (!Grades.Any(g => g.Key == grade))
            {
                unknownGrades.Add(row.Length > 1 ? row[1].Trim() : "");
                continue;
            }

            counts[(county.Id, grade)] = counts.GetValueOrDefault((county.Id, grade)) + value;
        }

        if (unknownGrades.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"Teachers {period}: grades not read: {string.Join(", ", unknownGrades.Select(g => $"'{g}'"))}.", period);
        }

        if (nonFinite > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"Teachers {period}: {nonFinite} cells are not finite numbers (NaN or infinity); counted as 0, like a blank cell.", period);
        }

        var result = new List<Observation>();
        foreach (var county in counties.OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            if (Grades.Any(g => !counts.ContainsKey((county.Id, g.Key))))
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"Teachers {period}: {county.Name} has no row for every grade; no value.", county.Id);
                continue;
            }

            foreach (var (key, indicator) in Grades)
            {
                result.Add(new Observation(indicator.Id, county.Id, period, counts[(county.Id, key)]));
            }

            result.Add(new Observation(Total.Id, county.Id, period, Grades.Sum(g => counts[(county.Id, g.Key)])));
        }

        var country = context.Geography.CountryCode;
        foreach (var (key, indicator) in Grades)
        {
            AddNational(indicator.Id, national.TryGetValue(key, out var n) ? n : null);
        }

        AddNational(Total.Id, nationalAll ?? (Grades.All(g => national.ContainsKey(g.Key)) ? Grades.Sum(g => national[g.Key]) : null));
        foreach (var indicator in DraftIndicatorIds())
        {
            CountySeries.CheckNationalTotal(result, indicator, country, period, context.Issues);
        }

        return result;

        void AddNational(string indicator, double? value)
        {
            var sum = result.Where(o => o.IndicatorId == indicator && o.GeoId != country).Sum(o => o.Value);
            result.Add(new Observation(indicator, country, period, value ?? sum));
        }
    }

    private static IEnumerable<string> DraftIndicatorIds() => DraftIndicators.Select(i => i.Id);

    /// <summary>
    /// The columns to add up: the age columns (an integer between 15 and 100 in the row above or below the header), or the
    /// third column when it is a total ("TOTAL GENERAL" or "TOTAL").
    /// </summary>
    public static List<int> ValueColumns(IReadOnlyList<string[]> rows, int header)
    {
        var head = rows[header];
        foreach (var r in new[] { header - 1, header + 1, header })
        {
            if (r < 0 || r >= rows.Count)
            {
                continue;
            }

            var ages = Enumerable.Range(2, Math.Max(0, rows[r].Length - 2))
                .Where(c => int.TryParse(rows[r][c], NumberStyles.Integer, CultureInfo.InvariantCulture, out var age) && age is >= 15 and <= 100).ToList();
            if (ages.Count >= 10)
            {
                return ages;
            }
        }

        return head.Length > 2 && NameNormalizer.Key(head[2]).StartsWith("TOTAL", StringComparison.Ordinal) ? [2] : [];
    }
}
