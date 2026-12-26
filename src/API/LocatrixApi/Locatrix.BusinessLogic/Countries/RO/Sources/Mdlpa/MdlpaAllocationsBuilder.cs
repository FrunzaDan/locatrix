using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>
/// Indicator pairs (UAT, county council) of an allocation list: lei allocated and the number of objectives, and the
/// programme's short name its records carry (<see cref="Programme"/>: "Anghel Saligny", "PNDL I").
/// </summary>
public sealed record MdlpaAllocationIndicators(IndicatorDefinition Lei, IndicatorDefinition LeiCouncil, IndicatorDefinition Objectives, IndicatorDefinition ObjectivesCouncil)
{
    public IReadOnlyList<IndicatorDefinition> All => [Lei, Objectives, LeiCouncil, ObjectivesCouncil];

    /// <summary>The programme's short name, the <c>programme</c> field of its objectives' records.</summary>
    public string Programme { get; init; } = "";

    /// <summary>The four indicators of one programme's list.</summary>
    public static MdlpaAllocationIndicators Create(string prefix, string programme, string what, string shortName)
    {
        IReadOnlyList<string> countyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];
        IReadOnlyList<string> country = [GeoLevels.Country];
        return new MdlpaAllocationIndicators(
            new IndicatorDefinition($"{prefix}_allocated", $"{programme}: state budget allocated (UAT)",
                $"Lei allocated from the state budget to the municipality, town or commune itself ({programme}, {what}), summed over its investment objectives in MDLPA's list; an allocation over several years, not money paid. County and national values are sums of the UATs; county councils are a separate indicator.",
                "lei", Aggregation.Sum, 0, countyAndCountry)
            { MoneyBasis = IndicatorMoneyBasis.Allocated },
            new IndicatorDefinition($"{prefix}_allocated_county_council", $"{programme}: state budget allocated (county council)",
                $"Lei allocated from the state budget to the county council ({programme}, {what}), summed over its investment objectives; an allocation over several years, not money paid. The national value is the sum of the counties.",
                "lei", Aggregation.Sum, 0, country)
            { MoneyBasis = IndicatorMoneyBasis.Allocated },
            new IndicatorDefinition($"{prefix}_objectives", $"{programme}: investment objectives with an allocation (UAT)",
                $"Investment objectives of the municipality, town or commune itself in MDLPA's {programme} list ({what}). County and national values are sums of the UATs.",
                "objectives", Aggregation.Sum, 0, countyAndCountry),
            new IndicatorDefinition($"{prefix}_objectives_county_council", $"{programme}: investment objectives with an allocation (county council)",
                $"Investment objectives of the county council in MDLPA's {programme} list ({what}). The national value is the sum of the counties.",
                "objectives", Aggregation.Sum, 0, country))
        { Programme = shortName };
    }
}

