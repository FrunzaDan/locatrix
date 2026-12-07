using System.Diagnostics;
using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Seap;

/// <summary>
/// Public procurement contracts per UAT and county per calendar year (ADR-0046), from SEAP's quarterly "Contracte" files
/// (data.gov.ro <c>achizitii-publice-2022</c> … current year, CC BY 4.0) placed through the MF list of public entities
/// (OGL-ROU-1.0): contract value at signing (<see cref="IndicatorMoneyBasis.Contracted"/>, nominal lei) and the number of
/// contracts, of the town hall, of the institutions it funds and both together; county councils (with the institutions
/// they fund) as a county indicator. Direct purchases (separate files) are not included. A year is published once the
/// four quarterly files of its package are read; contracts dated earlier than the first package's year are reported.
/// </summary>
public sealed class SeapContractsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const int FirstYear = 2022;

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private const string Basis = "Contract value at signing as SEAP records it (contracts on their own and contracts under a framework agreement; framework agreements themselves and direct purchases are not included), in nominal lei of the year the contract was signed; not payments and not spending.";

    public static readonly IndicatorDefinition LocalValue = Money("seap_contract_value_local",
        "Procurement contract value, town hall and its institutions (SEAP)",
        $"Value of the public procurement contracts signed in the year by the town hall and by the institutions it funds (schools, local services), placed by the authority's CUI through the Ministry of Finance's list of public entities. {Basis} County and national values are sums of the UATs.");

    public static readonly IndicatorDefinition LocalCount = Count("seap_contracts_local",
        "Procurement contracts, town hall and its institutions (SEAP)",
        "Number of public procurement contracts signed in the year by the town hall and by the institutions it funds, as SEAP records them (framework agreements and direct purchases not included). County and national values are sums of the UATs.");

    public static readonly IndicatorDefinition TownHallValue = Money("seap_contract_value_town_hall",
        "Procurement contract value, town hall (SEAP)",
        $"Value of the public procurement contracts signed in the year by the town hall itself (in Bucharest: the general mayoralty and the six sector town halls). {Basis} County and national values are sums of the UATs.") with
    {
        PartOf = "seap_contract_value_local",
    };

    public static readonly IndicatorDefinition TownHallCount = Count("seap_contracts_town_hall",
        "Procurement contracts, town hall (SEAP)",
        "Number of public procurement contracts signed in the year by the town hall itself, as SEAP records them. County and national values are sums of the UATs.") with
    {
        PartOf = "seap_contracts_local",
    };

    public static readonly IndicatorDefinition InstitutionsValue = Money("seap_contract_value_institutions",
        "Procurement contract value, institutions funded by the town hall (SEAP)",
        $"Value of the public procurement contracts signed in the year by the institutions whose principal credit ordinator is the town hall (schools, local services, municipal hospitals), seated in the UAT. {Basis} County and national values are sums of the UATs.") with
    {
        PartOf = "seap_contract_value_local",
    };

    public static readonly IndicatorDefinition InstitutionsCount = Count("seap_contracts_institutions",
        "Procurement contracts, institutions funded by the town hall (SEAP)",
        "Number of public procurement contracts signed in the year by the institutions the town hall funds, as SEAP records them. County and national values are sums of the UATs.") with
    {
        PartOf = "seap_contracts_local",
    };

    public static readonly IndicatorDefinition CountyCouncilValue = Money("seap_contract_value_county_council",
        "Procurement contract value, county council and its institutions (SEAP)",
        $"Value of the public procurement contracts signed in the year by the county council and by the institutions it funds (county hospitals, social services); the county council is not a UAT, so this is a county value. {Basis} The national value is the sum of the counties.",
        [GeoLevels.Country]);

    public static readonly IndicatorDefinition CountyCouncilCount = Count("seap_contracts_county_council",
        "Procurement contracts, county council and its institutions (SEAP)",
        "Number of public procurement contracts signed in the year by the county council and by the institutions it funds, as SEAP records them. The national value is the sum of the counties.",
        [GeoLevels.Country]);

    /// <summary>The UAT indicators in the order <see cref="SeapContractTotals"/> writes them.</summary>
    public static readonly IReadOnlyList<string> UatIndicatorIds =
        [LocalValue.Id, LocalCount.Id, TownHallValue.Id, TownHallCount.Id, InstitutionsValue.Id, InstitutionsCount.Id];

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators =>
        [LocalValue, LocalCount, TownHallValue, TownHallCount, InstitutionsValue, InstitutionsCount, CountyCouncilValue, CountyCouncilCount];

    public string DatasetId => "ro-seap-contracts";

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var directory = await MfPublicEntities.LoadAsync(context, localities, ct);
        var totals = new SeapContractTotals(directory);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var urls = new List<string> { directory.Url };
        var retrieved = directory.File?.RetrievedAt ?? DateTimeOffset.MinValue;
        var complete = new List<int>();
        string? updated = null;
        var fileIndex = 0;
        for (var year = FirstYear; year <= DateTime.UtcNow.Year; year++)
        {
            CkanPackage package;
            try
            {
                package = await ckan.PackageShowAsync($"achizitii-publice-{year}", ct);
            }
            catch (SourceUnavailableException ex) when (year > FirstYear)
            {
                context.Issues.Info(IssueCodes.SourceMissingPeriod, $"No package achizitii-publice-{year} on data.gov.ro ({ex.Message}).", year.ToString(CultureInfo.InvariantCulture));
                break;
            }

            CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
            updated = package.MetadataModified is { Length: >= 10 } m && string.CompareOrdinal(m, updated) > 0 ? m[..10] : updated;
            var files = SeapContractsReader.ContractFiles(package);
            foreach (var (quarter, resource) in files)
            {
                var clock = Stopwatch.StartNew();
                var file = await context.Raw.GetAsync(SourceRegistry.SeapContracts.Id, resource.Url, ct);
                urls.Add(resource.Url);
                retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
                var rows = ReadFile(file, out var order, context.Issues, $"{year} T{quarter}");
                totals.AddFile(fileIndex++, rows, order);
                context.RowsRead += rows.Count;
                context.Issues.Info("seap.file", string.Create(CultureInfo.InvariantCulture,
                    $"{year} T{quarter}: {rows.Count:N0} contract rows ({SeapContractsReader.Sniff(file.Path)}, {new FileInfo(file.Path).Length / 1e6:0.0} MB, read in {clock.Elapsed.TotalSeconds:0.0} s)."), resource.Url);
            }

            var quarters = files.Select(f => f.Quarter).ToHashSet();
            if (quarters.SetEquals([1, 2, 3, 4]))
            {
                complete.Add(year);
            }
            else
            {
                context.Issues.Info(IssueCodes.SourceMissingPeriod,
                    $"achizitii-publice-{year} has contracts files for quarters {string.Join(", ", quarters.Order())} only; the year {year} is published once all four are out.", year.ToString(CultureInfo.InvariantCulture));
            }
        }

        // A year is published only when its own package and every earlier one are complete (late notices land in later files).
        var years = complete.Where(y => y >= FirstYear).ToList();
        totals.Report(context.Issues, years, "seap");
        var observations = totals.Observations(years, context.Geography);
        var draft = new DatasetDraft(
            DatasetId,
            "Public procurement contracts per municipality (SEAP)",
            "Value and number of the public procurement contracts signed each year by each town hall and the institutions it funds, and by each county council, from SEAP's open data (contracts files; direct purchases not included). Contract value at signing, not payments.",
            Categories.PublicMoney, ["procurement", "contracts", "SEAP", "public money", "uat"],
            [SourceRegistry.SeapContracts.Id, SourceRegistry.MfPublicEntities.Id], TemporalResolution.Annual, "Quarterly (SEAP files a month or two after each quarter)",
            DraftIndicators, urls, retrieved, updated,
            [
                "Contract value at signing, not payments: a contract is paid over its years, and its value may change later (amendments are a separate SEAP file, not read). Nominal lei.",
                "Counted: contracts on their own and contracts under a framework agreement (subsequent contracts). Left out: framework agreements themselves (their value is a ceiling), concessions and direct purchases (separate files, not read yet).",
                "Each contract is counted once: the files repeat a contract once per winner of a consortium and again when a later quarter republishes its award notice (the later file's value is kept when it differs). The year is that of the contract date; a year is published when its four quarterly files are out (contracts dated in it may still appear in later files).",
                $"Authorities are placed by their CUI through the Ministry of Finance's list of public entities of {directory.Snapshot}: the town hall (in Bucharest the general mayoralty and the six sectors), the institutions it funds (principal credit ordinator: the town hall), and the county council with the institutions it funds. Ministries, agencies and their county offices, state companies and authorities missing from the list are on no place; the build report gives their sums per year.",
                "A UAT whose town hall is in the list but signed no contract in the year shows 0 (none recorded in these files); small communes often buy only through direct purchases, which are not included.",
                "Money, neither better nor worse; per inhabitant from the browser view (small communes vary a lot from year to year).",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// Reads every contract row of a file (all sheets; header rows found by name, repeated ones skipped) and the order of
    /// its slash dates. A file without a recognisable header fails the step (its layout changed).
    /// </summary>
    public static List<SeapContractRow> ReadFile(RawFile file, out SeapContractsReader.SlashOrder order, IssueLog issues, string label)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(issues);
        var rows = new List<SeapContractRow>();
        SeapColumns? cols = null;
        foreach (var cells in SeapContractsReader.StreamRows(file.Path))
        {
            if (SeapContractsReader.FindColumns(cells) is { } header)
            {
                cols = header;
                continue;
            }

            if (cols is not null && SeapContractsReader.ReadRow(cols, cells) is { } row && row.Cui.Length > 0)
            {
                rows.Add(row);
            }
        }

        if (cols is null)
        {
            throw new InvalidDataException($"SEAP contracts {label}: no header row naming the authority's CUI, the award notice, the contract number, date and value; the layout changed.");
        }

        var found = SeapContractsReader.OrderOf(rows.Select(r => r.DateText));
        if (found is null)
        {
            issues.Warning(IssueCodes.ValueInvalid, $"SEAP contracts {label}: some dates read day first and others month first; read month first.", file.Url);
        }

        order = found ?? SeapContractsReader.SlashOrder.MonthFirst;
        return rows;
    }

    private static IndicatorDefinition Money(string id, string name, string description, IReadOnlyList<string>? derived = null) =>
        new IndicatorDefinition(id, name, description, "lei", Aggregation.Sum, 0, derived ?? CountyAndCountry) with
        {
            MoneyBasis = IndicatorMoneyBasis.Contracted,
        };

    private static IndicatorDefinition Count(string id, string name, string description, IReadOnlyList<string>? derived = null) =>
        new(id, name, description, "contracts", Aggregation.Sum, 0, derived ?? CountyAndCountry);
}
