using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;

/// <summary>
/// One RO-ADAPT parameter (ADR-0041, wave 15 R): its RO-ADAPT code, Locatrix's dataset and indicator names, unit,
/// decimals and the two percentile columns that bound the models' median (<c>p25</c>/<c>p75</c> in the basic variables'
/// files, <c>p10</c>/<c>p90</c> in the indices').
/// </summary>
public sealed record RoAdaptParameter(
    string Code,
    string Slug,
    string Title,
    string Description,
    string Name,
    string Definition,
    string Unit,
    int Decimals,
    string Low,
    string High,
    string BandLabel,
    string LowLabel,
    string HighLabel,
    string Category,
    IReadOnlyList<string> Tags,
    string? Direction = null);

/// <summary>
/// RO-ADAPT climate projections per UAT, county and development region (ANM and the RO-ADAPT consortium, CC BY 4.0;
/// https://www.roadapt.ro, checked 2026-12-04). For each parameter and scenario (RCP4.5, RCP8.5) RO-ADAPT publishes one
/// yearly table per level, 1971–2100 (<see cref="RoAdaptCsv"/>); "50" in the file names is the 50th percentile
/// ("Datele simulate folosesc percentila 50", docs "Generalități"). Locatrix publishes the mean of the yearly median over
/// four 30-year windows (owner, Q16), with the mean of the yearly lower and upper percentiles as the model band (ADR-0041
/// amendment). Each place's value is RO-ADAPT's own for that place: county and region values are read from their files,
/// never summed or averaged from the UATs, and there is no national value (RO-ADAPT publishes the country as a grid only).
/// <para>
/// Checks made before writing this builder (2026-12-04): the UAT table's <c>ID</c> is the SIRUTA code (the WFS layer
/// <c>uat_tasadjust_…</c> gives siruta and name for every row: 3,180 of Locatrix's 3,181 UATs found, names agreeing, e.g.
/// 153400 Năsturelu, 54975 Cluj-Napoca, 1017 Alba Iulia; Bucharest comes as its six sectors). The percentiles are across
/// the models, not the UAT's grid cells: the spread is 2.1–2.9 °C of mean temperature in every UAT, as large in the
/// Bucharest sectors as in mountain UATs spanning 2,000 m (Moroeni 2.26 °C), which a spread across cells could not be.
/// </para>
/// </summary>
public sealed class RoAdaptClimateBuilder(RoAdaptParameter parameter) : IDatasetBuilder, IRomaniaSpecific
{
    /// <summary>The scenarios RO-ADAPT publishes, as written in file names and as Locatrix names them.</summary>
    public static IReadOnlyList<(string File, string Name, string Id)> Scenarios { get; } =
    [
        ("rcp45", "RCP4.5", "rcp45"),
        ("rcp85", "RCP8.5", "rcp85"),
    ];

    /// <summary>
    /// RO-ADAPT's development-region numbers and the NUTS 2 codes they stand for, checked on 2026-12-04 by matching every
    /// year's value of <c>reg/tasAdjust_rcp45</c> with the region names of the WFS layer <c>reg_tasadjust_…</c> (1 Nord-Est,
    /// 2 Sud-Est, 3 "Sud" = Sud-Muntenia, 4 "Sud-Vest" = Sud-Vest Oltenia, 5 Vest, 6 Nord-Vest, 7 Centru, 8 București-Ilfov).
    /// </summary>
    public static IReadOnlyDictionary<string, string> RegionCodes { get; } = new Dictionary<string, string>(StringComparer.Ordinal)
    {
        ["1"] = "RO21",
        ["2"] = "RO22",
        ["3"] = "RO31",
        ["4"] = "RO41",
        ["5"] = "RO42",
        ["6"] = "RO11",
        ["7"] = "RO12",
        ["8"] = "RO32",
    };

    private const string Base = "https://www.roadapt.ro/data/table/csv";

    private static readonly IReadOnlyList<(string Folder, string Level)> Levels =
    [
        ("uat", GeoLevels.Lau),
        ("jud", GeoLevels.Nuts3),
        ("reg", GeoLevels.Nuts2),
    ];

    public RoAdaptParameter Parameter { get; } = parameter ?? throw new ArgumentNullException(nameof(parameter));

    public string DatasetId => $"ro-roadapt-{Parameter.Slug}";

