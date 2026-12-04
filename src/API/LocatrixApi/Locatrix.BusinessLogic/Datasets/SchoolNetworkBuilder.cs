using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Datasets;

/// <summary>One education unit of the school network, as read from the source workbook.</summary>
public sealed record SchoolUnit(string SchoolYear, string UnitId, string Siruta, string UnitType, string Status, string Ownership);

/// <summary>
/// Education units per municipality (UAT) from the Ministry of Education's school network ("rețeaua școlară") on
/// data.gov.ro. Each unit carries the SIRUTA code of its locality, which is mapped to its UAT. Only rows whose type
/// is "Unitate de învățământ" (schools, kindergartens, high schools… including attached structures) are counted;
/// clubs, inspectorates and resource centres are not. County and national values are sums of UAT counts.
/// </summary>
public sealed partial class SchoolNetworkBuilder(IRawStore raw) : IDatasetBuilder
{
    private const string Organization = "ministerul-educatiei";
    private const string EducationUnitType = "UNITATE DE INVATAMANT";

    private static readonly string[] RequiredColumns =
        ["An", "Cod SIRUTA unitate", "Cod SIIIR unitate", "Tip unitate", "Statut unitate", "Forma proprietate"];

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    private static readonly IndicatorDefinition Units = new(
        "education_units", "Education units",
        "Schools, kindergartens, high schools and other education units in the school network, including structures attached to another school (public and private).",
        "units", Aggregation.Sum, 0, Derived);

    private static readonly IndicatorDefinition LegalEntities = new(
        "education_units_legal_entities", "Education units with legal personality",
        "Education units that are legal entities (\"PJ\"); attached structures (\"AR\") belong to one of them.",
        "units", Aggregation.Sum, 0, Derived);

    private static readonly IndicatorDefinition Private = new(
        "education_units_private", "Private education units",
        "Education units in private ownership.",
        "units", Aggregation.Sum, 0, Derived);

