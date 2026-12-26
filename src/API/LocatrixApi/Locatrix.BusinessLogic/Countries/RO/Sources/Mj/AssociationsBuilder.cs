using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mj;

/// <summary>One line of the register, reduced to what is counted: its number, state, county and locality.</summary>
public sealed record RegisterRow(string Number, string State, string County, string Locality);

/// <summary>
/// Associations and foundations on the Ministry of Justice's national register per UAT, and new ones per county and year
/// (data.gov.ro, package <c>registrul-national-ong-2026</c>, CC BY 4.0; the newest file; ADR-0131). An organisation counts
/// while its state is blank: not struck off, dissolved or in liquidation. The register can hold an organisation twice, under
/// an older and a newer name: one number in one county counts once. Names, addresses and purposes are never read: a purpose
/// can tell a religion, an ethnicity or an opinion.
/// </summary>
public sealed partial class AssociationsBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string PackageName = "registrul-national-ong-2026";

    /// <summary>The first year published of new organisations: the register's law is of 2000 (OG 26/2000).</summary>
    public const int FirstYear = 2001;

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private static readonly string[] Columns = ["Numar inreg Reg National", "Starea actuala", "Judet", "Localitate"];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        new("associations", "Associations on the register",
            "Associations on the Ministry of Justice's national register with their seat in the municipality, town or commune, on the date of the register; those struck off, dissolved or in liquidation are left out. On the register does not mean active: many no longer do anything and were never struck off. County and national values also count the associations whose seat could be placed in the county only.",
            "associations", Aggregation.Sum, 0, CountyAndCountry),
        new("foundations", "Foundations on the register",
            "Foundations on the Ministry of Justice's national register with their seat in the municipality, town or commune, on the date of the register; those struck off, dissolved or in liquidation are left out. On the register does not mean active. County and national values also count the foundations whose seat could be placed in the county only.",
            "foundations", Aggregation.Sum, 0, CountyAndCountry),
        new("new_associations", "New associations per year",
            "Associations entered on the national register in the year, by the year in their registration number, in the county of their present seat. It counts those closed since as well.",
            "associations", Aggregation.Sum, 0, [GeoLevels.Country]),
    ];

    public string DatasetId => "ro-associations-uat";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var (associations, date) = Newest(package, "Asociatii");
        var (foundations, _) = Newest(package, "Fundatii", date);
        var placer = new SeatPlacer(context.Geography, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct));
        var observations = new List<Observation>();
        var retrieved = DateTimeOffset.MinValue;
        foreach (var (url, stock, added) in new[] { (associations, "associations", (string?)"new_associations"), (foundations, "foundations", null) })
        {
            var file = await context.Raw.GetAsync(SourceRegistry.MjNgoRegister.Id, url, ct);
            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
            observations.AddRange(Count(Rows(XlsxReader.StreamRows(file.Path)), stock, added, date, placer, context));
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Associations and foundations on the register, per municipality (Ministry of Justice)",
            "How many associations and foundations have their seat in each municipality, town and commune, and how many new associations each county gets per year, from the Ministry of Justice's national register.",
            Categories.Society, ["associations", "foundations", "NGO", "civil society", "uat"],
            [SourceRegistry.MjNgoRegister.Id], TemporalResolution.Annual, "Several times a year, when the Ministry publishes the register",
            Indicators, [associations, foundations], retrieved, date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            [
                string.Create(CultureInfo.InvariantCulture, $"The register of {date:yyyy-MM-dd}, on data.gov.ro. An organisation counts while the register gives it no state (struck off, dissolved, in liquidation)."),
                "On the register does not mean active: an organisation that stopped working stays on it until a court strikes it off.",
                "The seat is where the organisation is registered, not where it works. Cities with many organisations also hold those active in other places or in the whole country.",
                "The register writes the seat as free text. Clar matches it to a UAT by name; where no place can be read, the organisation counts for its county and the country only, so a county can have more than its places together. A place without a value has no organisation matched to it.",
                "The register can hold one organisation twice, under an older and a newer name or address: the same number in the same county is counted once.",
                "Trade unions, federations and unions of associations are in other files and are not counted. Clar does not read the names, addresses and purposes.",
                "New associations per year go by the year in the registration number, from 2001, the first full year of the law on associations (OG 26/2000). An association that moved counts where it is now.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The newest file of a kind ("Asociatii 06.07.2026") and its date, or the one of <paramref name="date"/>. Public for tests.</summary>
    public static (string Url, DateOnly Date) Newest(CkanPackage package, string kind, DateOnly? date = null)
    {
        ArgumentNullException.ThrowIfNull(package);
        var files = package.Resources.Select(r => (r.Url, Match: ResourceName().Match(r.Name ?? "")))
            .Where(r => r.Match.Success && r.Match.Groups["kind"].Value.Equals(kind, StringComparison.OrdinalIgnoreCase)
                && DateOnly.TryParseExact(r.Match.Groups["date"].Value, "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out _))
            .Select(r => (r.Url, Date: DateOnly.ParseExact(r.Match.Groups["date"].Value, "dd.MM.yyyy", CultureInfo.InvariantCulture)))
            .Where(r => date is null || r.Date == date).OrderBy(r => r.Date).ToList();
        return files.Count > 0 ? files[^1] : throw new InvalidDataException($"{PackageName} has no file '{kind}{(date is { } d ? $" {d:dd.MM.yyyy}" : "")}'.");
    }

    /// <summary>The register's rows, only the four columns counted. Public for tests.</summary>
    public static IEnumerable<RegisterRow> Rows(IEnumerable<string[]> rows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        int[]? at = null;
        foreach (var row in rows)
        {
            if (at is null)
            {
                at = [.. Columns.Select(c => Array.FindIndex(row, h => NameNormalizer.Key(h) == NameNormalizer.Key(c)) is var i and >= 0
                    ? i : throw new InvalidDataException($"{PackageName}: no column '{c}' in the header."))];
                continue;
            }

            string Cell(int i) => at[i] < row.Length ? (row[at[i]] ?? "").Trim() : "";
            if (row.Any(c => !string.IsNullOrWhiteSpace(c)))
            {
                yield return new RegisterRow(Cell(0), Cell(1), Cell(2), Cell(3));
            }
        }
    }

    /// <summary>
    /// The organisations per UAT, county and country, and the new ones per county and year when <paramref name="added"/> names
    /// their indicator. Public for tests.
    /// </summary>
    public static List<Observation> Count(IEnumerable<RegisterRow> rows, string stock, string? added, DateOnly date, SeatPlacer placer, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(placer);
        ArgumentNullException.ThrowIfNull(context);
        var period = date.Year.ToString(CultureInfo.InvariantCulture);
        var country = context.Geography.CountryCode;
        var counts = new Dictionary<(string Indicator, string Geo, string Period), int>();
        void Add(string indicator, string geo, string when) => counts[(indicator, geo, when)] = counts.GetValueOrDefault((indicator, geo, when)) + 1;
        var seenOpen = new HashSet<(string, string)>();
        var seenNew = new HashSet<(string, string)>();
        int all = 0, closed = 0, twice = 0, nowhere = 0, countyOnly = 0, moved = 0, open = 0, noYear = 0;
        var unmatched = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var row in rows)
        {
            all++;
            var seat = placer.Place(row.County, row.Locality);
            var number = NumberKey().Replace(row.Number, "").ToUpperInvariant();
            var key = (number, seat.CountyId ?? "");
            if (added is not null && (number.Length == 0 || seenNew.Add(key)))
            {
                if (YearOf(number) is { } year && year <= date.Year)
                {
                    if (year >= FirstYear && year < date.Year)
                    {
                        var when = year.ToString(CultureInfo.InvariantCulture);
                        Add(added, country, when);
                        if (seat.CountyId is { } c)
                        {
                            Add(added, c, when);
                        }
                    }
                }
                else
                {
                    noYear++;
                }
            }

            if (row.State.Length > 0)
            {
                closed++;
                continue;
            }

            if (number.Length > 0 && !seenOpen.Add(key))
            {
                twice++;
                continue;
            }

            open++;
            Add(stock, country, period);
            if (seat.CountyId is null)
            {
                nowhere++;
                continue;
            }

            Add(stock, seat.CountyId, period);
            moved += seat.OtherCounty ? 1 : 0;
            if (seat.UatId is { } uat)
            {
                Add(stock, uat, period);
            }
            else
            {
                countyOnly++;
                unmatched[seat.CountyId] = unmatched.GetValueOrDefault(seat.CountyId) + 1;
            }
        }

        if (open == 0)
        {
            throw new InvalidDataException($"{PackageName}: no {stock} read.");
        }

        context.RowsRead += all;
        context.Issues.Info("source.register_rows", string.Create(CultureInfo.InvariantCulture,
            $"{stock}: {all:N0} lines; {closed:N0} struck off, dissolved or in liquidation; {twice:N0} more lines of a number already counted in its county; {open:N0} counted, {open - nowhere - countyOnly:N0} of them on a UAT ({(open - nowhere - countyOnly) * 100.0 / open:0.0} %), {moved:N0} by a municipality of another county than the register's{(noYear > 0 ? $"; {noYear:N0} without a year in their number" : "")}."), period);
        if (countyOnly + nowhere > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{stock}: the seat of {countyOnly:N0} names no place of its county (counted in the county and the country) and {nowhere:N0} have no county (counted in the country only). Most: {string.Join(", ", unmatched.OrderByDescending(u => u.Value).Take(6).Select(u => $"{context.Geography.Matcher.ById(u.Key)!.Name} {u.Value:N0}"))}."), period);
        }

        return [.. counts.OrderBy(c => c.Key.Indicator, StringComparer.Ordinal).ThenBy(c => c.Key.Period, StringComparer.Ordinal).ThenBy(c => c.Key.Geo, StringComparer.Ordinal)
            .Select(c => new Observation(c.Key.Indicator, c.Key.Geo, c.Key.Period, c.Value))];
    }

    /// <summary>The year at the end of "1420/A/2008"; null when there is none.</summary>
    private static int? YearOf(string number) =>
        YearPattern().Match(number) is { Success: true } m ? int.Parse(m.Groups["year"].Value, CultureInfo.InvariantCulture) : null;

    [GeneratedRegex(@"^(?<kind>\p{L}+)\s+(?<date>\d{2}\.\d{2}\.\d{4})$", RegexOptions.CultureInvariant)]
    private static partial Regex ResourceName();

    [GeneratedRegex(@"[^0-9A-Za-z/]")]
    private static partial Regex NumberKey();

    [GeneratedRegex(@"/(?<year>(19|20)[0-9]{2})$", RegexOptions.ExplicitCapture)]
    private static partial Regex YearPattern();
}