/// <summary>
/// Reads the county sheets of one MDLPA allocation list into the ledger: every objective placed on its UAT, its county
/// council or no place (associations, partnerships, unmatched names: reported), each sheet's own total compared.
/// </summary>
public static class MdlpaAllocationLists
{
    /// <summary>Places every objective of the sheets and returns the list's tally. Public for tests.</summary>
    public static MdlpaTally Place(BuildContext context, MdlpaLedger ledger, IReadOnlyList<MdlpaListSheet> sheets, string period, MdlpaAllocationIndicators indicators, string what,
        MdlpaAllocationItems? items = null)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentNullException.ThrowIfNull(ledger);
        ArgumentNullException.ThrowIfNull(sheets);
        ArgumentNullException.ThrowIfNull(indicators);
        var keys = MdlpaSources.CountyKeys(context.Geography);
        var tally = new MdlpaTally();
        foreach (var sheet in sheets)
        {
            context.RowsRead += sheet.Rows.Count;
            var rowsLei = sheet.Rows.Sum(r => r.Lei);
            if (sheet.Total is { } total && Math.Abs(total - rowsLei) > 1)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange,
                    string.Create(CultureInfo.InvariantCulture, $"{what}, sheet '{sheet.Sheet}': the sheet's total is {total:N2} lei; its objectives add up to {rowsLei:N2} lei (the objectives are used)."), period);
            }

            if (sheet.Invalid > 0)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"{what}, sheet '{sheet.Sheet}': {sheet.Invalid} numbered rows have no sum in lei; left out.", period);
            }

            if (MdlpaSources.County(context, keys, sheet.CountyLabel, period) is not { } county)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched,
                    string.Create(CultureInfo.InvariantCulture, $"{what}, sheet '{sheet.Sheet}' ('{sheet.CountyLabel}') names no county; its {sheet.Rows.Count} objectives ({rowsLei:N2} lei) are on no place."), period);
                tally.Rows += sheet.Rows.Count;
                tally.Lei += rowsLei;
                tally.ReportedRows += sheet.Rows.Count;
                tally.ReportedLei += rowsLei;
                continue;
            }

            foreach (var row in sheet.Rows)
            {
                var place = ledger.Place(county, row.Name, row.Type);
                ledger.Add(place, county, row.Name, row.Type, period, tally, (indicators.Lei.Id, indicators.LeiCouncil.Id), row.Lei, (indicators.Objectives.Id, indicators.ObjectivesCouncil.Id));
                if (place.Uat is { } uat)
                {
                    items?.Add(indicators, uat.Id, period, sheet, row);
                }
                else if (place.Council is { } council)
                {
                    items?.AddCouncil(indicators, council.Id, period, sheet, row);
                }
            }
        }

        return tally;
    }

    /// <summary>The list sheets of a workbook (sheets without a list header are skipped).</summary>
    public static List<MdlpaListSheet> Sheets(IReadOnlyList<MdlpaSheet> workbook) =>
        [.. workbook.Where(s => !s.Hidden).Select(s => MdlpaFiles.ReadListSheet(s.Name, s.Rows)).OfType<MdlpaListSheet>()];

    /// <summary>Every observation of the four indicators.</summary>
    public static List<Observation> Observations(MdlpaLedger ledger, MdlpaAllocationIndicators indicators) =>
        [.. ledger.Observations(indicators.Lei.Id, indicators.LeiCouncil.Id), .. ledger.Observations(indicators.Objectives.Id, indicators.ObjectivesCouncil.Id)];

    /// <summary>The build-report line with a list's rows and lei, split by where they went.</summary>
    public static void Report(BuildContext context, string what, string url, MdlpaTally tally, string period) =>
        context.Issues.Info("source.money_split", $"{what} ({MdlpaSources.FileName(url)}): {tally.Describe()}.", period);
}

