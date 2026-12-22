using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Onrc;

/// <summary>One snapshot read for the history: date, package, the 1 January it stands for (if any), the stock's period.</summary>
public sealed record OnrcHistorySnapshot(string Date, string Package, int? Boundary, int StockYear, string Licence);

/// <summary>One interval between two consecutive 1 January snapshots: its period (the year B of the earlier 1 January) and dates.</summary>
public sealed record OnrcHistoryInterval(int Year, string From, string To);

/// <summary>
/// What the snapshots reduce to (agent H, wave 24): per place key (UAT id, <c>county:&lt;id&gt;</c>, <c>none</c>) the closures
/// per interval × <see cref="OnrcReduction.Groups"/> and the firms not removed per snapshot × groups. Never a firm.
/// </summary>
public sealed record OnrcHistoryResult(
    IReadOnlyList<OnrcHistorySnapshot> Snapshots,
    IReadOnlyList<OnrcHistoryInterval> Intervals,
    IReadOnlyDictionary<string, int[]> Closures,
    IReadOnlyDictionary<string, int[]> Stock,
    long RowsRead);

/// <summary>One history dataset: texts, indicators, and its values from the place's summed counts.</summary>
public sealed record OnrcHistoryDataset(
    string Id,
    string Title,
    string Description,
    IReadOnlyList<string> Tags,
    IReadOnlyList<IndicatorDefinition> Indicators,
    IReadOnlyList<string> Notes,
    bool IsClosures)
{
    public IReadOnlyList<string> SummedIds => [.. Indicators.Select(i => i.Id)];
}

/// <summary>The datasets of ONRC's snapshot history: firms removed per year, and firms not removed at each yearly snapshot.</summary>
public static class OnrcHistoryDatasets
{
    private static readonly string[] GroupIds = ["companies", "sole_traders", "cooperatives", "other"];

    private static readonly string[] GroupNames = ["companies", "sole traders and family businesses", "cooperatives", "other legal forms"];

    public const string IntervalRule =
        "A firm is counted as closed in year Y when its registration code is removed from the register (state code 1084 radiată) in the snapshot that stands for 1 January of Y+1 and was not removed in the one that stands for 1 January of Y, or was absent from it and registered after it (a firm registered and removed within the year). Each snapshot is the ONRC package closest to that 1 January (within 70 days), so a year runs from one package's date to the next: the dates are listed in the notes. A removal later undone and done again counts again. The year of the newest package is left out until a package of the next January exists.";

    public const string FormNote =
        "Legal-form groups come from the snapshot when it gives the legal form (packages since 2025), else from the newest register, which lists every firm ever registered; a code it does not have counts as other. " + OnrcForms.GroupNote;

    public const string SeatNote =
        "A closed firm is counted at the seat it had in the later snapshot; firms not removed at the seat of that snapshot. The seat is not where a firm works: Bucharest, Ilfov and county seats hold the seats of firms active elsewhere.";

    public const string CodeNote =
        "Firms are followed by their registration code; the two forms ONRC writes (J13/1572/2014 and, since 2024, J2014001572130, into which it rewrote many older firms' codes) count as one code (same letter, year, number and county). A firm that moved to another county got a new code, so the old code's removal counts as a closure; codes missing from a snapshot although registered before it, and codes that leave the register without a removal, are not counted (their numbers per year are in the update report).";

    public const string LayoutNote =
        "Snapshots up to March 2025 are files of removed (radiate) and not removed (neradiate) firms with and without a seat, and give the state codes and the seat as county and locality (2014–2017, 2021–2024) or as one address text (2018–2020: the locality and the county are read from its start and its \"Județ\" part); since May 2025 the packages are OD_FIRME and OD_STARE_FIRMA.";

    public const string DirectionNote =
        "Counts of a register, neither better nor worse: no direction, ranked by size. Removal from the register is not the closure of an active business (Eurostat's enterprise deaths count active enterprises that stopped); a firm may have been inactive for years before it is removed. Only counts per place are published; no firm's name, code, CUI or address.";

