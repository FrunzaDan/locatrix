using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.IO;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm;

/// <summary>
/// <c>ro-climate-uat</c> (ADR-0068): yearly climate per UAT, county and the country, 1961 to the last complete year, from
/// ANM's daily climate grids on data.gov.ro (package <c>date-meteorologice-zilnice-gridate</c>, CC BY 4.0; one NetCDF-4
/// file per variable and year, read with PureHDF by <see cref="ClimateGridReader"/>). Each file is reduced once to UAT
/// values through a cell → UAT table (<see cref="ClimateCellTable"/>) and the result kept in the disk cache by the file's
/// SHA-256, so a later build reads 195 small entries instead of 7.5 GB of grids. Values are modelled (interpolated by ANM
/// from its stations), never ranked against observations; a direction only on hot days (ADR-0097).
/// </summary>
public sealed partial class ClimateUatBuilder(TimeProvider clock, IComputeCache? cache = null) : IDatasetBuilder, IRomaniaSpecific
{
    public const string Id = "ro-climate-uat";

    /// <summary>The data.gov.ro package that lists the files.</summary>
    public const string PackageName = "date-meteorologice-zilnice-gridate";

    /// <summary>The source file of the grids (<c>anm-climate-grids.source.json</c>).</summary>
    public const string SourceId = "anm-climate-grids";

    /// <summary>The scenario every indicator carries: modelled indicators name what produced them (ADR-0041); not translated.</summary>
    public const string Scenario = "ANM 1 km";

    /// <summary>ANM's first year.</summary>
    public const int FirstYear = 1961;

    /// <summary>Files reduced at once: each holds about 15 MB of cell sums, PureHDF a day's chunk (8 GB machine).</summary>
    private const int Parallelism = 2;

    private static readonly string CodeHash = ClimateGridReader.CodeHash;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private static readonly IReadOnlyList<string> NoDerived = [];

    public static readonly IndicatorDefinition MaximumTemperature = Indicator("tmax_mean", "Mean daily maximum temperature",
        "The year's mean of the daily maximum air temperature, in °C: ANM's daily 1 km grid, each cell's yearly mean averaged over the place's cells.", "°C", 1);

    public static readonly IndicatorDefinition MinimumTemperature = Indicator("tmin_mean", "Mean daily minimum temperature",
        "The year's mean of the daily minimum air temperature, in °C: ANM's daily 1 km grid, each cell's yearly mean averaged over the place's cells.", "°C", 1);

    public static readonly IndicatorDefinition Precipitation = Indicator("precipitation_total", "Annual precipitation",
        "The year's total precipitation, in mm (litres per square metre): ANM's daily 1 km grid summed over the year in each cell, averaged over the place's cells.", "mm", 0);

    public static readonly IndicatorDefinition HotDays = Indicator("hot_days", "Hot days (maximum of 30 °C or more)",
        "Days in the year with a maximum air temperature of 30 °C or more, counted in each cell of ANM's daily 1 km grid and averaged over the place's cells.", "days", 1)
        with
    { Direction = IndicatorDirection.LowerIsBetter };

    public static readonly IndicatorDefinition FrostDays = Indicator("frost_days", "Frost days (minimum below 0 °C)",
        "Days in the year with a minimum air temperature below 0 °C, counted in each cell of ANM's daily 1 km grid and averaged over the place's cells.", "days", 1);

    public static IReadOnlyList<IndicatorDefinition> Indicators { get; } = [MaximumTemperature, MinimumTemperature, Precipitation, HotDays, FrostDays];