    /// <summary>The file of a parameter, scenario and level, as RO-ADAPT names it ("Structură" page).</summary>
    public static string FileUrl(string code, string scenarioFile, string folder) =>
        $"{Base}/{folder}/{code}_{scenarioFile}_year_50_19710101_21001231.csv";

    /// <summary>The indicator id of a scenario: the central one, or a band edge given its column ("p25").</summary>
    public string IndicatorId(string scenarioId, string? column = null) =>
        $"{Parameter.Slug.Replace('-', '_')}_{scenarioId}{(column is null ? "" : $"_{column}")}";

    /// <summary>Per scenario: the median with its band, then the two band edges.</summary>
    public IReadOnlyList<IndicatorDefinition> Indicators =>
    [
        .. Scenarios.SelectMany(s => new[]
        {
            Indicator(IndicatorId(s.Id), $"{Parameter.Name} ({s.Name})",
                $"{Parameter.Definition} Median of RO-ADAPT's climate models (its 50th percentile) under {s.Name}, averaged by Clar over each 30-year window.", s.Name)
                with { Band = new IndicatorBand(IndicatorId(s.Id, Parameter.Low), IndicatorId(s.Id, Parameter.High), Parameter.BandLabel) },
            Indicator(IndicatorId(s.Id, Parameter.Low), $"{Parameter.Name} ({s.Name}), {Parameter.LowLabel}",
                $"{Parameter.Definition} RO-ADAPT's {Parameter.LowLabel} under {s.Name}, averaged by Clar over each 30-year window: the lower edge of the band around the median.", s.Name),
            Indicator(IndicatorId(s.Id, Parameter.High), $"{Parameter.Name} ({s.Name}), {Parameter.HighLabel}",
                $"{Parameter.Definition} RO-ADAPT's {Parameter.HighLabel} under {s.Name}, averaged by Clar over each 30-year window: the upper edge of the band around the median.", s.Name),
        }),
    ];

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    private IndicatorDefinition Indicator(string id, string name, string description, string scenario) =>
        new(id, name, description, Parameter.Unit, Aggregation.None, Parameter.Decimals, [], Direction: Parameter.Direction, Kind: IndicatorKind.Modelled, Scenario: scenario);

    /// <summary>The notes of this parameter's dataset: <see cref="CommonNotes"/>, then whether a side is better.</summary>
    public IReadOnlyList<string> Notes => [.. CommonNotes, Parameter.Direction is null ? NoDirectionNote : HeatNote];

    private const string NoDirectionNote = "A higher or lower climate value is neither better nor worse here.";

    private const string HeatNote = "Lower is better: more extreme heat or drought gets the colours for worse. For the other climate values, neither more nor less is better.";

