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

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;

/// <summary>One licensed service, reduced to what is counted. <paramref name="Places"/> is null when the list gives no clear number.</summary>
public sealed record SocialService(string Code, string Siruta, string Locality, string County, int? Places, bool Private);

/// <summary>
/// Licensed social services per UAT and broad kind, and the places in homes for older people and for adults with disabilities,
/// from the Ministry of Labour's lists on data.gov.ro (OGL-ROU-1.0). Kinds go by the service's official code (HG 867/2015).
/// Services for victims of violence and trafficking are counted for the county only: the list leaves out their addresses, and
/// a shelter must not be found through a map.
/// </summary>
public sealed partial class SocialServicesBuilder : IDatasetBuilder, IRomaniaSpecific, IDeclaresChecks
{
    public const string PackageName = "servicii-sociale-acreditate-in-baza-legii-nr-19-2012";

    /// <summary>A sum of places in which a service gives no clear number.</summary>
    public const string AtLeastFlag = "at_least";

    private const string Sheet = "servicii licentiate";
    private const string Total = "social_services";
    private const string Other = "social_services_other";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    private static readonly string[] Columns =
        ["CUI FURNIZOR", "DENUMIRE SERVICIU SOCIAL", "COD SERVICIU SOCIAL", "ADRESA SERVICIU SOCIAL", "COD SIRUTA", "LOCALITATE SECTOR", "JUDET SERVICIU", "CAPACITATE NR BENEF", "PUBLIC PRIVAT"];

    /// <summary>The broad kinds: the start of a service's code after its four digits → the indicator. Every other code is <see cref="Other"/>.</summary>
    private static readonly (string Code, string Indicator)[] Kinds =
    [
        ("CRV-", "social_services_older_homes"), ("CZV-", "social_services_older_day"), ("ID", "social_services_home_care"),
        ("CRD-", "social_services_disability"), ("CZD-", "social_services_disability"), ("SCD-", "social_services_disability"),
        ("CRC-", "social_services_children"), ("SFC", "social_services_children"), ("CZC-", "social_services_children"), ("CZF-", "social_services_children"),
        ("CPDH", "social_services_meals"), ("CZPN-", "social_services_in_need"),
    ];

    /// <summary>Codes of services for victims of violence at home and of trafficking.</summary>
    private static readonly string[] Protected = ["CRVD-", "CZVD-", "CRVTP-", "CZVTP-"];

    public static readonly IReadOnlyList<IndicatorDefinition> Indicators =
    [
        new(Total, "Licensed social services",
            "Social services with a licence in the municipality, town or commune: homes, day centres, home care, meals and other help for people who need it, public or private. A provider with several services counts once for each. County and national values also have the services for victims of violence, which are not shown on places.",
            "services", Aggregation.Sum, 0, CountyAndCountry),
        Kind("older_homes", "Homes for older people", "Licensed homes where older people live and are cared for, with the sheltered homes and the centres for short stays."),
        Kind("older_day", "Day centres for older people", "Licensed day centres and clubs for older people."),
        Kind("home_care", "Home care services", "Licensed services that care for people in their own homes: older people, people with disabilities and people who depend on others. The service counts where its provider has it registered; it can also work in other places."),
        Kind("disability", "Services for adults with disabilities", "Licensed homes, day centres and services in the community for adults with disabilities."),
        Kind("children", "Services for children and families", "Licensed services for children and families: day centres, homes for children in special protection and foster care services."),
        Kind("meals", "Meals for people in need", "Licensed centres that cook or bring meals to people at risk of poverty."),
        Kind("in_need", "Day centres for other people in need", "Licensed centres that give advice, support and help in the community to people in difficulty who are in none of the other groups."),
        Kind("other", "Other social services", "All other licensed services: help for people without a home, for young people in difficulty, for mothers with a child, for people with an addiction, medical and social care centres. County and national values also have the services for victims of violence and of trafficking."),
        new("social_services_private", "Private social services",
            "Licensed social services run by associations, foundations, churches or firms. The others are run by public institutions.",
            "services", Aggregation.Sum, 0, CountyAndCountry),
        new("older_home_places", "Places in homes for older people",
            "How many people the licensed homes for older people may take in, by their licence. It is not the number of people who live there.",
            "places", Aggregation.Sum, 0, CountyAndCountry),
        new("disability_home_places", "Places in homes for adults with disabilities",
            "How many people the licensed homes and centres where adults with disabilities live may take in, by their licence. It is not the number of people who live there.",
            "places", Aggregation.Sum, 0, CountyAndCountry),
    ];