    public static IReadOnlyList<string> Notes { get; } =
    [
        "Modelled values, not measurements at a place: ANM interpolates and homogenises its weather stations' daily measurements into a grid of about 1 km (0.01°). Clar averages, for each year, the grid cells whose centre lies in the place; a municipality too small to hold a cell centre takes the cell nearest a point inside it.",
        "County and national values are the mean over all the cells of their municipalities (each cell counts once), not the mean of the municipalities' values.",
        "Temperatures are the year's mean of each cell's daily maximum or minimum; precipitation is each cell's total for the year. Hot days (maximum of 30 °C or more) and frost days (minimum below 0 °C) are counted in each cell and then averaged, so a value such as 12.4 days is the average over the place's cells.",
        "ANM's files are not all on the same grid, and the window of the observation day differs between the older and the newer files (the update report lists both by year). Each year is averaged over the cells of its own grid; a cell with values on some days only is left out of that year and reported.",
        "The year in progress is left out until it is complete.",
        "Fewer hot days are better; for the other climate values, neither more nor less is better.",
    ];

    /// <summary>The break ANM's files show (build report: grid and day window by year): 2023 is the first year of the new series (ADR-0009 amendment).</summary>
    public static SeriesBreak GridBreak { get; } = new(2023, "grid_and_day_changed",
        "break in series: from 2023 ANM's files use another grid and another observation day (06–18 UTC for the maximum, 18–06 UTC for the minimum, 06–06 UTC for precipitation, instead of 18–18 UTC)");

    public string DatasetId => Id;

    public IReadOnlyCollection<string> IndicatorIds => [.. Indicators.Select(i => i.Id)];

    private static IndicatorDefinition Indicator(string id, string name, string description, string unit, int decimals) =>
        new(id, name, description, unit, Aggregation.None, decimals, NoDerived, Kind: IndicatorKind.Modelled, Scenario: Scenario);

    /// <summary>One file of the package: its variable and year.</summary>
    public sealed record GridResource(ClimateVariable Variable, int Year, string Url);

    /// <summary>The package's grid files (<c>daily_precip_1961.nc</c>, <c>daily_tmin_synop_…</c>, <c>daily_tmax_synop_…</c>); other resources are ignored.</summary>
    public static IReadOnlyList<GridResource> Resources(IEnumerable<CkanResource> resources)
    {
        ArgumentNullException.ThrowIfNull(resources);
        var found = new List<GridResource>();
        foreach (var resource in resources)
        {
            var match = FileName().Match(resource.Url);
            if (!match.Success)
            {
                continue;
            }

            var variable = match.Groups["var"].Value switch
            {
                "precip" => ClimateVariable.Precipitation,
                "tmin_synop" => ClimateVariable.MinimumTemperature,
                _ => ClimateVariable.MaximumTemperature,
            };
            found.Add(new GridResource(variable, int.Parse(match.Groups["year"].Value, CultureInfo.InvariantCulture), resource.Url));
        }

        return [.. found.OrderBy(r => r.Year).ThenBy(r => r.Variable)];
    }

    [GeneratedRegex(@"/daily_(?<var>precip|tmin_synop|tmax_synop)_(?<year>\d{4})\.nc$")]
    private static partial Regex FileName();

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var ckan = new CkanClient(context.Raw, "data-gov-ro", "https://data.gov.ro");
        var package = await ckan.PackageShowAsync(PackageName, ct);
        CountySeries.RequireLicence(package, SourceRegistry.CkanCcBy40);
        var lastYear = clock.GetUtcNow().Year - 1;
        var resources = Resources(package.Resources);
        var later = resources.Where(r => r.Year > lastYear).Select(r => r.Year).Distinct().ToList();
        if (later.Count > 0)
        {
            context.Issues.Info("climate.year_in_progress", $"ANM's files for {string.Join(", ", later)} are left out: the year is not complete (its files are rewritten daily).", PackageUrl);
        }

        var years = Years(resources.Where(r => r.Year <= lastYear).ToList(), context.Issues);

        var polygonIssues = new IssueLog();
        var lowestLevel = CountryPacks.LowestLevelPolygonsOf(context.Country);
        var polygons = await lowestLevel.LoadAsync(context.Geography, polygonIssues, ct);
        if (polygonIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", polygonIssues.Issues.Select(i => i.Message)));
        }