    /// <summary>The notes every RO-ADAPT dataset carries (the same texts, so one translation each).</summary>
    public static IReadOnlyList<string> CommonNotes { get; } =
    [
        "Modelled values, not measurements: projections of the EURO-CORDEX regional climate models as RO-ADAPT (ANM) bias-adjusts and publishes them, under the scenarios RCP4.5 (emissions stabilised) and RCP8.5 (high emissions). RO-ADAPT says the years up to 2005 are the models' reference (calibration) period, based on ANM's measurements, and later years are fully simulated; 1971–2000 is the models' climate of that period, not the weather observed in it.",
        "RO-ADAPT publishes a value for every year from 1971 to 2100; Clar averages the source's yearly values over each 30-year window (1971–2000, 2021–2050, 2041–2070, 2071–2100). The windows 2021–2050 and 2041–2070 overlap. A single year of a model run is not a forecast of that year's weather, which is why only 30-year means are shown.",
        "The value is the median of the models (RO-ADAPT's 50th percentile). RO-ADAPT does not say over what its percentiles are taken; Clar's check (2026-12-04) found the spread about the same in every UAT, as wide in Bucharest's sectors as in mountain UATs, so it is the spread across the models, not across the UAT's grid cells. The band is Clar's average of the yearly lower and upper percentiles over the window, not the percentiles of the models' 30-year means; it shows how far the models disagree and is not a confidence interval.",
        "Municipality, county and development-region values are RO-ADAPT's own, each computed by RO-ADAPT over the place's area; Clar does not add or average them. There is no national value: RO-ADAPT publishes the country only as a grid.",
        "RO-ADAPT gives Bucharest as its six sectors, which are not places in Clar: Bucharest's municipality value is the source's value for Bucharest county, the same territory.",
    ];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrieved = DateTimeOffset.MaxValue;
        string? modified = null;
        foreach (var scenario in Scenarios)
        {
            var values = new Dictionary<string, Dictionary<string, RoAdaptCsv.WindowMean>>(StringComparer.Ordinal);
            foreach (var (folder, level) in Levels)
            {
                var url = FileUrl(Parameter.Code, scenario.File, folder);
                var file = await context.Raw.GetAsync(SourceRegistry.RoAdapt.Id, url, ct);
                urls.Add(url);
                retrieved = file.RetrievedAt < retrieved ? file.RetrievedAt : retrieved;
                modified = Later(modified, file.LastModified);
                RoAdaptCsv.WindowResult result;
                using (var reader = new StreamReader(file.OpenRead()))
                {
                    result = RoAdaptCsv.WindowMeans(RoAdaptCsv.Read(reader, "p50", Parameter.Low, Parameter.High), RoAdaptCsv.Windows);
                }

                context.RowsRead += result.Rows;
                var where = $"{Parameter.Code} {scenario.Name} {folder}";
                if (result.Duplicates > 0)
                {
                    context.Issues.Warning(IssueCodes.DuplicateObservation, $"{where}: {result.Duplicates} rows repeat a place and year; the first is used.", where);
                }

                if (result.Incomplete.Count > 0)
                {
                    context.Issues.Warning(IssueCodes.SourceMissingPeriod,
                        $"{where}: {result.Incomplete.Count} place windows lack a year and are left out: {Sample(result.Incomplete)}.", where);
                }

                values[level] = Place(context, level, result.Means, where);
            }

            observations.AddRange(Observations(context, scenario.Id, values));
        }

        var draft = new DatasetDraft(
            DatasetId, Parameter.Title, Parameter.Description, Parameter.Category, Parameter.Tags,
            [SourceRegistry.RoAdapt.Id], TemporalResolution.Annual, "When RO-ADAPT republishes its projections",
            Indicators, urls, retrieved, modified, Notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The window means of one level keyed by Locatrix id: UATs by SIRUTA code, counties by their ISO 3166-2:RO letters,
    /// regions by RO-ADAPT's number. A row for a code that is no place of the level is reported with its count.
    /// </summary>
    private static Dictionary<string, RoAdaptCsv.WindowMean> Place(BuildContext context, string level, IReadOnlyList<RoAdaptCsv.WindowMean> means, string where)
    {
        var codes = means.Select(m => m.Id).ToHashSet(StringComparer.Ordinal);
        var lookup = level switch
        {
            GeoLevels.Lau => context.Geography.AtLevel(GeoLevels.Lau).Where(e => e.Codes.Code(RomanianCodes.Siruta) is not null)
                .ToDictionary(e => e.Codes.Code(RomanianCodes.Siruta)!, e => e.Id, StringComparer.Ordinal),
            GeoLevels.Nuts3 => CountyIds(context, codes),
            _ => RegionCodes.Where(r => context.Geography.Matcher.ById(r.Value) is not null).ToDictionary(r => r.Key, r => r.Value, StringComparer.Ordinal),
        };
        var placed = new Dictionary<string, RoAdaptCsv.WindowMean>(StringComparer.Ordinal);
        var unknown = new SortedSet<string>(StringComparer.Ordinal);
        foreach (var mean in means)
        {
            if (lookup.TryGetValue(mean.Id, out var geoId))
            {
                placed[$"{geoId}|{mean.Period}"] = mean;
            }
            else
            {
                unknown.Add(mean.Id);
            }
        }

        if (unknown.Count > 0)
        {
            var described = unknown.Select(code => level == GeoLevels.Lau && context.Geography.MunicipalityOf(code) is { } uat
                ? $"{code} (in {uat.Name})"
                : code).ToList();
            context.Issues.Info("roadapt.not_a_place",
                $"{where}: {unknown.Count} codes in the file are not {level} places here and are not shown: {Sample(described)}.", where);
        }

        return placed;
    }

    /// <summary>
    /// The file's county letters → county id, through the ISO 3166-2:RO letters and names of the county health houses; a
    /// name that matches no county is reported (and its rows with the codes that are no place).
    /// </summary>
    private static Dictionary<string, string> CountyIds(BuildContext context, HashSet<string> codes)
    {
        var ids = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var (letters, name) in CnasContractedProvidersBuilder.Houses.Where(h => codes.Contains(h.Key)))
        {
            if (CountySeries.MatchCounty(context, name, letters) is { } id)
            {
                ids[letters] = id;
            }
        }

        return ids;
    }