    public string DatasetId => "ro-school-network";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Units, LegalEntities, Private];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "data-gov-ro", "https://data.gov.ro");
        var packages = await ckan.PackageSearchAsync("retea scolara", $"organization:{Organization}", rows: 50, ct);
        var latest = packages
            .Select(p => (Package: p, Year: SchoolYearOf(p.Name) ?? SchoolYearOf(p.Title)))
            .Where(p => p.Year is not null && p.Package.Resources.Any(IsXlsx))
            .OrderByDescending(p => p.Year, StringComparer.Ordinal)
            .FirstOrDefault();
        if (latest.Package is null)
        {
            throw new InvalidDataException($"No school network package with a school year in its name found for {Organization}.");
        }

        var resource = latest.Package.Resources.First(IsXlsx);
        context.Issues.Info("source.edition", $"Using {latest.Package.Name} (school year {latest.Year}).", resource.Url);
        var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);

        var units = ParseUnits(XlsxReader.ReadFirstSheet(file.ReadAllBytes()), context.Issues);
        context.RowsRead = units.Count;
        var observations = Count(units, context.Geography, context.Issues);
        observations.AddRange(TempoUatPopulationBuilder.DeriveSums(observations, context.Geography, context.Issues));

        var draft = new DatasetDraft(
            DatasetId,
            "School network: education units per municipality (UAT)",
            "Number of education units (schools, kindergartens, high schools and attached structures) in every municipality, town and commune, from the Ministry of Education's school network. County and national values are sums computed by Locatrix.",
            Categories.Education, ["education", "schools", "kindergartens", "uat"],
            [SourceRegistry.SchoolNetwork.Id, SourceRegistry.InsSiruta.Id], TemporalResolution.Snapshot, "Yearly (per school year)",
            DraftIndicators, [resource.Url], file.RetrievedAt, latest.Package.MetadataModified,
            [
                $"data.gov.ro package {latest.Package.Name}, school year {latest.Year}.",
                "Only rows of type \"Unitate de învățământ\" are counted; clubs, sports clubs, inspectorates, teacher-training houses and resource centres are not.",
                "Units are mapped to their UAT through the SIRUTA code of their locality.",
                "A UAT with no unit in the register has the value 0.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Reads education units from the workbook rows; the header row is found by its column names.</summary>
    public static IReadOnlyList<SchoolUnit> ParseUnits(IReadOnlyList<string[]> rows, IssueLog issues)
    {
        var headerIndex = -1;
        for (var i = 0; i < Math.Min(rows.Count, 20) && headerIndex < 0; i++)
        {
            if (rows[i].Any(c => Key(c) == Key("Cod SIRUTA unitate")))
            {
                headerIndex = i;
            }
        }

        if (headerIndex < 0)
        {
            throw new InvalidDataException("School network: header row with 'Cod SIRUTA unitate' not found.");
        }

        var header = rows[headerIndex].Select(Key).ToArray();
        var missing = RequiredColumns.Where(c => !header.Contains(Key(c))).ToList();
        if (missing.Count > 0)
        {
            throw new InvalidDataException($"School network schema changed; missing columns: {string.Join(", ", missing)}");
        }

        int Col(string name) => Array.IndexOf(header, Key(name));
        var (iYear, iSiruta, iId, iType, iStatus, iOwner) =
            (Col("An"), Col("Cod SIRUTA unitate"), Col("Cod SIIIR unitate"), Col("Tip unitate"), Col("Statut unitate"), Col("Forma proprietate"));

        string Cell(string[] row, int index) => index < row.Length ? row[index].Trim() : "";

        var units = new List<SchoolUnit>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(headerIndex + 1))
        {
            if (row.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            var unit = new SchoolUnit(Cell(row, iYear), Cell(row, iId), Cell(row, iSiruta), Cell(row, iType), Cell(row, iStatus), Cell(row, iOwner));
            if (unit.UnitId.Length > 0 && !seen.Add(unit.UnitId))
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"Unit {unit.UnitId} is listed more than once; counted once.");
                continue;
            }

            units.Add(unit);
        }

        return units;
    }

    /// <summary>Counts education units per UAT. Every UAT gets a value (0 when it has no unit in the register).</summary>
    public static List<Observation> Count(IReadOnlyList<SchoolUnit> units, GeographyReference geography, IssueLog issues)
    {
        var educationUnits = units.Where(u => Key(u.UnitType) == EducationUnitType).ToList();
        var years = educationUnits.Select(u => u.SchoolYear).Distinct(StringComparer.Ordinal).ToList();
        if (years.Count != 1 || SchoolYearOf(years[0]) is not { } period)
        {
            throw new InvalidDataException($"School network: expected one school year, found [{string.Join(", ", years)}].");
        }

        var counts = new Dictionary<(string Indicator, string Geo), int>();
        var unmatched = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var unit in educationUnits)
        {
            var uat = geography.MunicipalityOf(unit.Siruta);
            if (uat is null)
            {
                unmatched[unit.Siruta] = unmatched.GetValueOrDefault(unit.Siruta) + 1;
                continue;
            }

            Increment(Units.Id, uat.Id);
            if (Key(unit.Status) == "PJ")
            {
                Increment(LegalEntities.Id, uat.Id);
            }

            if (Key(unit.Ownership) == "PRIVATA")
            {
                Increment(Private.Id, uat.Id);
            }
        }

        foreach (var (siruta, n) in unmatched)
        {
            issues.Warning(IssueCodes.GeoUnmatched, $"{n} unit(s) with SIRUTA code '{siruta}' match no UAT in the SIRUTA edition; not counted.");
        }

        issues.Info("schools.summary",
            $"{educationUnits.Count} education units ({units.Count - educationUnits.Count} other rows not counted), {unmatched.Values.Sum()} unmatched.");

        var observations = new List<Observation>();
        foreach (var uat in geography.AtLevel(GeoLevels.Lau))
        {
            foreach (var indicator in new[] { Units, LegalEntities, Private })
            {
                observations.Add(new Observation(indicator.Id, uat.Id, period, counts.GetValueOrDefault((indicator.Id, uat.Id))));
            }
        }

        return observations;

        void Increment(string indicator, string geo) => counts[(indicator, geo)] = counts.GetValueOrDefault((indicator, geo)) + 1;
    }

    /// <summary>"retea-scolara-2025-2026" / "2025-2026" → "2025-2026"; consecutive years only.</summary>
    public static string? SchoolYearOf(string? text)
    {
        if (text is null)
        {
            return null;
        }

        foreach (Match m in SchoolYearRegex().Matches(text))
        {
            var start = int.Parse(m.Groups["start"].Value, CultureInfo.InvariantCulture);
            var end = int.Parse(m.Groups["end"].Value, CultureInfo.InvariantCulture);
            if (end == start + 1)
            {
                return string.Create(CultureInfo.InvariantCulture, $"{start}-{end}");
            }
        }

        return null;
    }

    private static bool IsXlsx(CkanResource r) =>
        string.Equals(r.Format, "XLSX", StringComparison.OrdinalIgnoreCase)
        || r.Url.EndsWith(".xlsx", StringComparison.OrdinalIgnoreCase);

    private static string Key(string text) => NameNormalizer.Key(text);

    [GeneratedRegex(@"(?<start>20\d{2})\s*[-_/]\s*(?<end>20\d{2})")]
    private static partial Regex SchoolYearRegex();
}
