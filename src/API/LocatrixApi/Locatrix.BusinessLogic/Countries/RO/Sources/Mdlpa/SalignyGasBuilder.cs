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
/// Gas distribution projects of the Anghel Saligny programme per UAT (MDLPA, data.gov.ro, CC BY 4.0, list of May 2024): 807
/// projects with the state-budget lei of 2022–2028. The programme's full list (<see cref="MdlpaSalignyAllocationsBuilder"/>)
/// has none of them. A project of an association of municipalities (ADI) serves several places: it counts for its county and
/// the country, on no UAT.
/// </summary>
public sealed partial class SalignyGasBuilder : IDatasetBuilder, IRomaniaSpecific
{
    public const string PackageName = "pni-anghel-saligny-lista-obiectivelor-finantate-distributie-gaze-naturale";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition Allocated = new IndicatorDefinition(
        "saligny_gas_allocated", "Allocated for gas networks (Anghel Saligny programme)",
        "State-budget money for 2022–2028 set aside for building or extending gas networks in the municipality, town or commune through the Anghel Saligny programme. Money promised, not money paid. County and national values also have the projects several places share.",
        "lei", Aggregation.Sum, 0, CountyAndCountry) with
    { MoneyBasis = IndicatorMoneyBasis.Allocated };

    public static readonly IndicatorDefinition Projects = new(
        "saligny_gas_projects", "Gas network projects (Anghel Saligny programme)",
        "Projects to build or extend gas networks in the municipality, town or commune on the list of the Anghel Saligny programme. County and national values also have the projects several places share.",
        "projects", Aggregation.Sum, 0, CountyAndCountry);

    public string DatasetId => "ro-saligny-gas-allocations";

    public IReadOnlyCollection<string> IndicatorIds => [Allocated.Id, Projects.Id];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.Count == 1 ? package.Resources[0] : throw new InvalidDataException($"{PackageName}: expected one file, found {package.Resources.Count}.");
        var date = package.MetadataModified is { Length: >= 10 } m ? m[..10] : throw new InvalidDataException($"{PackageName} has no modification date.");
        var file = await context.Raw.GetAsync(SourceRegistry.SalignyGas.Id, resource.Url, ct);
        var items = new List<ItemEntry>();
        var observations = Read(XlsxReader.ReadFirstSheet(file.ReadAllBytes()), date[..4], context, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct), items);
        var draft = new DatasetDraft(
            DatasetId,
            "Anghel Saligny programme: gas networks per municipality (MDLPA)",
            "Projects to build or extend gas networks through the Anghel Saligny national investment programme, and the state-budget money allocated to them for 2022–2028, per municipality, town and commune, from the development ministry's list.",
            Categories.PublicMoney, ["public money", "gas", "energy", "investment", "Anghel Saligny", "uat"],
            [SourceRegistry.SalignyGas.Id], TemporalResolution.Snapshot, "When MDLPA publishes a new list",
            [Allocated, Projects], [resource.Url], file.RetrievedAt, date,
            [
                "The list of May 2024. The sums are allocated for 2022–2028; they are not money paid.",
                "These projects are not in dataset “Anghel Saligny programme: state budget allocated per municipality (MDLPA)”: none of their numbers is in the programme's full list, which is about water, sewers, roads and bridges.",
                "A project of an association of municipalities serves several places and the list does not split its money. It counts for the county and the country and on no place, so a county can have more than its places together.",
                "A place without a project of its own in the list has no value, although an association it belongs to may have one.",
            ]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>The projects and lei per UAT, county and country. Public for tests.</summary>
    public static List<Observation> Read(IReadOnlyList<string[]> rows, string period, BuildContext context, UatLocalities? localities, List<ItemEntry>? items = null)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var header = rows.Take(12).FirstOrDefault(r => r.Any(c => NameNormalizer.Key(c) == "CATEGORIE UAT")) ?? throw new InvalidDataException($"{PackageName}: no header row with 'Categorie UAT'.");
        int Column(string start) => Array.FindIndex(header, c => NameNormalizer.Key(c).StartsWith(start, StringComparison.Ordinal)) is var i and >= 0
            ? i : throw new InvalidDataException($"{PackageName}: no column '{start}'.");
        int county = Column("JUDETUL"), kind = Column("CATEGORIE UAT"), uat = Array.FindIndex(header, c => NameNormalizer.Key(c) == "UAT"), title = Column("DENUMIRE OBIECTIV"), lei = Column("SUME ALOCATE");
        var sums = new SortedDictionary<string, (double Lei, int Count)>(StringComparer.Ordinal);
        void Add(string geo, double value) => sums[geo] = (sums.GetValueOrDefault(geo).Lei + value, sums.GetValueOrDefault(geo).Count + 1);
        var records = new SortedDictionary<string, List<(CountedItem Item, double Lei)>>(StringComparer.Ordinal);
        var tally = new UatMatchTally();
        var (shared, sharedLei) = (0, 0d);
        foreach (var row in rows.SkipWhile(r => !ReferenceEquals(r, header)).Skip(1))
        {
            string Cell(int i) => i >= 0 && i < row.Length ? Spaces().Replace(row[i] ?? "", " ").Trim() : "";
            if (!int.TryParse(Cell(0), NumberStyles.None, CultureInfo.InvariantCulture, out _))
            {
                continue;
            }

            context.RowsRead++;
            if (!Numbers.TryParseFinite(Cell(lei), out var value) || value <= 0)
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"Project {Cell(0)} ({Cell(uat)}, {Cell(county)}) has no sum in lei; left out.", period);
                continue;
            }

            Add(context.Geography.CountryCode, value);
            if (CountySeries.MatchCounty(context, Cell(county), period) is not { } countyId)
            {
                continue;
            }

            Add(countyId, value);
            if (NameNormalizer.Key(Cell(kind)).StartsWith("ADI", StringComparison.Ordinal))
            {
                shared++;
                sharedLei += value;
                continue;
            }

            if (UatNameMatcher.Match(context.Geography, context.Geography.Matcher.ById(countyId)!, $"{Cell(kind)} {Cell(uat)}", context.Issues, localities, tally, value).Uat is { } place)
            {
                Add(place.Id, value);
                (records.TryGetValue(place.Id, out var list) ? list : records[place.Id] = []).Add((new CountedItem(Cell(title), new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    [ItemFields.AmountLei] = value.ToString("0.##", CultureInfo.InvariantCulture),
                }), value));
            }
        }

        if (sums.Count == 0)
        {
            throw new InvalidDataException($"{PackageName}: no project read.");
        }

        tally.Report(context.Issues, "Places of the gas projects", withMoney: true, period);
        context.Issues.Info("source.shared_projects", string.Create(CultureInfo.InvariantCulture,
            $"{shared} projects of associations of municipalities ({sharedLei:N0} lei) count for their county and the country, on no place."), period);
        foreach (var (geo, list) in records)
        {
            items?.Add(new ItemEntry(Projects.Id, geo, period, [.. list.Select(r => r.Item)]));
        }

        return [.. sums.SelectMany(s => new[] { new Observation(Allocated.Id, s.Key, period, Math.Round(s.Value.Lei, 2)), new Observation(Projects.Id, s.Key, period, s.Value.Count) })];
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
