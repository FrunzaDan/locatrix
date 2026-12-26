using System.Globalization;
using System.Text.RegularExpressions;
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

/// <summary>One combustion unit of a year's inventory; <paramref name="Fuels"/> and <paramref name="Pollutants"/> in the order of the sheet.</summary>
/// <param name="Pollutants">SO2, NOx and dust in tonnes; null for a value withheld as visibly wrong.</param>
public sealed record CombustionUnit(string Name, string Address, double Megawatts, IReadOnlyList<double> Fuels, IReadOnlyList<double?> Pollutants)
{
    public double Terajoules => Fuels.Sum();
}

/// <summary>
/// Large combustion plants (50 MW of heat or more) per UAT, 2024 and 2025 (ADR-0132): ANPM's yearly inventory under Directive
/// 2010/75/EU on data.gov.ro, one row per unit with its address, capacity, fuel by kind and emissions. The place is read from
/// the address. An emission no fuel can give is withheld and reported, with the place's, county's and country's sum of it.
/// </summary>
public sealed partial class CombustionPlantsBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    /// <summary>The packages by year.</summary>
    public static readonly IReadOnlyDictionary<string, string> Packages = new SortedDictionary<string, string>(StringComparer.Ordinal)
    {
        ["2024"] = "instalatii-si-emisii-lcp_directiva-ied_2024",
        ["2025"] = "instalatii-si-emisii-lcp_directiva-ied_2025",
    };

    /// <summary>
    /// The most of a pollutant one terajoule of fuel can give, in tonnes: several times the highest value of the inventories
    /// (SO2 0.15, NOx 0.11, dust 0.01). Above it, the number lost its decimal point (Colterm unit 6,
    /// 2025: NOx 159,926 t from 1,802 TJ).
    /// </summary>
    public static readonly IReadOnlyList<(string Id, string Name, double MostPerTerajoule)> Pollutants = [("so2", "SO2", 5), ("nox", "NOx", 1), ("dust", "dust", 1)];

    private const int FuelColumns = 8;

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>The fuels shown, with the sheet's fuel columns of each: biomass, hard coal, lignite, petroleum coke, fuel oil, natural gas, furnace gas, refinery gas.</summary>
    private static readonly IReadOnlyList<(IndicatorDefinition Indicator, int[] Columns)> Fuels =
    [
        (Fuel("combustion_coal", "Coal burned in large combustion plants", "coal and lignite"), [1, 2]),
        (Fuel("combustion_gas", "Natural gas burned in large combustion plants", "natural gas"), [5]),
        (Fuel("combustion_biomass", "Biomass burned in large combustion plants", "biomass (wood waste, straw)"), [0]),
        (Fuel("combustion_oil_other", "Oil and other fuels burned in large combustion plants", "fuel oil, petroleum coke, refinery gas and furnace gas"), [3, 4, 6, 7]),
    ];

    private static readonly IndicatorDefinition Units = Count("combustion_units", "Large combustion units",
        "Boilers and turbines in the place with 50 megawatts of heat or more that are on the environment agency's inventory, running or not. One power plant can have several.", "units", 0);

    private static readonly IndicatorDefinition Running = Count("combustion_units_running", "Large combustion units that ran",
        "Units of the inventory that burned fuel in the year.", "units", 0) with
    { PartOf = "combustion_units" };

    private static readonly IndicatorDefinition Capacity = Count("combustion_capacity", "Heat capacity of large combustion units",
        "The most heat all units of the inventory in the place can make from their fuel at once, running or not. It is heat, not electricity: a power plant turns only a part of it into electricity.", "MW", 0);

    private static readonly IndicatorDefinition Energy = Count("combustion_fuel", "Fuel burned in large combustion plants",
        "The energy in all the fuel the large combustion plants in the place burned in the year.", "TJ", 0);

    public string DatasetId => "ro-large-combustion-plants";

    private static IReadOnlyList<IndicatorDefinition> DraftIndicators =>
    [
        Units, Running, Capacity, Energy, .. Fuels.Select(f => f.Indicator),
        Count("combustion_so2", "Sulphur dioxide from large combustion plants", "Tonnes of sulphur dioxide (SO2) from the large combustion plants in the place in the year, mostly from coal. Lower is better: EU law sets limits for it and asks Romania to cut it (Directives 2010/75/EU and 2016/2284).", "t", 1) with
        { Direction = IndicatorDirection.LowerIsBetter },
        Count("combustion_nox", "Nitrogen oxides from large combustion plants", "Tonnes of nitrogen oxides (NOx) from the large combustion plants in the place in the year. Lower is better: EU law sets limits for them and asks Romania to cut them (Directives 2010/75/EU and 2016/2284).", "t", 1) with
        { Direction = IndicatorDirection.LowerIsBetter },
        Count("combustion_dust", "Dust from large combustion plants", "Tonnes of dust from the large combustion plants in the place in the year. Lower is better: EU law sets limits for it and asks Romania to cut it (Directives 2010/75/EU and 2016/2284).", "t", 1) with
        { Direction = IndicatorDirection.LowerIsBetter },
    ];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public DatasetChecks Checks => new(DatasetId,
        [new SumsToCheck(GeoLevels.Lau, GeoLevels.Nuts3, [.. IndicatorIds], null, IssueSeverity.Error), new SumsToCheck(GeoLevels.Nuts3, GeoLevels.Country, [.. IndicatorIds], null, IssueSeverity.Error)],
        [new RangeCheck([.. IndicatorIds], 0, null, null, IssueSeverity.Error)], [], [], DraftIndicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    private static IndicatorDefinition Count(string id, string name, string description, string unit, int decimals) =>
        new(id, name, description + " County and national values are sums of the UATs.", unit, Aggregation.Sum, decimals, CountyAndCountry);

    private static IndicatorDefinition Fuel(string id, string name, string what) =>
        Count(id, name, $"The energy in the {what} that the large combustion plants in the place burned in the year.", "TJ", 0) with { PartOf = "combustion_fuel" };

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var placer = new SeatPlacer(context.Geography, await UatLocalities.LoadAsync(context.Raw, context.Geography, ct));
        var observations = new List<Observation>();
        var items = new List<ItemEntry>();
        var urls = new List<string>();
        var (retrieved, updated) = (DateTimeOffset.MinValue, "");
        foreach (var (year, name) in Packages)
        {
            var package = await ckan.PackageShowAsync(name, ct);
            CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
            var resource = package.Resources.Count == 1 ? package.Resources[0] : throw new InvalidDataException($"{name}: expected one file, found {package.Resources.Count}.");
            var file = await context.Raw.GetAsync(SourceRegistry.AnpmCombustionPlants.Id, resource.Url, ct);
            urls.Add(resource.Url);
            retrieved = file.RetrievedAt > retrieved ? file.RetrievedAt : retrieved;
            updated = package.MetadataModified is { Length: >= 10 } m && string.CompareOrdinal(m[..10], updated) > 0 ? m[..10] : updated;
            observations.AddRange(Observations(Read(XlsReader.ReadSheets(file.ReadAllBytes())[0].Rows, year, context.Issues), year, placer, context, items));
        }

        var draft = new DatasetDraft(
            DatasetId,
            "Large combustion plants: fuel burned and pollution, per municipality (ANPM)",
            "Power plants, heating plants and factory boilers of 50 megawatts of heat or more: how many there are, what fuel they burned and how much sulphur dioxide, nitrogen oxides and dust they gave off, per municipality, town and commune, from the environment agency's inventory.",
            Categories.Environment, ["energy", "power plants", "heating", "coal", "gas", "emissions", "uat"],
            [SourceRegistry.AnpmCombustionPlants.Id], TemporalResolution.Annual, "Annual",
            DraftIndicators, urls, retrieved, updated.Length > 0 ? updated : null,
            [
                "The inventory Romania keeps under the EU directive on industrial emissions (2010/75/EU). It has no nuclear, hydro, wind or solar plants: they burn nothing.",
                "Pollution is counted where the plant is. How much of it people breathe depends on the wind and the chimney; the air-quality stations measure that.",
                "One value is withheld because it is visibly wrong: for 2025, unit 6 of Colterm in Timișoara has 159,926 tonnes of nitrogen oxides and 22,655 tonnes of dust, more than all the other plants of the country together. Timișoara, Timiș county and the country have no 2025 value for these two.",
                "The agency's files for 2014–2022 are not used: they give the same emissions for every year.",
                "A place without such a plant on the inventory has no value.",
            ]);
        return new DatasetBuildOutput(draft, observations, items);
    }

    /// <summary>The units of a year's sheet; a pollutant above what its fuel can give is withheld and reported. Public for tests.</summary>
    public static List<CombustionUnit> Read(IReadOnlyList<string[]> rows, string year, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(issues);
        CheckHeader(rows, year);
        var units = new List<CombustionUnit>();
        foreach (var row in rows)
        {
            string Cell(int i) => i < row.Length ? Spaces().Replace(row[i] ?? "", " ").Trim() : "";
            if (!int.TryParse(Cell(0), NumberStyles.None, CultureInfo.InvariantCulture, out _) || Cell(2).Length == 0)
            {
                continue;
            }

            double Value(int i) => Numbers.TryParseFinite(Cell(i), out var v) && v >= 0 ? v
                : throw new InvalidDataException($"Combustion plants {year}: unit {Cell(0)} has no number in column {i + 1}.");
            var fuels = Enumerable.Range(4, FuelColumns).Select(Value).ToList();
            var pollutants = new List<double?>();
            for (var i = 0; i < Pollutants.Count; i++)
            {
                var tonnes = Value(4 + FuelColumns + i);
                var wrong = tonnes > 1 && tonnes > Pollutants[i].MostPerTerajoule * fuels.Sum();
                if (wrong)
                {
                    issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture,
                        $"{year}: {Cell(1)} has {tonnes:N0} t of {Pollutants[i].Name} from {fuels.Sum():N0} TJ of fuel, which no fuel gives; withheld, with the {Pollutants[i].Name} of its place, its county and the country."), year);
                }

                pollutants.Add(wrong ? null : tonnes);
            }

            units.Add(new CombustionUnit(Cell(1), Cell(2), Value(3), fuels, pollutants));
        }

        return units.Count > 0 ? units : throw new InvalidDataException($"Combustion plants {year}: no unit read.");
    }

    /// <summary>The column headings over the numbers, in the order the values are read; another order stops the build.</summary>
    private static void CheckHeader(IReadOnlyList<string[]> rows, string year)
    {
        string[] expected = ["PUTERE", "BIOMASA", "HUILA", "LIGNIT", "COCS", "PACURA", "GAZ NATURAL", "GAZ DE FURNAL", "GAZ DE RAFINARIE", "SO2", "NOX", "PULBERI"];
        for (var i = 0; i < expected.Length; i++)
        {
            var words = string.Join(' ', rows.Take(6).Select(r => 3 + i < r.Length ? NameNormalizer.Key(r[3 + i]) : "")).Replace("PUTEREA", "PUTERE", StringComparison.Ordinal);
            if (!words.Contains(expected[i], StringComparison.Ordinal))
            {
                throw new InvalidDataException($"Combustion plants {year}: column {4 + i} is not '{expected[i]}'; the layout changed.");
            }
        }
    }

    /// <summary>The place of a unit's address ("Brazii de Sus, com. Brazi, str. …, jud. Prahova"). Public for tests.</summary>
    public static Seat PlaceOf(string address, SeatPlacer placer)
    {
        ArgumentNullException.ThrowIfNull(address);
        ArgumentNullException.ThrowIfNull(placer);

        // Two addresses of 2024 have full stops for commas; one gives its county first, without "jud.".
        var text = address.Contains(',', StringComparison.Ordinal) ? address : address.Replace(". ", ", ", StringComparison.Ordinal);
        var seat = placer.Place("", text);
        return seat.UatId is not null ? seat : placer.Place(text.Split(',')[0], text);
    }

    /// <summary>The observations of a year. A unit that cannot be placed is reported and counts in the country only. Public for tests.</summary>
    public static List<Observation> Observations(IReadOnlyList<CombustionUnit> units, string year, SeatPlacer placer, BuildContext context, List<ItemEntry>? items = null)
    {
        ArgumentNullException.ThrowIfNull(units);
        ArgumentNullException.ThrowIfNull(context);
        var byGeo = new SortedDictionary<string, List<CombustionUnit>>(StringComparer.Ordinal);
        void Add(string geo, CombustionUnit unit) => (byGeo.TryGetValue(geo, out var list) ? list : byGeo[geo] = []).Add(unit);
        foreach (var unit in units)
        {
            context.RowsRead++;
            Add(context.Geography.CountryCode, unit);
            var seat = PlaceOf(unit.Address, placer);
            if (seat is { UatId: { } uat, CountyId: { } county })
            {
                Add(uat, unit);
                Add(county, unit);
            }
            else
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"{year}: '{unit.Name}' ({unit.Address}) is in no place Clar can read; it counts in the country only.", year);
            }
        }

        var observations = new List<Observation>();
        foreach (var (geo, list) in byGeo)
        {
            void Value(string indicator, double value) => observations.Add(new Observation(indicator, geo, year, Math.Round(value, 3)));
            Value(Units.Id, list.Count);
            Value(Running.Id, list.Count(u => u.Terajoules > 0));
            Value(Capacity.Id, list.Sum(u => u.Megawatts));
            Value(Energy.Id, list.Sum(u => u.Terajoules));
            foreach (var (indicator, columns) in Fuels)
            {
                Value(indicator.Id, list.Sum(u => columns.Sum(c => u.Fuels[c])));
            }

            for (var i = 0; i < Pollutants.Count; i++)
            {
                if (list.All(u => u.Pollutants[i] is not null))
                {
                    Value($"combustion_{Pollutants[i].Id}", list.Sum(u => u.Pollutants[i]!.Value));
                }
            }

            if (context.Geography.Matcher.ById(geo)?.Level == GeoLevels.Lau)
            {
                CountedItem Item(CombustionUnit u) => new(u.Name, new Dictionary<string, string>(StringComparer.Ordinal)
                {
                    [ItemFields.Capacity] = string.Create(CultureInfo.InvariantCulture, $"{u.Megawatts:0.###} MW"),
                });
                items?.Add(new ItemEntry(Units.Id, geo, year, [.. list.Select(Item)]));
                if (list.Any(u => u.Terajoules > 0))
                {
                    items?.Add(new ItemEntry(Running.Id, geo, year, [.. list.Where(u => u.Terajoules > 0).Select(Item)]));
                }
            }
        }

        return observations;
    }

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();
}
