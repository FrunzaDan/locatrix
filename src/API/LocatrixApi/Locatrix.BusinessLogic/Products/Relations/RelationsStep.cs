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
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.BusinessLogic.Products.Ratios;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Relations;

/// <summary>
/// The relations files (ADR-0090, relations wave): for each country and level with at least <see cref="MinPlaces"/>
/// places, the latest values of every indicator the links step tests (<see cref="TestedIndicators"/>,
/// <see cref="IndicatorPairs.NotTested"/>; sensitive ones included, the web app keeps the pair rules) and of the controls,
/// at the latest period with enough places (<see cref="LatestValues"/>, coverage gaps kept as in Links found), rounded to
/// each indicator's decimals, one row per indicator over one list of places; with each one's families, ratio inputs,
/// per-inhabitant flag and an earlier period (<see cref="RelationRules"/>), and per place its parent, population and
/// register ÷ census ratio. Written to <c>relations/&lt;CC&gt;/&lt;level&gt;.json</c>; the part the evidence of one pair needs
/// also to a small context file with one file per earlier period (<see cref="RelationsContextFiles"/>). One report step,
/// <c>relations</c>: a dependent of every dataset (ADR-0034), kept when the datasets' versions, the geography, the pack's
/// rules and the code are unchanged (ADR-0038). An unreadable dataset is a warning; every indicator left out is counted.
/// </summary>
public sealed class RelationsStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "relations";

    /// <summary>Info: a level's counts (indicators, left out with why, flags, earlier periods, size in bytes, time).</summary>
    public const string LevelCode = "relations.level";

    /// <summary>Warning: a dataset that could not be read; its indicators are not listed (or have no earlier period).</summary>
    public const string UnreadableCode = "relations.unreadable";

    /// <summary>Warning: no population indicator of the pack has values for enough places at a level.</summary>
    public const string PopulationMissingCode = "relations.population-missing";

    /// <summary>The fewest places a level, an indicator's period and an earlier period need (as the links step).</summary>
    public const int MinPlaces = 30;

    internal static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;
    private readonly IReadOnlyList<RatioDatasetSpec> _ratios;

    public RelationsStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
        : this(store, publisher, countries, DatasetSpecs.Embedded.Of<RatioDatasetSpec>())
    {
    }

    /// <param name="ratios">The ratio specs whose inputs and denominators the flags read (tests give their own).</param>
    public RelationsStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries, IReadOnlyList<RatioDatasetSpec> ratios)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _countries = [.. countries];
        _ratios = ratios ?? throw new ArgumentNullException(nameof(ratios));
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build, after the place files.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country pack is registered.</summary>
    public bool Active => _countries.Count > 0;

    /// <summary>The path of a level's file.</summary>
    public static string FileOf(string countryCode, string level) => $"relations/{countryCode}/{level}.json";

    /// <summary>Every dataset the pipeline builds (ADR-0034): any of them may be listed.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

    /// <summary>
    /// The files the step writes: per country and level with at least <see cref="MinPlaces"/> places the relations file and
    /// its context file, then the earlier files each published context names (a kept step must still find every one, ADR-0038).
    /// </summary>
    public IReadOnlyList<string> Files(IReadOnlyDictionary<string, GeographyReference> geographies)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        var levels = _countries.Where(c => geographies.ContainsKey(c.Code)).SelectMany(c => Levels(c, geographies[c.Code]).Select(l => (c.Code, Level: l))).ToList();
        var contexts = levels.Select(l => RelationsContextFiles.ContextOf(l.Code, l.Level)).ToList();
        return [.. levels.Select(l => FileOf(l.Code, l.Level)), .. contexts, .. contexts.SelectMany(PublishedEarlier)];
    }

    public async Task ExecuteAsync(StepContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        if (!context.Executor.SelectOrCarry(StepId))
        {
            return;
        }

        await context.Executor.KeepOrRunAsync(new StepWork(
            StepId, StepId, Fingerprint(context.GeographyHashes, context.Datasets), Files(context.Geographies), ReadsSources: false,
            reason => context.Logger.LogInformation("Writing every tested indicator's values for the relations tab ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The relations step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token))), ct);
    }

    /// <summary>
    /// What the files are made from (ADR-0038): the code, every country's geography, the pack's controls, families,
    /// populations and register pair, the ratio facts, the thresholds, and the version and status of every catalog dataset.
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var spec = new StringBuilder().Append(CultureInfo.InvariantCulture,
            $"options {MinPlaces} {RelationRules.MinEarlier} {RelationRules.MaxEarlier} {RelationRules.TargetEarlier} {RelationRules.RegisterDecimals} {LinkScanOptions.Default.MinGroupPlaces}\n");
        foreach (var pack in _countries)
        {
            foreach (var control in pack.LinkControls)
            {
                spec.Append(CultureInfo.InvariantCulture, $"control {pack.Code} {control.Id} {control.Level ?? "*"} {control.Indicator.DatasetId} {control.Indicator.IndicatorId}\n");
            }

            foreach (var family in pack.LinkFamilies)
            {
                spec.Append(CultureInfo.InvariantCulture, $"family {pack.Code} {family.Id} {string.Join(",", family.Members.Select(m => $"{m.DatasetId}/{m.IndicatorId}"))}\n");
            }

            foreach (var population in pack.PopulationIndicators)
            {
                spec.Append(CultureInfo.InvariantCulture, $"population {pack.Code} {population.DatasetId} {population.IndicatorId}\n");
            }

            if (pack.RegisterCensus is { } pair)
            {
                spec.Append(CultureInfo.InvariantCulture, $"register {pack.Code} {pair.Register.DatasetId}/{pair.Register.IndicatorId} {pair.Census.DatasetId}/{pair.Census.IndicatorId} {pair.Period}\n");
            }
        }

        foreach (var ((dataset, indicator), facts) in RelationRules.RatioFactsOf(_ratios, datasets).OrderBy(r => r.Key.DatasetId, StringComparer.Ordinal).ThenBy(r => r.Key.IndicatorId, StringComparer.Ordinal))
        {
            spec.Append(CultureInfo.InvariantCulture, $"ratio {dataset} {indicator} {facts.PerInhabitant} {string.Join(",", facts.Inputs)}\n");
        }

        var countries = _countries.Select(c => c.Code).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(RelationsStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(spec.ToString()))),
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
        };
    }

    /// <summary>Writes every level of every country (unless only its time would change).</summary>
    /// <param name="geographies">Country code → its geography.</param>
    /// <param name="datasets">The catalog's datasets as this build publishes them (built, kept or carried over).</param>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var facts = RelationRules.RatioFactsOf(_ratios, datasets);
        var valuesRead = 0;
        var listed = 0;
        foreach (var pack in _countries)
        {
            ct.ThrowIfCancellationRequested();
            if (!geographies.TryGetValue(pack.Code, out var geography))
            {
                issues.Info(LevelCode, $"No geography of {pack.Code} was loaded: no relations files for it.", pack.Code);
                continue;
            }

            var (read, count) = Country(pack, geography, datasets, facts, buildTime, issues, ct);
            valuesRead += read;
            listed += count;
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, valuesRead, listed, issues.Issues);
    }

    /// <summary>The levels of a country with at least <see cref="MinPlaces"/> places.</summary>
    private static IEnumerable<string> Levels(ICountryPack pack, GeographyReference geography) =>
        pack.Levels(new Dictionary<string, string>()).Select(l => l.Id).Where(l => geography.AtLevel(l).Count() >= MinPlaces);

    private (int ValuesRead, int Listed) Country(
        ICountryPack pack, GeographyReference geography, IReadOnlyList<DatasetInfo> datasets,
        IReadOnlyDictionary<(string DatasetId, string IndicatorId), RatioFacts> facts, DateTimeOffset buildTime, IssueLog issues, CancellationToken ct)
    {
        var byId = geography.Entities.ToDictionary(e => e.Id, StringComparer.Ordinal);
        var levels = new List<(string Level, List<GeoEntity> Places)>();
        foreach (var level in pack.Levels(new Dictionary<string, string>()).Select(l => l.Id))
        {
            var places = geography.AtLevel(level).OrderBy(e => e.Id, StringComparer.Ordinal).ToList();
            if (places.Count >= MinPlaces)
            {
                levels.Add((level, places));
            }
            else
            {
                issues.Info(LevelCode, $"{pack.Code} {level}: {places.Count} places, fewer than {MinPlaces}: no relations file.", $"{pack.Code}/{level}");
            }
        }

        var placeOf = new Dictionary<string, (string Level, int Index)>(StringComparer.Ordinal);
        foreach (var (level, places) in levels)
        {
            for (var i = 0; i < places.Count; i++)
            {
                placeOf[places[i].Id] = (level, i);
            }
        }

        (string, int)? PlaceOf(string id) => placeOf.TryGetValue(id, out var place) ? place : null;
        var placeCounts = levels.ToDictionary(l => l.Level, l => l.Places.Count, StringComparer.Ordinal);
        var published = datasets.Where(d => d.CountryCode == pack.Code && d.Status != DatasetStatus.Failed).ToList();
        var wanted = TestedIndicators.Wanted(published, placeCounts.Keys.ToHashSet(StringComparer.Ordinal),
            pack.LinkControls.Select(c => c.Indicator).Concat(pack.PopulationIndicators));
        var parallel = new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) };

        // The latest values of every tested indicator, control and population.
        var series = new ConcurrentDictionary<string, LatestRead>(StringComparer.Ordinal);
        Parallel.ForEach(wanted, parallel, w =>
        {
            try
            {
                series[w.Dataset.Id] = LatestValues.Read(_store, w.Dataset, w.Indicators, PlaceOf, placeCounts, MinPlaces);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                lock (issues)
                {
                    issues.Warning(UnreadableCode, $"{w.Dataset.Id} could not be read ({ex.Message}): its indicators are not in the relations files.", w.Dataset.Id);
                }
            }
        });

        // Every listed series per level, by dataset then indicator id: the tested ones and the controls.
        var controlKeys = pack.LinkControls.Select(c => (c.Indicator.DatasetId, c.Indicator.IndicatorId)).ToHashSet();
        var rows = new Dictionary<string, List<(DatasetInfo Dataset, IndicatorDefinition Indicator, LatestSeries Series)>>(StringComparer.Ordinal);
        var skipped = levels.ToDictionary(l => l.Level, _ => new SortedDictionary<string, int>(StringComparer.Ordinal), StringComparer.Ordinal);
        foreach (var (level, _) in levels)
        {
            var list = rows[level] = [];
            void Skip(string why) => skipped[level][why] = skipped[level].GetValueOrDefault(why) + 1;
            foreach (var dataset in published.Where(d => d.GeoLevels.Contains(level)).OrderBy(d => d.Id, StringComparer.Ordinal))
            {
                var read = series.GetValueOrDefault(dataset.Id);
                foreach (var indicator in dataset.Indicators.OrderBy(i => i.Id, StringComparer.Ordinal))
                {
                    if (IndicatorPairs.NotTested(indicator, dataset.Indicators) is { } why && !controlKeys.Contains((dataset.Id, indicator.Id)))
                    {
                        Skip(why);
                    }
                    else if (read is null)
                    {
                        Skip("unreadable");
                    }
                    else if (read.Series.FirstOrDefault(s => s.IndicatorId == indicator.Id && s.Level == level) is { } found)
                    {
                        list.Add((dataset, indicator, found));
                    }
                    else
                    {
                        Skip($"no period with {MinPlaces}+ places");
                    }
                }
            }
        }

        // The earlier periods (3–10 years before each latest year), and the register pair at its period, read in one pass.
        var needs = new Dictionary<string, Dictionary<(string Indicator, string Level), HashSet<string>>>(StringComparer.Ordinal);
        void Need(string datasetId, string indicatorId, string level, IEnumerable<string> periods)
        {
            if (!needs.TryGetValue(datasetId, out var byIndicator))
            {
                needs[datasetId] = byIndicator = [];
            }

            if (!byIndicator.TryGetValue((indicatorId, level), out var set))
            {
                byIndicator[(indicatorId, level)] = set = new HashSet<string>(StringComparer.Ordinal);
            }

            set.UnionWith(periods);
        }

        foreach (var (level, list) in rows)
        {
            foreach (var (dataset, indicator, s) in list)
            {
                if (RelationRules.EarlierCandidates(s.Period) is { Count: > 0 } candidates)
                {
                    Need(dataset.Id, indicator.Id, level, candidates);
                }
            }

            if (pack.RegisterCensus is { } pair)
            {
                Need(pair.Register.DatasetId, pair.Register.IndicatorId, level, [pair.Period]);
                Need(pair.Census.DatasetId, pair.Census.IndicatorId, level, [pair.Period]);
            }
        }

        var periodReads = new ConcurrentDictionary<string, PeriodRead>(StringComparer.Ordinal);
        Parallel.ForEach(needs, parallel, need =>
        {
            if (published.FirstOrDefault(d => d.Id == need.Key) is not { } dataset)
            {
                return;
            }

            try
            {
                periodReads[need.Key] = LatestValues.ReadPeriods(_store, dataset,
                    need.Value.ToDictionary(n => n.Key, n => (IReadOnlySet<string>)n.Value), PlaceOf, placeCounts, skipCoverageGaps: false);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                lock (issues)
                {
                    issues.Warning(UnreadableCode, $"{dataset.Id} could not be read for its earlier periods ({ex.Message}): its indicators have none in the relations files.", dataset.Id);
                }
            }
        });

        double[]? At(string datasetId, string indicatorId, string level, string period) =>
            periodReads.TryGetValue(datasetId, out var read) && read.Values.TryGetValue((indicatorId, level, period), out var values) ? values : null;

        var listed = 0;
        foreach (var (level, places) in levels)
        {
            ct.ThrowIfCancellationRequested();
            var artifact = Level(pack, level, places, byId, rows[level], skipped[level], series, published, facts, At, buildTime, issues);
            listed += artifact.Indicators.Count;
        }

        return (series.Values.Sum(r => r.Series.Sum(s => s.Count)), listed);
    }

    private RelationsArtifact Level(
        ICountryPack pack, string level, List<GeoEntity> places, Dictionary<string, GeoEntity> byId,
        List<(DatasetInfo Dataset, IndicatorDefinition Indicator, LatestSeries Series)> rows, SortedDictionary<string, int> skipped,
        IReadOnlyDictionary<string, LatestRead> series, List<DatasetInfo> published,
        IReadOnlyDictionary<(string DatasetId, string IndicatorId), RatioFacts> facts,
        Func<string, string, string, string, double[]?> at, DateTimeOffset buildTime, IssueLog issues)
    {
        var timer = Stopwatch.StartNew();
        var context = $"{pack.Code}/{level}";

        // Controls: the pack's for this level, each at its latest period (missing ones are the links step's warning).
        var controls = new List<LinkControl>();
        foreach (var control in pack.LinkControls.Where(c => c.Level is null || c.Level == level))
        {
            if (rows.FirstOrDefault(r => r.Dataset.Id == control.Indicator.DatasetId && r.Indicator.Id == control.Indicator.IndicatorId) is { Series: not null } row)
            {
                controls.Add(new LinkControl(control.Id, new LinkSide(control.Indicator.DatasetId, control.Indicator.IndicatorId, row.Series.Period)));
            }
        }

        // Population: the pack's first population indicator with values for enough places here.
        var used = rows.Select(r => r.Dataset).ToList();
        double?[] population = new double?[places.Count];
        LinkSide? populationSide = null;
        foreach (var candidate in pack.PopulationIndicators)
        {
            if (series.GetValueOrDefault(candidate.DatasetId)?.Series.FirstOrDefault(s => s.IndicatorId == candidate.IndicatorId && s.Level == level) is { } found
                && published.FirstOrDefault(d => d.Id == candidate.DatasetId) is { } dataset)
            {
                var decimals = dataset.Indicators.FirstOrDefault(i => i.Id == candidate.IndicatorId)?.Decimals ?? 0;
                population = [.. RelationRules.Rounded(found.Values, decimals)];
                populationSide = new LinkSide(candidate.DatasetId, candidate.IndicatorId, found.Period);
                used.Add(dataset);
                break;
            }
        }

        if (populationSide is null)
        {
            issues.Warning(PopulationMissingCode,
                $"{pack.Code} {level}: no population indicator of the pack has values for {MinPlaces} or more places: the file has no population and no per-inhabitant shuffle can run.", context);
            var first = pack.PopulationIndicators.Count > 0 ? pack.PopulationIndicators[0] : null;
            populationSide = new LinkSide(first?.DatasetId ?? "", first?.IndicatorId ?? "", "");
        }

        // Register ÷ census at the census period.
        IReadOnlyList<double?>? registerRatio = null;
        if (pack.RegisterCensus is { } pair)
        {
            registerRatio = RelationRules.RegisterRatio(
                at(pair.Register.DatasetId, pair.Register.IndicatorId, level, pair.Period), at(pair.Census.DatasetId, pair.Census.IndicatorId, level, pair.Period));
            if (registerRatio is not null)
            {
                used.AddRange(published.Where(d => d.Id == pair.Register.DatasetId || d.Id == pair.Census.DatasetId));
            }
        }

        // Parents: where the links have a within-parent level (most places' direct parent level, a parent with enough
        // places), each place's direct parent (the country for a place without one, which never happens below it).
        var (groupLevel, _) = LinksStep.Groups(places, byId, pack, LinkScanOptions.Default.MinGroupPlaces);
        IReadOnlyList<string>? parents = groupLevel is null ? null : [.. places.Select(p => p.ParentId ?? p.CountryCode)];

        var indicators = new List<RelationIndicator>(rows.Count);
        int perInhabitant = 0, withInputs = 0, withFamilies = 0, withEarlier = 0, sensitive = 0;
        foreach (var (dataset, indicator, s) in rows)
        {
            var fact = facts.GetValueOrDefault((dataset.Id, indicator.Id));
            var families = LinkFamily.Of(pack.LinkFamilies, dataset.Id, indicator.Id);
            var earlier = RelationRules.Earlier(s.Period, p => at(dataset.Id, indicator.Id, level, p), MinPlaces);
            var entry = new RelationIndicator(
                dataset.Id, indicator.Id, s.Period, s.Count, dataset.Category, indicator.Sensitivity,
                families.Count > 0 ? [.. families.Order(StringComparer.Ordinal)] : null,
                fact is { Inputs.Count: > 0 } ? fact.Inputs : null,
                fact?.PerInhabitant == true,
                RelationRules.Rounded(s.Values, indicator.Decimals),
                earlier?.Period,
                earlier is { } e ? RelationRules.Rounded(e.Values, indicator.Decimals) : null);
            indicators.Add(entry);
            perInhabitant += entry.PerInhabitant ? 1 : 0;
            withInputs += entry.Inputs is null ? 0 : 1;
            withFamilies += entry.Families is null ? 0 : 1;
            withEarlier += entry.EarlierPeriod is null ? 0 : 1;
            sensitive += entry.Sensitivity is null ? 0 : 1;
        }

        var artifact = new RelationsArtifact(
            RelationsArtifact.CurrentSchemaVersion, buildTime, pack.Code, level,
            [.. places.Select(p => p.Id)], parents, controls, population, populationSide, registerRatio, indicators,
            Credits(used, level, pack.Code, issues));
        var bytes = Write(FileOf(pack.Code, level), artifact, (a, time) => a with { GeneratedAt = time });
        var (contextBytes, earlierFiles) = WriteContext(artifact, published, issues);
        issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
            $"{context}: {indicators.Count} indicators over {places.Count} places ({sensitive} sensitive, {perInhabitant} per inhabitant, {withInputs} with ratio inputs, " +
            $"{withFamilies} in a same-measure family, {withEarlier} with an earlier period {RelationRules.MinEarlier}–{RelationRules.MaxEarlier} years before); " +
            $"left out: {(skipped.Count == 0 ? "none" : string.Join(", ", skipped.Select(k => $"{k.Value} {k.Key}")))}; " +
            $"controls {(controls.Count == 0 ? "none" : string.Join(", ", controls.Select(c => $"{c.Id} ({c.Indicator.DatasetId}/{c.Indicator.IndicatorId} {c.Indicator.Period})")))}; " +
            $"population {populationSide.DatasetId}/{populationSide.IndicatorId} {populationSide.Period} ({population.Count(p => p is not null)} places); " +
            $"register ratio {(registerRatio is null ? "none" : $"{registerRatio.Count(r => r is not null)} places")}; parents {groupLevel ?? "none"}; " +
            $"{bytes:N0} bytes, context {contextBytes:N0} bytes, {earlierFiles} earlier files; {timer.Elapsed.TotalSeconds:0.00} s."), context);
        return artifact;
    }

    /// <summary>
    /// The credits of the datasets given: those whose values a file holds (ADR-0025), with the note on values the pipeline
    /// computed at this level. Without <paramref name="issues"/> an unknown source is not reported again.
    /// </summary>
    private ArtifactCredits Credits(IEnumerable<DatasetInfo> used, string level, string countryCode, IssueLog? issues)
    {
        var registry = ArtifactPublisher.Sources;
        var levelNames = _publisher.LevelNames(countryCode);
        var contents = new List<CreditContent>();
        foreach (var dataset in used.DistinctBy(d => d.Id).OrderBy(d => d.Id, StringComparer.Ordinal))
        {
            var computed = dataset.Indicators.Where(i => i.DerivedLevels.Contains(level))
                .Select(i => PublishedCredits.ComputedNote(i, levelNames)).OfType<string>().Distinct(StringComparer.Ordinal).ToList();
            foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
            {
                issues?.Warning(IssueCodes.CreditsSourceUnknown, $"{dataset.Id} names the source '{unknown}', which is not in the source registry: the relations files' credits cannot list it.");
            }

            var licence = dataset.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
            contents.Add(new CreditContent("dataset", dataset.Id, dataset.Title, licence,
                [.. dataset.SourceIds.Where(id => registry.Any(s => s.Id == id))], computed.Count > 0 ? computed : null));
        }

        var sources = contents.SelectMany(c => c.Sources).Distinct(StringComparer.Ordinal).Select(id => registry.First(s => s.Id == id)).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            contents,
            PublishedCredits.Disclaimer);
    }

    /// <summary>
    /// Writes the level's context file and its earlier files (<see cref="RelationsContextFiles"/>), the earlier files first,
    /// so a context never names a file that is not there yet; an earlier file no longer named is deleted.
    /// </summary>
    private (long ContextBytes, int EarlierFiles) WriteContext(RelationsArtifact artifact, List<DatasetInfo> published, IssueLog issues)
    {
        var held = artifact.Controls.Select(c => c.Indicator.DatasetId).Append(artifact.PopulationIndicator.DatasetId).ToHashSet(StringComparer.Ordinal);
        if (artifact.RegisterRatio is not null && _countries.First(c => c.Code == artifact.CountryCode).RegisterCensus is { } pair)
        {
            held.UnionWith([pair.Register.DatasetId, pair.Census.DatasetId]);
        }

        // An unknown source is reported by the relations file's own credits, which cover the same datasets.
        ArtifactCredits CreditsOf(Func<string, bool> wanted) =>
            Credits(published.Where(d => wanted(d.Id)), artifact.Level, artifact.CountryCode, issues: null);
        var (context, earlier) = RelationsContextFiles.Of(artifact, CreditsOf(held.Contains), id => CreditsOf(d => d == id));
        foreach (var (path, file) in earlier)
        {
            Write(path, file, (a, time) => a with { GeneratedAt = time });
        }

        var bytes = Write(RelationsContextFiles.ContextOf(artifact.CountryCode, artifact.Level), context, (a, time) => a with { GeneratedAt = time });
        foreach (var stale in _store.List(RelationsContextFiles.EarlierFolderOf(artifact.CountryCode, artifact.Level))
            .Where(f => f.EndsWith(".json", StringComparison.Ordinal) && !earlier.ContainsKey(f)))
        {
            _store.Delete(stale);
        }

        return (bytes, earlier.Count);
    }

    /// <summary>The earlier files a published context names (none for a missing or unreadable one).</summary>
    private IEnumerable<string> PublishedEarlier(string contextPath)
    {
        if (_store.Read(contextPath) is not { } bytes)
        {
            return [];
        }

        try
        {
            return JsonSerializer.Deserialize<RelationsContextArtifact>(bytes, Json)?.Indicators.Select(i => i.Earlier?.Path).OfType<string>() ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    /// <summary>
    /// Writes a file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun); returns its
    /// size in bytes.
    /// </summary>
    private long Write<T>(string path, T artifact, Func<T, DateTimeOffset, T> at)
    {
        var bytes = JsonSerializer.SerializeToUtf8Bytes(artifact, Json);
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<WrittenAt>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(at(artifact, previous.GeneratedAt), Json).AsSpan().SequenceEqual(stored))
                {
                    return stored.Length;
                }
            }
            catch (JsonException)
            {
                // An unreadable old file is simply replaced.
            }
        }

        _store.Write(path, bytes);
        return bytes.Length;
    }

    private sealed record WrittenAt(DateTimeOffset GeneratedAt);
}