        var known = polygons.Where(p => context.Geography.Matcher.ById(p.Key) is { Level: GeoLevels.Lau }).ToDictionary(p => p.Key, p => p.Value, StringComparer.Ordinal);
        var polygonsHash = PolygonsHash(known);

        var files = new List<(GridResource Resource, RawFile File)>();
        foreach (var resource in years.SelectMany(y => y))
        {
            files.Add((resource, await context.Raw.GetAsync(SourceId, resource.Url, ct)));
        }

        var timer = Stopwatch.StartNew();
        var locator = new LowestLevelLocator(known, context.Geography);
        var tables = new ConcurrentDictionary<string, Lazy<ClimateCellTable>>(StringComparer.Ordinal);
        var tableLock = new object();
        var fromCache = 0;
        var tablesBuilt = new ConcurrentBag<string>();
        var results = new ConcurrentDictionary<(int Year, ClimateVariable Variable), ClimateYearResult>();
        await Parallel.ForEachAsync(files, new ParallelOptions { MaxDegreeOfParallelism = Parallelism, CancellationToken = ct }, (f, token) =>
        {
            var grid = ClimateGridReader.ReadGrid(f.File.Path);
            var tableKey = Key("cells", grid.Signature, polygonsHash);
            var key = Key("year", f.File.Sha256, tableKey);
            var area = $"{Id}-{Slug(f.Resource.Variable)}-{f.Resource.Year}";
            if (Read<ClimateYearResult>(area, key) is { } stored)
            {
                Interlocked.Increment(ref fromCache);
                results[(f.Resource.Year, f.Resource.Variable)] = stored;
                return ValueTask.CompletedTask;
            }

            var table = tables.GetOrAdd(grid.Signature, _ => new Lazy<ClimateCellTable>(() =>
            {
                var tableArea = $"{Id}-cells-{grid.Signature[..16]}";
                if (Read<ClimateCellTable>(tableArea, tableKey) is { } kept)
                {
                    return kept;
                }

                ClimateCellTable built;
                lock (tableLock)
                {
                    built = ClimateCellTable.Build(grid, known, p => locator.Find(p)?.Id);
                }

                Write(tableArea, tableKey, built);
                tablesBuilt.Add(grid.Describe());
                return built;
            })).Value;
            var cells = ClimateGridReader.ReadYear(f.File.Path, f.Resource.Year, f.Resource.Variable, token);
            var result = ClimateYearReduction.Reduce(cells, table);
            Write(area, key, result);
            results[(f.Resource.Year, f.Resource.Variable)] = result;
            return ValueTask.CompletedTask;
        });

        context.RowsRead = results.Values.Sum(r => r.Days);
        context.Issues.Info(IssueCodes.CacheReused, string.Create(CultureInfo.InvariantCulture,
            $"{files.Count} grid files: {fromCache} read from the disk cache, {files.Count - fromCache} reduced in {timer.Elapsed.TotalSeconds:F0} s ({tablesBuilt.Count} cell → UAT tables built: {string.Join("; ", tablesBuilt)}) (ADR-0068)."), Id);
        Report([.. results.Values], context);

