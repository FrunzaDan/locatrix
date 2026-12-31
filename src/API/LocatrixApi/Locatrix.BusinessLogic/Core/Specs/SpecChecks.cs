using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Specs;

/// <summary>The declared checks of one dataset (ADR-0055), resolved: every indicator list named, every severity set.</summary>
/// <param name="Decimals">Each indicator's decimals, for the default tolerance of a sum.</param>
public sealed record DatasetChecks(
    string DatasetId,
    IReadOnlyList<SumsToCheck> SumsTo,
    IReadOnlyList<RangeCheck> Ranges,
    IReadOnlyList<CoverageCheck> Coverage,
    IReadOnlyList<RepeatedPeriodCheck> RepeatedPeriods,
    IReadOnlyDictionary<string, int> Decimals,
    IReadOnlyList<StepCheck>? Steps = null);

public sealed record SumsToCheck(string From, string To, IReadOnlyList<string> Indicators, double? Tolerance, string Severity);

/// <param name="NamePlaces">
/// Code-declared checks only (never in a spec file): above 0, the failures of all the check's indicators are one issue
/// with the counts per indicator and period, the extreme value and this many places with the most extreme values, by name.
/// </param>
public sealed record RangeCheck(
    IReadOnlyList<string> Indicators, double? Min, double? Max, IReadOnlyList<string>? Levels, string Severity, int NamePlaces = 0);

public sealed record CoverageCheck(string Level, int AtLeast, IReadOnlyList<string> Indicators, int? FromYear, string Severity);

public sealed record RepeatedPeriodCheck(string Level, IReadOnlyList<string> Indicators, int MinPlaces, string Severity);

public sealed record StepCheck(string Level, double MaxFactor, IReadOnlyList<string> Indicators, int? FromYear, string Severity);

/// <summary>
/// The runner of the checks declared in spec files (ADR-0055): after a spec builder (TEMPO, Eurostat, ratio) produced
/// its observations and before they are published, each declared check is run over them and every failure becomes an
/// issue of the dataset's step (<c>check.sums</c>, <c>check.range</c>, <c>check.coverage</c>,
/// <c>check.repeated-period</c>, <c>check.step</c>; <c>check.between</c> on every dataset), naming the indicator, the places and the periods. Values are never changed or dropped.
/// </summary>
public sealed class SpecChecks(IReadOnlyDictionary<string, DatasetChecks> declared)
{
    public const string SumsCode = "check.sums";
    public const string RangeCode = "check.range";
    public const string CoverageCode = "check.coverage";
    public const string RepeatedPeriodCode = "check.repeated-period";
    public const string StepCode = "check.step";
    public const string BetweenCode = "check.between";

    /// <summary>At most this many failing places or periods are named in one issue; the issue counts them all.</summary>
    public const int Examples = 8;

    /// <summary>The levels a sum may go from and to, finest first.</summary>
    public static IReadOnlyList<string> SumLevels { get; } = [GeoLevels.Lau, GeoLevels.Nuts3, GeoLevels.Nuts2, GeoLevels.Nuts1, GeoLevels.Country];

    /// <summary>The severities a check may declare.</summary>
    public static IReadOnlyList<string> Severities { get; } = [IssueSeverity.Info, IssueSeverity.Warning, IssueSeverity.Error];

    /// <summary>The checks declared in the embedded spec files.</summary>
    public static SpecChecks Embedded => new(DatasetSpecs.Embedded.Checks);

    /// <summary>
    /// How far a sum of <paramref name="parts"/> rounded values may be from the total: half a unit for whole numbers
    /// (exact counts), else half a unit of the last decimal for each part and the total. The default of a sums check, and
    /// the tolerance of the builders that check a source's totals.
    /// </summary>
    public static double SumTolerance(int decimals, int parts) =>
        decimals == 0 ? 0.5 : (parts + 1) * 0.5 * Math.Pow(10, -decimals);

    public IReadOnlyDictionary<string, DatasetChecks> Declared { get; } = declared;

    /// <summary>Runs the checks declared for <paramref name="datasetId"/>, if any, over a build's observations.</summary>
    public void Run(string datasetId, IReadOnlyList<Observation> observations, GeographyReference geography, IssueLog issues)
    {
        if (Declared.TryGetValue(datasetId, out var checks))
        {
            Run(checks, observations, geography, issues);
        }
    }

