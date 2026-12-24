using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>
/// Electric-vehicle charging stations funded by PNRR components C5 and C10 per beneficiary, from MDLPA's list on data.gov.ro
/// (package <c>statii-reincarcare-vehicule-electrice-finantate-prin-pnrr</c>, CC BY 4.0, modified 2024-07-03; verified
/// 2026-12-04). One sheet with the columns ConcatBenefJud, Beneficiar, Județ, Stații: a row per beneficiary (a UAT, or a
/// county council written "Județul X prin Consiliul Județean X"), a "X Total" row per county and a "Grand Total". The
/// stations are funded ones ("as of the file's date"), not installed or working ones. A UAT row is matched by name inside
/// its county; Bucharest's six sector rows are added up into the municipality. County councils are not UATs: their stations
/// are a county-level indicator. A row that matches no UAT and is no county council is reported with its stations.
/// </summary>
public sealed class PnrrChargersBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string PackageName = "statii-reincarcare-vehicule-electrice-finantate-prin-pnrr";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Uat = new(
        "pnrr_ev_stations", "EV charging stations funded by PNRR (UAT)",
        "Electric-vehicle charging stations funded by PNRR (components C5 and C10) for the municipality, town or commune itself, as listed by MDLPA; county and national values are sums of the UAT values. Stations funded for county councils are a separate indicator.",
        "stations", Aggregation.Sum, 0, CountyAndCountry);

    public static readonly IndicatorDefinition CountyCouncil = new(
        "pnrr_ev_stations_county_council", "EV charging stations funded by PNRR (county council)",
        "Electric-vehicle charging stations funded by PNRR (components C5 and C10) for the county council, as listed by MDLPA; the national value is the sum of the counties.",
        "stations", Aggregation.Sum, 0, [GeoLevels.Country]);

    public string DatasetId => "ro-pnrr-ev-chargers";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Uat, CountyCouncil];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.FirstOrDefault(r => Path.GetExtension(Uri.UnescapeDataString(r.Url)).Equals(".xlsx", StringComparison.OrdinalIgnoreCase))
            ?? throw new InvalidDataException($"{PackageName} has no .xlsx resource.");
        var period = package.MetadataModified is { Length: >= 4 } modified ? modified[..4] : throw new InvalidDataException($"{PackageName} has no modification date.");
        var file = await context.Raw.GetAsync(SourceRegistry.PnrrChargers.Id, resource.Url, ct);
        var sheet = XlsReader.ReadSheets(file.ReadAllBytes())[0];
        var items = new List<ItemEntry>();
        var observations = ReadSheet(sheet.Rows, period, context, items);

        var draft = new DatasetDraft(
            DatasetId,
            "EV charging stations funded by PNRR, per municipality (MDLPA)",
            "Electric-vehicle charging stations funded by the national recovery plan (PNRR, components C5 and C10) per beneficiary municipality, town and commune, with the stations funded for county councils at county level, from MDLPA's list on data.gov.ro.",
            Categories.PublicMoney, ["electric vehicles", "charging stations", "PNRR", "uat"],
            [SourceRegistry.PnrrChargers.Id], TemporalResolution.Snapshot, "When MDLPA updates the list",
            DraftIndicators, [resource.Url], file.RetrievedAt, package.MetadataModified?[..10],
            [
                $"Stations funded by PNRR as listed in MDLPA's file of {package.MetadataModified?[..10]} (the period {period} is the year of that file); not stations installed or in use, and not all stations in Romania (OSM's charging points are a separate dataset).",
                "A municipality's value is the stations funded for the municipality itself; county councils, which are not UATs, have their own county-level indicator. A UAT in the list with 0 stations is shown with 0, as listed.",
                "The six Bucharest sectors, listed separately, are added up into Bucharest. A beneficiary that matches no UAT and is no county council is not shown; the update report lists each with its stations.",
                "County and national values of the UAT indicator are sums of the matched UATs (computed by Clar); the update report compares them with the file's own county totals and grand total.",
                "Counts, neither better nor worse.",
            ]);

        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>The kind of a beneficiary row.</summary>
    public enum RowKind
    {
        Beneficiary,
        CountyTotal,
        GrandTotal,
        Blank,
    }

    /// <summary>One row read: its kind, beneficiary (or county total's name), county and stations.</summary>
    public sealed record Row(RowKind Kind, string Beneficiary, string County, double? Stations);

    /// <summary>Reads a row of the sheet; rows before the header or without a count are blank. Public for tests.</summary>
    public static Row ReadRow(string[] cells)
    {
        string Cell(int i) => i < cells.Length ? cells[i].Trim() : "";
        var name = Cell(1);
        // The total rows have an empty first cell, the name in the second ("VRANCEA Total", "Grand Total") and the count in the last filled cell.
        if (Cell(0).Length == 0 && name.EndsWith("Total", StringComparison.OrdinalIgnoreCase))
        {
            var isGrand = name.Equals("Grand Total", StringComparison.OrdinalIgnoreCase);
            var last = cells.Skip(2).Select(c => c.Trim()).LastOrDefault(c => c.Length > 0) ?? "";
            var count = Numbers.TryParseFinite(last, out var total) ? total : (double?)null;
            return new Row(isGrand ? RowKind.GrandTotal : RowKind.CountyTotal, isGrand ? name : name[..^"Total".Length].Trim(), "", count);
        }

        if (name.Length == 0 || Cell(2).Length == 0)
        {
            return new Row(RowKind.Blank, name, "", null);
        }

        return new Row(RowKind.Beneficiary, name, Cell(2), Numbers.TryParseFinite(Cell(3), out var n) ? n : null);
    }

    /// <summary>True for "Județul ALBA prin Consiliul Județean ALBA": a county council, not a UAT.</summary>
    public static bool IsCountyCouncil(string beneficiary) => NameNormalizer.Key(beneficiary).Contains("PRIN CONSILIUL JUDETEAN", StringComparison.Ordinal);

    /// <summary>
    /// Matches every beneficiary row to a UAT of its county (names; Bucharest's sectors to the municipality) or to its county
    /// council, and returns the observations of both indicators. Reports every row that matches none, and compares the sums
    /// with the file's county totals and grand total. With <paramref name="items"/>, adds the records behind each UAT value
    /// (ADR-0083): one per beneficiary row with stations, named as the file writes the beneficiary (the municipality, town or
    /// commune itself, or a Bucharest sector) and weighted by its stations. A county council's stations are records at its county. Public for tests.
    /// </summary>
    public static List<Observation> ReadSheet(IReadOnlyList<string[]> rows, string period, BuildContext context, List<ItemEntry>? items = null)
    {
        var uats = new Dictionary<string, double>(StringComparer.Ordinal);
        var records = new SortedDictionary<string, List<CountedItem>>(StringComparer.Ordinal);
        var councils = new Dictionary<string, double>(StringComparer.Ordinal);
        var councilRecords = new SortedDictionary<string, List<CountedItem>>(StringComparer.Ordinal);
        var otherByCounty = new Dictionary<string, double>(StringComparer.Ordinal);
        var totals = new Dictionary<string, double>(StringComparer.Ordinal);
        double? grand = null;
        var zero = 0;
        foreach (var cells in rows)
        {
            var row = ReadRow(cells);
            switch (row.Kind)
            {
                case RowKind.GrandTotal:
                    grand = row.Stations;
                    continue;
                case RowKind.CountyTotal:
                    if (CountySeries.MatchCounty(context, row.Beneficiary, period) is { } totalCounty && row.Stations is { } t)
                    {
                        totals[totalCounty] = t;
                    }

                    continue;
                case RowKind.Blank:
                    continue;
            }

            context.RowsRead++;
            if (row.Stations is not { } stations || row.Beneficiary == "Beneficiar")
            {
                if (row.Beneficiary != "Beneficiar")
                {
                    context.Issues.Warning(IssueCodes.ValueInvalid, $"'{row.Beneficiary}' ({row.County}) has no station count; left out.", period);
                }

                continue;
            }

            if (CountySeries.MatchCounty(context, row.County, period) is not { } countyId)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"'{row.Beneficiary}' ({row.County}): the county matches none; {stations:N0} stations left out.", period);
                continue;
            }

            var county = context.Geography.Matcher.ById(countyId)!;
            zero += stations == 0 ? 1 : 0;
            if (IsCountyCouncil(row.Beneficiary))
            {
                if (!councils.TryAdd(countyId, stations))
                {
                    context.Issues.Warning(IssueCodes.DuplicateObservation, $"A second county council row for {county.Name}; {stations:N0} stations added to the first.", countyId);
                    councils[countyId] += stations;
                }

                if (stations > 0)
                {
                    if (!councilRecords.TryGetValue(countyId, out var councilList))
                    {
                        councilRecords[countyId] = councilList = [];
                    }

                    councilList.Add(new CountedItem(row.Beneficiary, Weight: stations == 1 ? null : stations));
                }

                continue;
            }

            if (MatchBeneficiary(context, county, row.Beneficiary) is not { } uat)
            {
                otherByCounty[countyId] = otherByCounty.GetValueOrDefault(countyId) + stations;
                context.Issues.Warning(IssueCodes.GeoUnmatched,
                    $"Beneficiary '{row.Beneficiary}' ({county.Name}, {stations:N0} stations) is neither a UAT of the county nor its county council (an association, or a name SIRUTA does not have); its stations are not on any place.", countyId);
                continue;
            }

            uats[uat.Id] = uats.GetValueOrDefault(uat.Id) + stations;
            if (stations > 0)
            {
                if (!records.TryGetValue(uat.Id, out var list))
                {
                    records[uat.Id] = list = [];
                }

                list.Add(new CountedItem(row.Beneficiary, Weight: stations == 1 ? null : stations));
            }
        }

        if (zero > 0)
        {
            context.Issues.Info("source.zero_stations", $"{zero} beneficiaries are listed with 0 stations; published as 0, as listed.", period);
        }

        var observations = new List<Observation>();
        foreach (var (geo, value) in uats.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            observations.Add(new Observation(Uat.Id, geo, period, value));
        }

        var country = context.Geography.CountryCode;
        var countyIds = uats.Keys.Select(u => context.Geography.Matcher.ById(u)!.ParentId!).Concat(councils.Keys).Concat(totals.Keys).Distinct(StringComparer.Ordinal).OrderBy(c => c, StringComparer.Ordinal).ToList();
        foreach (var countyId in countyIds)
        {
            var uatSum = uats.Where(p => context.Geography.Matcher.ById(p.Key)!.ParentId == countyId).Sum(p => p.Value);
            observations.Add(new Observation(Uat.Id, countyId, period, uatSum));
            if (councils.TryGetValue(countyId, out var council))
            {
                observations.Add(new Observation(CountyCouncil.Id, countyId, period, council));
            }

            if (totals.TryGetValue(countyId, out var fileTotal))
            {
                var mine = uatSum + councils.GetValueOrDefault(countyId) + otherByCounty.GetValueOrDefault(countyId);
                if (Math.Abs(mine - fileTotal) > 0.5)
                {
                    context.Issues.Warning(IssueCodes.ValueOutOfRange, $"{context.Geography.Matcher.ById(countyId)!.Name}: the file's county total is {fileTotal:N0} stations; its rows add up to {mine:N0}.", countyId);
                }
            }
        }

        observations.Add(new Observation(Uat.Id, country, period, uats.Values.Sum()));
        observations.Add(new Observation(CountyCouncil.Id, country, period, councils.Values.Sum()));
        var other = otherByCounty.Values.Sum();
        var all = uats.Values.Sum() + councils.Values.Sum() + other;
        context.Issues.Info("source.stations_split",
            string.Create(CultureInfo.InvariantCulture, $"{all:N0} stations in the rows: {uats.Values.Sum():N0} to {uats.Count} UATs, {councils.Values.Sum():N0} to {councils.Count} county councils, {other:N0} to beneficiaries that are neither (not on any place)."), period);
        if (grand is { } g && Math.Abs(g - all) > 0.5)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, $"The file's grand total is {g:N0} stations; its rows add up to {all:N0}.", period);
        }

        if (items is not null)
        {
            items.AddRange(records.Select(r => new ItemEntry(Uat.Id, r.Key, period, r.Value)));
            items.AddRange(councilRecords.Select(r => new ItemEntry(CountyCouncil.Id, r.Key, period, r.Value)));
        }

        return observations;
    }

    /// <summary>The UAT of a beneficiary: by name inside the county, Bucharest's sectors to the municipality.</summary>
    private static GeoEntity? MatchBeneficiary(BuildContext context, GeoEntity county, string beneficiary)
    {
        var key = NameNormalizer.Key(beneficiary);
        if (key.StartsWith("SECTORUL ", StringComparison.Ordinal))
        {
            return context.Geography.AtLevel(GeoLevels.Lau).FirstOrDefault(u => u.ParentId == county.Id && NameNormalizer.KeyWithoutPrefix(u.Name) == "BUCURESTI");
        }

        var scratch = new IssueLog();
        var match = UatNameMatcher.Match(context.Geography, county, beneficiary, scratch);
        foreach (var info in scratch.Issues.Where(i => i.Severity == IssueSeverity.Info))
        {
            context.Issues.Info(info.Code, info.Message, info.Context);
        }

        if (match.Entity is not null && match.Kind != MatchKind.Exact)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{beneficiary}' ({county.Name}) matched {match.Entity.Id} ({match.Entity.Name}) by {match.Kind.ToString().ToLowerInvariant()}.", county.Id);
        }

        return match.Entity;
    }
}
