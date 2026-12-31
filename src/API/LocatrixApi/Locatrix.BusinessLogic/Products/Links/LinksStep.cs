using System.Collections.Concurrent;
using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Links;

/// <summary>
/// The links found by the build (ADR-0058, wave 19 L): for each country and level with enough places, every allowed pair
/// of published, observed, non-categorical, non-total indicators at their latest period, tested with
/// <see cref="LinkFinder"/>; the strongest written to <c>links.json</c> at the data root, each tested on changes
/// (ADR-0088, <see cref="LinkChanges"/>). One report step, <c>links</c>:
/// a dependent of every dataset (ADR-0034), kept when the datasets' versions, the geography and the code are unchanged
/// (ADR-0038). An unreadable dataset is a warning and is left out; a level not scanned is an info issue saying why.
/// </summary>
public sealed class LinksStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "links";

    /// <summary>The published file, at the data root.</summary>
    public const string FileName = "links.json";

    /// <summary>Info: a level's counts (indicators, pairs tested and left out, strong, kept, time).</summary>
    public const string LevelCode = "links.level";

    /// <summary>Info: a level not scanned (too few places or indicators), with why.</summary>
    public const string LevelSkippedCode = "links.level-skipped";

    /// <summary>Warning: a dataset that could not be read; its indicators are not tested.</summary>
    public const string UnreadableCode = "links.unreadable";

    /// <summary>Warning: a control the pack names has no values at a level; links there are not tested against it.</summary>
    public const string ControlMissingCode = "links.control-missing";

    /// <summary>Info: a level's links tested on changes (ADR-0088), with the counts left without a change test and why.</summary>
    public const string ChangeCode = "links.change";

    /// <summary>Warning: the pair loop of a level stopped at the time budget; its counts and links are partial.</summary>
    public const string BudgetCode = "links.budget";

    /// <summary>The longest a level's pair loop may run before it stops (and says so).</summary>
    public static readonly TimeSpan DefaultBudget = TimeSpan.FromMinutes(10);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;
    private readonly IReadOnlyList<RatioDatasetSpec> _ratios;
    private readonly LinkScanOptions _options;

    public LinksStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
        : this(store, publisher, countries, DatasetSpecs.Embedded.Of<RatioDatasetSpec>(), LinkScanOptions.Default with { Budget = DefaultBudget })
    {
    }

    /// <param name="ratios">The ratio specs whose inputs the pair rule reads (tests give their own).</param>
    public LinksStep(
        IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries, IReadOnlyList<RatioDatasetSpec> ratios, LinkScanOptions options)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store;
        _publisher = publisher;
        _countries = [.. countries];
        _ratios = ratios ?? throw new ArgumentNullException(nameof(ratios));
        _options = options ?? throw new ArgumentNullException(nameof(options));
    }

    string IPipelineStep.Id => StepId;

    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country is scanned (a country pack is registered).</summary>
    public bool Active => _countries.Count > 0;

    /// <summary>Every dataset the pipeline builds (ADR-0034).</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

    /// <summary>Not selected, its step is carried; kept when the datasets' versions, the geography and the code are unchanged (ADR-0038).</summary>
    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.GeographyHashes, context.Datasets), [FileName], ReadsSources: false,
            reason => context.Logger.LogInformation("Finding links between indicators ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The links step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token))), ct);
    }

    /// <summary>
    /// What <c>links.json</c> is made from (ADR-0038): the links code, every country's geography, the controls, the
    /// ratio inputs and thresholds, and the version and status of every catalog dataset (any of them may be tested).
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var countries = _countries.Select(c => c.Code).Order(StringComparer.Ordinal);
        var spec = new StringBuilder()
            .Append(CultureInfo.InvariantCulture, $"options {_options.MinPlaces} {_options.MinRho} {_options.MaxRho} {_options.Cap} {_options.PerCategoryPair} {_options.PerIndicator} {_options.PerDataset} {_options.MinGroupPlaces} {_options.MaxControlLoss} {_options.ChanceLevel} {_options.LeaveOutMostlyOneValue}\n")
            .Append(CultureInfo.InvariantCulture, $"change {LinkChanges.MinSpan} {LinkChanges.MaxSpan} {LinkChanges.Percent}\n");
        foreach (var pack in _countries)
        {
            foreach (var control in pack.LinkControls)
            {
                spec.Append(CultureInfo.InvariantCulture, $"control {pack.Code} {control.Id} {control.Level ?? "*"} {control.Indicator.DatasetId} {control.Indicator.IndicatorId}\n");
            }
        }

        foreach (var pack in _countries)
        {
            foreach (var family in pack.LinkFamilies)
            {
                spec.Append(CultureInfo.InvariantCulture, $"family {pack.Code} {family.Id} {string.Join(",", family.Members.Select(m => $"{m.DatasetId}/{m.IndicatorId}"))}\n");
            }
        }

        foreach (var pack in _countries)
        {
            spec.Append(PackLinkRules.Spec(pack));
        }

        foreach (var ((dataset, indicator), inputs) in RatioInputMap.From(_ratios, datasets).OrderBy(r => r.Key.DatasetId, StringComparer.Ordinal).ThenBy(r => r.Key.IndicatorId, StringComparer.Ordinal))
        {
            spec.Append(CultureInfo.InvariantCulture, $"ratio {dataset} {indicator} {string.Join(",", inputs.Shared.Order(StringComparer.Ordinal))} {string.Join(",", inputs.Every.Order(StringComparer.Ordinal))}\n");
        }

        return new FingerprintParts(StepCode.HashOf(typeof(LinksStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(spec.ToString()))),
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
        };
    }

    /// <summary>Scans every country's levels over the published datasets and writes <c>links.json</c> (unless only its time would change).</summary>
    /// <param name="geographies">Country code → its geography.</param>
    /// <param name="datasets">The catalog's datasets as this build publishes them (built, kept or carried over).</param>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var ratioInputs = RatioInputMap.From(_ratios, datasets);
        var levels = new List<LinkLevel>();
        var valuesRead = 0;
        foreach (var pack in _countries)
        {
            ct.ThrowIfCancellationRequested();
            if (!geographies.TryGetValue(pack.Code, out var geography))
            {
                issues.Info(LevelSkippedCode, $"No geography of {pack.Code} was loaded: its levels were not scanned.", pack.Code);
                continue;
            }

            var (countryLevels, read) = ScanCountry(pack, geography, datasets, ratioInputs, issues, ct);
            levels.AddRange(countryLevels);
            valuesRead += read;
        }

        var artifact = new LinksArtifact(LinksArtifact.CurrentSchemaVersion, buildTime, levels, Credits(levels, datasets, issues));
        Write(artifact);
        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, valuesRead, levels.Sum(l => l.Links.Count), issues.Issues);
    }

    private (List<LinkLevel> Levels, int ValuesRead) ScanCountry(
        ICountryPack pack, GeographyReference geography, IReadOnlyList<DatasetInfo> datasets,
        IReadOnlyDictionary<(string DatasetId, string IndicatorId), RatioInputs> ratioInputs, IssueLog issues, CancellationToken ct)
    {
        var minPlaces = _options.MinPlaces;
        var byId = geography.Entities.ToDictionary(e => e.Id, StringComparer.Ordinal);

        // The levels worth scanning: at least the minimum places (a pair needs that many in common).
        var scanned = new List<(string Level, IReadOnlyList<Domain.Geography.GeoEntity> Places)>();
        foreach (var level in pack.Levels(new Dictionary<string, string>()).Select(l => l.Id))
        {
            var places = geography.AtLevel(level).OrderBy(e => e.Id, StringComparer.Ordinal).ToList();
            if (places.Count < minPlaces)
            {
                issues.Info(LevelSkippedCode, $"{pack.Code} {level}: {places.Count} places, fewer than {minPlaces}: not scanned.", $"{pack.Code}/{level}");
                continue;
            }

            scanned.Add((level, places));
        }

        var placeOf = new Dictionary<string, (string Level, int Index)>(StringComparer.Ordinal);
        foreach (var (level, places) in scanned)
        {
            for (var i = 0; i < places.Count; i++)
            {
                placeOf[places[i].Id] = (level, i);
            }
        }

        var placeCounts = scanned.ToDictionary(s => s.Level, s => s.Places.Count, StringComparer.Ordinal);
        var controls = pack.LinkControls;
        var published = datasets.Where(d => d.CountryCode == pack.Code && d.Status != DatasetStatus.Failed).ToList();

        // What each dataset is read for: its tested indicators and the controls it holds.
        var rules = pack.LinkPairRules;
        IReadOnlyList<LinkFamily> families = [.. pack.LinkFamilies, .. rules.NotTogether];
        var wanted = TestedIndicators.Wanted(published, placeCounts.Keys.ToHashSet(StringComparer.Ordinal), controls.Select(c => c.Indicator));

        var series = new ConcurrentDictionary<string, LatestRead>(StringComparer.Ordinal);
        // The earlier years a pair may meet in (ADR-0101); none for the indicators a recency rule ties to their own period.
        var earlier = new ConcurrentDictionary<(string Dataset, string Indicator, string Level), IReadOnlyList<LinkPeriodValues>>();
        var parallel = new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) };
        var readTimer = Stopwatch.StartNew();
        Parallel.ForEach(wanted, parallel, w =>
        {
            try
            {
                (string, int)? PlaceOf(string id) => placeOf.TryGetValue(id, out var place) ? place : null;
                var latest = LatestValues.Read(_store, w.Dataset, w.Indicators, PlaceOf, placeCounts, minPlaces);
                var free = w.Indicators.Where(i => !PackLinkRules.KeepsItsPeriod(rules, w.Dataset.Id, i)).ToHashSet(StringComparer.Ordinal);
                var before = LatestValues.ReadEarlier(_store, w.Dataset, free, latest, PlaceOf, placeCounts, minPlaces);
                foreach (var ((indicator, level), values) in before.Values)
                {
                    earlier[(w.Dataset.Id, indicator, level)] = values;
                }

                var every = PackLinkRules.WithEveryPeriod(_store, rules, w.Dataset, latest, PlaceOf, placeCounts, minPlaces);
                series[w.Dataset.Id] = every with { FilesRead = every.FilesRead + before.FilesRead, BytesRead = every.BytesRead + before.BytesRead };
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                lock (issues)
                {
                    issues.Warning(UnreadableCode, $"{w.Dataset.Id} could not be read ({ex.Message}): its indicators were not tested for links.", w.Dataset.Id);
                }
            }
        });
        var filesRead = series.Values.Sum(s => s.FilesRead);
        var megabytes = series.Values.Sum(s => s.BytesRead) / (1024.0 * 1024.0);
        issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
            $"{pack.Code}: {wanted.Count} datasets with indicators to test, {filesRead} files ({megabytes:0.0} MB) read in {readTimer.Elapsed.TotalSeconds:0.0} s."), pack.Code);

        var national = PackLinkRules.NationalValues(_store, rules, wanted.Select(w => w.Dataset), series, geography, issues);
        var result = new List<LinkLevel>();
        foreach (var (level, places) in scanned)
        {
            ct.ThrowIfCancellationRequested();
            int ruledOut = 0, smallShares = 0, old = 0;
            var candidates = new List<LinkCandidate>();
            foreach (var (dataset, ids) in wanted)
            {
                if (!series.TryGetValue(dataset.Id, out var read))
                {
                    continue;
                }

                foreach (var s in read.Series.Where(s => s.Level == level))
                {
                    var indicator = dataset.Indicators.First(i => i.Id == s.IndicatorId);
                    if (IndicatorPairs.NotTested(indicator, dataset.Indicators) is not null)
                    {
                        continue;
                    }

                    if (rules.NotTested.Any(m => m.Matches(dataset.Id, s.IndicatorId)))
                    {
                        ruledOut++;
                        continue;
                    }

                    if (PackLinkRules.IsOld(rules, dataset.Id, s, read.Series))
                    {
                        old++;
                        continue;
                    }

                    double? share = national.TryGetValue((dataset.Id, s.IndicatorId, s.Period), out var value) ? value : null;
                    if (share < PackLinkRules.MinimumShare(rules, dataset.Id, s.IndicatorId))
                    {
                        smallShares++;
                        continue;
                    }

                    candidates.Add(new LinkCandidate(new LinkSide(dataset.Id, s.IndicatorId, s.Period), dataset.Category, indicator.Sensitivity,
                        ratioInputs.GetValueOrDefault((dataset.Id, s.IndicatorId)) ?? RatioInputs.None, s.Values,
                        LinkFamily.Of(families, dataset.Id, s.IndicatorId),
                        PackLinkRules.PairingsOf(rules, p => p.Restricted, dataset.Id, s.IndicatorId),
                        PackLinkRules.PartnerIn(rules, dataset.Id, s.IndicatorId, share),
                        earlier.GetValueOrDefault((dataset.Id, s.IndicatorId, level)),
                        rules.NearCopies.FirstOrDefault(f => f.Members.Any(m => m.Matches(dataset.Id, s.IndicatorId)))?.Id,
                        rules.Topics.FirstOrDefault(t => t.Sensitivity == indicator.Sensitivity)?.Categories));
                }
            }

            if (candidates.Count < 2)
            {
                issues.Info(LevelSkippedCode, $"{pack.Code} {level}: {candidates.Count} indicators with values for {minPlaces} or more places: not scanned.", $"{pack.Code}/{level}");
                continue;
            }

            var levelControls = new List<LinkControlValues>();
            foreach (var control in controls.Where(c => c.Level is null || c.Level == level))
            {
                var found = series.GetValueOrDefault(control.Indicator.DatasetId)?.Series
                    .FirstOrDefault(s => s.IndicatorId == control.Indicator.IndicatorId && s.Level == level);
                if (found is null)
                {
                    issues.Warning(ControlMissingCode,
                        $"{pack.Code} {level}: the control '{control.Id}' ({control.Indicator.DatasetId}/{control.Indicator.IndicatorId}) has no period with values for {minPlaces} or more places: links there are not tested against it.",
                        $"{pack.Code}/{level}");
                    continue;
                }

                levelControls.Add(new LinkControlValues(control.Id,
                    new LinkCandidate(new LinkSide(control.Indicator.DatasetId, control.Indicator.IndicatorId, found.Period), "", null, RatioInputs.None, found.Values,
                        LinkFamily.Of(pack.LinkFamilies, control.Indicator.DatasetId, control.Indicator.IndicatorId),
                        Earlier: earlier.GetValueOrDefault((control.Indicator.DatasetId, control.Indicator.IndicatorId, level)))));
            }

            var (groupLevel, groupOf) = Groups(places, byId, pack, _options.MinGroupPlaces);
            var scan = LinkFinder.Scan(pack.Code, level, places.Count, candidates, levelControls, groupLevel, groupOf, _options, ct, rules.MaxYearsApart);
            result.Add(scan.Level);
            var l = scan.Level;
            issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
                $"{pack.Code} {level}: {l.IndicatorsTested} indicators, {l.PairsTested} pairs tested ({scan.TooFewPlaces} with fewer than {minPlaces} places in common; " +
                $"left out: {scan.SameDataset} of one dataset, {scan.SameCategory} of one category, {scan.SameIndicatorId} with one indicator id, {scan.SameFamily} of one same-measure family, " +
                $"{scan.SharedInput} sharing a ratio input, {scan.Forbidden} forbidden, {scan.NotPartners} of an indicator tested only against its partners or topics, " +
                $"{scan.YearsApart} more than {rules.MaxYearsApart ?? 0} years apart; indicators the pack's rules leave out: {ruledOut} never tested, {smallShares} shares of a group too small nationally, {old} whose latest values are older than their dataset's; {scan.NearIdentical} tested with |ρ| ≥ {_options.MaxRho}, one measure twice), " +
                $"{l.PairsStrong} with {_options.MinRho} ≤ |ρ| < {_options.MaxRho}, {l.Links.Count} kept (at most {_options.PerCategoryPair} per pair of categories: {scan.CategoryPairCapped} strong pairs over it; " +
                $"at most {_options.PerIndicator} per indicator: {scan.IndicatorCapped} over it; at most {_options.PerDataset} per dataset: {scan.DatasetCapped} over it; cap {_options.Cap}; the pack's pairings counted apart from all four; {scan.Mirrored} repeat a kept link with the sign turned; " +
                $"{scan.NearCopies} join two groups of near-copies a kept link already joins; {scan.Explained} lose more than {_options.MaxControlLoss * 100 ?? 100:0} % of ρ to one control; outside the pairings " +
                $"{scan.WithinChance} no stronger than chance could make among so many pairs (|ρ| under {scan.ChanceBounds?.Least ?? 0:0.000} to {scan.ChanceBounds?.Most ?? 0:0.000}, by the number of places) and {scan.MostlyOneValue} with one value in over half the places); " +
                $"years between the two sides, each pair at its closest years: {YearsApart(l.Links)}; " +
                $"controls {(l.Controls.Count == 0 ? "none" : string.Join(", ", l.Controls.Select(c => c.Id)))}; " +
                $"within {groupLevel ?? "none"}; {scan.Elapsed.TotalSeconds:0.0} s."), $"{pack.Code}/{level}");
            if (scan.BudgetReached)
            {
                issues.Warning(BudgetCode,
                    $"{pack.Code} {level}: the pair loop stopped at its {_options.Budget?.TotalMinutes:0} minute budget: the counts and links of this level are partial.", $"{pack.Code}/{level}");
            }
        }

        var withChanges = TestChanges(pack.Code, result, published, id => placeOf.TryGetValue(id, out var place) ? place : null, placeCounts, parallel, issues);
        return (withChanges, series.Values.Sum(r => r.Series.Sum(s => s.Count)));
    }

    /// <summary>"same year 338, 1–2: 38, 3–5: 69, over 5: 4".</summary>
    private static string YearsApart(IReadOnlyList<IndicatorLink> links)
    {
        var years = links.Select(l => IndicatorPairs.YearsApart(l.X.Period, l.Y.Period)).ToList();
        return string.Create(CultureInfo.InvariantCulture,
            $"same year {years.Count(y => y == 0)}, 1–2: {years.Count(y => y is 1 or 2)}, 3–5: {years.Count(y => y is >= 3 and <= 5)}, over 5: {years.Count(y => y > 5)}");
    }

    /// <summary>
    /// Tests each kept link on changes (ADR-0088, <see cref="LinkChanges"/>): reads only the periods the links' sides
    /// need (their own and 3–10 years before; every year of a dataset with breaks), coverage gaps left out, and sets <see cref="IndicatorLink.Change"/>.
    /// One <see cref="ChangeCode"/> line per level with the counts; a dataset that cannot be read is a warning and its
    /// links have no change test, as are the datasets not read once the reads passed the time budget (a
    /// <see cref="BudgetCode"/> warning).
    /// </summary>
    private List<LinkLevel> TestChanges(
        string country, List<LinkLevel> levels, IReadOnlyList<DatasetInfo> published, Func<string, (string Level, int Index)?> placeOf,
        IReadOnlyDictionary<string, int> placeCounts, ParallelOptions parallel, IssueLog issues)
    {
        var timer = Stopwatch.StartNew();
        var needs = new Dictionary<string, Dictionary<(string Indicator, string Level), HashSet<string>>>(StringComparer.Ordinal);
        var withBreaks = published.Where(d => (d.Flags ?? []).Any(f => f.SeriesBreak == true)).Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var level in levels)
        {
            foreach (var side in level.Links.SelectMany(l => new[] { l.X, l.Y }))
            {
                var periods = LinkChanges.PeriodsToRead(side.Period, withBreaks.Contains(side.DatasetId)).ToList();
                if (periods.Count == 0)
                {
                    continue;
                }

                if (!needs.TryGetValue(side.DatasetId, out var byIndicator))
                {
                    needs[side.DatasetId] = byIndicator = [];
                }

                if (!byIndicator.TryGetValue((side.IndicatorId, level.Level), out var set))
                {
                    byIndicator[(side.IndicatorId, level.Level)] = set = new HashSet<string>(StringComparer.Ordinal);
                }

                set.UnionWith(periods);
            }
        }

        var reads = new ConcurrentDictionary<string, PeriodRead>(StringComparer.Ordinal);
        var overBudget = 0;
        Parallel.ForEach(needs, parallel, need =>
        {
            if (_options.Budget is { } budget && timer.Elapsed > budget)
            {
                Interlocked.Increment(ref overBudget);
                return;
            }

            var dataset = published.First(d => d.Id == need.Key);
            try
            {
                reads[need.Key] = LatestValues.ReadPeriods(_store, dataset,
                    need.Value.ToDictionary(n => n.Key, n => (IReadOnlySet<string>)n.Value), placeOf, placeCounts);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                lock (issues)
                {
                    issues.Warning(UnreadableCode, $"{dataset.Id} could not be read for the change test ({ex.Message}): its links have no change test.", dataset.Id);
                }
            }
        });

        if (overBudget > 0)
        {
            issues.Warning(BudgetCode,
                $"{country}: the change test stopped at its {_options.Budget?.TotalMinutes:0} minute budget: {overBudget} of {needs.Count} datasets were not read, and their links have no change test.", country);
        }

        var files = reads.Values.Sum(r => r.FilesRead);
        var megabytes = reads.Values.Sum(r => r.BytesRead) / (1024.0 * 1024.0);
        var result = new List<LinkLevel>();
        foreach (var level in levels)
        {
            double[]? At(LinkSide side, string period) =>
                reads.TryGetValue(side.DatasetId, out var read) && read.Values.TryGetValue((side.IndicatorId, level.Level, period), out var values) ? values : null;

            bool BreakAt(LinkSide side, string period) =>
                reads.TryGetValue(side.DatasetId, out var read) && read.Breaks.Contains((side.IndicatorId, level.Level, period));

            var counts = new Dictionary<LinkChangeOutcome, int>();
            var spans = new Dictionary<int, int>();
            var links = new List<IndicatorLink>(level.Links.Count);
            foreach (var link in level.Links)
            {
                var (change, outcome) = LinkChanges.Test(link.X.Period, link.Y.Period, p => At(link.X, p), p => At(link.Y, p), _options.MinPlaces,
                    p => BreakAt(link.X, p), p => BreakAt(link.Y, p));
                counts[outcome] = counts.GetValueOrDefault(outcome) + 1;
                if (change is not null)
                {
                    var span = int.Parse(link.X.Period, CultureInfo.InvariantCulture) - int.Parse(change.FromX, CultureInfo.InvariantCulture);
                    spans[span] = spans.GetValueOrDefault(span) + 1;
                }

                links.Add(link with { Change = change });
            }

            result.Add(level with { Links = links });
            issues.Info(ChangeCode, string.Create(CultureInfo.InvariantCulture,
                $"{country} {level.Level}: {level.Links.Count} links, {counts.GetValueOrDefault(LinkChangeOutcome.Tested)} tested on changes " +
                $"(% change over the longest span of {LinkChanges.MinSpan}–{LinkChanges.MaxSpan} years with {_options.MinPlaces} or more places having all four values, every earlier value above 0; " +
                $"spans {(spans.Count == 0 ? "none" : string.Join(", ", spans.OrderByDescending(s => s.Key).Select(s => $"{s.Key} y: {s.Value}")))}); " +
                $"skipped for periods (not plain years, or no earlier year {LinkChanges.MinSpan}–{LinkChanges.MaxSpan} years back on both sides): {counts.GetValueOrDefault(LinkChangeOutcome.Periods)}; " +
                $"skipped for a break in a side's series inside every span: {counts.GetValueOrDefault(LinkChangeOutcome.Break)}; " +
                $"skipped for places (fewer than {_options.MinPlaces} with all four values): {counts.GetValueOrDefault(LinkChangeOutcome.Places)}; " +
                $"skipped for an earlier value at or below 0: {counts.GetValueOrDefault(LinkChangeOutcome.NotPositive)}; " +
                $"{country}: {files} files ({megabytes:0.0} MB) read for changes, {timer.Elapsed.TotalSeconds:0.0} s in all."), $"{country}/{level.Level}");
        }

        return result;
    }

    /// <summary>
    /// The level of the places' direct parents that most of them share (not the country), as the web app's
    /// <c>parentLevelOf</c>; each place's group index (−1 without one). Null when no parent level has a parent with at
    /// least <paramref name="minGroupPlaces"/> places.
    /// </summary>
    public static (string? Level, int[]? GroupOf) Groups(
        IReadOnlyList<Domain.Geography.GeoEntity> places, IReadOnlyDictionary<string, Domain.Geography.GeoEntity> byId, ICountryPack pack, int minGroupPlaces)
    {
        ArgumentNullException.ThrowIfNull(places);
        ArgumentNullException.ThrowIfNull(byId);
        ArgumentNullException.ThrowIfNull(pack);
        var order = pack.Levels(new Dictionary<string, string>()).Select(l => l.Id).ToList();
        var parentLevel = places
            .Select(p => p.ParentId is { } id && byId.TryGetValue(id, out var parent) ? parent.Level : null)
            .Where(l => l is not null && l != Domain.Geography.GeoLevels.Country)
            .GroupBy(l => l!, StringComparer.Ordinal)
            .OrderByDescending(g => g.Count()).ThenByDescending(g => order.IndexOf(g.Key))
            .Select(g => g.Key)
            .FirstOrDefault();
        if (parentLevel is null)
        {
            return (null, null);
        }

        var groupIds = new Dictionary<string, int>(StringComparer.Ordinal);
        var groupOf = new int[places.Count];
        for (var i = 0; i < places.Count; i++)
        {
            groupOf[i] = -1;
            if (places[i].ParentId is { } id && byId.TryGetValue(id, out var parent) && parent.Level == parentLevel)
            {
                if (!groupIds.TryGetValue(id, out var group))
                {
                    groupIds[id] = group = groupIds.Count;
                }

                groupOf[i] = group;
            }
        }

        return groupOf.Where(g => g >= 0).GroupBy(g => g).Any(g => g.Count() >= minGroupPlaces) ? (parentLevel, groupOf) : (null, null);
    }

    /// <summary>
    /// The credits of every dataset a kept link or a control names (ADR-0025): its sources, own licence and, where the
    /// level is one the pipeline computed for the indicator, the note saying so.
    /// </summary>
    private ArtifactCredits Credits(IReadOnlyList<LinkLevel> levels, IReadOnlyList<DatasetInfo> datasets, IssueLog issues)
    {
        var registry = ArtifactPublisher.Sources;
        var named = levels
            .SelectMany(l => l.Links.SelectMany(k => new[] { k.X, k.Y }).Concat(l.Controls.Where(c => l.Links.Count > 0).Select(c => c.Indicator))
                .Select(s => (Side: s, l.Level, l.CountryCode)))
            .ToList();
        var contents = new List<CreditContent>();
        foreach (var group in named.GroupBy(s => s.Side.DatasetId, StringComparer.Ordinal).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var dataset = datasets.First(d => d.Id == group.Key && d.Status != DatasetStatus.Failed);
            var levelNames = _publisher.LevelNames(group.First().CountryCode);
            var computed = group
                .Select(s => (Indicator: s.Side.IndicatorId, s.Level))
                .Distinct()
                .Select(s => dataset.Indicators.First(i => i.Id == s.Indicator) is var indicator && indicator.DerivedLevels.Contains(s.Level)
                    ? PublishedCredits.ComputedNote(indicator, levelNames)
                    : null)
                .OfType<string>()
                .Distinct(StringComparer.Ordinal)
                .ToList();
            foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues.Warning(IssueCodes.CreditsSourceUnknown,
                    $"{dataset.Id} names the source '{unknown}', which is not in the source registry: links.json's credits cannot list it.");
            }

            var licence = dataset.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
            contents.Add(new CreditContent("dataset", dataset.Id, dataset.Title, licence,
                [.. dataset.SourceIds.Where(id => registry.Any(s => s.Id == id))], computed.Count > 0 ? computed : null));
        }

        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal)
            .Select(id => registry.First(s => s.Id == id)).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    /// <summary>Writes the file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun).</summary>
    private void Write(LinksArtifact artifact)
    {
        if (_store.Read(FileName) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<LinksArtifact>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(artifact with { GeneratedAt = previous.GeneratedAt }, Json).AsSpan().SequenceEqual(stored))
                {
                    return;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is simply replaced.
            }
        }

        _store.Write(FileName, JsonSerializer.SerializeToUtf8Bytes(artifact, Json));
    }
}