    /// <summary>Runs one dataset's checks; every failure is an issue in <paramref name="issues"/>.</summary>
    public static void Run(DatasetChecks checks, IReadOnlyList<Observation> observations, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(checks);
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var byIndicator = observations.Where(o => double.IsFinite(o.Value)).GroupBy(o => o.IndicatorId, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.ToList(), StringComparer.Ordinal);
        var places = new Places(geography);
        foreach (var check in checks.SumsTo)
        {
            Sums(check, byIndicator, checks.Decimals, places, issues);
        }

        foreach (var check in checks.Ranges)
        {
            Range(check, byIndicator, places, issues);
        }

        foreach (var check in checks.Coverage)
        {
            Coverage(check, byIndicator, places, issues);
        }

        foreach (var check in checks.RepeatedPeriods)
        {
            RepeatedPeriods(check, byIndicator, places, issues);
        }

        foreach (var check in checks.Steps ?? [])
        {
            Steps(check, byIndicator, places, issues);
        }
    }

    /// <summary>
    /// Run on every dataset, declared or not: a development region's rate, share or average (aggregation none) is a mix of its counties', so it
    /// lies between their lowest and highest value. One outside, by more than one unit of the last decimal, is a source error or a definition
    /// that differs by level: INS gave the Nord-Vest region 41.1 victims of domestic violence per 100,000 in 2025, its counties 90.3 to
    /// 218.9. A warning; the values are published as built. Regions with a county without a value are not compared.
    /// </summary>
    public static void RegionsBetweenCounties(IReadOnlyList<IndicatorDefinition> indicators, IReadOnlyList<Observation> observations, GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(issues);
        var rates = indicators.Where(i => i.Aggregation == Aggregation.None && i.Categories is null).ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal);
        if (rates.Count == 0)
        {
            return;
        }

