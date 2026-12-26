using System.Globalization;
using System.Text;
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

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Afir;

/// <summary>
/// Contracted projects of the rural development programme PNDR 2014–2020 per UAT, from AFIR's list on data.gov.ro (package
/// <c>date-privind-proiectele-pndr</c>, CC BY 4.0, modified 2023-07-25; read 2026-12-26): one CSV row per application, with
/// the SIRUTA code of its locality, the session it was filed in ("M6.1 - 01/17 - 03.05.2017", whose first word is the
/// measure), its status and its values. Only rows with the status "Contractat" count. The file names no currency; the
/// measures with a fixed grant (15,000 for M6.3, 40,000 for M6.1) show that it is the euro. Beneficiaries, titles,
/// project codes and coordinates are in the file and are never read (ADR-0076). No records are published: they would be people's.
/// </summary>
public sealed partial class AfirProjectsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string PackageName = "date-privind-proiectele-pndr";

    /// <summary>The status of a project with a contract in force or finished.</summary>
    public const string ContractedStatus = "Contractat";

    /// <summary>The columns read, by header; every other column of the file is ignored.</summary>
    private static readonly string[] Columns = ["siruta", "sesiune", "statuscurent", "valoare_contractata", "valoare_platita"];

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Projects = new(
        "rural_projects", "Rural development projects contracted, 2014–2020 programme",
        "Projects with a contract under the National Rural Development Programme 2014–2020 (PNDR) in the municipality, town or commune, as AFIR lists them. Applications under review, refused or terminated are not counted. County and national values are sums of the UATs.",
        "projects", Aggregation.Sum, 0, CountyAndCountry);

    public static readonly IndicatorDefinition Contracted = new IndicatorDefinition(
        "rural_contracted", "Contracted for rural development projects, 2014–2020 programme",
        "The contract values of the rural development projects (PNDR 2014–2020) in the municipality, town or commune, in euro. Signed for several years; not money paid. County and national values are sums of the UATs.",
        "EUR", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Contracted };

    public static readonly IndicatorDefinition Paid = new IndicatorDefinition(
        "rural_paid", "Paid for rural development projects, 2014–2020 programme",
        "What AFIR had paid for these projects (PNDR 2014–2020) by the date of its list, in euro, added up from the start of each project. County and national values are sums of the UATs.",
        "EUR", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Paid };

    /// <summary>The parts of <see cref="Contracted"/> by what the money is for, with the programme's measures of each.</summary>
    public static readonly IReadOnlyList<(IndicatorDefinition Indicator, string[] Measures)> Parts =
    [
        (Part("rural_contracted_farms", "Contracted for farms (rural development 2014–2020)",
            "The part of the contract values that goes to farms: farm investments, young farmers, small farms and protecting farms from disasters (measures 4.1, 5.1, 6.1 and 6.3 of PNDR 2014–2020), in euro."), ["4.1", "5.1", "6.1", "6.3"]),
        (Part("rural_contracted_processing", "Contracted for processing farm products (rural development 2014–2020)",
            "The part of the contract values for processing and selling farm products (measure 4.2 of PNDR 2014–2020), in euro."), ["4.2"]),
        (Part("rural_contracted_businesses", "Contracted for other village businesses (rural development 2014–2020)",
            "The part of the contract values for starting or growing businesses outside farming (measures 6.2 and 6.4 of PNDR 2014–2020), in euro."), ["6.2", "6.4"]),
        (Part("rural_contracted_infrastructure", "Contracted for roads, water, irrigation and heritage (rural development 2014–2020)",
            "The part of the contract values for local roads, water and sewers, schools, irrigation, farm and forest roads, and cultural heritage (measures 4.3, 7.2 and 7.6 of PNDR 2014–2020), in euro."), ["4.3", "7.2", "7.6"]),
        (Part("rural_contracted_cooperation", "Contracted for farmers working together (rural development 2014–2020)",
            "The part of the contract values for producer groups and joint projects (measures 9.1, 16.1 and 16.4 of PNDR 2014–2020), in euro."), ["9.1", "16.1", "16.4"]),
    ];

    public string DatasetId => "ro-rural-development-projects";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Projects, Contracted, Paid, .. Parts.Select(p => p.Indicator)];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    private static IndicatorDefinition Part(string id, string name, string description) =>
        new IndicatorDefinition(id, name, description, "EUR", Aggregation.Sum, 0, CountyAndCountry) with { MoneyBasis = IndicatorMoneyBasis.Contracted, PartOf = "rural_contracted" };

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resources = package.Resources.Where(r => r.Url.EndsWith("/proiectepndr2020.csv", StringComparison.OrdinalIgnoreCase)).ToList();
        var resource = resources.Count == 1
            ? resources[0]
            : throw new InvalidDataException($"{PackageName}: expected one resource proiectepndr2020.csv, found {resources.Count}.");
        var date = package.MetadataModified is { Length: >= 10 } modified ? modified[..10] : throw new InvalidDataException($"{PackageName} has no modification date.");
        var file = await context.Raw.GetAsync(SourceRegistry.AfirProjects.Id, resource.Url, ct);
        List<Observation> observations;
        using (var reader = new StreamReader(file.Path, Encoding.UTF8))
        {
            observations = Read(CsvReader.Stream(reader, ',').Select(r => r.Fields), date[..4], context);
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Rural development projects 2014–2020, per municipality (AFIR)",
            "Projects contracted under the National Rural Development Programme 2014–2020 (PNDR): how many, for how much money and what for, per municipality, town and commune, from AFIR's list on data.gov.ro.",
            Categories.PublicMoney, ["rural development", "farming", "EU funds", "PNDR", "uat"],
            [SourceRegistry.AfirProjects.Id], TemporalResolution.Snapshot, "When AFIR updates the list",
            DraftIndicators, [resource.Url], file.RetrievedAt, date,
            [
                "AFIR's list as published in July 2023; projects signed or paid later are not in it.",
                "Only projects with the status “Contractat” are counted. The list has no currency; its fixed grants (15,000 for small farms, 40,000 for young farmers) are the programme's amounts in euro.",
                "Payments per hectare (APIA) and the projects of local action groups (LEADER) are not in this list. The 2014–2020 projects of dataset “EU projects contracted under the 2014–2020 programmes, per municipality (MIPE)” are other programmes: the two do not overlap.",
                "A place without a contracted project in the list has no value. The programme is for villages and small towns, so the large cities have few projects or none.",
                "For some projects AFIR lists more money paid than contracted; both sums are shown as listed.",
                "The list also names the beneficiaries. Clar does not read or publish names, titles or coordinates.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Adds up the contracted rows per UAT, then per county and for the country. Rows whose code is no place, whose
    /// measure is unknown or whose value is not a number are reported. Public for tests.
    /// </summary>
    public static List<Observation> Read(IEnumerable<string[]> rows, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        int[]? at = null;
        var statuses = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var sums = new Dictionary<(string Indicator, string Geo), double>();
        var unplaced = new List<string>();
        var invalid = new List<string>();
        var measures = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var overpaid = 0;
        foreach (var row in rows)
        {
            if (at is null)
            {
                at = [.. Columns.Select(c => Column(row, c))];
                continue;
            }

            if (row.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            context.RowsRead++;
            string Cell(int i) => at[i] < row.Length ? row[at[i]].Trim() : "";
            var status = Cell(2);
            statuses[status] = statuses.GetValueOrDefault(status) + 1;
            if (status != ContractedStatus)
            {
                continue;
            }

            if (context.Geography.MunicipalityOf(Cell(0)) is not { } uat)
            {
                unplaced.Add($"SIRUTA {Cell(0)} ({Cell(3)} EUR)");
                continue;
            }

            if (!Amount(Cell(3), out var contracted) || !Amount(Cell(4), out var paid))
            {
                invalid.Add($"{uat.Id} '{Cell(3)}' / '{Cell(4)}'");
                continue;
            }

            overpaid += paid > contracted + 1 ? 1 : 0;
            void Add(string indicator, double value)
            {
                foreach (var geo in new[] { uat.Id, uat.ParentId!, context.Geography.CountryCode })
                {
                    sums[(indicator, geo)] = sums.GetValueOrDefault((indicator, geo)) + value;
                }
            }

            Add(Projects.Id, 1);
            Add(Contracted.Id, contracted);
            Add(Paid.Id, paid);
            var measure = MeasurePattern().Match(Cell(1)) is { Success: true } m ? m.Groups[1].Value : "";
            foreach (var (indicator, own) in Parts)
            {
                Add(indicator.Id, own.Contains(measure) ? contracted : 0);
            }

            if (!Parts.Any(p => p.Measures.Contains(measure)))
            {
                measures[Cell(1)] = measures.GetValueOrDefault(Cell(1)) + 1;
            }
        }

        if (sums.Count == 0)
        {
            throw new InvalidDataException($"{PackageName}: no contracted project read.");
        }

        Report(context.Issues, unplaced, IssueCodes.GeoUnmatched, "contracted projects have a locality code SIRUTA does not know; they are on no place and in no total");
        Report(context.Issues, invalid, IssueCodes.ValueInvalid, "contracted projects have a value that is not a number; left out");
        Report(context.Issues, [.. measures.Select(x => $"'{x.Key}' ({x.Value})")], IssueCodes.ValueInvalid, "sessions name a measure Clar has no group for; their projects are in the totals and in no part");
        context.Issues.Info("source.status", $"Rows by status: {string.Join(", ", statuses.Select(x => $"{x.Key} {x.Value}"))}; only {ContractedStatus} is counted.", period);
        if (overpaid > 0)
        {
            context.Issues.Info("source.paid_over_contracted", $"{overpaid} contracted projects have more paid than contracted; both are published as listed.", period);
        }

        return [.. sums.OrderBy(x => x.Key.Indicator, StringComparer.Ordinal).ThenBy(x => x.Key.Geo, StringComparer.Ordinal)
            .Select(x => new Observation(x.Key.Indicator, x.Key.Geo, period, Math.Round(x.Value, 2)))];
    }

    private static void Report(IssueLog issues, List<string> cases, string code, string what)
    {
        if (cases.Count > 0)
        {
            issues.Warning(code, $"{cases.Count} {what}: {string.Join(", ", cases.Take(10))}{(cases.Count > 10 ? ", …" : "")}.");
        }
    }

    private static bool Amount(string text, out double value) => Numbers.TryParseFinite(text, out value) && value >= 0;

    private static int Column(string[] header, string name)
    {
        var index = Array.FindIndex(header, h => h.Trim().TrimStart('\uFEFF').Equals(name, StringComparison.OrdinalIgnoreCase));
        return index >= 0 ? index : throw new InvalidDataException($"{PackageName}: no column '{name}' in the header.");
    }

    /// <summary>The measure a session belongs to: "M4.1.a - 01/17" → 4.1, "M16.4A - 01/21" → 16.4.</summary>
    [GeneratedRegex(@"^\s*M\s*(\d+\.\d+)", RegexOptions.CultureInvariant)]
    private static partial Regex MeasurePattern();
}
