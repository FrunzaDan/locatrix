using System.Globalization;
using System.Text;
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

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>
/// The money still needed for sewers per UAT: the investment Romania planned for each wastewater agglomeration that does not
/// comply with the Urban Waste Water Treatment Directive (ANAR's Article 17 report for 2022, data.gov.ro, CC BY 4.0). An
/// agglomeration's code holds a SIRUTA code, of its municipality or of a village; that decides the UAT. All 1,164 were read
/// by hand against the name and the coordinates of the Article 15 report (2026-12-26): <see cref="Elsewhere"/> are placed by
/// name, <see cref="CountyOnly"/> serve several UATs or contradict themselves and count for the county and the country.
/// </summary>
public sealed partial class WastewaterInvestmentBuilder : IDatasetBuilder, IDeclaresChecks, IRomaniaSpecific
{
    public const string PackageName = "raportare-directiva-91-271-ec";

    public const string NeedId = "wastewater_investment_need_meur";
    public const string CountId = "wastewater_agglomerations_not_compliant";

    /// <summary>The report's year.</summary>
    public const string Period = "2022";

    private const string NewerUat = "a commune founded since; the code is still that of the commune it left, the coordinates are in the new one";

    private static readonly IReadOnlyList<string> CountyAndCountry = [GeoLevels.Nuts3, GeoLevels.Country];

    /// <summary>Agglomeration code → the UAT it is in and why, where that is not the UAT of the code.</summary>
    public static IReadOnlyDictionary<string, (string UatId, string Reason)> Elsewhere { get; } = new Dictionary<string, (string, string)>(StringComparer.Ordinal)
    {
        ["ROAG_104001_01"] = ("RO_179775", NewerUat), // Săbăreni, from Joița
        ["ROAG_104001_02"] = ("RO_179748", NewerUat), // Cosoba, from Joița
        ["ROAG_103648_01"] = ("RO_179757", NewerUat), // Herăști, from Hotarele
        ["ROAG_105838_01"] = ("RO_179962", NewerUat), // Gălbinași, from Vasilați
        ["ROAG_105918_01"] = ("RO_179739", NewerUat), // Malu, from Vedea
        ["ROAG_75267_01"] = ("RO_77579", NewerUat), // Negrilești, from Munteni
        ["ROAG_161954_01"] = ("RO_166636", NewerUat), // Văleni, from Vaslui
        ["ROAG_135789_01_01"] = ("RO_132404", "the code is of Telega; the name and the coordinates are of Brebu"),
        ["ROAG_77064"] = ("RO_76674", "the code is of a village named Liești in Priponești; the coordinates and the size are of the commune Liești"),
        ["ROAG_84656"] = ("RO_84754", "the code is of Lunca de Jos; the name and the coordinates are of Lunca de Sus"),
        ["ROAG_68477_01"] = ("RO_65752", "the code is of Potlogi; the name and the coordinates are of Ionești, a village of Petrești"),
        ["ROAG_65342_01"] = ("RO_65477", "the code is of Târgoviște; the name and the coordinates are of Teiș, a village of Șotânga"),
        ["ROAG_70878"] = ("RO_70879", "the code is in no register; the name and the coordinates are of the town of Bechet"),
        ["ROAG_34245"] = ("RO_34235", "the code is in no register; one commune of the county has the name"),
    };

    /// <summary>Areas named after places of more than one municipality ("SLANIC-VARBILAU-ALUNIS-BERTEA-STEFESTI").</summary>
    private static readonly string[] Several =
    [
        "ROAG_131899", "ROAG_5229", "ROAG_128070", "ROAG_134443", "ROAG_155788", "ROAG_156730",
        "ROAG_102749", "ROAG_175947", "ROAG_170006", "ROAG_127153", "ROAG_170453", "ROAG_171398",
        "ROAG_118584", "ROAG_134336", "ROAG_86990", "ROAG_68404", "ROAG_40401", "ROAG_135789",
        "ROAG_129255", "ROAG_143469", "ROAG_131540", "ROAG_131577", "ROAG_178698", "ROAG_98505_01",
    ];

    /// <summary>Areas whose code and name disagree, and nothing else says which is right.</summary>
    private static readonly Dictionary<string, string> Unclear = new(StringComparer.Ordinal)
    {
        ["ROAG_85635"] = "the code and the coordinates are of Siculeni, the name of the commune Ciceu",
        ["ROAG_73674"] = "the code and the coordinates are of Piscu Vechi, the name of the commune Ghidici",
        ["ROAG_127910_01"] = "the code and the coordinates are of Optași-Măgura, the name of the commune Sârbii-Măgura",
        ["ROAG_134096_01_03"] = "the code is of Măneciu, the name of a village of Izvoarele and the coordinates are in another county",
    };