    /// <summary>
    /// The observations of one scenario: every placed window's median and band edges. A UAT the UAT file does not list,
    /// whose county has no other UAT (Bucharest: the source lists its sectors), takes its county's value, the same
    /// territory; any other UAT left without values is reported.
    /// </summary>
    private List<Observation> Observations(BuildContext context, string scenarioId, Dictionary<string, Dictionary<string, RoAdaptCsv.WindowMean>> values)
    {
        var result = new List<Observation>();
        var uats = values[GeoLevels.Lau];
        var counties = values[GeoLevels.Nuts3];
        var allUats = context.Geography.AtLevel(GeoLevels.Lau).ToList();
        var listed = uats.Keys.Select(k => k[..k.IndexOf('|', StringComparison.Ordinal)]).ToHashSet(StringComparer.Ordinal);
        var missing = new List<string>();
        foreach (var uat in allUats.Where(u => !listed.Contains(u.Id)))
        {
            var onlyUatOfCounty = uat.ParentId is { } parent && allUats.Count(u => u.ParentId == parent) == 1;
            var fromCounty = onlyUatOfCounty ? counties.Where(c => c.Key.StartsWith($"{uat.ParentId}|", StringComparison.Ordinal)).ToList() : [];
            if (fromCounty.Count == 0)
            {
                missing.Add($"{uat.Id} {uat.Name}");
                continue;
            }

            foreach (var (key, mean) in fromCounty)
            {
                uats[$"{uat.Id}|{key[(key.IndexOf('|', StringComparison.Ordinal) + 1)..]}"] = mean;
            }

            context.Issues.Info("roadapt.uat_from_county",
                $"{Parameter.Code} {scenarioId}: {uat.Name} ({uat.Id}) is not in the UAT file (the source lists its sectors); it takes the source's value for its county, the same territory.", uat.Id);
        }

        if (missing.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched,
                $"{Parameter.Code} {scenarioId}: {missing.Count} UATs have no row in RO-ADAPT's UAT file and no value: {Sample(missing)}.", scenarioId);
        }

        foreach (var level in values.Values)
        {
            foreach (var (key, mean) in level.OrderBy(p => p.Key, StringComparer.Ordinal))
            {
                var geo = key[..key.IndexOf('|', StringComparison.Ordinal)];
                result.Add(new Observation(IndicatorId(scenarioId), geo, mean.Period, Published(mean.Central)));
                result.Add(new Observation(IndicatorId(scenarioId, Parameter.Low), geo, mean.Period, Published(mean.Low)));
                result.Add(new Observation(IndicatorId(scenarioId, Parameter.High), geo, mean.Period, Published(mean.High)));
            }
        }

        return result;
    }

    /// <summary>The decimals of every published RO-ADAPT value and band edge (owner Q6, wave 16).</summary>
    public const int PublishedDecimals = 2;

    /// <summary>
    /// A window mean as published: rounded to <see cref="PublishedDecimals"/> only here, after the mean of the source's
    /// unrounded yearly values (more decimals than a 30-year mean of a model median can carry only add bytes).
    /// </summary>
    public static double Published(double value) => Math.Round(value, PublishedDecimals, MidpointRounding.AwayFromZero);

    private static string Sample(IReadOnlyCollection<string> items) =>
        string.Join(", ", items.Take(12)) + (items.Count > 12 ? $" and {items.Count - 12} more" : "");

    /// <summary>The later of two HTTP <c>Last-Modified</c> dates, as yyyy-MM-dd.</summary>
    private static string? Later(string? current, string? lastModified)
    {
        if (lastModified is null || !DateTimeOffset.TryParse(lastModified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date))
        {
            return current;
        }

        var text = date.UtcDateTime.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        return current is null || string.CompareOrdinal(text, current) > 0 ? text : current;
    }
}