        var observations = FlagSeriesBreak(Observations([.. results.Values], context), GridBreak);
        context.Issues.Info("value.series_break",
            $"{observations.Count(o => o.Flag == GridBreak.Code)} values of {GridBreak.Year} carry the flag '{GridBreak.Code}' ({GridBreak.Label}).", Id);
        var draft = new DatasetDraft(
            Id,
            "Climate by year: temperature and precipitation (ANM 1 km grid)",
            "Mean daily maximum and minimum temperature, total precipitation, hot days and frost days per year for every municipality, county and the country since 1961, from ANM's daily climate grids of about 1 km, interpolated from its weather stations.",
            Categories.Climate,
            ["climate", "temperature", "precipitation", "heat", "frost", "grid", "uat"],
            [SourceId, .. lowestLevel.SourceIds],
            TemporalResolution.Annual,
            "Yearly (ANM adds each year's files)",
            Indicators,
            [DatasetUrl, PackageUrl, lowestLevel.SourceUrl],
            files.Count == 0 ? DateTimeOffset.UtcNow : files.Max(f => f.File.RetrievedAt),
            package.MetadataModified is { Length: >= 10 } modified ? modified[..10] : null,
            Notes,
            FlagLabels: new Dictionary<string, string>(StringComparer.Ordinal) { [GridBreak.Code] = GridBreak.Label },
            SeriesBreakFlags: [GridBreak.Code]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The indicators whose values before and after the break still fit ANM's own stations (38 stations with enough years on both
    /// sides, 2026-12-22, README): the break does not make them incomparable, so they carry no flag.
    /// </summary>
    private static readonly string[] ComparableAcrossBreak = ["tmax_mean", "hot_days"];

    /// <summary>Marks the values of the break's year with its flag (as TEMPO builders do), except those that stay comparable.</summary>
    public static List<Observation> FlagSeriesBreak(IEnumerable<Observation> observations, SeriesBreak seriesBreak)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(seriesBreak);
        var period = Periods.Annual(seriesBreak.Year);
        return [.. observations.Select(o => o.Period == period && !ComparableAcrossBreak.Contains(o.IndicatorId) ? o with { Flag = seriesBreak.Code } : o)];
    }

    /// <summary>The data.gov.ro page of the package, and its API record.</summary>
    public const string DatasetUrl = "https://data.gov.ro/dataset/" + PackageName;

    public const string PackageUrl = "https://data.gov.ro/api/3/action/package_show?id=" + PackageName;

    /// <summary>The years with all three files, each as its three resources; a year lacking one is reported and left out.</summary>
    private static List<List<GridResource>> Years(IReadOnlyList<GridResource> resources, IssueLog issues)
    {
        var years = new List<List<GridResource>>();
        foreach (var group in resources.GroupBy(r => r.Year).OrderBy(g => g.Key))
        {
            var byVariable = group.GroupBy(r => r.Variable).ToList();
            if (byVariable.Count != Enum.GetValues<ClimateVariable>().Length || byVariable.Any(v => v.Count() != 1))
            {
                issues.Warning(IssueCodes.SourceMissingPeriod,
                    $"{group.Key}: the package lists {string.Join(", ", group.Select(r => Path.GetFileName(r.Url)))}; one file per variable is needed, so the year is left out.", PackageUrl);
                continue;
            }

            years.Add([.. group]);
        }

        var missing = Enumerable.Range(FirstYear, Math.Max(0, (years.Count == 0 ? FirstYear : years[^1][0].Year) - FirstYear + 1))
            .Except(years.Select(y => y[0].Year)).ToList();
        if (missing.Count > 0)
        {
            issues.Warning(IssueCodes.SourceMissingPeriod, $"No complete set of files for {string.Join(", ", missing)}.", PackageUrl);
        }

        return years;
    }