/// <summary>
/// Anghel Saligny national investment programme: MDLPA's full list of investment objectives and the state-budget sums
/// allocated for 2022–2028 (package titled "Lista completa obiective investitii finantate Programul National de investitii
/// Anghel Saligny", CC BY 4.0; one sheet per county; 4,541 objectives). The package also holds a later extract of three
/// counties; the workbook with the most county sheets is the list used, and its upload month is the snapshot period.
/// </summary>
public sealed class MdlpaSalignyAllocationsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public static readonly MdlpaAllocationIndicators Indicators =
        MdlpaAllocationIndicators.Create("saligny", "Anghel Saligny programme", "2022–2028", "Anghel Saligny");

    public string DatasetId => "ro-saligny-allocations";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.All.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var packages = (await MdlpaSources.SearchAsync(context, "saligny", ct))
            .Where(p => MdlpaSources.TitleKey(p).StartsWith("LISTA COMPLETA OBIECTIVE", StringComparison.Ordinal)).ToList();
        if (packages.Count != 1)
        {
            throw new InvalidDataException($"Expected one MDLPA package titled 'Lista completa obiective … Anghel Saligny', found {packages.Count}.");
        }

        var package = packages[0];
        var source = MdlpaSources.SourceFor(package) ?? throw new InvalidDataException($"The licence of {package.Name} is now '{package.LicenseId ?? "none"}'; check it before publishing.");
        (CkanResource Resource, RawFile File, List<MdlpaListSheet> Sheets)? best = null;
        var read = new List<(CkanResource Resource, int Sheets)>();
        foreach (var resource in package.Resources.Where(MdlpaSources.IsWorkbook).OrderBy(r => r.Url, StringComparer.Ordinal))
        {
            if (await MdlpaSources.ReadAsync(context, source, resource, ct) is not { } workbook)
            {
                continue;
            }

            var sheets = MdlpaAllocationLists.Sheets(workbook.Sheets);
            read.Add((resource, sheets.Count));
            if (best is null || sheets.Count > best.Value.Sheets.Count)
            {
                best = (resource, workbook.File, sheets);
            }
        }

        if (best is not { } list || list.Sheets.Count == 0)
        {
            throw new InvalidDataException($"No workbook of {package.Name} holds the list of objectives.");
        }

        var uploaded = MdlpaSources.Uploaded(list.Resource) ?? throw new InvalidDataException($"'{list.Resource.Url}' has no upload date.");
        var period = Periods.Monthly(uploaded.Year, uploaded.Month);
        foreach (var (resource, count) in read.Where(r => r.Resource.Url != list.Resource.Url))
        {
            context.Issues.Info("source.partial_list",
                $"'{MdlpaSources.FileName(resource.Url)}' (uploaded {MdlpaSources.Uploaded(resource):yyyy-MM-dd}) holds {count} county sheets; the full list '{MdlpaSources.FileName(list.Resource.Url)}' ({list.Sheets.Count} sheets) is used.", period);
        }

        var ledger = new MdlpaLedger(context, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct));
        var items = new MdlpaAllocationItems();
        var tally = MdlpaAllocationLists.Place(context, ledger, list.Sheets, period, Indicators, "Anghel Saligny list", items);
        ledger.ReportUnplaced("Anghel Saligny list");
        MdlpaAllocationLists.Report(context, "Anghel Saligny list", list.Resource.Url, tally, period);
        var date = uploaded.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var draft = new DatasetDraft(
            DatasetId,
            "Anghel Saligny programme: state budget allocated per municipality (MDLPA)",
            "The state-budget sums allocated for 2022–2028 under the Anghel Saligny national investment programme (roads, bridges, water, sewerage) to each municipality, town and commune, and to county councils, with the number of investment objectives, from MDLPA's full list on data.gov.ro. Allocations, not payments.",
            Categories.PublicMoney, ["Anghel Saligny", "allocations", "public money", "MDLPA", "uat"],
            [source.Id], TemporalResolution.Snapshot, "When MDLPA publishes a new full list",
            Indicators.All, [list.Resource.Url], list.File.RetrievedAt, date,
            [
                $"MDLPA's full list of objectives as uploaded on {date} (the period is that month); an allocation is the sum assigned for 2022–2028, not money paid, and not a measure of need or of wrongdoing.",
                "Allocated over several years, not paid. Nominal lei. Values per inhabitant are in the app's \"per inhabitant\" view; they are large in small communes.",
                "The list has no gas project: MDLPA publishes those apart, in dataset “Anghel Saligny programme: gas networks per municipality (MDLPA)”.",
                "Objectives of associations of municipalities (ADI) and of partnerships are not one UAT's and are not assigned to any place; the update report lists each with its lei. Bucharest's sectors are added up into Bucharest.",
                "MDLPA's lists name UATs, not SIRUTA codes: Clar matches each name inside its county sheet; names that match no UAT are not assigned to any place and listed in the update report with their lei.",
            ]);

        var observations = MdlpaAllocationLists.Observations(ledger, Indicators);
        return new DatasetBuildOutput(draft, observations, items.Entries(observations, context));
    }
}

