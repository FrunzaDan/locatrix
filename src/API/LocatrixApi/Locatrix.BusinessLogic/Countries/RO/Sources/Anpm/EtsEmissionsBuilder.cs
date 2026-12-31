using System.Globalization;
using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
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
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;

/// <summary>One site's verified emissions of a year, in tonnes of CO2 equivalent.</summary>
/// <param name="Id">The site's number in the EU registry ("87"), the same in every year.</param>
public sealed record EtsSiteYear(string Id, string Name, string Activity, double Tonnes);

/// <summary>
/// CO2 of the sites in the EU emissions trading system per UAT, 2007–2025 (ADR-0132): ANPM's verified emissions on data.gov.ro
/// (one sheet per year, checked against its own total), which name no place, joined by the site's number to the European
/// Commission's Union Registry, which gives its town and postal code. Where the registry's town is an office, a county or a
/// village without its commune, <see cref="Corrections"/> says the place and why.
/// </summary>
public sealed class EtsEmissionsBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string PackageName = "emisii-verificate-ets-2007-2025";
    public const string RegistryUrl = "https://dlsclimabi.blob.core.windows.net/public-data/eutlpublic_prod/extracts/_all_extracts/operator/operators_daily.csv.gz";

    private static readonly string[] RegistryColumns = ["INSTALLATION_IDENTIFIER", "REGISTRY_CODE", "CITY", "POSTAL_CODE"];

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>The groups of activities shown, with the words the file's activity names contain. Whatever is in none is "other".</summary>
    public static readonly IReadOnlyList<(string Id, string Name, string What, string[] Words)> Groups =
    [
        ("co2_burning_fuel", "CO2 from burning fuel", "sites whose main activity is burning fuel: power plants, heating plants, and boilers of factories", ["COMBUSTION"]),
        ("co2_refineries", "CO2 from oil refineries", "oil refineries", ["MINERAL OIL"]),
        ("co2_metals", "CO2 from metal works", "works that make or process iron, steel, aluminium and other metals", ["IRON", "FERROUS", "METAL", "ALUMINIUM", "COKE"]),
        ("co2_minerals", "CO2 from cement, lime, glass and ceramics", "factories of cement, lime, glass, ceramics, plasterboard and mineral wool", ["CEMENT", "LIME", "GLASS", "CERAMIC", "GYPSUM", "MINERAL WOOL"]),
        ("co2_chemicals", "CO2 from chemical plants", "chemical plants: ammonia, nitric acid, soda and others", ["AMMONIA", "NITRIC", "CHEMICAL", "SODA", "HYDROGEN", "ADIPIC", "CARBON BLACK"]),
        ("co2_other", "CO2 from other industry", "the other sites, most of them paper mills", []),
    ];

    /// <summary>
    /// From 2013 the file names a site by what it makes: nine chemical plants and ten metal works listed until 2012 as
    /// "Combustion activities" change group (read 2026-12-31). The groups they leave and enter break there. The total does not: it falls from 47.9 to 42.4 million t, and these 19 sites add only 1.2 million t.
    /// </summary>
    public const string Regrouped = "activities_regrouped";

    private const string RegroupedYear = "2013";
    private const string RegroupedLabel = "break in series: from 2013 many chemical plants and metal works are listed by what they make, no longer as burning fuel";
    private static readonly string[] RegroupedIds = ["co2_burning_fuel", "co2_metals"];

    /// <summary>
    /// Sites whose town in the registry is not where they are, or is not a town (read 2026-12-26, all 295 by hand): county, place
    /// and the reason. Everything else is placed by the registry's town, in the county of its postal code.
    /// </summary>
    public static readonly IReadOnlyDictionary<string, (string County, string Place, string Reason)> Corrections = new Dictionary<string, (string, string, string)>(StringComparer.Ordinal)
    {
        ["5"] = ("Bistrița-Năsăud", "Bistrița", "the registry gives the county; the site is the heating service of Bistrița"),
        ["9"] = ("Constanța", "Corbu", "the registry's street address is in Corbu"),
        ["16"] = ("Gorj", "Slăvuța", "the postal code is the company's in Bucharest; Slăvuța is a village in Gorj"),
        ["18"] = ("Gorj", "Bulbuceni", "the postal code is the company's in Bucharest; site 294, of the same name, is in Bulbuceni, Gorj"),
        ["23"] = ("Prahova", "Boldești-Scăeni", "the registry spells the town Scăieni"),
        ["24"] = ("Timiș", "Călacea", "the postal code is Constanța's; the gas plant is that of Călacea, Timiș"),
        ["28"] = ("Mehedinți", "Izvoru Bârzii", "the registry gives the county; its address is in Halânga, Izvoru Bârzii"),
        ["46"] = ("Hunedoara", "Deva", "the registry's address is Cristur, a part of Deva"),
        ["51"] = ("Teleorman", "Turnu Măgurele", "the registry gives the county; its postal code is Turnu Măgurele's"),
        ["61"] = ("Mureș", "Târnăveni", "the postal code and the section's street are in Târnăveni, not in Târgu Mureș"),
        ["62"] = ("Mureș", "Târnăveni", "the postal code and the section's street are in Târnăveni, not in Târgu Mureș"),
        ["81"] = ("Mehedinți", "Drobeta-Turnu Severin", "the registry shortens the town's name"),
        ["130"] = ("Prahova", "Boldești-Scăeni", "the registry spells the town Scăieni"),
        ["146"] = ("Bacău", "Bacău", "the registry writes the street's name, Letea, as the town"),
        ["153"] = ("Suceava", "Rădăuți", "the postal code and the street are in Rădăuți"),
        ["158"] = ("Vâlcea", "Râmnicu Vâlcea", "the registry gives the county; its postal code is Râmnicu Vâlcea's"),
        ["174"] = ("Caraș-Severin", "Reșița", "the registry writes the town and its quarter together"),
        ["207"] = ("Brăila", "Chiscani", "the registry's address is the commune of Chiscani"),
        ["209"] = ("Hunedoara", "Vulcan", "the registry writes the town and its quarter together"),
        ["240"] = ("Neamț", "Săvinești", "the street is in Săvinești, like site 286"),
        ["273"] = ("Sălaj", "Vârșolț", "the registry's address is Recea, a village of Vârșolț"),
        ["201674"] = ("Suceava", "Satu Mare", "the registry's address is the commune of Satu Mare, Suceava"),
        ["209044"] = ("Cluj", "Dej", "the site is named after Dej and its address is there; the registry's town is the company's"),
        ["214780"] = ("Prahova", "Ariceștii Rahtivani", "the registry writes the county and the commune together"),
        ["220945"] = ("Galați", "Galați", "the postal code is Deva's; the street and the town are Galați's"),
        ["225066"] = ("Cluj", "Aghireșu", "the registry misspells the commune"),
    };

    public static readonly IndicatorDefinition Total = new IndicatorDefinition(
        "co2_ets", "CO2 from large industrial sites",
        "Greenhouse gases in a year, as tonnes of CO2, from the sites in the place that must take part in the EU emissions trading system: power and heating plants, refineries, steel, cement and other large factories. Verified emissions. Cars, home heating, farming and small firms are not in it. Lower is better: EU law makes these emissions fall every year (Directive 2003/87/EC). County and national values are sums of the UATs.",
        "t CO2", Aggregation.Sum, 0, CountyAndCountry) with
    { Direction = IndicatorDirection.LowerIsBetter };

    public static readonly IndicatorDefinition Sites = new(
        "co2_ets_sites", "Large industrial sites that report CO2",
        "Sites in the place with verified emissions in the EU emissions trading system in the year. County and national values are sums of the UATs.",
        "units", Aggregation.Sum, 0, CountyAndCountry);

    public string DatasetId => "ro-ets-emissions";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators =>
    [
        Total, Sites,
        .. Groups.Select(g => new IndicatorDefinition(g.Id, g.Name,
            $"The part of the CO2 of large industrial sites that comes from {g.What}. Verified emissions in a year, in tonnes. County and national values are sums of the UATs.",
            "t CO2", Aggregation.Sum, 0, CountyAndCountry) with
        { PartOf = Total.Id, Direction = IndicatorDirection.LowerIsBetter }),
    ];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public DatasetChecks Checks => new(DatasetId,
        [new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [.. IndicatorIds], null, IssueSeverity.Error), new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Error)],
        [new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error)], [], [], DraftIndicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.Count == 1 ? package.Resources[0] : throw new InvalidDataException($"{PackageName}: expected one file, found {package.Resources.Count}.");
        var file = await context.Raw.GetAsync(SourceRegistry.AnpmEtsEmissions.Id, resource.Url, ct);
        var registry = await context.Raw.GetAsync(SourceRegistry.EcEtsRegistry.Id, RegistryUrl, ct);
        var years = XlsReader.ReadSheets(file.ReadAllBytes()).ToDictionary(s => s.Name.Trim(), s => ReadYear(s.Name.Trim(), s.Rows, context.Issues), StringComparer.Ordinal);
        var places = Places(ReadRegistry(registry.ReadAllBytes()), new SeatPlacer(context.Geography, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct)), context.Geography);
        var items = new List<ItemEntry>();
        var observations = Observations(years, places, context, items);

        var draft = new DatasetDraft(
            DatasetId,
            "CO2 from large industrial sites per municipality (EU emissions trading)",
            "Verified greenhouse gas emissions of the power plants, heating plants and factories in the EU emissions trading system, per municipality, town and commune and by kind of industry, from 2007 (ANPM; places from the European Commission's registry).",
            Categories.Environment, ["CO2", "emissions", "industry", "energy", "climate", "uat"],
            [SourceRegistry.AnpmEtsEmissions.Id, SourceRegistry.EcEtsRegistry.Id], TemporalResolution.Annual, "Annual",
            DraftIndicators, [resource.Url, RegistryUrl], file.RetrievedAt, package.MetadataModified?[..10],
            [
                "ANPM publishes each site's verified emissions without its place. Clar takes the place from the European Commission's registry of the same system, by the site's number, and corrects it where the registry gives the company's office or only a county (the update report lists each).",
                "The CO2 is counted where it goes into the air, not where the electricity, heat or cement is used: a town with a power plant has a high value because it makes electricity for others.",
                "The rules of the system changed: from 2013 it covers more kinds of factories and gases, and some small sites left it. Part of a change between 2012 and 2013 comes from that.",
                "Until 2012 the file lists the chemical plants, and many metal works, only as sites that burn fuel. So CO2 from chemical plants has no value before 2013, and CO2 from burning fuel and from metal works cannot be compared across 2012 and 2013. The total has these sites in every year; the 19 that changed group report 1.2 million tonnes more in 2013 than in 2012.",
                "0 means that a place had such a site before and none reports now: it closed, or it is too small for the system. A place that never had one has no value.",
                "Aircraft and ships in the system belong to no place and are not counted.",
            ],
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [Regrouped] = RegroupedLabel },
            SeriesBreakFlags: [Regrouped]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>One year's sheet: number, operator, activity, tonnes, then the sheet's own total, compared with the sum. Public for tests.</summary>
    public static List<EtsSiteYear> ReadYear(string year, IReadOnlyList<string[]> rows, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(issues);
        if (rows.Count == 0 || !NameNormalizer.Key(rows[0][0]).StartsWith("INSTALLATION CODE", StringComparison.Ordinal))
        {
            throw new InvalidDataException($"ETS emissions {year}: the first column is not the installation code; the layout changed.");
        }

        var sites = new List<EtsSiteYear>();
        double? total = null;
        foreach (var row in rows.Skip(1))
        {
            string Cell(int i) => i < row.Length ? (row[i] ?? "").Trim() : "";
            if (!Numbers.TryParseFinite(Cell(3), out var tonnes))
            {
                if (Cell(0).Length > 0)
                {
                    issues.Warning(IssueCodes.ValueInvalid, $"{year}: site {Cell(0)} has no number of tonnes; left out.", year);
                }

                continue;
            }

            if (Cell(0).Length == 0)
            {
                total = tonnes;
                continue;
            }

            sites.Add(new EtsSiteYear(Cell(0), Cell(1), Cell(2), tonnes));
        }

        if (sites.GroupBy(s => s.Id, StringComparer.Ordinal).Any(g => g.Count() > 1))
        {
            throw new InvalidDataException($"ETS emissions {year}: a site is in the sheet twice.");
        }

        var sum = sites.Sum(s => s.Tonnes);
        var message = string.Create(CultureInfo.InvariantCulture, $"{year}: {sites.Count} sites, {sum:N0} t; the sheet's own total is {total ?? 0:N0} t.");
        if (total is { } t && Math.Abs(t - sum) <= 1)
        {
            issues.Info("source.national_total", message, year);
        }
        else
        {
            issues.Warning("source.national_total", message, year);
        }

        return sites;
    }

    /// <summary>
    /// The Romanian sites of the Commission's file: number → town and postal code. The account holder's columns, which can be
    /// a person's, are never read. Public for tests.
    /// </summary>
    public static Dictionary<string, (string Town, string PostalCode)> ReadRegistry(byte[] file)
    {
        ArgumentNullException.ThrowIfNull(file);
        using Stream stream = file is [0x1F, 0x8B, ..] ? new GZipStream(new MemoryStream(file), CompressionMode.Decompress) : new MemoryStream(file);
        using var reader = new StreamReader(stream, Encoding.UTF8);
        int[]? at = null;
        var sites = new Dictionary<string, (string, string)>(StringComparer.Ordinal);
        foreach (var record in CsvReader.Stream(reader, ','))
        {
            var row = record.Fields;
            if (at is null)
            {
                at = [.. RegistryColumns.Select(c => Array.FindIndex(row, h => h.Trim('\uFEFF', ' ') == c) is var i and >= 0
                    ? i : throw new InvalidDataException($"The Commission's registry file has no column {c}."))];
                continue;
            }

            if (row.Length > at.Max() && row[at[1]] == "RO")
            {
                sites[row[at[0]].Trim()] = (row[at[2]].Trim(), row[at[3]].Trim());
            }
        }

        return sites;
    }

    /// <summary>The UAT of every site that can be placed, with the reason of each correction. Public for tests.</summary>
    public static Dictionary<string, (GeoEntity Uat, string? Reason)> Places(IReadOnlyDictionary<string, (string Town, string PostalCode)> registry, SeatPlacer placer, Core.Geography.GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(registry);
        ArgumentNullException.ThrowIfNull(placer);
        ArgumentNullException.ThrowIfNull(geography);
        var places = new Dictionary<string, (GeoEntity, string?)>(StringComparer.Ordinal);
        foreach (var (id, (town, code)) in registry)
        {
            var corrected = Corrections.TryGetValue(id, out var correction);
            var seat = corrected ? placer.Place(correction.County, correction.Place) : placer.Place(PostalCounties.Of(code) ?? "", town);
            if (seat.UatId is { } uat && geography.Matcher.ById(uat) is { } entity)
            {
                places[id] = (entity, corrected ? correction.Reason : null);
            }
        }

        return places;
    }

    /// <summary>
    /// Tonnes and sites per UAT, county and country and year. A place that had a site has 0 in the later years without one. A
    /// site that cannot be placed counts in the country only and is reported. Public for tests.
    /// </summary>
    public static List<Observation> Observations(
        IReadOnlyDictionary<string, List<EtsSiteYear>> years, IReadOnlyDictionary<string, (GeoEntity Uat, string? Reason)> places, BuildContext context, List<ItemEntry>? items = null)
    {
        ArgumentNullException.ThrowIfNull(years);
        ArgumentNullException.ThrowIfNull(places);
        ArgumentNullException.ThrowIfNull(context);
        var periods = years.Keys.Order(StringComparer.Ordinal).ToList();

        // Two rows of 2007–2025 repeat the operator's name in the activity column: the site's activity of the other years.
        var usual = years.Values.SelectMany(y => y).Where(s => NameNormalizer.Key(s.Activity) != NameNormalizer.Key(s.Name) && !s.Activity.StartsWith("S.C.", StringComparison.Ordinal))
            .GroupBy(s => s.Id, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.GroupBy(s => s.Activity, StringComparer.Ordinal).MaxBy(a => a.Count())!.Key, StringComparer.Ordinal);
        var sums = new Dictionary<(string Indicator, string Geo, string Period), double>();
        var first = new Dictionary<string, string>(StringComparer.Ordinal);
        var unplaced = new Dictionary<string, (string Name, double Tonnes)>(StringComparer.Ordinal);
        var used = new SortedDictionary<string, string>(StringComparer.Ordinal);
        var activities = new SortedDictionary<string, int>(StringComparer.Ordinal);
        foreach (var period in periods)
        {
            var records = new SortedDictionary<string, List<EtsSiteYear>>(StringComparer.Ordinal);
            foreach (var read in years[period])
            {
                var site = NameNormalizer.Key(read.Activity) != NameNormalizer.Key(read.Name) && !read.Activity.StartsWith("S.C.", StringComparison.Ordinal)
                    ? read : read with { Activity = usual.GetValueOrDefault(read.Id, read.Activity) };
                context.RowsRead++;
                var group = GroupOf(site.Activity);
                if (group == Groups[^1].Id)
                {
                    activities[site.Activity] = activities.GetValueOrDefault(site.Activity) + 1;
                }

                IEnumerable<string> geos = [context.Geography.CountryCode];
                if (places.TryGetValue(site.Id, out var place))
                {
                    geos = [place.Uat.Id, place.Uat.ParentId!, context.Geography.CountryCode];
                    (records.TryGetValue(place.Uat.Id, out var list) ? list : records[place.Uat.Id] = []).Add(site);
                    if (place.Reason is { } reason)
                    {
                        used[site.Id] = $"{site.Id} ({site.Name}) in {place.Uat.Name}: {reason}";
                    }
                }
                else
                {
                    unplaced[site.Id] = (site.Name, unplaced.GetValueOrDefault(site.Id).Tonnes + site.Tonnes);
                }

                foreach (var geo in geos)
                {
                    first.TryAdd(geo, period);
                    foreach (var (indicator, value) in new[] { (Total.Id, site.Tonnes), (Sites.Id, 1), (group, site.Tonnes) })
                    {
                        sums[(indicator, geo, period)] = sums.GetValueOrDefault((indicator, geo, period)) + value;
                    }
                }
            }

            foreach (var (uat, list) in records)
            {
                items?.Add(new ItemEntry(Sites.Id, uat, period, [.. list.Select(s => new CountedItem(s.Name, new Dictionary<string, string>(StringComparer.Ordinal) { [ItemFields.Kind] = s.Activity }, Ref: s.Id))]));
                items?.Add(new ItemEntry(Total.Id, uat, period, [.. list.Where(s => s.Tonnes > 0).Select(s => new CountedItem(s.Name, new Dictionary<string, string>(StringComparer.Ordinal) { [ItemFields.Kind] = s.Activity }, Ref: s.Id, Weight: s.Tonnes == 1 ? null : s.Tonnes))]));
            }
        }

        items?.RemoveAll(i => i.Items.Count == 0);
        if (used.Count > 0)
        {
            context.Issues.Info("source.place_corrected", $"{used.Count} sites are placed by hand where the registry's town is not theirs: {string.Join("; ", used.Values)}.");
        }

        if (unplaced.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{unplaced.Count} sites have no place Clar can read; their CO2 is in the national value only: {string.Join("; ", unplaced.OrderByDescending(u => u.Value.Tonnes).Take(10).Select(u => $"{u.Key} ({u.Value.Name}), {u.Value.Tonnes:N0} t in all years"))}."));
        }

        context.Issues.Info("source.other_activities", $"Activities counted as other industry (site-years): {string.Join(", ", activities.Select(a => $"{a.Key} {a.Value}"))}.");
        string[] indicators = [Total.Id, Sites.Id, .. Groups.Select(g => g.Id)];

        // A group no site of the country names in the first years is a group the file did not have yet, not one without CO2.
        var groupFrom = indicators.ToDictionary(i => i, i => periods.FirstOrDefault(p => sums.ContainsKey((i, context.Geography.CountryCode, p))), StringComparer.Ordinal);
        foreach (var (indicator, from) in groupFrom.Where(g => g.Value is not null && g.Value != periods[0]))
        {
            context.Issues.Info("source.group_starts_later", $"{indicator}: no site of the country is in this group before {from}; it has no values until then.");
        }

        return [.. first.OrderBy(f => f.Key, StringComparer.Ordinal).SelectMany(f => periods.Where(p => string.CompareOrdinal(p, f.Value) >= 0)
            .SelectMany(p => indicators.Where(i => groupFrom[i] is { } from && string.CompareOrdinal(p, from) >= 0)
                .Select(i => new Observation(i, f.Key, p, Math.Round(sums.GetValueOrDefault((i, f.Key, p))), RegroupedIds.Contains(i) && p == RegroupedYear ? Regrouped : null))))];
    }

    /// <summary>The group of an activity by its name in the file.</summary>
    public static string GroupOf(string activity)
    {
        var key = NameNormalizer.Key(activity);
        return Groups.FirstOrDefault(g => g.Words.Any(w => key.Contains(w, StringComparison.Ordinal))).Id ?? Groups[^1].Id;
    }
}