    /// <summary>Agglomeration code → why it is on no UAT, only in its county and the country.</summary>
    public static IReadOnlyDictionary<string, string> CountyOnly { get; } =
        Several.Select(c => KeyValuePair.Create(c, "its name is of places in more than one municipality")).Concat(Unclear).ToDictionary(StringComparer.Ordinal);

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } =
    [
        new IndicatorDefinition(NeedId, "Money still needed for sewers",
            "What the works still needed to collect the wastewater would cost, as planned in Romania's report for 2022 to the European Commission. It covers the built-up areas that do not yet meet the EU rules on collecting wastewater (Directive 91/271/EEC). Treatment plants are not in it. Lower is better, because the directive asks for these sewers to be in place already. County and national values also have the areas several municipalities share.",
            "million EUR", Aggregation.Sum, 2, CountyAndCountry, Direction: IndicatorDirection.LowerIsBetter),
        new IndicatorDefinition(CountId, "Built-up areas without complete sewers",
            "How many built-up areas (agglomerations) do not yet meet the EU rules on collecting wastewater, by Romania's report for 2022. An agglomeration can be a town, a village or several villages together. The report is about areas that produce as much wastewater as about 2,000 people or more. County and national values also have the areas several municipalities share.",
            "agglomerations", Aggregation.Sum, 0, CountyAndCountry, Direction: IndicatorDirection.LowerIsBetter),
    ];

    public string DatasetId => "ro-wastewater-investment-need";

    public IReadOnlyCollection<string> IndicatorIds => [NeedId, CountId];

    public DatasetChecks Checks => new(DatasetId, [],
        [new RangeCheck([NeedId], 0, 400, [GeoLevels.Lau], IssueSeverity.Warning), new RangeCheck([CountId], 1, 10, [GeoLevels.Lau], IssueSeverity.Warning)],
        [new CoverageCheck(GeoLevels.Lau, 1050, [NeedId, CountId], null, IssueSeverity.Error)], [],
        Indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal));

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var package = await new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro").PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var resource = package.Resources.Where(r => ResourceName().IsMatch(r.Name ?? "")).ToList() is [var one]
            ? one : throw new InvalidDataException($"{PackageName}: expected one Article 17 file of agglomerations for {Period}.");
        var file = await context.Raw.GetAsync(SourceRegistry.AnarUwwtd.Id, resource.Url, ct);
        var observations = Read(CsvReader.Parse(Encoding.UTF8.GetString(file.ReadAllBytes()).TrimStart('\uFEFF'), ','), context);
        var draft = new DatasetDraft(
            DatasetId,
            "Money still needed for sewers, per municipality (ANAR, report for 2022)",
            "How much money the sewers still missing would cost in each municipality, town and commune, and how many built-up areas do not yet meet the EU rules on collecting wastewater, from the report the water authority made for the European Commission for 2022.",
            Categories.Infrastructure, ["sewers", "wastewater", "investment", "water", "uat"],
            [SourceRegistry.AnarUwwtd.Id], TemporalResolution.Snapshot, "Every two years, with the report to the European Commission",
            Indicators, [resource.Url], file.RetrievedAt, package.MetadataModified is { Length: >= 10 } m ? m[..10] : null,
            [
                "These are planned costs from the report for 2022, not money set aside or paid. Works finished since then are still counted.",
                "Only the sewers are counted. The money for treatment plants is in another file of the report, by plant, and one plant can serve several municipalities.",
                "The 55 areas that already meet the rules are left out, although the report also gives a cost for them (472 million EUR).",
                "For 262 of the 1,164 areas the planned end of the works is before 2025. The report does not say whether they were finished.",
                "Nine areas have a cost of zero in the report. In most of them the pipes are there and only homes still have to be connected; the report says it cannot estimate what connecting homes costs.",
                "A municipality without a value has no such area in the report. It can be compliant, or too small to be in the report: many villages without sewers are not in it.",
                "The money is shown in the municipality of the area's code. A large city's network can also serve the communes around it. Areas named after places in several municipalities count for the county and the country only, so a county can have more than its places together.",
            ]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The cost and the number of areas per UAT, county and country, from the rows of the Article 17 file. Public for tests.</summary>
    public static List<Observation> Read(IReadOnlyList<string[]> rows, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var header = rows.Count > 0 ? rows[0] : throw new InvalidDataException($"{PackageName}: the file is empty.");
        int Column(string name) => Array.FindIndex(header, h => h.Trim() == name) is var i and >= 0 ? i : throw new InvalidDataException($"{PackageName}: no column '{name}'.");
        int code = Column("aggCode"), name = Column("aggName"), status = Column("flaggStatus"), money = Column("flaggInv"), end = Column("flaggExpecDateCompletion");
        var sums = new SortedDictionary<string, (double Money, int Count)>(StringComparer.Ordinal);
        void Add(string geo, double value) => sums[geo] = (sums.GetValueOrDefault(geo).Money + value, sums.GetValueOrDefault(geo).Count + 1);
        var seen = new HashSet<string>(StringComparer.Ordinal);
        var (compliant, compliantMoney, zero, late) = (0, 0d, 0, 0);
        var onCounty = new List<(string Name, double Money)>();
        foreach (var row in rows.Skip(1).Where(r => r.Any(c => !string.IsNullOrWhiteSpace(c))))
        {
            string Cell(int i) => i < row.Length ? (row[i] ?? "").Trim() : "";
            context.RowsRead++;
            var label = $"{Cell(code)} '{Cell(name)}'";
            if (!seen.Add(Cell(code)))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"{label} is in the file twice; only the first row is counted.", Period);
                continue;
            }

            if (!Numbers.TryParseFinite(Cell(money), out var value) || value < 0 || Cell(status) is not ("C" or "NC"))
            {
                context.Issues.Warning(IssueCodes.ValueInvalid, $"{label} has the status '{Cell(status)}' and the cost '{Cell(money)}'; left out.", Period);
                continue;
            }

            if (Cell(status) == "C")
            {
                compliant++;
                compliantMoney += value;
                continue;
            }

            zero += value == 0 ? 1 : 0;
            late += string.CompareOrdinal(Cell(end), "2025") < 0 && Cell(end).Length > 0 ? 1 : 0;
            Add(context.Geography.CountryCode, value);
            var (uat, county) = Place(Cell(code), Cell(name), context);
            if (county is null)
            {
                context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture, $"{label}: its code is of no place; {value:0.00} million EUR count for the country only."), Period);
                continue;
            }

            Add(county, value);
            if (uat is null)
            {
                onCounty.Add((Cell(name), value));
            }
            else
            {
                Add(uat, value);
            }
        }

        if (sums.Count == 0)
        {
            throw new InvalidDataException($"{PackageName}: no area without complete sewers read.");
        }

        var all = sums[context.Geography.CountryCode];
        context.Issues.Info("source.agglomerations", string.Create(CultureInfo.InvariantCulture,
            $"{all.Count:N0} areas do not comply ({all.Money:N1} million EUR), {all.Count - onCounty.Count:N0} of them on a UAT; {zero:N0} have a cost of zero and {late:N0} a planned end before 2025. Left out: {compliant:N0} that comply ({compliantMoney:N1} million EUR)."), Period);
        if (onCounty.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{onCounty.Count:N0} areas ({onCounty.Sum(o => o.Money):N1} million EUR) count for their county and the country, on no UAT, because they serve several or their code and name disagree: {string.Join("; ", onCounty.OrderByDescending(o => o.Money).Select(o => $"{o.Name} {o.Money:0.0}"))}."), Period);
        }

        return [.. sums.SelectMany(s => new[] { new Observation(NeedId, s.Key, Period, Math.Round(s.Value.Money, 6)), new Observation(CountId, s.Key, Period, s.Value.Count) })];
    }

    /// <summary>The UAT and the county of an area; no UAT where the source does not say it clearly. Public for tests.</summary>
    public static (string? UatId, string? CountyId) Place(string code, string name, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(code);
        ArgumentNullException.ThrowIfNull(context);
        var geography = context.Geography;
        if (Elsewhere.TryGetValue(code, out var other) && geography.Matcher.ById(other.UatId) is { } known)
        {
            context.Issues.Info(IssueCodes.GeoFuzzyMatch, $"{code} '{name}' is {known.Id} ({known.Name}): {other.Reason}.", Period);
            return (known.Id, known.ParentId);
        }

        if (AreaCode().Match(code) is not { Success: true } match || geography.MunicipalityOf(match.Groups["siruta"].Value) is not { ParentId: { } county } uat)
        {
            return (null, null);
        }

        if (CountyOnly.TryGetValue(code, out var reason))
        {
            context.Issues.Info(IssueCodes.GeoAmbiguous, $"{code} '{name}' is on no UAT: {reason}.", Period);
            return (null, county);
        }

        // A new report can bring a name that is another municipality's of the county; it is not placed until somebody reads it.
        if (UatNameMatcher.Resolve(geography, geography.Matcher.ById(county)!, name, null) is { Kind: UatMatchKind.Exact, Uat: { } named } && named.Id != uat.Id)
        {
            context.Issues.Warning(IssueCodes.GeoAmbiguous, $"{code} '{name}': the code is of {uat.Name}, the name of {named.Name}; on no UAT.", Period);
            return (null, county);
        }

        return (uat.Id, county);
    }

    [GeneratedRegex(@"^ROAG_(?<siruta>\d+)(_\d+)*$", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
    private static partial Regex AreaCode();

    [GeneratedRegex(@"^UWWTD Art\.17\s+FLAAgglomerations? 2022$", RegexOptions.CultureInvariant)]
    private static partial Regex ResourceName();
}