    /// <summary>Said with the closures instead of <see cref="DirectionNote"/>.</summary>
    public const string ClosuresNote =
        "Counts of a register, ranked by size; more firms removed is drawn red (lower is better). Removal from the register is not the closure of an active business (Eurostat's enterprise deaths count active enterprises that stopped); a firm may have been inactive for years before it is removed. Only counts per place are published; no firm's name, code, CUI or address.";

    /// <summary>The note listing the snapshots read; Romanian pattern in <c>onrc-history.json</c>.</summary>
    public static string SnapshotNote(IEnumerable<OnrcHistorySnapshot> snapshots) =>
        $"ONRC snapshot packages read on data.gov.ro (register's date → period of its firms not removed): {string.Join("; ", snapshots.Select(s => $"{s.Date} ({s.Package}, {s.Licence}) → {s.StockYear}"))}.";

    /// <summary>The note listing the intervals; Romanian pattern in <c>onrc-history.json</c>.</summary>
    public static string IntervalNote(IEnumerable<OnrcHistoryInterval> intervals) =>
        $"Years and the snapshots that bound them: {string.Join("; ", intervals.Select(i => $"{i.Year}: {i.From} → {i.To} ({DateOnly.ParseExact(i.To, "yyyy-MM-dd", CultureInfo.InvariantCulture).DayNumber - DateOnly.ParseExact(i.From, "yyyy-MM-dd", CultureInfo.InvariantCulture).DayNumber} days)"))}.";

    public static readonly OnrcHistoryDataset Closures = new(
        "ro-onrc-closures",
        "Firms removed from the trade register per year (ONRC snapshots)",
        "Firms removed from the trade register (struck off) each year, by legal-form group, found by comparing ONRC's yearly snapshots of the register, at the firm's last seat, for every municipality (UAT), county, development region and the country.",
        ["economy", "firms", "business", "trade register", "ONRC", "closures", "removals", "uat"],
        [
            Count("onrc_closures", "Firms removed from the register in the year (ONRC)",
                "Firms whose registration code was removed from the trade register (state 1084) between the snapshots that bound the year, counted at their seat in the later snapshot. County and national values include firms whose seat names no UAT.") with { Direction = IndicatorDirection.LowerIsBetter },
            .. Enumerable.Range(0, 4).Select(g => Count($"onrc_closures_{GroupIds[g]}", $"Firms removed from the register in the year (ONRC): {GroupNames[g]}",
                $"Firms removed from the trade register in the year that are {GroupNames[g]}, at their seat in the later snapshot.") with { PartOf = "onrc_closures", Direction = IndicatorDirection.LowerIsBetter }),
        ],
        [IntervalRule, CodeNote, SeatNote, FormNote, LayoutNote, OnrcDatasets.PlacementNote, ClosuresNote],
        IsClosures: true);

    public static readonly OnrcHistoryDataset Stock = new(
        "ro-onrc-register-stock",
        "Firms in the trade register, not removed, at the end of each year (ONRC snapshots)",
        "Firms of the trade register that were not removed (in operation, inactive, in dissolution, liquidation or insolvency) at ONRC's snapshot closest to each 1 January, by legal-form group, at their seat, for every municipality (UAT), county, development region and the country; the newest snapshot gives the current year.",
        ["economy", "firms", "business", "trade register", "ONRC", "stock", "uat"],
        [
            Count("onrc_not_removed", "Firms in the register, not removed (ONRC)",
                "Firms of the trade register not removed at the snapshot that stands for the end of the year (the package closest to the next 1 January; for the current year the newest package), at their seat. County and national values include firms whose seat names no UAT."),
            .. Enumerable.Range(0, 4).Select(g => Count($"onrc_not_removed_{GroupIds[g]}", $"Firms in the register, not removed (ONRC): {GroupNames[g]}",
                $"Firms of the trade register not removed at the end of the year that are {GroupNames[g]}, at their seat.") with { PartOf = "onrc_not_removed" }),
        ],
        [
            "Period Y is the register at the end of year Y: the snapshot package closest to 1 January of Y+1; the newest package gives its own year (the dates are listed in the notes). Not removed = no state code 1084 (radiată), whatever the other states.",
            CodeNote, SeatNote, FormNote, LayoutNote, OnrcDatasets.PlacementNote, DirectionNote,
        ],
        IsClosures: false);