    public string DatasetId => "ro-social-services-uat";

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    public DatasetChecks Checks => new(DatasetId,
        [new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Warning)],
        [new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error)],
        [new CoverageCheck(GeoLevels.Nuts3, 42, [.. IndicatorIds], null, IssueSeverity.Warning)],
        [new RepeatedPeriodCheck(GeoLevels.Nuts3, [Total], 10, IssueSeverity.Warning)],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal),
        [new StepCheck(GeoLevels.Nuts3, 1.5, [Total], null, IssueSeverity.Warning)]);

    private static IndicatorDefinition Kind(string id, string name, string description) =>
        new IndicatorDefinition($"social_services_{id}", name, description, "services", Aggregation.Sum, 0, CountyAndCountry) with { PartOf = Total };

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanOglRou10);
        var localities = await UatLocalities.LoadAsync(context.Raw, context.Geography, ct);
        var lists = Lists(package);
        var observations = new List<Observation>();
        var retrieved = DateTimeOffset.MinValue;
        foreach (var (date, url) in lists)
        {
            var file = await context.Raw.GetAsync(SourceRegistry.MmunciiSocialServices.Id, url, ct);
            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
            var period = PeriodOf(date);
            observations.AddRange(Count(Read(ExcelXmlReader.StreamRows(file.Path, Sheet), period, context), period, localities, context));
        }

        var last = lists[^1].Date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        var draft = new DatasetDraft(
            DatasetId,
            "Licensed social services per municipality (Ministry of Labour)",
            "How many licensed social services each municipality, town and commune has, by kind of help, and how many places there are in homes for older people and for adults with disabilities, from the Ministry of Labour's lists.",
            Categories.Society, ["social services", "older people", "disability", "children", "uat"],
            [SourceRegistry.MmunciiSocialServices.Id], TemporalResolution.Monthly, "Rarely: the lists on data.gov.ro are of January and December 2023",
            Indicators, [.. lists.Select(l => l.Url)], retrieved, last,
            [
                "The lists are of 11 January 2023 and 11 December 2023, the only ones on data.gov.ro. Services licensed or closed since then are not seen here.",
                "In Romania a social service may work only with a licence (Law 197/2012). A service that works without one is not on the list.",
                "The kind of a service is read from its official code (Government Decision 867/2015). One provider can have several services at one address, each with its own licence.",
                "Services for victims of violence at home and of human trafficking are counted for the county and the country only. The Ministry does not publish their addresses, for the safety of the people there, so Clar puts none of them on a place.",
                "Places are shown only for homes for older people and for adults with disabilities. Other services write people per day, per month or per year, which cannot be added up. Where a home gives no clear number, the sum is marked as a lower bound.",
                "A 0 means that the list has no service of that kind in the place on that day. People there may use services in another town.",
                "Neither more nor fewer services is better: places differ in how many people need help.",
                "Clar does not publish the names and addresses of the services or of those who run them.",
            ],
            FlagLabels: observations.Any(o => o.Flag == AtLeastFlag)
                ? new Dictionary<string, string>(StringComparer.Ordinal) { [AtLeastFlag] = "at least: a home on the list gives no clear number of places" } : null);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>"2023-12" for 11 December 2023.</summary>
    public static string PeriodOf(DateOnly date) => date.ToString("yyyy-MM", CultureInfo.InvariantCulture);

    /// <summary>The lists of the package with the day in their names ("Servicii sociale licentiate 11 decembrie 2023"), oldest first. Public for tests.</summary>
    public static List<(DateOnly Date, string Url)> Lists(CkanPackage package)
    {
        ArgumentNullException.ThrowIfNull(package);
        string[] months = ["IANUARIE", "FEBRUARIE", "MARTIE", "APRILIE", "MAI", "IUNIE", "IULIE", "AUGUST", "SEPTEMBRIE", "OCTOMBRIE", "NOIEMBRIE", "DECEMBRIE"];
        var lists = package.Resources.Select(r => (r.Url, Match: DayPattern().Match(NameNormalizer.Key(r.Name))))
            .Where(r => r.Match.Success && Array.IndexOf(months, r.Match.Groups["month"].Value) >= 0)
            .Select(r => (Date: new DateOnly(
                int.Parse(r.Match.Groups["year"].Value, CultureInfo.InvariantCulture), Array.IndexOf(months, r.Match.Groups["month"].Value) + 1,
                int.Parse(r.Match.Groups["day"].Value, CultureInfo.InvariantCulture)), r.Url))
            .OrderBy(r => r.Date).ToList();
        return lists.Count > 0 ? lists : throw new InvalidDataException($"{PackageName} has no list with a day in its name.");
    }

    /// <summary>The services of a list, each once; the legend under the table is not a service. Public for tests.</summary>
    public static List<SocialService> Read(IEnumerable<string[]> rows, string period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        int[]? at = null;
        var services = new List<SocialService>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        int repeated = 0, noCode = 0;
        foreach (var row in rows)
        {
            if (at is null)
            {
                var keys = row.Select(NameNormalizer.Key).ToArray();
                int[] found = [.. Columns.Select(c => Array.IndexOf(keys, c))];
                at = found.All(i => i >= 0) ? found : null;
                continue;
            }

            string Cell(int i) => at[i] < row.Length ? row[at[i]].Trim() : "";
            if (Cell(1).Length == 0 && Cell(2).Length == 0)
            {
                continue;
            }

            context.RowsRead++;
            if (!seen.Add(string.Join('\u001f', Enumerable.Range(0, 5).Select(Cell))))
            {
                repeated++;
                continue;
            }

            var code = CodePattern().Match(Cell(2).ToUpperInvariant()) is { Success: true } m ? Compact(m.Groups["kind"].Value) : "";
            noCode += code.Length == 0 ? 1 : 0;
            services.Add(new SocialService(code, Cell(4), Cell(5), Cell(6), PlacesOf(Cell(7)), NameNormalizer.Key(Cell(8)) == "PRIVAT"));
        }

        if (services.Count == 0)
        {
            throw new InvalidDataException($"{PackageName}, {period}: no service read.");
        }

        context.Issues.Info("source.social_services", $"{period}: {services.Count:N0} services; {repeated} lines that repeat one were counted once; {noCode} without a readable code count among the other services.", period);
        return services;
    }

    /// <summary>"CR-V-I", "ID - V" → "CRV-I", "ID-V": one hyphen after the group of people, so that a kind can be told by its start.</summary>
    private static string Compact(string kind)
    {
        var parts = kind.Replace(" ", "", StringComparison.Ordinal).Split('-');
        return parts[0] is "CR" or "CZ" or "SC" or "SF" && parts.Length > 1 ? $"{parts[0]}{parts[1]}-{string.Join('-', parts.Skip(2))}" : string.Join('-', parts);
    }

    /// <summary>The number of places: "48", and "12 (16 excepţie)", whose second number is an exception; null for anything else ("10/12").</summary>
    public static int? PlacesOf(string text) =>
        PlacesPattern().Match(text) is { Success: true } m ? int.Parse(m.Groups["n"].Value, CultureInfo.InvariantCulture) : null;

    /// <summary>The services per UAT, county and country. Public for tests.</summary>
    public static List<Observation> Count(IReadOnlyList<SocialService> services, string period, UatLocalities? localities, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(services);
        ArgumentNullException.ThrowIfNull(context);
        var sums = new Dictionary<(string Indicator, string Geo), int>();
        var unclear = new HashSet<(string Indicator, string Geo)>();
        var country = context.Geography.CountryCode;
        int hidden = 0, nowhere = 0;
        var unplaced = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var moved = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var service in services)
        {
            var kept = Protected.Any(p => service.Code.StartsWith(p, StringComparison.Ordinal));
            var county = service.County.Length > 0 ? CountySeries.MatchCounty(context, service.County, period) : null;
            var uat = Siruta(service.Siruta) is { } code ? context.Geography.MunicipalityOf(code) : null;
            var named = county is not null && context.Geography.Matcher.ById(county) is { } within
                ? UatNameMatcher.Resolve(context.Geography, within, service.Locality, localities).Uat : null;
            if (uat is not null && (uat.ParentId != county || (named is not null && named.Id != uat.Id)))
            {
                moved.Add($"{service.Locality} ({service.County}) = {uat.Name}");
                county = uat.ParentId;
            }

            uat ??= named;

            hidden += kept ? 1 : 0;
            if (county is null)
            {
                nowhere++;
            }
            else if (uat is null && !kept)
            {
                var place = $"{service.Locality} ({service.County})";
                unplaced[place] = unplaced.GetValueOrDefault(place) + 1;
            }

            foreach (var geo in new[] { kept ? null : uat?.Id, county, country }.OfType<string>())
            {
                Add(Total, geo, 1);
                Add(KindOf(service.Code), geo, 1);
                Add("social_services_private", geo, service.Private ? 1 : 0);
                if (HomeOf(service.Code) is { } home)
                {
                    Add(home, geo, service.Places ?? 0);
                    if (service.Places is null)
                    {
                        unclear.Add((home, geo));
                    }
                }
            }
        }

        Report();
        return [.. context.Geography.AtLevel(GeoLevels.Lau).Concat(context.Geography.AtLevel(GeoLevels.Nuts3)).Select(g => g.Id).Append(country)
            .SelectMany(geo => Indicators.Select(i => new Observation(i.Id, geo, period, sums.GetValueOrDefault((i.Id, geo)), unclear.Contains((i.Id, geo)) ? AtLeastFlag : null)))];

        void Add(string indicator, string geo, int value) => sums[(indicator, geo)] = sums.GetValueOrDefault((indicator, geo)) + value;

        void Report()
        {
            context.Issues.Info("source.protected_services", $"{period}: {hidden} services for victims of violence or trafficking count for their county and the country, on no place.", period);
            if (moved.Count > 0)
            {
                context.Issues.Warning(IssueCodes.GeoFuzzyMatch, $"{period}: {moved.Count} place names that are not of the municipality their SIRUTA code gives; the code is used: {string.Join("; ", moved)}.", period);
            }

            if (unplaced.Count + nowhere > 0)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"{period}: {unplaced.Values.Sum()} services in places that match no municipality count for their county and the country only ({string.Join("; ", unplaced.Select(u => $"{u.Key} {u.Value}"))}); {nowhere} without a county count for the country only.", period);
            }

            if (unclear.Count > 0)
            {
                context.Issues.Info("value.at_least", $"{period}: {services.Count(s => HomeOf(s.Code) is not null && s.Places is null)} homes give no clear number of places; the sums they are in carry the flag {AtLeastFlag}.", period);
            }
        }
    }

    private static string KindOf(string code) => Kinds.FirstOrDefault(k => code.StartsWith(k.Code, StringComparison.Ordinal)).Indicator ?? Other;

    private static string? HomeOf(string code) =>
        code.StartsWith("CRV-", StringComparison.Ordinal) ? "older_home_places" : code.StartsWith("CRD-", StringComparison.Ordinal) ? "disability_home_places" : null;

    private static string? Siruta(string text) => text.Length > 0 && text.All(char.IsAsciiDigit) ? text : null;

    [GeneratedRegex(@"\b(?<day>\d{1,2}) (?<month>[A-Z]+) (?<year>20\d{2})\b", RegexOptions.CultureInvariant)]
    private static partial Regex DayPattern();

    [GeneratedRegex(@"^\d{4}\s*(?<kind>[A-Z][A-Z\s-]*)$", RegexOptions.CultureInvariant)]
    private static partial Regex CodePattern();

    [GeneratedRegex(@"^(?<n>\d{1,5})(\s*\([^)]*except[^)]*\)|\s*\([^)]*excep[țţ][^)]*\))?$", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture | RegexOptions.IgnoreCase)]
    private static partial Regex PlacesPattern();
}
