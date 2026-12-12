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
/// Doctors of clinical specialties under contract in outpatient specialty care, per county health insurance house (CAS),
/// from CNAS's quarterly workbooks on data.gov.ro ("Nr. medici ambulatoriu pe CAS la DD.MM.YYYY" and older names).
/// Verified layout (2021 Q1 – 2026 Q2): one sheet; a header row "Specialisti | Primari | TOTAL"; 43 numbered rows (41
/// counties without diacritics, "BISTRITA", "CARAS", "BUCURESTI", and AOPSNAJ, the health insurance house of the defence,
/// public order, national security and judiciary staff, which is not a county); a "TOTAL" row; footnotes.
/// </summary>
public sealed partial class CnasOutpatientDoctorsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string Package = "date-statistice-cnas";

    /// <summary>The national health insurance house of the defence, public order, national security and judiciary staff.</summary>
    public const string NonCountyHouse = "AOPSNAJ";

    public static readonly IndicatorDefinition Doctors = new(
        "outpatient_doctors", "Outpatient specialist doctors (CNAS contract)",
        "Doctors of clinical specialties working in outpatient specialty practices under contract with the county health insurance house (CAS) at the end of the quarter, counted as persons. Family doctors, hospital-only doctors and doctors without a CAS contract are not included.",
        "doctors", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Specialists = new(
        "outpatient_doctors_specialist", "Outpatient doctors with the grade of specialist",
        "Of those, doctors with the professional grade \"medic specialist\".",
        "doctors", Aggregation.Sum, 0, []);

    public static readonly IndicatorDefinition Senior = new(
        "outpatient_doctors_senior", "Outpatient doctors with the grade of senior specialist (primar)",
        "Of those, doctors with the higher professional grade \"medic primar\".",
        "doctors", Aggregation.Sum, 0, []);

    public string DatasetId => "ro-cnas-outpatient-doctors";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Doctors, Specialists, Senior];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(Package, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);

        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        var periods = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var resource in package.Resources.Where(IsCountyTable))
        {
            var period = QuarterOf(resource.Name ?? "") ?? QuarterOf(Uri.UnescapeDataString(resource.Url));
            if (period is null)
            {
                context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"No quarter-end date in '{resource.Name}'; skipped.", resource.Url);
                continue;
            }

            if (!periods.Add(period))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"More than one table for {period}; '{resource.Name}' skipped.", period);
                continue;
            }

            var file = await context.Raw.GetAsync(SourceRegistry.CnasDoctors.Id, resource.Url, ct);
            urls.Add(resource.Url);
            retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
            observations.AddRange(ParseTable(XlsReader.ReadSheets(file.ReadAllBytes())[0].Rows, period, context));
        }

        if (observations.Count == 0)
        {
            throw new InvalidDataException($"No doctors-per-CAS table read from {Package}.");
        }

        ReportMissingQuarters(periods, context.Issues);
        var draft = new DatasetDraft(
            DatasetId,
            "Outpatient specialist doctors under health insurance contract, by county",
            "Doctors of clinical specialties working in outpatient specialty care under contract with the county health insurance houses, at the end of each quarter, by county, from the National Health Insurance House (CNAS).",
            Categories.Health, ["health", "doctors", "outpatient care", "health insurance", "county", "quarterly"],
            [SourceRegistry.CnasDoctors.Id], TemporalResolution.Quarterly, "Quarterly, published about three months after the quarter",
            DraftIndicators,
            urls, retrievedAt, package.MetadataModified,
            [
                "Each county health insurance house (CAS) is published as its county; the Bucharest house as Bucharest.",
                "The house of the defence, public order, national security and judiciary staff (AOPSNAJ) is national, not a county: its doctors are in the national total only, so the counties add up to less than the national value.",
                "Doctors are counted as persons per house, as the source states; the national value is CNAS's TOTAL row.",
                "A quarter (\"2026-Q2\") stands for the count on its last day (30 June 2026).",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The per-county workbooks: doctors per county or per CAS, not per specialty, not incomes.</summary>
    public static bool IsCountyTable(CkanResource resource)
    {
        var name = NameNormalizer.Key(resource.Name);
        return name.Contains("MEDICI", StringComparison.Ordinal) &&
               !name.Contains("VENIT", StringComparison.Ordinal) &&
               !name.Contains("SPECIALITATI", StringComparison.Ordinal) &&
               (name.Contains("JUDETE", StringComparison.Ordinal) || name.Contains("CASE DE ASIGURARI", StringComparison.Ordinal) ||
                name.Contains("PE CAS", StringComparison.Ordinal));
    }

    /// <summary>"…la 30.06.2026.xlsx" → "2026-Q2"; "…tr II 2021" → "2021-Q2"; anything else → null.</summary>
    public static string? QuarterOf(string text)
    {
        if (DateRegex().Match(text) is { Success: true } date)
        {
            var month = int.Parse(date.Groups["month"].Value, CultureInfo.InvariantCulture);
            return month is 3 or 6 or 9 or 12
                ? string.Create(CultureInfo.InvariantCulture, $"{date.Groups["year"].Value}-Q{month / 3}")
                : null;
        }

        if (RomanQuarterRegex().Match(NameNormalizer.Key(text)) is { Success: true } roman)
        {
            var quarter = roman.Groups["q"].Value switch { "I" => 1, "II" => 2, "III" => 3, _ => 4 };
            return string.Create(CultureInfo.InvariantCulture, $"{roman.Groups["year"].Value}-Q{quarter}");
        }

        return null;
    }

    /// <summary>Reads the county rows and the TOTAL row of one table (rows as <see cref="XlsReader"/> returns them). Public for tests.</summary>
    public static List<Observation> ParseTable(IReadOnlyList<string[]> rows, string period, BuildContext context)
    {
        var headerRow = rows.ToList().FindIndex(r => r.Any(c => NameNormalizer.Key(c) == "PRIMARI"));
        if (headerRow < 0)
        {
            throw new InvalidDataException($"CNAS table {period}: header row with 'Primari' not found.");
        }

        var header = rows[headerRow].Select(NameNormalizer.Key).ToArray();
        var columns = new[]
        {
            (Indicator: Specialists, Index: Array.FindIndex(header, h => h.StartsWith("SPEC", StringComparison.Ordinal))),
            (Indicator: Senior, Index: Array.IndexOf(header, "PRIMARI")),
            (Indicator: Doctors, Index: Array.IndexOf(header, "TOTAL")),
        };
        if (columns.Any(c => c.Index < 0))
        {
            throw new InvalidDataException($"CNAS table {period}: columns Specialisti/Primari/TOTAL not found. Header: {string.Join(" | ", header)}");
        }

        var country = context.Geography.CountryCode;
        var result = new List<Observation>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        double outsideCounties = 0;
        foreach (var row in rows.Skip(headerRow + 1))
        {
            var first = row.Length > 0 ? NameNormalizer.Key(row[0]) : "";
            var name = row.Length > 1 ? row[1].Trim() : "";
            string? geoId;
            if (first.StartsWith("TOTAL", StringComparison.Ordinal))
            {
                geoId = country;
            }
            else if (name.Length > 0 && int.TryParse(first, NumberStyles.None, CultureInfo.InvariantCulture, out _))
            {
                geoId = NameNormalizer.Key(name) == NonCountyHouse ? null : CountySeries.MatchCounty(context, name, period);
            }
            else
            {
                continue;
            }

            context.RowsRead++;
            var values = columns.Select(c => (c.Indicator, Value: ReadCount(row, c.Index))).ToList();
            if (values.Any(v => v.Value is null))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"Row '{name}{first}' has a cell that is not a count; row not read.", period);
                continue;
            }

            if (NameNormalizer.Key(name) == NonCountyHouse)
            {
                outsideCounties = values.Single(v => v.Indicator == Doctors).Value!.Value;
                context.Issues.Info("geo.not_a_county",
                    string.Create(CultureInfo.InvariantCulture, $"{outsideCounties:N0} doctors under contract with {NonCountyHouse} (the health insurance house of the defence, public order, national security and judiciary staff) are in no county; they count in the national total only."), period);
                continue;
            }

            if (geoId is null)
            {
                continue;
            }

            if (!seen.Add(geoId))
            {
                context.Issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate row for {geoId} ('{name}').", period);
                continue;
            }

            result.AddRange(values.Select(v => new Observation(v.Indicator.Id, geoId, period, v.Value!.Value)));
            if (geoId == country)
            {
                break;
            }
        }

        foreach (var place in result.GroupBy(o => o.GeoId))
        {
            var total = place.Single(o => o.IndicatorId == Doctors.Id).Value;
            var parts = place.Where(o => o.IndicatorId != Doctors.Id).Sum(o => o.Value);
            if (Math.Abs(parts - total) > 0.5)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture, $"{place.Key}: specialists + senior specialists ({parts:N0}) ≠ total ({total:N0})."), period);
            }
        }

        var counties = context.Geography.Matcher.Entities.Count(e => e.Level == GeoLevels.Nuts3);
        var found = seen.Count(id => id != country);
        if (found < counties)
        {
            context.Issues.Warning(IssueCodes.SourceMissingResource, $"Only {found} of {counties} counties in the table.", period);
        }

        if (!seen.Contains(country))
        {
            context.Issues.Warning(IssueCodes.SourceSchemaChanged, "No TOTAL row; no national value.", period);
        }

        // The AOPSNAJ doctors are in the national total but in no county.
        CountySeries.CheckNationalTotal(result, Doctors.Id, country, period, context.Issues, outsideCounties);
        return result;
    }

    private static double? ReadCount(string[] row, int index) =>
        index < row.Length && Numbers.TryParseFinite(row[index].Trim(), out var value) &&
        value >= 0 && value == Math.Floor(value)
            ? value
            : null;

    internal static void ReportMissingQuarters(SortedSet<string> periods, IssueLog issues)
    {
        if (periods.Count < 2)
        {
            return;
        }

        static int Index(string p) => int.Parse(p[..4], CultureInfo.InvariantCulture) * 4 + (p[^1] - '1');
        var missing = new List<string>();
        for (var i = Index(periods.Min!); i <= Index(periods.Max!); i++)
        {
            var period = string.Create(CultureInfo.InvariantCulture, $"{i / 4}-Q{i % 4 + 1}");
            if (!periods.Contains(period))
            {
                missing.Add(period);
            }
        }

        if (missing.Count > 0)
        {
            issues.Info(IssueCodes.SourceMissingPeriod, $"No per-county table on data.gov.ro for {string.Join(", ", missing)}.");
        }
    }

    [GeneratedRegex(@"(?<day>\d{2})\.(?<month>\d{2})\.(?<year>20\d{2})")]
    private static partial Regex DateRegex();

    [GeneratedRegex(@"\bTR(IM)? (?<q>IV|III|II|I) (?<year>20\d{2})\b")]
    private static partial Regex RomanQuarterRegex();
}