    public static readonly IReadOnlyList<OnrcHistoryDataset> All = [Closures, Stock];

    /// <summary>
    /// Every UAT's values (0 where none), each county's sum of its UATs and of its firms on no UAT, each region's sum of its
    /// counties, and the national sum of every place key. Public for tests.
    /// </summary>
    public static List<Observation> Observations(OnrcHistoryDataset dataset, OnrcHistoryResult result, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(geography);
        var counts = dataset.IsClosures ? result.Closures : result.Stock;
        var periods = dataset.IsClosures ? result.Intervals.Select(i => i.Year).ToList() : result.Snapshots.Select(s => s.StockYear).ToList();
        var length = periods.Count * OnrcReduction.Groups;
        var regionOf = RegionOf(geography);
        var sums = new Dictionary<string, int[]>(StringComparer.Ordinal);
        void Add(string geoId, int[]? values)
        {
            if (!sums.TryGetValue(geoId, out var sum))
            {
                sums[geoId] = sum = new int[length];
            }

            for (var i = 0; values is not null && i < Math.Min(length, values.Length); i++)
            {
                sum[i] += values[i];
            }
        }

        foreach (var uat in geography.AtLevel(GeoLevels.Lau))
        {
            var values = counts.GetValueOrDefault(uat.Id);
            Add(uat.Id, values);
            if (uat.ParentId is { } county)
            {
                Add(county, values);
                if (regionOf.GetValueOrDefault(county) is { } region)
                {
                    Add(region, values);
                }
            }
        }

        foreach (var county in geography.AtLevel(GeoLevels.Nuts3))
        {
            var values = counts.GetValueOrDefault(OnrcReduction.CountyKey(county.Id));
            Add(county.Id, values);
            if (regionOf.GetValueOrDefault(county.Id) is { } region)
            {
                Add(region, values);
            }
        }

        foreach (var values in counts.Values)
        {
            Add(geography.CountryCode, values);
        }

        var observations = new List<Observation>();
        var prefix = dataset.Indicators[0].Id;
        foreach (var (geoId, sum) in sums)
        {
            for (var p = 0; p < periods.Count; p++)
            {
                var period = periods[p].ToString(CultureInfo.InvariantCulture);
                var total = 0;
                for (var g = 0; g < OnrcReduction.Groups; g++)
                {
                    var value = sum[(p * OnrcReduction.Groups) + g];
                    total += value;
                    observations.Add(new Observation($"{prefix}_{GroupIds[g]}", geoId, period, value, null));
                }

                observations.Add(new Observation(prefix, geoId, period, total, null));
            }
        }

        return observations;
    }

    /// <summary>County id → development region id (the region whose NUTS code starts the county's).</summary>
    private static Dictionary<string, string> RegionOf(GeographyReference geography)
    {
        var regionByNuts = geography.AtLevel(GeoLevels.Nuts2).Where(r => r.Codes.Code(GeoCodeSchemes.Nuts) is not null)
            .ToDictionary(r => r.Codes.Code(GeoCodeSchemes.Nuts)!, r => r.Id, StringComparer.Ordinal);
        var result = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3))
        {
            if ((county.Codes.Code(GeoCodeSchemes.Nuts) ?? county.Id) is { Length: > 4 } nuts && regionByNuts.TryGetValue(nuts[..4], out var region))
            {
                result[county.Id] = region;
            }
        }

        return result;
    }

    /// <summary>A count of firms, published without a list of its firms (ADR-0084; as <see cref="OnrcDatasets"/>).</summary>
    private static IndicatorDefinition Count(string id, string name, string description) =>
        new(id, name, description, "firms", Aggregation.Sum, 0, OnrcDatasets.DerivedLevels, Listing: new IndicatorListing());
}
