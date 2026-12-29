using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>One figure of the register: what (a pollutant's code, a kind of waste), how much, and the place as written.</summary>
public sealed record PolluterAmount(string Year, string County, string Locality, string Operator, string What, double Amount);

/// <summary>
/// Romania's part of the European Pollutant Release and Transfer Register (E-PRTR, Regulation 166/2006), as ANPM publishes it on
/// data.gov.ro under OGL-ROU-1.0: one package per table, one old .xls file per year. An operator reports an amount only above the
/// regulation's threshold, so a place without a figure is not a place without pollution.
/// </summary>
public static partial class PolluterRegister
{
    public const string SitesPackage = "registrul-poluantilor-emisi-si-transferati-complexe-industriale";
    public const string AirPackage = "registrul-poluantilor-emisi-si-transferati-emisii-in-aer";
    public const string WaterPackage = "registrul-poluantilor-emisi-si-transferati-emisii-in-apa";
    public const string WastePackage = "registrul-poluantilor-emisi-si-transferati-deseuri-transferate";

    /// <summary>Places the register shortens, misspells or numbers (a farm's second site), by county as written (read 2026-12-29).</summary>
    private static readonly Dictionary<(string County, string Locality), string> Spellings = new()
    {
        [("Iasi", "Oras Pd. Iloaiei")] = "Podu Iloaiei",
        [("Harghita", "Ordorheiul Secuiesc")] = "Odorheiu Secuiesc",
        [("Arad", "Sintea Mare 1")] = "Sintea Mare",
        [("Alba", "UNIREA II")] = "Unirea",
    };

    /// <summary>The files of a package by year.</summary>
    public sealed record YearFiles(IReadOnlyList<(string Year, IReadOnlyList<string[]> Rows)> Years, IReadOnlyList<string> Urls, DateTimeOffset RetrievedAt, string? UpdatedAt);

    public static async Task<YearFiles> LoadAsync(BuildContext context, string packageName, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(packageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var years = new SortedDictionary<string, (string Url, IReadOnlyList<string[]> Rows)>(StringComparer.Ordinal);
        var retrieved = DateTimeOffset.MinValue;
        foreach (var resource in package.Resources)
        {
            var year = Year().Match(resource.Name ?? "") is { Success: true } match ? match.Value : throw new InvalidDataException($"{packageName}: the file '{resource.Name}' names no year.");
            var file = await context.Raw.GetAsync("data-gov-ro", resource.Url, ct);
            if (!years.TryAdd(year, (resource.Url, XlsReader.ReadSheets(file.ReadAllBytes())[0].Rows)))
            {
                throw new InvalidDataException($"{packageName}: two files for {year}.");
            }

            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
        }

        return new YearFiles([.. years.Select(y => (y.Key, y.Value.Rows))], [.. years.Values.Select(y => y.Url)], retrieved, package.MetadataModified is { Length: >= 10 } m ? m[..10] : null);
    }

    /// <summary>
    /// The amounts of one year's sheet. A row that is in it twice counts once and is reported; a row of another year or without a
    /// number is left out and reported. Public for tests.
    /// </summary>
    public static List<PolluterAmount> Amounts(IReadOnlyList<string[]> rows, string year, string whatColumn, string amountColumn, IssueLog issues, string what)
    {
        ArgumentNullException.ThrowIfNull(issues);
        var amounts = new List<PolluterAmount>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var row in AnpmTable.Of(rows, "Nume operator", what).Rows)
        {
            var label = $"{row["Nume operator"]}, {row["Localitate"]}: {row[whatColumn]} {row[amountColumn]}";
            if (!seen.Add(row.Whole))
            {
                issues.Warning(IssueCodes.ValueInvalid, $"The same row is in the file twice; counted once: {label}.", year);
                continue;
            }

            if (row["An raportare"] != year || !Numbers.TryParseFinite(row[amountColumn], out var amount) || amount < 0)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Left out, its year is '{row["An raportare"]}' and its amount '{row[amountColumn]}': {label}.", year);
                continue;
            }

            amounts.Add(new PolluterAmount(year, row["Județ"], row["Localitate"], row["Nume operator"], row[whatColumn], amount));
        }

        return amounts;
    }

    /// <summary>
    /// The amounts per UAT, county and country: <paramref name="indicatorOf"/> gives the indicator and the factor to its unit, or null
    /// for what is not published. A row without a UAT counts for its county and the country. A place gets a value only in a year
    /// with a report. Public for tests.
    /// </summary>
    public static List<Observation> PerPlace(
        IEnumerable<PolluterAmount> amounts, Func<string, (string Indicator, double Factor)?> indicatorOf, SeatPlacer placer, BuildContext context, int decimals = 3)
    {
        ArgumentNullException.ThrowIfNull(amounts);
        ArgumentNullException.ThrowIfNull(indicatorOf);
        ArgumentNullException.ThrowIfNull(placer);
        ArgumentNullException.ThrowIfNull(context);
        var sums = new Dictionary<(string Indicator, string Geo, string Year), double>();
        var unplaced = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var left = new SortedDictionary<string, int>(StringComparer.Ordinal);
        foreach (var a in amounts)
        {
            context.RowsRead++;
            if (indicatorOf(a.What) is not { } of)
            {
                left[a.What] = left.GetValueOrDefault(a.What) + 1;
                continue;
            }

            var seat = placer.Place(a.County, Spellings.GetValueOrDefault((a.County, a.Locality), a.Locality));
            if (seat.OtherCounty)
            {
                // A company's seat can move to another county, a farm or a factory cannot: a village named like a far town stays in its county.
                seat = new Seat(CountySeries.MatchCounty(context, a.County, a.Year), null);
            }

            if (seat.UatId is null)
            {
                var key = $"{a.Locality} ({a.County})";
                unplaced[key] = unplaced.GetValueOrDefault(key) + 1;
            }

            foreach (var geo in new[] { seat.UatId, seat.CountyId, context.Geography.CountryCode }.OfType<string>())
            {
                sums[(of.Indicator, geo, a.Year)] = sums.GetValueOrDefault((of.Indicator, geo, a.Year)) + (a.Amount * of.Factor);
            }
        }

        if (unplaced.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{unplaced.Values.Sum()} rows name a place that is no single UAT of their county; they count for the county and the country: {string.Join("; ", unplaced.OrderByDescending(u => u.Value).Take(40).Select(u => $"{u.Key} {u.Value}"))}."));
        }

        if (left.Count > 0)
        {
            context.Issues.Info("source.excluded", $"Not published, reported by few sites (rows): {string.Join(", ", left.OrderByDescending(l => l.Value).Select(l => $"{l.Key} {l.Value}"))}.");
        }

        return [.. sums.OrderBy(s => s.Key.Indicator, StringComparer.Ordinal).ThenBy(s => s.Key.Geo, StringComparer.Ordinal).ThenBy(s => s.Key.Year, StringComparer.Ordinal)
            .Select(s => new Observation(s.Key.Indicator, s.Key.Geo, s.Key.Year, Math.Round(s.Value, decimals, MidpointRounding.AwayFromZero)))];
    }

    [GeneratedRegex(@"20\d\d", RegexOptions.CultureInvariant)]
    private static partial Regex Year();
}
