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
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;

/// <summary>
/// Industrial parks per UAT, from MDLPA's list of October 2024 on data.gov.ro (package
/// <c>situatie-parcuri-industriale-octombrie-2024</c>, CC BY 4.0; read 2026-12-26). One sheet, a row per park: its name with
/// its place in words ("Parcul Industrial Jibou, loc. Jibou jud.Salaj"), its state and its hectares, then a total. The place is
/// read from the words after the last place type and matched within the county; the few names that do not say it are in
/// <see cref="Places"/>. The administrator, contact person and telephone columns are never read.
/// </summary>
public sealed partial class IndustrialParksBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string PackageName = "situatie-parcuri-industriale-octombrie-2024";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Parks = new(
        "industrial_parks", "Industrial parks",
        "Areas with the legal title of industrial park in the municipality, town or commune, whatever their state: working, being fitted out or still an empty field (MDLPA). County and national values are sums of the UATs.",
        "parks", Aggregation.Sum, 0, CountyAndCountry);

    public static readonly IndicatorDefinition Working = new IndicatorDefinition(
        "industrial_parks_working", "Industrial parks that work",
        "Industrial parks that MDLPA lists as operational. County and national values are sums of the UATs.",
        "parks", Aggregation.Sum, 0, CountyAndCountry) with
    { PartOf = "industrial_parks" };

    public static readonly IndicatorDefinition Area = new(
        "industrial_parks_area", "Area of industrial parks",
        "Hectares of all industrial parks in the municipality, town or commune, whatever their state (MDLPA). County and national values are sums of the UATs.",
        "ha", Aggregation.Sum, 1, CountyAndCountry);

    /// <summary>
    /// Parks whose name does not say their place, or says it in a way that cannot be read: words of the normalised name →
    /// county, UAT name and the reason (each checked by hand against the list, 2026-12-26).
    /// </summary>
    public static readonly IReadOnlyList<(string Words, string County, string Uat, string Reason)> Places =
    [
        ("INDUSTRIAL MURES", "Mureș", "Ungheni", "the name gives only the county; the list's address is Vidrasău, a village of Ungheni"),
        ("INDUSTRIAL SEMA", "București", "București", "Bucharest's sector 6"),
        ("INDUSTRIAL BARCANESTI", "Prahova", "Bărcănești", "the name gives the commune without its type"),
        ("INDUSTRIAL ARTEMIS SINANDREI", "Timiș", "Sânandrei", "the name gives the commune without its type"),
        ("INDUSTRIAL VGP BRASOV", "Brașov", "Brașov", "the list misspells it 'Brațov'"),
        ("INDUSTRIAL POPESTI", "Ilfov", "Popești-Leordeni", "the list writes 'Leordeni Popești Leordeni'"),
        ("INDUSTRIAL BUCOVINA", "Suceava", "Salcea", "the park lies in Salcea and Dumbrăveni; counted once, in the first"),
        ("INDUSTRIAL MIJA", "Dâmbovița", "I. L. Caragiale", "the list writes 'I L. CARAGIALE'"),
    ];

    public string DatasetId => "ro-industrial-parks";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [Parks, Working, Area];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resources = package.Resources.Where(r => Path.GetExtension(Uri.UnescapeDataString(r.Url)).Equals(".xls", StringComparison.OrdinalIgnoreCase)).ToList();
        var resource = resources.Count == 1 ? resources[0] : throw new InvalidDataException($"{PackageName}: expected one .xls resource, found {resources.Count}.");
        var file = await context.Raw.GetAsync(SourceRegistry.IndustrialParks.Id, resource.Url, ct);
        var items = new List<ItemEntry>();
        var observations = ReadSheet(XlsReader.ReadSheets(file.ReadAllBytes())[0].Rows, "2024", context, items);

        var draft = new DatasetDraft(
            DatasetId,
            "Industrial parks per municipality (MDLPA)",
            "Industrial parks, how many of them work and how large they are, per municipality, town and commune, from the development ministry's list of October 2024.",
            Categories.Economy, ["industrial parks", "investment", "jobs", "uat"],
            [SourceRegistry.IndustrialParks.Id], TemporalResolution.Snapshot, "When MDLPA publishes a new list",
            DraftIndicators, [resource.Url], file.RetrievedAt, package.MetadataModified?[..10],
            [
                "The list of October 2024. A park has its legal title from a ministry order; the title says nothing about how many firms or jobs it has.",
                "Many parks do not work yet: the list calls them “greenfield” (an empty field) or “în curs de amenajare” (being fitted out). They count as parks and in the area, not as parks that work.",
                "The place is read from the park's name in the list. A park on the land of two communes is counted once, in the first one named.",
                "A place without a park in the list has no value.",
            ]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>One park: its name without the place, its place in words, its county in words.</summary>
    public sealed record ParkName(string Name, string? Place, string? County);

    /// <summary>
    /// Splits "Parcul Industrial Dibo , sat Negoieşti, comuna Brazi, jud. Prahova": the name up to the first place type, the
    /// place after the last one, the county after "jud." or "județul". Public for tests.
    /// </summary>
    public static ParkName ReadName(string cell)
    {
        ArgumentNullException.ThrowIfNull(cell);
        var text = Spaces().Replace(cell, " ").Trim();
        var county = CountyPattern().Match(text);
        var head = county.Success ? text[..county.Index] : text;
        var types = PlacePattern().Matches(head);
        var place = types.Count == 0 ? null : head[(types[^1].Index + types[^1].Length)..].Trim(' ', ',', '(', ')', '.');
        var name = (types.Count == 0 ? head : head[..types[0].Index]).Trim(' ', ',', '(', '.', '–', '-');
        return new ParkName(name, place, county.Success ? county.Groups[1].Value.Trim() : null);
    }

    /// <summary>
    /// The observations and records of the sheet: every park on its UAT, sums for counties and the country, and the file's own
    /// total of hectares as a check. A park with no place, state or area is reported. Public for tests.
    /// </summary>
    public static List<Observation> ReadSheet(IReadOnlyList<string[]> rows, string period, BuildContext context, List<ItemEntry>? items = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var headerRow = rows.Take(5).FirstOrDefault(r => r.Any(c => NameNormalizer.Key(c).StartsWith("DENUMIRE PARC", StringComparison.Ordinal)))
            ?? throw new InvalidDataException($"{PackageName}: no header row with 'Denumire Parc'.");
        int Column(string start) => Array.FindIndex(headerRow, c => NameNormalizer.Key(c).StartsWith(start, StringComparison.Ordinal)) is >= 0 and var i
            ? i
            : throw new InvalidDataException($"{PackageName}: no column '{start}'.");
        var (nameAt, stateAt, areaAt) = (Column("DENUMIRE PARC"), Column("SITUATIA ACTUALA"), Column("SUPRAFATA"));

        var sums = new Dictionary<(string Indicator, string Geo), double>();
        var records = new SortedDictionary<string, List<(CountedItem Item, bool Works, double Area)>>(StringComparer.Ordinal);
        double? fileTotal = null;
        double readTotal = 0;
        foreach (var row in rows.SkipWhile(r => !ReferenceEquals(r, headerRow)).Skip(1))
        {
            string Cell(int i) => i < row.Length ? Spaces().Replace(row[i], " ").Trim() : "";
            if (NameNormalizer.Key(Cell(0)).StartsWith("TOTAL", StringComparison.Ordinal))
            {
                fileTotal = Numbers.TryParseFinite(Cell(areaAt), out var t) ? t : null;
                continue;
            }

            if (Cell(nameAt).Length == 0)
            {
                continue;
            }

            context.RowsRead++;
            var park = ReadName(Cell(nameAt));
            if (!Numbers.TryParseFinite(Cell(areaAt), out var area) || area <= 0)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"'{park.Name}': its area '{Cell(areaAt)}' is not a number; the park is left out.", period);
                continue;
            }

            readTotal += area;
            if (State(Cell(stateAt)) is not { } works)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"'{park.Name}': unknown state '{Cell(stateAt)}'; not counted as a park that works.", period);
                works = false;
            }

            if (PlaceOf(park, context, period) is not { } uat)
            {
                continue;
            }

            foreach (var geo in new[] { uat.Id, uat.ParentId!, context.Geography.CountryCode })
            {
                sums[(Parks.Id, geo)] = sums.GetValueOrDefault((Parks.Id, geo)) + 1;
                sums[(Working.Id, geo)] = sums.GetValueOrDefault((Working.Id, geo)) + (works ? 1 : 0);
                sums[(Area.Id, geo)] = sums.GetValueOrDefault((Area.Id, geo)) + area;
            }

            var item = new CountedItem(park.Name, new Dictionary<string, string>(StringComparer.Ordinal) { [ItemFields.Status] = Cell(stateAt) });
            (records.TryGetValue(uat.Id, out var list) ? list : records[uat.Id] = []).Add((item, works, area));
        }

        if (fileTotal is { } total && Math.Abs(total - readTotal) > 0.5)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange,
                string.Create(CultureInfo.InvariantCulture, $"The list's total is {total:0.##} ha; its parks add up to {readTotal:0.##} ha."), period);
        }

        foreach (var (geo, list) in records)
        {
            items?.Add(new ItemEntry(Parks.Id, geo, period, [.. list.Select(r => r.Item)]));
            if (list.Any(r => r.Works))
            {
                items?.Add(new ItemEntry(Working.Id, geo, period, [.. list.Where(r => r.Works).Select(r => r.Item)]));
            }

            items?.Add(new ItemEntry(Area.Id, geo, period, [.. list.Select(r => r.Item with { Weight = r.Area == 1 ? null : r.Area })]));
        }

        return [.. sums.OrderBy(x => x.Key.Indicator, StringComparer.Ordinal).ThenBy(x => x.Key.Geo, StringComparer.Ordinal)
            .Select(x => new Observation(x.Key.Indicator, x.Key.Geo, period, Math.Round(x.Value, 4)))];
    }

    /// <summary>True for a working park, false for one that is empty or being fitted out, null for a state the list has not used.</summary>
    private static bool? State(string text) => NameNormalizer.Key(text).Replace(" ", "", StringComparison.Ordinal) switch
    {
        "OPERATIONAL" => true,
        "GREENFIELD" or "INCURSDEAMENAJARE" => false,
        _ => null,
    };

    private static GeoEntity? PlaceOf(ParkName park, BuildContext context, string period)
    {
        var key = NameNormalizer.Key(park.Name);
        var (countyName, uatName) = (park.County, park.Place);
        foreach (var known in Places)
        {
            if ($" {key} ".Contains($" {known.Words} ", StringComparison.Ordinal))
            {
                (countyName, uatName) = (known.County, known.Uat);
                context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"'{park.Name}' is placed in {known.Uat} ({known.County}): {known.Reason}.", period);
                break;
            }
        }

        if (countyName is null || uatName is null)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"'{park.Name}' names no place Clar can read; the park is on no place and in no total.", period);
            return null;
        }

        if (CountySeries.MatchCounty(context, countyName, period) is not { } countyId)
        {
            return null;
        }

        return UatNameMatcher.Match(context.Geography, context.Geography.Matcher.ById(countyId)!, uatName, context.Issues, localities: null).Uat;
    }

    [GeneratedRegex(@"\s+", RegexOptions.CultureInvariant)]
    private static partial Regex Spaces();

    [GeneratedRegex(@"\bjud(?:e[tțţ]ul|\.)?\s*([\p{L}][\p{L}\- ]*)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex CountyPattern();

    [GeneratedRegex(@"(?<!\p{L})(?:loc\.|munic\.|mun\.|(?:comuna|municipiul|mun|ora[sșş](?:ul)?|sat)(?=\s))\s*(?=\p{L})", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PlacePattern();
}