        var places = new Places(geography);
        var counties = places.PartsOf(GeoLevels.Nuts3, GeoLevels.Nuts2);
        foreach (var indicator in observations.Where(o => double.IsFinite(o.Value) && rates.ContainsKey(o.IndicatorId)).GroupBy(o => o.IndicatorId, StringComparer.Ordinal))
        {
            var regions = indicator.Where(o => counties.ContainsKey(o.GeoId)).ToList();
            if (regions.Count == 0)
            {
                continue;
            }

            var values = new Dictionary<(string GeoId, string Period), double>();
            foreach (var o in indicator)
            {
                values.TryAdd((o.GeoId, o.Period), o.Value);
            }

            var tolerance = Math.Pow(10, -rates[indicator.Key]) * (1 + 1e-9);
            var failures = regions
                .Select(o => (Region: o, Values: counties[o.GeoId].Where(c => values.ContainsKey((c, o.Period))).Select(c => values[(c, o.Period)]).ToList()))
                .Where(r => r.Values.Count == counties[r.Region.GeoId].Count && (r.Region.Value < r.Values.Min() - tolerance || r.Region.Value > r.Values.Max() + tolerance))
                .Select(r => $"{places.NameOf(r.Region.GeoId)} {r.Region.GeoId} {r.Region.Period} ({Format(r.Region.Value)}, its counties {Format(r.Values.Min())} to {Format(r.Values.Max())})")
                .ToList();
            if (failures.Count > 0)
            {
                issues.Warning(BetweenCode, $"{indicator.Key}: {failures.Count} region values lie outside the values of their own counties: {List(failures)} (published as the source gives them).", indicator.Key);
            }
        }
    }

    private static void Sums(
        SumsToCheck check, Dictionary<string, List<Observation>> byIndicator, IReadOnlyDictionary<string, int> decimals, Places places, IssueLog issues)
    {
        var parts = places.PartsOf(check.From, check.To);
        var notCompared = 0;
        foreach (var indicator in check.Indicators)
        {
            var rows = byIndicator.GetValueOrDefault(indicator) ?? [];
            var values = new Dictionary<(string GeoId, string Period), double>();
            foreach (var o in rows)
            {
                values.TryAdd((o.GeoId, o.Period), o.Value);
            }

            var failures = new List<string>();
            var compared = 0;
            foreach (var parent in rows.Where(o => parts.ContainsKey(o.GeoId)).DistinctBy(o => (o.GeoId, o.Period)))
            {
                var members = parts[parent.GeoId];
                var given = members.Select(m => values.TryGetValue((m, parent.Period), out var v) ? (double?)v : null).ToList();
                if (given.Any(v => v is null))
                {
                    notCompared++;
                    continue;
                }

                compared++;
                var sum = given.Sum(v => v!.Value);
                var tolerance = check.Tolerance ?? SumTolerance(decimals.GetValueOrDefault(indicator), members.Count);
                if (Math.Abs(sum - parent.Value) > tolerance)
                {
                    failures.Add($"{parent.GeoId} {parent.Period} ({Format(parent.Value)}, sum {Format(Math.Round(sum, 6))})");
                }
            }

            if (failures.Count > 0)
            {
                Add(issues, check.Severity, SumsCode,
                    $"{indicator}: {failures.Count} of {compared} {check.To} values differ from the sum of their {check.From} places by more than {(check.Tolerance is { } t ? Format(t) : "the rounding")}: {List(failures)} (each value published as the source gives it, none changed).",
                    indicator);
            }
        }

        if (notCompared > 0)
        {
            issues.Info(SumsCode,
                $"{notCompared} {check.To} values not compared with the sum of their {check.From} places: one of the places has no value.",
                string.Join(", ", check.Indicators));
        }
    }

    private static void Range(RangeCheck check, Dictionary<string, List<Observation>> byIndicator, Places places, IssueLog issues)
    {
        if (check.NamePlaces > 0)
        {
            NamedRange(check, byIndicator, places, issues);
            return;
        }

        foreach (var indicator in check.Indicators)
        {
            var failures = (byIndicator.GetValueOrDefault(indicator) ?? [])
                .Where(o => check.Levels is null || check.Levels.Contains(places.LevelOf(o.GeoId) ?? "", StringComparer.Ordinal))
                .Where(o => o.Value < (check.Min ?? double.NegativeInfinity) || o.Value > (check.Max ?? double.PositiveInfinity))
                .Select(o => $"{o.GeoId} {o.Period} ({Format(o.Value)})")
                .ToList();
            if (failures.Count > 0)
            {
                Add(issues, check.Severity, RangeCode,
                    $"{indicator}: {failures.Count} values outside {Format(check.Min)}–{Format(check.Max)}: {List(failures)} (published as the source gives them).", indicator);
            }
        }
    }

    /// <summary>One issue for the whole check: counts per indicator and period, the most extreme value, the places named.</summary>
    private static void NamedRange(RangeCheck check, Dictionary<string, List<Observation>> byIndicator, Places places, IssueLog issues)
    {
        var failures = check.Indicators
            .SelectMany(indicator => (byIndicator.GetValueOrDefault(indicator) ?? []).Select(o => (Indicator: indicator, Row: o)))
            .Where(f => check.Levels is null || check.Levels.Contains(places.LevelOf(f.Row.GeoId) ?? "", StringComparer.Ordinal))
            .Where(f => f.Row.Value < (check.Min ?? double.NegativeInfinity) || f.Row.Value > (check.Max ?? double.PositiveInfinity))
            .ToList();
        if (failures.Count == 0)
        {
            return;
        }

        var severalIndicators = check.Indicators.Count > 1;
        var perPeriod = failures
            .GroupBy(f => severalIndicators ? $"{f.Indicator} {f.Row.Period}" : f.Row.Period, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => $"{g.Key}: {g.Count()}");
        var farthest = failures.OrderByDescending(f => Distance(f.Row.Value, check)).ThenBy(f => f.Row.GeoId, StringComparer.Ordinal).ToList();
        var named = farthest.Take(check.NamePlaces)
            .Select(f => $"{places.NameOf(f.Row.GeoId)} {f.Row.Period} ({Format(f.Row.Value)})");
        Add(issues, check.Severity, RangeCode,
            $"{string.Join(", ", check.Indicators)}: {failures.Count} values outside {Format(check.Min)}–{Format(check.Max)} (published as the source gives them); "
            + $"per period: {string.Join(", ", perPeriod)}; the value farthest out: {Format(farthest[0].Row.Value)}; the {Math.Min(check.NamePlaces, failures.Count)} farthest out: {string.Join("; ", named)}.",
            string.Join(", ", check.Indicators));
    }

    private static double Distance(double value, RangeCheck check) =>
        check.Max is { } max && value > max ? value - max : check.Min is { } min && value < min ? min - value : 0;

    private static void Coverage(CoverageCheck check, Dictionary<string, List<Observation>> byIndicator, Places places, IssueLog issues)
    {
        foreach (var indicator in check.Indicators)
        {
            var rows = byIndicator.GetValueOrDefault(indicator) ?? [];
            // The level's own span: a national series that starts earlier or ends later than the regional one (Eurostat's
            // regions start later, the newest year comes for the country first) is not a gap; a period inside it is.
            var atLevel = rows.Where(o => places.LevelOf(o.GeoId) == check.Level).Select(o => o.Period).Distinct(StringComparer.Ordinal)
                .Order(StringComparer.Ordinal).ToList();
            if (atLevel.Count == 0)
            {
                if (rows.Count > 0)
                {
                    Add(issues, check.Severity, CoverageCode, $"{indicator}: no {check.Level} place has a value in any period.", indicator);
                }

                continue;
            }

            var failures = rows.GroupBy(o => o.Period, StringComparer.Ordinal)
                .Where(g => string.CompareOrdinal(g.Key, atLevel[0]) >= 0 && string.CompareOrdinal(g.Key, atLevel[^1]) <= 0)
                .Where(g => check.FromYear is null || YearOf(g.Key) is not { } year || year >= check.FromYear)
                .Select(g => (Period: g.Key, Places: g.Where(o => places.LevelOf(o.GeoId) == check.Level).Select(o => o.GeoId).Distinct(StringComparer.Ordinal).Count()))
                .Where(p => p.Places < check.AtLeast)
                .OrderBy(p => p.Period, StringComparer.Ordinal)
                .Select(p => $"{p.Period} ({p.Places})")
                .ToList();
            if (failures.Count > 0)
            {
                Add(issues, check.Severity, CoverageCode,
                    $"{indicator}: {failures.Count} periods within the {check.Level} series ({atLevel[0]}–{atLevel[^1]}) with fewer than {check.AtLeast} places: {List(failures)} (no value is filled in for the missing ones).", indicator);
            }
        }
    }

    private static void RepeatedPeriods(RepeatedPeriodCheck check, Dictionary<string, List<Observation>> byIndicator, Places places, IssueLog issues)
    {
        foreach (var indicator in check.Indicators)
        {
            var byPeriod = (byIndicator.GetValueOrDefault(indicator) ?? [])
                .Where(o => places.LevelOf(o.GeoId) == check.Level)
                .GroupBy(o => o.Period, StringComparer.Ordinal)
                .OrderBy(g => g.Key, StringComparer.Ordinal)
                .Select(g => (Period: g.Key, Values: g.GroupBy(o => o.GeoId, StringComparer.Ordinal).ToDictionary(p => p.Key, p => p.First().Value, StringComparer.Ordinal)))
                .ToList();
            var failures = new List<string>();
            for (var i = 0; i < byPeriod.Count; i++)
            {
                var (period, values) = byPeriod[i];
                var distinct = values.Values.Distinct().ToList();
                if (values.Count >= check.MinPlaces && distinct.Count == 1 && distinct[0] != 0)
                {
                    failures.Add($"{period} (all {values.Count} places {Format(distinct[0])})");
                    continue;
                }

                if (i == 0)
                {
                    continue;
                }

                var (previousPeriod, previous) = byPeriod[i - 1];
                var both = values.Keys.Where(previous.ContainsKey).ToList();
                if (both.Count >= check.MinPlaces && both.All(g => values[g] == previous[g]) && both.Any(g => values[g] != 0))
                {
                    failures.Add($"{period} (repeats {previousPeriod} at all {both.Count} places)");
                }
            }

            if (failures.Count > 0)
            {
                Add(issues, check.Severity, RepeatedPeriodCode,
                    $"{indicator}: {failures.Count} {check.Level} periods look repeated: {List(failures)} (published as the source gives them).", indicator);
            }
        }
    }

    /// <summary>
    /// A place's step from its previous published period above the check's factor, up or down, both values above zero
    /// (a zero says nothing about a factor). One issue per indicator: the count and the largest steps first.
    /// </summary>
    private static void Steps(StepCheck check, Dictionary<string, List<Observation>> byIndicator, Places places, IssueLog issues)
    {
        foreach (var indicator in check.Indicators)
        {
            var failures = new List<(double Factor, string Text)>();
            foreach (var place in (byIndicator.GetValueOrDefault(indicator) ?? [])
                         .Where(o => places.LevelOf(o.GeoId) == check.Level)
                         .GroupBy(o => o.GeoId, StringComparer.Ordinal))
            {
                var series = place.GroupBy(o => o.Period, StringComparer.Ordinal).Select(g => g.First())
                    .OrderBy(o => o.Period, StringComparer.Ordinal).ToList();
                for (var i = 1; i < series.Count; i++)
                {
                    var (before, after) = (series[i - 1], series[i]);
                    if (before.Value <= 0 || after.Value <= 0 || (check.FromYear is { } from && YearOf(after.Period) < from))
                    {
                        continue;
                    }

                    var factor = Math.Max(after.Value / before.Value, before.Value / after.Value);
                    if (factor > check.MaxFactor)
                    {
                        failures.Add((factor, $"{places.NameOf(place.Key)} {place.Key} {before.Period}→{after.Period} ({Format(before.Value)} → {Format(after.Value)}, ×{factor.ToString("0.00", CultureInfo.InvariantCulture)})"));
                    }
                }
            }

            if (failures.Count > 0)
            {
                Add(issues, check.Severity, StepCode,
                    $"{indicator}: {failures.Count} {check.Level} steps from one period to the next above ×{Format(check.MaxFactor)}, which the source does not flag (a possible series break): "
                    + $"{List([.. failures.OrderByDescending(f => f.Factor).Select(f => f.Text)])} (published as the source gives them).", indicator);
            }
        }
    }

    /// <summary>
    /// Checks a file's <c>checks</c> block against its indicators and turns it into <see cref="DatasetChecks"/>;
    /// <paramref name="fail"/> throws, naming the file.
    /// </summary>
    public static DatasetChecks Resolve(string datasetId, SpecChecksFile file, IReadOnlyList<IndicatorDefinition> indicators, Action<string> fail)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(indicators);
        ArgumentNullException.ThrowIfNull(fail);
        void That(bool condition, string problem)
        {
            if (!condition)
            {
                fail($"checks: {problem}");
            }
        }

        var byId = indicators.ToDictionary(i => i.Id, StringComparer.Ordinal);
        var additive = indicators.Where(i => i.Aggregation == Aggregation.Sum).Select(i => i.Id).ToList();
        That(file.SumsTo is not null || file.Range is not null || file.Coverage is not null || file.NoRepeatedPeriod is not null || file.Step is not null,
            "the block declares no check; leave it out.");
        That(file.Comments is null || (file.Comments.Count > 0 && file.Comments.All(c => !string.IsNullOrWhiteSpace(c))), "'comments' needs texts.");

        string Severity(string? severity, string where)
        {
            That(severity is null || Severities.Contains(severity, StringComparer.Ordinal),
                $"{where}: unknown severity '{severity}'; known: {string.Join(", ", Severities)} (absent: warning).");
            return severity ?? IssueSeverity.Warning;
        }

        IReadOnlyList<string> Indicators(IReadOnlyList<string>? named, IReadOnlyList<string> all, string where)
        {
            That(named is null || named.Count > 0, $"{where}: 'indicators' is empty; leave it out for every indicator.");
            foreach (var id in named ?? [])
            {
                That(byId.ContainsKey(id), $"{where}: '{id}' is not an indicator of the file.");
            }

            That((named ?? []).Distinct(StringComparer.Ordinal).Count() == (named ?? []).Count, $"{where}: an indicator is listed twice.");
            var result = named ?? all;
            That(result.Count > 0, $"{where}: the file has no indicator to check.");
            return result;
        }

        bool KnownLevel(string level) => SumLevels.Contains(level, StringComparer.Ordinal);
        string Levels() => string.Join(", ", SumLevels);
        int Rank(string level) => SumLevels.ToList().IndexOf(level);

        var sums = new List<SumsToCheck>();
        That(file.SumsTo is null || file.SumsTo.Count > 0, "'sumsTo' is empty.");
        foreach (var (s, i) in (file.SumsTo ?? []).Select((s, i) => (s, i)))
        {
            var where = $"sumsTo[{i}]";
            That(KnownLevel(s.From) && KnownLevel(s.To), $"{where}: 'from' and 'to' must be levels of {Levels()}.");
            That(Rank(s.From) < Rank(s.To), $"{where}: '{s.From}' must be a finer level than '{s.To}'.");
            That(s.Tolerance is null || (double.IsFinite(s.Tolerance.Value) && s.Tolerance >= 0), $"{where}: 'tolerance' must be a number of 0 or more.");
            var named = Indicators(s.Indicators, additive, where);
            foreach (var id in named)
            {
                That(byId[id].Aggregation == Aggregation.Sum, $"{where}: '{id}' is not additive (aggregation sum); its places do not add up.");
            }

            sums.Add(new SumsToCheck(s.From, s.To, named, s.Tolerance, Severity(s.Severity, where)));
        }

        var ranges = new List<RangeCheck>();
        That(file.Range is null || file.Range.Count > 0, "'range' is empty.");
        foreach (var (r, i) in (file.Range ?? []).Select((r, i) => (r, i)))
        {
            var where = $"range[{i}]";
            That(r.Min is not null || r.Max is not null, $"{where}: give 'min', 'max' or both.");
            That(r.Min is null || double.IsFinite(r.Min.Value), $"{where}: 'min' must be a number.");
            That(r.Max is null || double.IsFinite(r.Max.Value), $"{where}: 'max' must be a number.");
            That(r.Min is null || r.Max is null || r.Min <= r.Max, $"{where}: 'min' is above 'max'.");
            That(r.Levels is null || (r.Levels.Count > 0 && r.Levels.All(KnownLevel)), $"{where}: 'levels' must name levels of {Levels()}.");
            ranges.Add(new RangeCheck(Indicators(r.Indicators, [.. byId.Keys], where), r.Min, r.Max, r.Levels, Severity(r.Severity, where)));
        }

        var coverage = new List<CoverageCheck>();
        That(file.Coverage is null || file.Coverage.Count > 0, "'coverage' is empty.");
        foreach (var (c, i) in (file.Coverage ?? []).Select((c, i) => (c, i)))
        {
            var where = $"coverage[{i}]";
            That(KnownLevel(c.Level), $"{where}: 'level' must be one of {Levels()}.");
            That(c.AtLeast >= 1, $"{where}: 'atLeast' must be 1 or more.");
            That(c.FromYear is null or >= 1800 and <= 2100, $"{where}: 'fromYear' {c.FromYear} is not a plausible year.");
            coverage.Add(new CoverageCheck(c.Level, c.AtLeast, Indicators(c.Indicators, [.. byId.Keys], where), c.FromYear, Severity(c.Severity, where)));
        }

        var repeated = new List<RepeatedPeriodCheck>();
        That(file.NoRepeatedPeriod is null || file.NoRepeatedPeriod.Count > 0, "'noRepeatedPeriod' is empty.");
        foreach (var (r, i) in (file.NoRepeatedPeriod ?? []).Select((r, i) => (r, i)))
        {
            var where = $"noRepeatedPeriod[{i}]";
            That(KnownLevel(r.Level), $"{where}: 'level' must be one of {Levels()}.");
            That(r.MinPlaces >= 2, $"{where}: 'minPlaces' must be 2 or more.");
            repeated.Add(new RepeatedPeriodCheck(r.Level, Indicators(r.Indicators, [.. byId.Keys], where), r.MinPlaces, Severity(r.Severity, where)));
        }

        var steps = new List<StepCheck>();
        That(file.Step is null || file.Step.Count > 0, "'step' is empty.");
        foreach (var (s, i) in (file.Step ?? []).Select((s, i) => (s, i)))
        {
            var where = $"step[{i}]";
            That(KnownLevel(s.Level), $"{where}: 'level' must be one of {Levels()}.");
            That(double.IsFinite(s.MaxFactor) && s.MaxFactor > 1, $"{where}: 'maxFactor' must be a number above 1.");
            That(s.FromYear is null or >= 1800 and <= 2100, $"{where}: 'fromYear' {s.FromYear} is not a plausible year.");
            steps.Add(new StepCheck(s.Level, s.MaxFactor, Indicators(s.Indicators, [.. byId.Keys], where), s.FromYear, Severity(s.Severity, where)));
        }

        return new DatasetChecks(datasetId, sums, ranges, coverage, repeated, indicators.ToDictionary(i => i.Id, i => i.Decimals, StringComparer.Ordinal), steps);
    }

    private static void Add(IssueLog issues, string severity, string code, string message, string context)
    {
        switch (severity)
        {
            case IssueSeverity.Error:
                issues.Error(code, message, context);
                break;
            case IssueSeverity.Info:
                issues.Info(code, message, context);
                break;
            default:
                issues.Warning(code, message, context);
                break;
        }
    }

    private static string List(List<string> items) =>
        string.Join("; ", items.Take(Examples)) + (items.Count > Examples ? $"; and {items.Count - Examples} more" : "");

    private static string Format(double? value) => value is { } v ? v.ToString("R", CultureInfo.InvariantCulture) : "…";

    private static int? YearOf(string period) =>
        period.Length >= 4 && int.TryParse(period.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year) ? year : null;

    /// <summary>The geography as the checks need it: each place's level, and which places of a level each coarser place holds.</summary>
    private sealed class Places(GeographyReference geography)
    {
        private readonly Dictionary<string, GeoEntity> _byId = geography.Entities.ToDictionary(e => e.Id, StringComparer.Ordinal);

        private readonly Lazy<HashSet<(string Level, string Name)>> _repeated = new(() => geography.Entities
            .GroupBy(e => (e.Level, e.Name))
            .Where(g => g.Count() > 1)
            .Select(g => g.Key)
            .ToHashSet());

        /// <summary>The place's name; when the level has several places of that name, the parent's name follows: "Bara (Timiș)".</summary>
        public string NameOf(string geoId)
        {
            if (!_byId.TryGetValue(geoId, out var e))
            {
                return geoId;
            }

            return _repeated.Value.Contains((e.Level, e.Name)) && e.ParentId is { } parent && _byId.TryGetValue(parent, out var p)
                ? $"{e.Name} ({p.Name})"
                : e.Name;
        }

        public string? LevelOf(string geoId) => _byId.TryGetValue(geoId, out var e) ? e.Level : null;

        /// <summary>Each place of <paramref name="to"/> → its places of <paramref name="from"/> (by parent, or by NUTS codes that nest).</summary>
        public Dictionary<string, List<string>> PartsOf(string from, string to)
        {
            var containers = geography.AtLevel(to).ToDictionary(e => NutsOf(e), StringComparer.Ordinal);
            var parts = new Dictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var place in geography.AtLevel(from))
            {
                if (ContainerOf(place, to, containers) is { } container)
                {
                    (parts.TryGetValue(container, out var list) ? list : parts[container] = []).Add(place.Id);
                }
            }

            return parts;
        }

        private string? ContainerOf(GeoEntity place, string to, Dictionary<string, GeoEntity> containers)
        {
            var node = place;
            for (var depth = 0; node is not null && depth < 8; depth++)
            {
                if (node.Level == to)
                {
                    return node.Id;
                }

                var code = NutsOf(node);
                for (var length = code.Length - 1; length >= 2; length--)
                {
                    if (containers.TryGetValue(code[..length], out var container))
                    {
                        return container.Id;
                    }
                }

                node = node.ParentId is { } parent ? _byId.GetValueOrDefault(parent) : null;
            }

            return null;
        }

        private static string NutsOf(GeoEntity entity) => entity.Codes.Code(GeoCodeSchemes.Nuts) ?? entity.Id;
    }
}
