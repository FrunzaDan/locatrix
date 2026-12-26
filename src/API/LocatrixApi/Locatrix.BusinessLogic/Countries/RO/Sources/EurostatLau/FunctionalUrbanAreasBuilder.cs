using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.EurostatLau;

/// <summary>
/// The functional urban area of each UAT and its part in it, from the columns CITY ID and FUA ID of Eurostat's list of local
/// administrative units (the file <c>ro-lau-degurba</c> reads). A <c>table</c> spec cannot say it: the part (city, commuting
/// zone, none) is read from two columns, and an empty cell is an answer here, "in no urban area", not a missing value.
/// </summary>
public sealed class FunctionalUrbanAreasBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string Url = "https://ec.europa.eu/eurostat/documents/345175/501971/EU-27-LAU-2025-NUTS-2024.xlsx/574c9e4a-2dae-99fe-5510-3fd18d8e90c2?t=1771601900130";

    public const string RoleId = "urban_area_role";
    public const string AreaId = "urban_area";

    public const int City = 1;
    public const int CommutingZone = 2;
    public const int NoArea = 3;

    /// <summary>The code of <see cref="AreaId"/> for a UAT outside every area.</summary>
    public const int InNone = 0;

    private static readonly TableFormatSpecFile Format = new("xlsx", "RO");

    /// <summary>
    /// Eurostat's areas, by the people living in them (the file's population column), the largest first: the code is the
    /// number in Eurostat's id (RO001F is 1). A new or renamed area stops the build, since every name needs its Romanian.
    /// </summary>
    public static IReadOnlyList<ValueCategory> Areas { get; } =
    [
        new(1, "București"), new(24, "Iași"), new(23, "Constanța"), new(3, "Timișoara"), new(26, "Brașov"), new(2, "Cluj-Napoca"), new(4, "Craiova"), new(27, "Ploiești"),
        new(6, "Oradea"), new(25, "Galați"), new(28, "Pitești"), new(8, "Arad"), new(7, "Bacău"), new(9, "Sibiu"), new(10, "Târgu Mureș"), new(30, "Buzău"),
        new(29, "Baia Mare"), new(5, "Brăila"), new(33, "Râmnicu Vâlcea"), new(18, "Târgoviște"), new(15, "Focșani"), new(31, "Satu Mare"), new(11, "Piatra-Neamț"), new(22, "Bistrița"),
        new(32, "Botoșani"), new(36, "Vaslui"), new(16, "Târgu Jiu"), new(19, "Slatina"), new(35, "Drobeta-Turnu Severin"), new(17, "Tulcea"), new(12, "Călărași"), new(37, "Deva"),
    ];

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        new IndicatorDefinition(RoleId, "Place in an urban area: city or commuting zone",
            "Whether the place is one of the cities of an urban area, lies in the zone from which people commute to that city, or is in no urban area. A place is in the commuting zone when at least 15 % of its employed residents work in the city. In no urban area is an answer of the source, not missing data.",
            "category", Aggregation.None, 0, []) with
        { Categories = [new(City, "the city"), new(CommutingZone, "commuting zone of a city"), new(NoArea, "in no urban area")] },
        new IndicatorDefinition(AreaId, "Urban area the place belongs to",
            "The functional urban area of the place: a city and the places around it from which people commute to work there. It carries the name of its city. An area can cross the county border.",
            "category", Aggregation.None, 0, []) with
        { Categories = [new(InNone, "in no urban area"), .. Areas] },
    ];

    public string DatasetId => "ro-functional-urban-areas";

    public IReadOnlyCollection<string> IndicatorIds => [RoleId, AreaId];

    public DatasetChecks Checks => new(DatasetId, [], [], [new CoverageCheck(GeoLevels.Lau, 3180, [RoleId, AreaId], null, IssueSeverity.Error)], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var file = await context.Raw.GetAsync(SourceRegistry.Eurostat.Id, Url, ct);
        var observations = Read(TableFileReader.ReadRows(file, Format), context);
        var updated = DateTimeOffset.TryParse(file.LastModified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date)
            ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;
        var draft = new DatasetDraft(
            DatasetId,
            "Urban areas: cities and the places people commute from (functional urban areas)",
            "Which of Romania's 32 functional urban areas each municipality, town and commune belongs to, and whether it is the city itself or part of its commuting zone, from Eurostat's list of local administrative units.",
            Categories.Demographics, ["urban area", "commuting", "metropolitan area", "cities", "uat"],
            [SourceRegistry.Eurostat.Id], TemporalResolution.Annual, "Annual (Eurostat list of local administrative units)",
            Indicators, [Url], file.RetrievedAt, updated,
            [
                "Only cities where most people live in a dense centre of at least 50,000 people have an urban area. Many municipalities are smaller, so a municipality can be in no urban area or in the commuting zone of another city.",
                "This is a statistical area drawn from where people work. It is not the metropolitan association that town halls form by law, and it gives a place no rights or duties.",
                "The cities of Timișoara and Iași also take in the communes grown together with them: Dumbrăvița, Ghiroda and Giroc, and Valea Lupului.",
                "Eurostat redraws the areas when it has new commuting data, and has done so since 2021. Do not compare this list with older ones: a place can change its class without any change on the ground.",
                "The list is published as “LAU 2025”, with 2024 as Romania's period, and is joined by the SIRUTA code.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The part and the area of each UAT of the sheet's rows. Public for tests.</summary>
    public static List<Observation> Read(IReadOnlyList<string[]> rows, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var header = rows.Count > 0 ? rows[0] : throw new InvalidDataException("The LAU sheet is empty.");
        int Column(string name) => Array.FindIndex(header, h => h.Trim() == name) is var i and >= 0 ? i : throw new InvalidDataException($"The LAU sheet has no column '{name}'.");
        int period = Column("PERIOD"), code = Column("LAU CODE"), cityId = Column("CITY ID"), areaId = Column("FUA ID"), areaName = Column("FUA_NAME");
        var known = Areas.ToDictionary(a => a.Code, a => NameNormalizer.Key(a.Label));
        var result = new List<Observation>();
        var parts = new int[4];
        var found = new HashSet<int>();
        foreach (var row in rows.Skip(1).Where(r => r.Any(c => !string.IsNullOrWhiteSpace(c))))
        {
            string Cell(int i) => i < row.Length ? (row[i] ?? "").Trim() : "";
            context.RowsRead++;
            var year = TablePeriods.Read(Cell(period)) ?? throw new InvalidDataException($"LAU {Cell(code)} has the period '{Cell(period)}'.");
            if (context.Geography.MunicipalityOf(Cell(code)) is not { } uat)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, $"LAU code '{Cell(code)}' is no UAT; left out.", year);
                continue;
            }

            var area = InNone;
            if (Cell(areaId).Length > 0)
            {
                area = Number(Cell(areaId), 'F');
                if (!known.TryGetValue(area, out var name) || name != NameNormalizer.Key(Cell(areaName)))
                {
                    throw new InvalidDataException($"Urban area {Cell(areaId)} '{Cell(areaName)}' is not in the builder's list.");
                }

                found.Add(area);
            }

            var isCity = Cell(cityId).Length > 0;
            if (isCity && Number(Cell(cityId), 'C') != area)
            {
                throw new InvalidDataException($"LAU {Cell(code)} is in the city {Cell(cityId)} but in the area '{Cell(areaId)}'.");
            }

            var part = isCity ? City : area == InNone ? NoArea : CommutingZone;
            parts[part]++;
            result.Add(new Observation(RoleId, uat.Id, year, part));
            result.Add(new Observation(AreaId, uat.Id, year, area));
        }

        if (found.Count == 0)
        {
            throw new InvalidDataException("The LAU sheet names no urban area.");
        }

        context.Issues.Info("source.urban_areas", string.Create(CultureInfo.InvariantCulture,
            $"{found.Count} of {Areas.Count} urban areas: {parts[City]:N0} UATs are cities, {parts[CommutingZone]:N0} in a commuting zone, {parts[NoArea]:N0} in no urban area."));
        return result;
    }

    /// <summary>The number in Eurostat's id of a city (RO001C) or an area (RO001F).</summary>
    private static int Number(string id, char kind) =>
        id.Length == 6 && id.StartsWith("RO", StringComparison.Ordinal) && id[5] == kind
        && int.TryParse(id.AsSpan(2, 3), NumberStyles.None, CultureInfo.InvariantCulture, out var number)
            ? number : throw new InvalidDataException($"'{id}' is no id of a Romanian {(kind == 'C' ? "city" : "urban area")}.");
}