    /// <summary>The build report's account of the files: grids and day windows by year, cells left out, UATs without a value.</summary>
    private static void Report(IReadOnlyList<ClimateYearResult> results, BuildContext context)
    {
        foreach (var grid in results.GroupBy(r => r.GridText).OrderBy(g => g.Min(r => r.Year)))
        {
            var first = grid.OrderBy(r => r.Year).First();
            var standIns = first.Places.Count(p => p.Cells == 0);
            context.Issues.Info("climate.grid", string.Create(CultureInfo.InvariantCulture,
                $"Grid {grid.Key}: {Ranges(grid.Select(r => r.Year))} ({string.Join(", ", grid.Select(r => Slug(r.Variable)).Distinct())}); in {first.Year} {Slug(first.Variable)}: {first.CellsComplete:N0} cells with values, {first.CellsOutside:N0} of them outside every UAT polygon (not used), {standIns} UATs hold no cell centre and take the cell nearest a point inside them."), Id);
        }

        foreach (var window in results.GroupBy(r => (r.Variable, r.Title)).OrderBy(g => g.Key.Variable).ThenBy(g => g.Min(r => r.Year)))
        {
            context.Issues.Info("climate.day_window", $"{Slug(window.Key.Variable)} {Ranges(window.Select(r => r.Year))}: the file's title is \"{window.Key.Title}\".", Id);
        }

        var partial = results.Where(r => r.CellsPartial > 0).OrderBy(r => r.Year).ThenBy(r => r.Variable).ToList();
        if (partial.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, string.Create(CultureInfo.InvariantCulture,
                $"{partial.Count} files have cells with values on some days only; those cells are left out of that year ({partial.Sum(r => r.CellsPartialInPlaces):N0} cell-years inside UATs in all): {Sample(partial.Select(r => $"{Slug(r.Variable)} {r.Year} {r.CellsPartial:N0} cells ({r.CellsPartialInPlaces:N0} in UATs)"))}."), Id);
        }

        var implausible = results.Where(r => r.Implausible > 0).OrderBy(r => r.Year).ToList();
        if (implausible.Count > 0)
        {
            context.Issues.Warning(IssueCodes.ValueOutOfRange, string.Create(CultureInfo.InvariantCulture,
                $"{implausible.Sum(r => r.Implausible):N0} daily cell values lie outside −60–60 °C or 0–1,000 mm and count as missing: {Sample(implausible.Select(r => $"{Slug(r.Variable)} {r.Year} {r.Implausible:N0}"))}."), Id);
        }

