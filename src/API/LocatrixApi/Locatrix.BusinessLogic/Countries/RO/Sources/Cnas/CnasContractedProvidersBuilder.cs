using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;

/// <summary>
/// Providers under contract with the county health insurance houses (CAS) by type and county, from CNAS's lists on
/// data.gov.ro (packages <c>lista-furnizori</c> and <c>denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete</c>):
/// one .xls (one .xlsx) per type of contract, dated in the resource name ("Contracte SPITAL 31.03.2026.xls", "Contracte
/// farmacii 31.03.2024"), one row per contract: contract number, the provider's fiscal code, [type,] name, the house's code
/// ("CAS-AB") [and name] (layouts verified 2026-12-04 for 31.03.2024, 31.03.2025, 31.03.2026). A provider is counted once
/// per house and type by its fiscal code (pharmacies have one row per contract kind). For the list behind each count
/// (ADR-0083) a provider's name is shown only when it is a legal entity's (<see cref="HealthProviderNames"/>): a practice
/// named after its doctor is listed by its type alone, without its name or fiscal code.
/// </summary>
public sealed partial class CnasContractedProvidersBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public static IReadOnlyList<string> Packages { get; } = ["lista-furnizori", "denumire-furnizori-de-servicii-medicale-pe-specialitati-si-judete"];

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Country];

    /// <summary>The types of list, with the words their resource names use after "Contracte" (checked 2026-12-04).</summary>
    public static IReadOnlyList<(IndicatorDefinition Indicator, string[] Names)> Types { get; } =
    [
        (Type("hospitals", "Hospitals under health insurance contract", "Hospitals (public and private)"), ["SPITAL", "SPITALE"]),
        (Type("clinical_outpatient", "Outpatient specialist clinics under health insurance contract", "Providers of outpatient care in clinical specialties (\"ambulatoriu clinic\")"), ["CLIN", "CLINIC", "AMBULATORIU CLINIC"]),
        (Type("paraclinical", "Laboratories and imaging (paraclinical) under health insurance contract", "Providers of paraclinical services: laboratory tests and medical imaging (\"paraclinic\")"), ["PARA", "PARACLINIC"]),
        (Type("dental", "Dental practices under health insurance contract", "Dental care providers (\"stomatologie\")"), ["STOM", "STOMATOLOGII"]),
        (Type("pharmacies", "Pharmacy companies under health insurance contract", "Pharmacy companies (one per fiscal code, however many pharmacies each runs)"), ["FARM", "FARMACII"]),
        (Type("primary_care", "Family medicine practices under health insurance contract", "Primary care (family medicine) providers (practices, not doctors)"), ["MF", "MEDICINA DE FAMILIE"]),
        (Type("medical_devices", "Medical device suppliers under health insurance contract", "Suppliers of medical devices (\"dispozitive medicale\")"), ["DISPO", "DISPOZITIVE", "DISPOZITIVE MEDICALE"]),
        (Type("home_care", "Home care providers under health insurance contract", "Home care providers (\"îngrijiri la domiciliu\")"), ["INGRIJIRI", "INGRIJIRI LA DOMICILIU"]),
        (Type("ambulance", "Ambulance services under health insurance contract", "Pre-hospital emergency care and medical transport providers (\"ambulanță\")"), ["AMB", "AMBULANTE"]),
        (Type("rehabilitation", "Outpatient rehabilitation providers under health insurance contract", "Outpatient medical rehabilitation providers (\"recuperare ambulatorii\")"), ["RECA", "RECUPERARE SANATORII"]),
        (Type("sanatoria", "Sanatoria and preventoria under health insurance contract", "Sanatoria (including spa sanatoria) and preventoria"), ["SANATORII", "SANATORII PREVENTORII"]),
        (Type("national_programmes", "Providers of national health programmes under contract", "Providers of national health programmes (dialysis, radiotherapy and others; \"PNS\")"), ["PNS"]),
    ];

    /// <summary>
    /// The house codes (ISO 3166-2:RO county letters after "CAS-") and their counties. The national house AOPSNAJ is not
    /// in the lists (checked 2026-12-04); an unknown code is reported.
    /// </summary>
    public static IReadOnlyDictionary<string, string> Houses { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["AB"] = "Alba",
        ["AR"] = "Arad",
        ["AG"] = "Argeș",
        ["BC"] = "Bacău",
        ["BH"] = "Bihor",
        ["BN"] = "Bistrița-Năsăud",
        ["BT"] = "Botoșani",
        ["BV"] = "Brașov",
        ["BR"] = "Brăila",
        ["B"] = "București",
        ["BZ"] = "Buzău",
        ["CS"] = "Caraș-Severin",
        ["CL"] = "Călărași",
        ["CJ"] = "Cluj",
        ["CT"] = "Constanța",
        ["CV"] = "Covasna",
        ["DB"] = "Dâmbovița",
        ["DJ"] = "Dolj",
        ["GL"] = "Galați",
        ["GR"] = "Giurgiu",
        ["GJ"] = "Gorj",
        ["HR"] = "Harghita",
        ["HD"] = "Hunedoara",
        ["IL"] = "Ialomița",
        ["IS"] = "Iași",
        ["IF"] = "Ilfov",
        ["MM"] = "Maramureș",
        ["MH"] = "Mehedinți",
        ["MS"] = "Mureș",
        ["NT"] = "Neamț",
        ["OT"] = "Olt",
        ["PH"] = "Prahova",
        ["SM"] = "Satu Mare",
        ["SJ"] = "Sălaj",
        ["SB"] = "Sibiu",
        ["SV"] = "Suceava",
        ["TR"] = "Teleorman",
        ["TM"] = "Timiș",
        ["TL"] = "Tulcea",
        ["VS"] = "Vaslui",
        ["VL"] = "Vâlcea",
        ["VN"] = "Vrancea",
    };

    public string DatasetId => "ro-cnas-contracted-providers";

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [.. Types.Select(t => t.Indicator)];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    private static IndicatorDefinition Type(string id, string name, string what) => new(
        $"providers_{id}", name,
        $"{what} under contract with the county health insurance house on 31 March of the year, counted once per house by fiscal code.",
        "providers", Aggregation.Sum, 0, Derived);

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var lists = new Dictionary<(string Period, string Indicator), ProviderList>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        var undated = new List<string>();
        foreach (var name in Packages)
        {
            var package = await ckan.PackageShowAsync(name, ct);
            CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
            updated = string.CompareOrdinal(package.MetadataModified, updated) > 0 ? package.MetadataModified : updated;
            foreach (var resource in package.Resources)
            {
                var label = resource.Name ?? resource.Url;
                var date = DateOf(resource.Name) ?? DateOf(Path.GetFileName(Uri.UnescapeDataString(resource.Url)));
                if (date is null)
                {
                    undated.Add(label.Trim());
                    continue;
                }

                if (date.Value.Day != 31 || date.Value.Month != 3)
                {
                    context.Issues.Warning(IssueCodes.SourceMissingPeriod, $"'{label}' is dated {date:dd.MM.yyyy}, not 31 March; not read.", resource.Url);
                    continue;
                }

                var period = date.Value.Year.ToString(System.Globalization.CultureInfo.InvariantCulture);
                if (TypeOf(resource.Name) is not { } indicator)
                {
                    context.Issues.Warning(IssueCodes.SourceSchemaChanged, $"'{label}' is not a known type of provider list; not read.", period);
                    continue;
                }

                var file = await context.Raw.GetAsync(SourceRegistry.CnasProviders.Id, resource.Url, ct);
                var sheet = XlsReader.ReadSheets(file.ReadAllBytes()).FirstOrDefault(s => HeaderRow(s.Rows) >= 0)
                    ?? throw new InvalidDataException($"Provider list '{label}' ({period}): no sheet with a 'Numar contract' header.");
                var list = ReadList(sheet.Rows, $"{period} {indicator.Id}", context);
                if (lists.TryGetValue((period, indicator.Id), out var earlier))
                {
                    if (earlier.SameProviders(list))
                    {
                        context.Issues.Info("source.duplicate_resource", $"'{label}' repeats the {indicator.Id} list of {period} exactly; read once.", period);
                    }
                    else
                    {
                        context.Issues.Warning(IssueCodes.DuplicateObservation, $"Two different {indicator.Id} lists for {period}; '{label}' skipped.", period);
                    }

                    continue;
                }

                lists[(period, indicator.Id)] = list;
                urls.Add(resource.Url);
                retrievedAt = file.RetrievedAt > retrievedAt ? file.RetrievedAt : retrievedAt;
                if (NameNormalizer.Key(resource.Name).Contains("RECUPERARE SANATORII", StringComparison.Ordinal))
                {
                    context.Issues.Info("source.renamed_list", $"'{label}' is named \"recuperare sanatorii\" but lists outpatient rehabilitation providers (542 of its 552 providers are in the 2025 \"RECA\" list; the year's sanatoria have their own list); read as outpatient rehabilitation.", period);
                }
            }
        }

        if (lists.Count == 0)
        {
            throw new InvalidDataException($"No dated provider list read from {string.Join(", ", Packages)}.");
        }

        if (undated.Count > 0)
        {
            context.Issues.Info("source.resource_skipped", $"{undated.Count} lists name no date (published 2022-05-13 and 2023-03-30 without one), so their year is unknown; not read: {string.Join("; ", undated)}");
        }

        var observations = Observations(lists, context);
        var items = lists
            .SelectMany(l => l.Value.Items.Select(c => new ItemEntry(l.Key.Indicator, c.Key, l.Key.Period, c.Value)))
            .ToList();
        var draft = new DatasetDraft(
            DatasetId,
            "Health care providers under health insurance contract, by type and county (CNAS)",
            "Hospitals, clinics, laboratories, dental practices, pharmacies, family medicine practices and other providers under contract with the county health insurance houses on 31 March, by type and county, from the National Health Insurance House (CNAS)'s lists of contracted providers on data.gov.ro.",
            Categories.Health, ["health", "health insurance", "hospitals", "pharmacies", "dental care", "primary care", "county"],
            [SourceRegistry.CnasProviders.Id], TemporalResolution.Annual, "Yearly (lists on 31 March)",
            DraftIndicators,
            urls, retrievedAt, updated,
            [
                "One list per type of contract and year, as on 31 March (2024, 2025, 2026). A provider is counted once per county house and type, by its fiscal code: a company running several pharmacies or clinics in a county counts once, and a provider with contracts in two counties counts in both. The national value is the sum of the counties.",
                "These are providers (practices, companies, hospitals), not doctors: the doctors under contract are in “Outpatient specialist doctors under health insurance contract, by county” and “Family doctors under health insurance contract and their average income, by county”.",
                "A county missing from a national list has no provider of that type under contract (0). No sanatoria list was published for 2025.",
                "The 2024 list named \"recuperare sanatorii\" holds outpatient rehabilitation providers (almost all of them are in the 2025 and 2026 outpatient rehabilitation lists); it is read as outpatient rehabilitation.",
                "Lists published without a date (2022, 2023) are not used.",
                "Each county's count lists its providers with the type the list gives (2025 and 2026). A provider's name and fiscal code are shown only for a legal entity (a company, hospital, institution or association, as its name shows); a practice named after its doctor, a sole trader or a civil medical company is listed without them.",
            ]);

        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>Counties' values for every list read (0 for a county the list does not name), then the national sums.</summary>
    private static List<Observation> Observations(Dictionary<(string Period, string Indicator), ProviderList> lists, BuildContext context)
    {
        var counties = context.Geography.Matcher.Entities.Where(e => e.Level == GeoLevels.Nuts3).Select(e => e.Id).ToList();
        var result = new List<Observation>();
        foreach (var ((period, indicator), list) in lists.OrderBy(l => l.Key.Period, StringComparer.Ordinal).ThenBy(l => l.Key.Indicator, StringComparer.Ordinal))
        {
            var none = counties.Where(c => !list.ByCounty.ContainsKey(c)).ToList();
            if (none.Count > 0)
            {
                context.Issues.Info("source.none_listed", $"{indicator}: {none.Count} counties have no provider in the list (published as 0): {string.Join(", ", none)}.", period);
            }

            result.AddRange(counties.Select(c => new Observation(indicator, c, period, list.ByCounty.TryGetValue(c, out var set) ? set.Count : 0)));
            result.Add(new Observation(indicator, context.Geography.CountryCode, period, list.ByCounty.Values.Sum(s => s.Count)));
        }

        foreach (var period in lists.Keys.Select(k => k.Period).Distinct().Order(StringComparer.Ordinal))
        {
            var missing = Types.Where(t => !lists.ContainsKey((period, t.Indicator.Id))).Select(t => t.Indicator.Id).ToList();
            if (missing.Count > 0)
            {
                context.Issues.Info(IssueCodes.SourceMissingResource, $"No list for {string.Join(", ", missing)}.", period);
            }
        }

        return result;
    }

    /// <summary>"Contracte SPITAL 31.03.2026.xls", "contracte-farm-31.03.2026.xls" → the date; null without one.</summary>
    public static DateOnly? DateOf(string? text) =>
        text is not null && DateRegex().Match(text) is { Success: true } m
            && DateOnly.TryParseExact($"{m.Groups["d"].Value}.{m.Groups["m"].Value}.{m.Groups["y"].Value}", "dd.MM.yyyy", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var date)
            ? date
            : null;

    /// <summary>The list's type from its resource name: the words between "Contracte" and the date or "la" ("Contracte CLIN  la 31.03.2025.xls" → clinical outpatient).</summary>
    public static IndicatorDefinition? TypeOf(string? resourceName)
    {
        var key = NameNormalizer.Key(resourceName);
        var match = TypeWordsRegex().Match(key);
        if (!match.Success)
        {
            return null;
        }

        var words = match.Groups["words"].Value.Trim();
        return Types.FirstOrDefault(t => t.Names.Contains(words, StringComparer.Ordinal)).Indicator;
    }

    /// <summary>The index of the header row ("Numar contract" in the first column), or -1.</summary>
    public static int HeaderRow(IReadOnlyList<string[]> rows)
    {
        for (var r = 0; r < Math.Min(rows.Count, 10); r++)
        {
            if (rows[r].Length > 0 && NameNormalizer.Key(rows[r][0]) == "NUMAR CONTRACT")
            {
                return r;
            }
        }

        return -1;
    }

    /// <summary>The providers of one list per county: their fiscal codes, and one record each for the list behind the count.</summary>
    public sealed class ProviderList
    {
        public Dictionary<string, HashSet<string>> ByCounty { get; } = new(StringComparer.Ordinal);

        /// <summary>Per county, one record per fiscal code (its first row), in the list's order.</summary>
        public Dictionary<string, List<CountedItem>> Items { get; } = new(StringComparer.Ordinal);

        public bool SameProviders(ProviderList other) =>
            ByCounty.Count == other.ByCounty.Count
            && ByCounty.All(c => other.ByCounty.TryGetValue(c.Key, out var set) && set.SetEquals(c.Value));
    }

    /// <summary>
    /// Reads one list (rows as <see cref="XlsReader"/> returns them): the house code gives the county (checked against the
    /// house's name where the list has one), the fiscal code the provider. Public for tests.
    /// </summary>
    public static ProviderList ReadList(IReadOnlyList<string[]> rows, string context, BuildContext build)
    {
        var header = HeaderRow(rows);
        if (header < 0)
        {
            throw new InvalidDataException($"Provider list {context}: header 'Numar contract' not found.");
        }

        var columns = rows[header].Select(NameNormalizer.Key).ToList();
        var fiscal = columns.IndexOf("COD FISCAL FURNIZOR");
        var house = columns.IndexOf("COD CAS");
        var houseName = columns.IndexOf("NUME CAS");
        var providerName = columns.IndexOf("NUME FURNIZOR");
        var providerType = columns.IndexOf("TIP FURNIZOR");
        if (fiscal < 0 || house < 0)
        {
            throw new InvalidDataException($"Provider list {context}: columns 'Cod fiscal furnizor' / 'Cod CAS' not found.");
        }

        var list = new ProviderList();
        var checkedHouses = new HashSet<string>(StringComparer.Ordinal);
        var blank = 0;
        var unknown = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var row in rows.Skip(header + 1))
        {
            string Cell(int column) => column >= 0 && column < row.Length ? row[column].Trim() : "";
            if (row.All(c => c.Trim().Length == 0))
            {
                continue;
            }

            build.RowsRead++;
            var code = NameNormalizer.Key(Cell(house));
            code = code.StartsWith("CAS ", StringComparison.Ordinal) ? code[4..] : code;
            if (Cell(fiscal).Length == 0 || code.Length == 0)
            {
                blank++;
                continue;
            }

            if (!Houses.TryGetValue(code, out var countyName) || CountySeries.MatchCounty(build, countyName, context) is not { } geoId)
            {
                unknown.Add(Cell(house));
                continue;
            }

            if (houseName >= 0 && checkedHouses.Add(code))
            {
                CheckHouseName(build, Cell(houseName), geoId, code, context);
            }

            if ((list.ByCounty.TryGetValue(geoId, out var set) ? set : list.ByCounty[geoId] = new HashSet<string>(StringComparer.Ordinal)).Add(Cell(fiscal)))
            {
                (list.Items.TryGetValue(geoId, out var records) ? records : list.Items[geoId] = [])
                    .Add(Item(Cell(providerName), Cell(providerType), Cell(fiscal)));
            }
        }

        if (blank > 0)
        {
            build.Issues.Warning(IssueCodes.ValueInvalid, $"{blank} rows without a fiscal code or house code; not counted.", context);
        }

        if (unknown.Count > 0)
        {
            build.Issues.Warning(IssueCodes.GeoUnmatched, $"House codes that are not a county house; their rows are not counted: {string.Join(", ", unknown)}.", context);
        }

        return list;
    }

    /// <summary>
    /// A provider as the list behind a count shows it: its type as the list writes it ("Spital", "Farmacie"); its name and
    /// fiscal code (<c>Ref</c>) only when the name is a legal entity's (<see cref="HealthProviderNames"/>).
    /// </summary>
    public static CountedItem Item(string? name, string? type, string? fiscalCode)
    {
        var shown = HealthProviderNames.Published(name);
        var fields = string.IsNullOrWhiteSpace(type) ? null : new Dictionary<string, string>(StringComparer.Ordinal) { [ItemFields.Kind] = type.Trim() };
        return new CountedItem(shown, fields, Ref: shown is not null && !string.IsNullOrWhiteSpace(fiscalCode) ? fiscalCode.Trim() : null);
    }

    /// <summary>Warns when a house's name ("CAS  Caras Severin", "CAS M Bucuresti", "CASA DE ASIGURARI DE SANATATE ARAD") names another county than its code.</summary>
    private static void CheckHouseName(BuildContext build, string name, string geoId, string code, string context)
    {
        var key = NameNormalizer.Key(name);
        foreach (var prefix in new[] { "CASA DE ASIGURARI DE SANATATE ", "CAS " })
        {
            key = key.StartsWith(prefix, StringComparison.Ordinal) ? key[prefix.Length..] : key;
        }

        var match = build.Geography.Matcher.MatchName(GeoLevels.Nuts3, key);
        if (!match.IsMatch || match.Entity!.Id != geoId)
        {
            build.Issues.Warning(IssueCodes.SourceSchemaChanged, $"House CAS-{code} is named '{name}', which is not its county; counted under its code.", context);
        }
    }

    [GeneratedRegex(@"(?<d>\d{2})\.(?<m>\d{2})\.(?<y>20\d{2})")]
    private static partial Regex DateRegex();

    [GeneratedRegex(@"^CONTRACTE? (?<words>.+?)(?: LA)? \d{2} \d{2} \d{4}")]
    private static partial Regex TypeWordsRegex();
}