/// <summary>
/// The national local development programme (PNDL): MDRAP's lists of investment objectives and state-budget allocations
/// of PNDL I (2015–2019) and PNDL II (2017–2020) at 01.10.2018 (two packages, OGL-ROU-1.0; one sheet per county and per
/// Bucharest sector). Each list is its own pair of indicators; the snapshot period is the lists' date.
/// </summary>
public sealed partial class MdlpaPndlAllocationsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public static readonly MdlpaAllocationIndicators Pndl1 = MdlpaAllocationIndicators.Create("pndl1", "PNDL I", "2015–2019, state at 01.10.2018", "PNDL I");

    public static readonly MdlpaAllocationIndicators Pndl2 = MdlpaAllocationIndicators.Create("pndl2", "PNDL II", "2017–2020, state at 01.10.2018", "PNDL II");

    public string DatasetId => "ro-pndl-allocations";

    public IReadOnlyCollection<string> IndicatorIds => [.. Pndl1.All.Concat(Pndl2.All).Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var packages = await MdlpaSources.SearchAsync(context, "pndl", ct);
        var ledger = new MdlpaLedger(context, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct));
        var items = new MdlpaAllocationItems();
        var urls = new List<string>();
        var sources = new SortedSet<string>(StringComparer.Ordinal);
        var retrieved = DateTimeOffset.MinValue;
        string? period = null;
        foreach (var (title, indicators, what) in new[] { ("PNDL I 2015 2019", Pndl1, "PNDL I list"), ("PNDL II 2017 2020", Pndl2, "PNDL II list") })
        {
            var package = packages.SingleOrDefault(p => MdlpaSources.TitleKey(p).Contains($"ALOCATE PRIN {title} LA 01 10 2018", StringComparison.Ordinal))
                ?? throw new InvalidDataException($"No single MDLPA package lists the {title} objectives at 01.10.2018.");
            var source = MdlpaSources.SourceFor(package) ?? throw new InvalidDataException($"The licence of {package.Name} is now '{package.LicenseId ?? "none"}'; check it before publishing.");
            var date = ListDateRegex().Match(MdlpaSources.TitleKey(package));
            period = Periods.Monthly(int.Parse(date.Groups["y"].Value, CultureInfo.InvariantCulture), int.Parse(date.Groups["m"].Value, CultureInfo.InvariantCulture));
            var resource = package.Resources.Where(MdlpaSources.IsWorkbook).SingleOrDefault() ?? throw new InvalidDataException($"{package.Name} has no single workbook.");
            if (await MdlpaSources.ReadAsync(context, source, resource, ct) is not { } workbook)
            {
                throw new InvalidDataException($"'{resource.Url}' could not be read.");
            }

            var tally = MdlpaAllocationLists.Place(context, ledger, MdlpaAllocationLists.Sheets(workbook.Sheets), period, indicators, what, items);
            MdlpaAllocationLists.Report(context, what, resource.Url, tally, period);
            urls.Add(resource.Url);
            sources.Add(source.Id);
            retrieved = workbook.File.RetrievedAt > retrieved ? workbook.File.RetrievedAt : retrieved;
        }

        ledger.ReportUnplaced("PNDL lists");
        var draft = new DatasetDraft(
            DatasetId,
            "PNDL I and II: state budget allocated per municipality (MDRAP, 2018)",
            "The state-budget sums allocated under the national local development programme, PNDL I (2015–2019) and PNDL II (2017–2020), to each municipality, town and commune, and to county councils, with the number of investment objectives, from MDRAP's lists at 01.10.2018 on data.gov.ro. Allocations, not payments.",
            Categories.PublicMoney, ["PNDL", "allocations", "public money", "MDLPA", "uat"],
            [.. sources], TemporalResolution.Snapshot, "One-off lists (state at 01.10.2018)",
            [.. Pndl1.All, .. Pndl2.All], urls, retrieved, "2018-10-01",
            [
                "MDRAP's lists of PNDL I (2015–2019) and PNDL II (2017–2020) objectives as at 01.10.2018 (the period 2018-10); an allocation is the sum assigned over the programme's years, not money paid, and not a measure of need or of wrongdoing. PNDL I and PNDL II are separate lists and indicators.",
                "Allocated over several years, not paid. Nominal lei. Values per inhabitant are in the app's \"per inhabitant\" view; they are large in small communes.",
                "Objectives of associations of municipalities (ADI) are not one UAT's and are not assigned to any place; the update report lists each with its lei. Bucharest's sectors are added up into Bucharest.",
                "MDRAP's lists name UATs, not SIRUTA codes: Clar matches each name inside its county sheet; names that match no UAT are not assigned to any place and listed in the update report with their lei.",
            ]);

        List<Observation> observations = [.. MdlpaAllocationLists.Observations(ledger, Pndl1), .. MdlpaAllocationLists.Observations(ledger, Pndl2)];
        return new DatasetBuildOutput(draft, observations, items.Entries(observations, context));
    }

    [GeneratedRegex(@"LA (?<d>\d{2}) (?<m>\d{2}) (?<y>\d{4})", RegexOptions.CultureInvariant)]
    private static partial Regex ListDateRegex();
}