        var missing = results.Where(r => r.Missing.Count > 0).OrderBy(r => r.Year).ToList();
        if (missing.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, string.Create(CultureInfo.InvariantCulture,
                $"{missing.Count} files leave UATs without a value (no complete cell): {Sample(missing.Select(r => $"{Slug(r.Variable)} {r.Year}: {Sample(r.Missing.Select(id => context.Geography.Matcher.ById(id)?.Name ?? id))}"))}."), Id);
        }

        var uats = context.Geography.AtLevel(GeoLevels.Lau).Select(u => u.Id).ToHashSet(StringComparer.Ordinal);
        var withoutPolygon = uats.Except(results.SelectMany(r => r.Places.Select(p => p.Id)).Concat(results.SelectMany(r => r.Missing))).Order(StringComparer.Ordinal).ToList();
        if (withoutPolygon.Count > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched, $"{withoutPolygon.Count} UATs have no polygon and no value: {Sample(withoutPolygon)}.", Id);
        }
    }

    /// <summary>The five indicators per UAT, county and the country, for every year that has all three variables.</summary>
    public static List<Observation> Observations(IReadOnlyList<ClimateYearResult> results, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(results);
        ArgumentNullException.ThrowIfNull(context);
        var geography = context.Geography;
        var countyOf = geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId is not null).ToDictionary(u => u.Id, u => u.ParentId!, StringComparer.Ordinal);
        var counties = geography.AtLevel(GeoLevels.Nuts3).Select(c => c.Id).Order(StringComparer.Ordinal).ToList();
        var observations = new List<Observation>();
        foreach (var year in results.GroupBy(r => r.Year).OrderBy(g => g.Key))
        {
            var period = year.Key.ToString(CultureInfo.InvariantCulture);
            foreach (var result in year.OrderBy(r => r.Variable))
            {
                var (value, days) = IndicatorsOf(result.Variable);
                foreach (var place in result.Places.OrderBy(p => p.Id, StringComparer.Ordinal))
                {
                    Add(observations, value, days, place.Id, period, place.Value, place.Days);
                }

                foreach (var county in counties)
                {
                    if (ClimateYearReduction.Mean(result.Places.Where(p => countyOf.TryGetValue(p.Id, out var c) && c == county)) is { } mean)
                    {
                        Add(observations, value, days, county, period, mean.Value, mean.Days);
                    }
                }

                if (ClimateYearReduction.Mean(result.Places.Where(p => countyOf.ContainsKey(p.Id))) is { } national)
                {
                    Add(observations, value, days, geography.CountryCode, period, national.Value, national.Days);
                }
            }
        }

        return observations;
    }

    private static void Add(List<Observation> observations, IndicatorDefinition value, IndicatorDefinition? days, string geo, string period, double v, double? d)
    {
        observations.Add(new Observation(value.Id, geo, period, Published(value, v)));
        if (days is not null && d is { } count)
        {
            observations.Add(new Observation(days.Id, geo, period, Published(days, count)));
        }
    }

    /// <summary>A value as published: one decimal more than shown, rounded only here.</summary>
    public static double Published(IndicatorDefinition indicator, double value)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return Math.Round(value, indicator.Decimals + 1, MidpointRounding.AwayFromZero);
    }

    private static (IndicatorDefinition Value, IndicatorDefinition? Days) IndicatorsOf(ClimateVariable variable) => variable switch
    {
        ClimateVariable.MaximumTemperature => (MaximumTemperature, HotDays),
        ClimateVariable.MinimumTemperature => (MinimumTemperature, FrostDays),
        _ => (Precipitation, null),
    };

    /// <summary>The variable as ANM's folders name it: precip, tmin, tmax.</summary>
    public static string Slug(ClimateVariable variable) => variable switch
    {
        ClimateVariable.Precipitation => "precip",
        ClimateVariable.MinimumTemperature => "tmin",
        _ => "tmax",
    };

    /// <summary>"1961–2007, 2009" from a set of years.</summary>
    public static string Ranges(IEnumerable<int> years)
    {
        ArgumentNullException.ThrowIfNull(years);
        var sorted = years.Distinct().Order().ToList();
        var parts = new List<string>();
        for (var i = 0; i < sorted.Count;)
        {
            var j = i;
            while (j + 1 < sorted.Count && sorted[j + 1] == sorted[j] + 1)
            {
                j++;
            }

            parts.Add(i == j ? sorted[i].ToString(CultureInfo.InvariantCulture) : $"{sorted[i]}–{sorted[j]}");
            i = j + 1;
        }

        return string.Join(", ", parts);
    }

    /// <summary>SHA-256 of the polygons a cell table is built from (id and WKB, by id).</summary>
    private static string PolygonsHash(IReadOnlyDictionary<string, NetTopologySuite.Geometries.Geometry> polygons)
    {
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var writer = new WKBWriter();
        foreach (var (id, polygon) in polygons.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            sha.AppendData(System.Text.Encoding.UTF8.GetBytes(id + "\n"));
            sha.AppendData(writer.Write(polygon));
        }

        return Convert.ToHexStringLower(sha.GetHashAndReset());
    }

    /// <summary>A disk cache key: the reducing code's hash and the inputs (hex, 64 characters).</summary>
    private static string Key(string what, string input, string other) =>
        Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{Id} {what} 1\ncode {CodeHash}\n{input}\n{other}\n")));

    private T? Read<T>(string area, string key)
        where T : class
    {
        if (cache?.OpenRead(area, key) is not { } stream)
        {
            return null;
        }

        using (stream)
        {
            try
            {
                return JsonSerializer.Deserialize<T>(stream, Json);
            }
            catch (JsonException)
            {
                // An unreadable entry is computed again (and overwritten).
                return null;
            }
        }
    }

    private void Write<T>(string area, string key, T value) =>
        cache?.Write(area, key, s => JsonSerializer.Serialize(s, value, Json));

    private static string Sample(IEnumerable<string> items)
    {
        var list = items.ToList();
        return string.Join("; ", list.Take(12)) + (list.Count > 12 ? $" and {list.Count - 12} more" : "");
    }
}
