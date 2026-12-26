using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anl;

/// <summary>One building site of ANL's list: its county and place as written, its homes in all and per year.</summary>
public sealed record AnlSite(string County, string Place, double Homes, IReadOnlyDictionary<int, double> ByYear);

/// <summary>
/// Homes the National Housing Agency (ANL) built for young renters and handed over since 2001, per UAT and year (data.gov.ro,
/// OGL-ROU-1.0; the newest list). A row of the list is a building site; its county and place are written once and hold for
/// the rows below. The list's own totals per county and year are compared with the rows. The address is never read.
/// </summary>
public sealed partial class YoungRentersHomesBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string PackageName = "amplasamente-locuinte-tineret-receptionate-in-perioada-data";

    public const string TotalId = "young_renters_homes_total";
    public const string YearId = "young_renters_homes_per_year";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>Places the list writes in a way no rule reads: county and normalised name → the UAT and the reason.</summary>
    public static IReadOnlyDictionary<(string County, string Key), (string UatId, string Reason)> Places { get; } = new Dictionary<(string, string), (string, string)>
    {
        [("RO311", "CAMPULUNG MUSCEL")] = ("RO_13490", "Câmpulung Muscel is the usual name of the municipality of Câmpulung in Argeș"),
        [("RO223", "BASARABI ACTUALMENTEMURFATLAR")] = ("RO_62360", "the list says that Basarabi is now Murfatlar"),
        [("RO123", "COVASVA")] = ("RO_63526", "a misspelling of Covasna"),
        [("RO126", "AVRIG MARSA")] = ("RO_144054", "Mârșa is a part of the town of Avrig"),
    };

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        new(TotalId, "Homes built for young renters since 2001",
            "How many homes the National Housing Agency (ANL) has built and handed over in the municipality, town or commune since 2001, up to the year shown, in its programme of homes for young people to rent. Tenants can buy their home after some years, so it is not the number of homes rented today.",
            "dwellings", Aggregation.Sum, 0, CountyAndCountry),
        new(YearId, "Homes built for young renters, per year",
            "How many homes of the National Housing Agency's (ANL) programme for young renters were handed over in the year. A zero means that the place has homes of the programme, but none from that year.",
            "dwellings", Aggregation.Sum, 0, CountyAndCountry),
    ];

    public string DatasetId => "ro-state-rental-homes-uat";

    public IReadOnlyCollection<string> IndicatorIds => [TotalId, YearId];

    public DatasetChecks Checks => new(DatasetId, [], [new RangeCheck([TotalId, YearId], 0, 5000, [GeoLevels.Lau], IssueSeverity.Warning)],
        [new CoverageCheck(GeoLevels.Nuts3, 42, [YearId], null, IssueSeverity.Warning)], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var (url, date) = Newest(package);
        var file = await context.Raw.GetAsync(SourceRegistry.AnlYoungRenters.Id, url, ct);
        var sites = Sites(XlsReader.ReadSheets(file.ReadAllBytes())[0].Rows, context);
        var observations = Count(sites, date, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct), context);
        var draft = new DatasetDraft(
            DatasetId,
            "Homes built by the state for young renters, per municipality (ANL)",
            "How many homes the National Housing Agency has built for young people to rent in each municipality, town and commune since 2001, in all and per year, from the agency's list of finished buildings.",
            Categories.Housing, ["housing", "rent", "young people", "ANL", "uat"],
            [SourceRegistry.AnlYoungRenters.Id], TemporalResolution.Annual, "About once a year, when ANL publishes a new list",
            Indicators, [url], file.RetrievedAt, date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            [
                string.Create(CultureInfo.InvariantCulture, $"The list of {date:yyyy-MM-dd}. The total of {date.Year} is up to that day; the homes per year stop at {date.Year - 1}, the last full year."),
                "The homes are counted when the finished building was handed over. Tenants can buy their home after some years, and the list does not say which were sold.",
                "Only ANL's programme for young renters is counted. Social homes, homes built by town halls and homes built with an ANL mortgage are not in it.",
                "A place without a value has no finished building on the list. The total starts with the year of the place's first building.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The newest list ("Listaobiectivereceptionatetineri_02.12.2026.xls") and its date. Public for tests.</summary>
    public static (string Url, DateOnly Date) Newest(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        var lists = package.Resources.Select(r => (r.Url, Match: ListName().Match(r.Name ?? ""))).Where(r => r.Match.Success)
            .Select(r => (r.Url, Date: DateOnly.TryParseExact(r.Match.Groups["date"].Value, "dd.MM.yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : default))
            .Where(r => r.Date != default).OrderBy(r => r.Date).ToList();
        return lists.Count > 0 ? lists[^1] : throw new InvalidDataException($"{PackageName} has no dated list of finished buildings.");
    }

    /// <summary>The list's sites, compared with its own totals per county and in all. Public for tests.</summary>
    public static List<AnlSite> Sites(IReadOnlyList<string[]> rows, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var top = rows.TakeWhile(r => !r.Any(c => NameNormalizer.Key(c ?? "") == "LOCALITATE")).Count();
        var header = top < rows.Count ? rows[top] : throw new InvalidDataException($"{PackageName}: no header row with 'Localitate'.");
        int Column(string key) => Array.FindIndex(header, h => NameNormalizer.Key(h ?? "") == key) is var i and >= 0 ? i : throw new InvalidDataException($"{PackageName}: no column '{key}'.");
        int county = Column("JUDET"), place = Column("LOCALITATE"), homes = Column("NR U L");
        var years = header.Select((h, i) => (Index: i, Year: Numbers.TryParseFinite((h ?? "").Trim(), out var y) && y is >= 2001 and <= 2100 ? (int)y : 0)).Where(y => y.Year > 0).ToList();
        if (years.Count == 0 || years.Zip(years.Skip(1)).Any(p => p.Second.Year != p.First.Year + 1))
        {
            throw new InvalidDataException($"{PackageName}: the years of the header are not one after the other.");
        }

        var sites = new List<AnlSite>();
        var (currentCounty, currentPlace, firstOfCounty) = ("", "", 0);
        foreach (var row in rows.Skip(top + 1))
        {
            string Cell(int i) => i < row.Length ? Spaces().Replace(row[i] ?? "", " ").Trim() : "";
            var label = row.Take(homes).Select(c => (c ?? "").Trim()).FirstOrDefault(c => NameNormalizer.Key(c).StartsWith("TOTAL", StringComparison.Ordinal));
            if (label is not null)
            {
                if (Numbers.TryParseFinite(Cell(homes), out var total))
                {
                    var all = NameNormalizer.Key(label).StartsWith("TOTAL GENERAL", StringComparison.Ordinal);
                    Compare(label, total, Cell, years, all ? sites : sites[firstOfCounty..], context);
                    firstOfCounty = sites.Count;
                }

                continue;
            }

            if (Cell(county).Length > 0)
            {
                (currentCounty, currentPlace) = (Cell(county), "");
            }

            currentPlace = Cell(place).Length > 0 ? Cell(place) : currentPlace;
            if (Cell(homes).Length == 0 && years.All(y => Cell(y.Index).Length == 0))
            {
                continue;
            }

            context.RowsRead++;
            var byYear = years.Where(y => Numbers.TryParseFinite(Cell(y.Index), out var n) && n > 0)
                .ToDictionary(y => y.Year, y => Numbers.TryParseFinite(Cell(y.Index), out var n) ? n : 0);
            if (!Numbers.TryParseFinite(Cell(homes), out var count) || count != byYear.Values.Sum() || currentPlace.Length == 0)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"A site in {currentPlace} ({currentCounty}) has {Cell(homes)} homes and {byYear.Values.Sum():0} over the years; left out.");
                continue;
            }

            sites.Add(new AnlSite(currentCounty, currentPlace, count, byYear));
        }

        return sites.Count > 0 ? sites : throw new InvalidDataException($"{PackageName}: no site read.");
    }

    /// <summary>The homes per UAT, county and country: in the year and since the first one. Public for tests.</summary>
    public static List<Observation> Count(IReadOnlyList<AnlSite> sites, DateOnly date, UatLocalities? localities, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(sites);
        ArgumentNullException.ThrowIfNull(context);
        var perPlace = new SortedDictionary<string, Dictionary<int, double>>(StringComparer.Ordinal);
        void Add(string geo, AnlSite site)
        {
            var years = perPlace.TryGetValue(geo, out var known) ? known : perPlace[geo] = [];
            foreach (var (year, homes) in site.ByYear)
            {
                years[year] = years.GetValueOrDefault(year) + homes;
            }
        }

        var period = date.Year.ToString(CultureInfo.InvariantCulture);
        var (onUat, unplaced) = (0d, 0d);
        foreach (var group in sites.GroupBy(s => (s.County, s.Place)))
        {
            var homes = group.Sum(s => s.Homes);
            var countyId = CountySeries.MatchCounty(context, group.Key.County, period);
            var uat = countyId is null ? null : Place(countyId, group.Key.Place, localities, context);
            foreach (var site in group)
            {
                Add(context.Geography.CountryCode, site);
                foreach (var geo in new[] { countyId, uat }.OfType<string>())
                {
                    Add(geo, site);
                }
            }

            onUat += uat is null ? 0 : homes;
            unplaced += uat is null ? homes : 0;
        }

        context.Issues.Info("source.homes", string.Create(CultureInfo.InvariantCulture,
            $"{sites.Count:N0} building sites with {onUat + unplaced:N0} homes; {onUat:N0} on a UAT, {unplaced:N0} in their county or the country only."), period);
        var first = sites.SelectMany(s => s.ByYear.Keys).Min();
        var result = new List<Observation>();
        foreach (var (geo, years) in perPlace)
        {
            var sum = 0d;
            for (var year = first; year <= date.Year; year++)
            {
                var when = Periods.Annual(year);
                sum += years.GetValueOrDefault(year);
                if (sum > 0)
                {
                    result.Add(new Observation(TotalId, geo, when, sum));
                }

                // The list's own year is not over: its homes are in the total only.
                if (year < date.Year)
                {
                    result.Add(new Observation(YearId, geo, when, years.GetValueOrDefault(year)));
                }
            }
        }

        return result;
    }

    private static string? Place(string countyId, string name, UatLocalities? localities, BuildContext context)
    {
        if (Places.TryGetValue((countyId, NameNormalizer.Key(name)), out var known) && context.Geography.Matcher.ById(known.UatId) is { } uat)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{name}' is {uat.Id} ({uat.Name}): {known.Reason}.", countyId);
            return uat.Id;
        }

        return UatNameMatcher.Match(context.Geography, context.Geography.Matcher.ById(countyId)!, name, context.Issues, localities).Uat?.Id;
    }

    private static void Compare(string label, double total, Func<int, string> cell, List<(int Index, int Year)> years, List<AnlSite> sites, BuildContext context)
    {
        var differs = years.Where(y => (Numbers.TryParseFinite(cell(y.Index), out var n) ? n : 0) != sites.Sum(s => s.ByYear.GetValueOrDefault(y.Year))).Select(y => y.Year).ToList();
        if (total != sites.Sum(s => s.Homes) || differs.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture,
                $"'{Spaces().Replace(label, " ")}': the list says {total:N0} homes, its rows add up to {sites.Sum(s => s.Homes):N0}{(differs.Count > 0 ? $"; the years {string.Join(", ", differs)} differ" : "")}. The rows are published."));
        }
    }

    [GeneratedRegex(@"^Lista\w*_(?<date>\d{2}\.\d{2}\.\d{4})\.xlsx?$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ListName();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
