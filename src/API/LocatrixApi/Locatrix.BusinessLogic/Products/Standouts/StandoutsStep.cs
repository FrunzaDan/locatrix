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
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.Standouts;

/// <summary>
/// Stand-outs (ADR-0087, analytics wave D): for each country and level with at least <see cref="MinPlaces"/> places,
/// every indicator the links step would test (<see cref="IndicatorPairs.NotTested"/>), minus the sensitive ones and the
/// controls, at its latest period with enough places (<see cref="LatestValues"/>), fitted on the pack's link controls
/// (<see cref="ICountryPack.LinkControls"/> named by <see cref="ICountryPack.StandoutControlIds"/>: size and wealth) with <see cref="StandoutFit"/>; each place's indicators
/// with |z| ≥ <see cref="MinAbsZ"/> written to <c>standouts/&lt;CC&gt;/&lt;level&gt;.json</c>. One report step,
/// <c>standouts</c>: a dependent of every dataset (ADR-0034), kept when the datasets' versions, the geography, the
/// controls and the code are unchanged (ADR-0038). Also left out (owner, 2026-12-11): another indicator of a control's
/// dataset, and an indicator whose most common value is held by more than half the places fitted
/// (<see cref="StandoutFit.MostlyOneValue"/>). A level without one of its controls is a warning and gets a file with no
/// indicators; an unreadable dataset is a warning; every indicator left out is counted with why.
/// </summary>
public sealed class StandoutsStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "standouts";

    /// <summary>Info: a level's counts (indicators fitted and left out with why, places with a stand-out, time).</summary>
    public const string LevelCode = "standouts.level";

    /// <summary>Warning: a control the pack names has no period with enough places at a level; the level is not fitted.</summary>
    public const string ControlMissingCode = "standouts.control-missing";

    /// <summary>Warning: a dataset that could not be read; its indicators are not fitted.</summary>
    public const string UnreadableCode = "standouts.unreadable";

    /// <summary>The fewest places a level, an indicator's latest period and a fit need (as the links step).</summary>
    public const int MinPlaces = 30;

    /// <summary>
    /// A place lists an indicator when |z| is at least this (unrounded; owner, 2026-12-21: 3, before 2.5). The web's
    /// <c>STANDOUT_BANDS</c> (<c>shared/analytics/standouts.ts</c>) holds the same number: change both.
    /// </summary>
    public const double MinAbsZ = 3;

    /// <summary>The most stand-outs listed per place.</summary>
    public const int MaxPerPlace = 10;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;

    public StandoutsStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _countries = [.. countries.Where(c => ControlsOf(c).Count > 0)];
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build, after the place files.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    /// <summary>Whether any country names link controls.</summary>
    public bool Active => _countries.Count > 0;

    /// <summary>The path of a level's file.</summary>
    public static string FileOf(string countryCode, string level) => $"standouts/{countryCode}/{level}.json";

    /// <summary>Every dataset the pipeline builds (ADR-0034): any of them may be fitted.</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

    /// <summary>The files the step writes: one per country and level with at least <see cref="MinPlaces"/> places.</summary>
    public IReadOnlyList<string> Files(IReadOnlyDictionary<string, GeographyReference> geographies)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        return [.. _countries.Where(c => geographies.ContainsKey(c.Code))
            .SelectMany(c => Levels(c, geographies[c.Code]).Select(l => FileOf(c.Code, l)))];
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
            reason => context.Logger.LogInformation("Finding where places stand out for their size and wealth ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The stand-outs step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token))), ct);
    }

    /// <summary>
    /// What the files are made from (ADR-0038): the code, every country's geography, the controls and thresholds, and the
    /// version and status of every catalog dataset (any of them may be fitted).
    /// </summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var spec = new StringBuilder()
            .Append(CultureInfo.InvariantCulture, $"options {MinPlaces} {MinAbsZ} {MaxPerPlace}\n");
        foreach (var pack in _countries)
        {
            foreach (var control in ControlsOf(pack))
            {
                spec.Append(CultureInfo.InvariantCulture, $"control {pack.Code} {control.Id} {control.Level ?? "*"} {control.Indicator.DatasetId} {control.Indicator.IndicatorId}\n");
            }

            foreach (var member in pack.PositionIndicators)
            {
                spec.Append(CultureInfo.InvariantCulture, $"position {pack.Code} {member.DatasetId} {member.IndicatorId}\n");
            }
        }

        var countries = _countries.Select(c => c.Code).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(StandoutsStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(spec.ToString()))),
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
        };
    }

    /// <summary>Fits every level of every country and writes its file (unless only its time would change).</summary>
    /// <param name="geographies">Country code → its geography.</param>
    /// <param name="datasets">The catalog's datasets as this build publishes them (built, kept or carried over).</param>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var valuesRead = 0;
        var listed = 0;
        foreach (var pack in _countries)
        {
            ct.ThrowIfCancellationRequested();
            if (!geographies.TryGetValue(pack.Code, out var geography))
            {
                issues.Info(LevelCode, $"No geography of {pack.Code} was loaded: its levels were not fitted.", pack.Code);
                continue;
            }

            var (artifacts, read) = Country(pack, geography, datasets, buildTime, issues, ct);
            valuesRead += read;
            foreach (var artifact in artifacts)
            {
                listed += artifact.Places.Sum(p => p.Standouts.Count);
                Write(FileOf(pack.Code, artifact.Level), artifact);
            }
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, valuesRead, listed, issues.Issues);
    }

    /// <summary>
    /// The link controls the stand-outs fit on: those <see cref="ICountryPack.StandoutControlIds"/> names, or every one when
    /// it is null (relations wave: age is a link control, not a stand-outs one).
    /// </summary>
    public static IReadOnlyList<LinkControlRef> ControlsOf(ICountryPack pack)
    {
        ArgumentNullException.ThrowIfNull(pack);
        return pack.StandoutControlIds is { } ids ? [.. pack.LinkControls.Where(c => ids.Contains(c.Id))] : pack.LinkControls;
    }

    /// <summary>The levels of a country with at least <see cref="MinPlaces"/> places.</summary>
    private static IEnumerable<string> Levels(ICountryPack pack, GeographyReference geography) =>
        pack.Levels(new Dictionary<string, string>()).Select(l => l.Id).Where(l => geography.AtLevel(l).Count() >= MinPlaces);

    /// <summary>Why an indicator is not fitted, or null when it is: the links step's reasons, then sensitive.</summary>
    public static string? NotFitted(IndicatorDefinition indicator, IReadOnlyList<IndicatorDefinition> datasetIndicators)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return IndicatorPairs.NotTested(indicator, datasetIndicators) ?? (indicator.Sensitivity is not null ? "sensitive" : null);
    }

    private (List<StandoutsArtifact> Artifacts, int ValuesRead) Country(
        ICountryPack pack, GeographyReference geography, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, IssueLog issues, CancellationToken ct)
    {
        var levels = new List<(string Level, List<string> Ids)>();
        foreach (var level in pack.Levels(new Dictionary<string, string>()).Select(l => l.Id))
        {
            var ids = geography.AtLevel(level).Select(e => e.Id).Order(StringComparer.Ordinal).ToList();
            if (ids.Count >= MinPlaces)
            {
                levels.Add((level, ids));
            }
            else
            {
                issues.Info(LevelCode, $"{pack.Code} {level}: {ids.Count} places, fewer than {MinPlaces}: not fitted.", $"{pack.Code}/{level}");
            }
        }

        var placeOf = new Dictionary<string, (string Level, int Index)>(StringComparer.Ordinal);
        foreach (var (level, ids) in levels)
        {
            for (var i = 0; i < ids.Count; i++)
            {
                placeOf[ids[i]] = (level, i);
            }
        }

        var placeCounts = levels.ToDictionary(l => l.Level, l => l.Ids.Count, StringComparer.Ordinal);
        var controls = ControlsOf(pack);
        var published = datasets.Where(d => d.CountryCode == pack.Code && d.Status != DatasetStatus.Failed).ToList();

        // What each dataset is read for: its fitted indicators and the controls it holds.
        var wanted = new List<(DatasetInfo Dataset, HashSet<string> Indicators)>();
        foreach (var dataset in published.Where(d => d.GeoLevels.Any(placeCounts.ContainsKey)))
        {
            var ids = dataset.Indicators.Where(i => NotFitted(i, dataset.Indicators) is null
                    && !pack.PositionIndicators.Any(m => m.Matches(dataset.Id, i.Id))).Select(i => i.Id)
                .Concat(controls.Where(c => c.Indicator.DatasetId == dataset.Id).Select(c => c.Indicator.IndicatorId))
                .ToHashSet(StringComparer.Ordinal);
            if (ids.Count > 0)
            {
                wanted.Add((dataset, ids));
            }
        }

        var series = new ConcurrentDictionary<string, LatestRead>(StringComparer.Ordinal);
        var parallel = new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) };
        Parallel.ForEach(wanted, parallel, w =>
        {
            try
            {
                series[w.Dataset.Id] = LatestValues.Read(_store, w.Dataset, w.Indicators,
                    id => placeOf.TryGetValue(id, out var place) ? place : null, placeCounts, MinPlaces, skipCoverageGaps: true, skipSmallGroups: true);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                lock (issues)
                {
                    issues.Warning(UnreadableCode, $"{w.Dataset.Id} could not be read ({ex.Message}): its indicators were not fitted.", w.Dataset.Id);
                }
            }
        });

        var artifacts = new List<StandoutsArtifact>();
        foreach (var (level, ids) in levels)
        {
            ct.ThrowIfCancellationRequested();
            artifacts.Add(Level(pack, level, ids, published, series, buildTime, issues, ct));
        }

        return (artifacts, series.Values.Sum(r => r.Series.Sum(s => s.Count)));
    }

    private StandoutsArtifact Level(
        ICountryPack pack, string level, List<string> ids, List<DatasetInfo> published,
        IReadOnlyDictionary<string, LatestRead> series, DateTimeOffset buildTime, IssueLog issues, CancellationToken ct)
    {
        var timer = Stopwatch.StartNew();
        var context = $"{pack.Code}/{level}";
        var empty = new StandoutsArtifact(StandoutsArtifact.CurrentSchemaVersion, buildTime, pack.Code, level, [], MinAbsZ, [], []);

        // The level's controls, each at its latest period with enough places; one missing and the level is not fitted.
        var levelControls = ControlsOf(pack).Where(c => c.Level is null || c.Level == level).ToList();
        var controls = new List<(LinkControl Control, double[] Values)>();
        foreach (var control in levelControls)
        {
            var found = series.GetValueOrDefault(control.Indicator.DatasetId)?.Series
                .FirstOrDefault(s => s.IndicatorId == control.Indicator.IndicatorId && s.Level == level);
            if (found is null)
            {
                issues.Warning(ControlMissingCode,
                    $"{pack.Code} {level}: the control '{control.Id}' ({control.Indicator.DatasetId}/{control.Indicator.IndicatorId}) has no period with values for {MinPlaces} or more places: the level was not fitted.",
                    context);
                continue;
            }

            controls.Add((new LinkControl(control.Id, new LinkSide(control.Indicator.DatasetId, control.Indicator.IndicatorId, found.Period)), found.Values));
        }

        if (levelControls.Count == 0 || controls.Count < levelControls.Count)
        {
            if (levelControls.Count == 0)
            {
                issues.Warning(ControlMissingCode, $"{pack.Code} {level}: the pack names no control for this level: the level was not fitted.", context);
            }

            return empty with { Controls = [.. controls.Select(c => c.Control)] };
        }

        var isControl = levelControls.Select(c => (c.Indicator.DatasetId, c.Indicator.IndicatorId)).ToHashSet();
        var controlDatasets = levelControls.Select(c => c.Indicator.DatasetId).ToHashSet(StringComparer.Ordinal);
        var skipped = new SortedDictionary<string, int>(StringComparer.Ordinal);
        void Skip(string why) => skipped[why] = skipped.GetValueOrDefault(why) + 1;

        // Every candidate at this level, by dataset then indicator id.
        var candidates = new List<(DatasetInfo Dataset, LatestSeries Series)>();
        foreach (var dataset in published.Where(d => d.GeoLevels.Contains(level)).OrderBy(d => d.Id, StringComparer.Ordinal))
        {
            var read = series.GetValueOrDefault(dataset.Id);
            foreach (var indicator in dataset.Indicators.OrderBy(i => i.Id, StringComparer.Ordinal))
            {
                if (isControl.Contains((dataset.Id, indicator.Id)))
                {
                    Skip("control");
                }
                else if (NotFitted(indicator, dataset.Indicators) is { } why)
                {
                    Skip(why);
                }
                else if (pack.PositionIndicators.Any(m => m.Matches(dataset.Id, indicator.Id)))
                {
                    Skip("position");
                }
                else if (controlDatasets.Contains(dataset.Id))
                {
                    // Owner rule 2026-12-11: another indicator of a control's dataset is partly the control itself.
                    Skip("control's dataset");
                }
                else if (read is null)
                {
                    Skip("unreadable");
                }
                else if (read.Series.FirstOrDefault(s => s.IndicatorId == indicator.Id && s.Level == level) is { } found)
                {
                    candidates.Add((dataset, found));
                }
                else
                {
                    Skip($"no period with {MinPlaces}+ places");
                }
            }
        }

        var indicators = new List<StandoutIndicator>();
        var fits = new List<(int[] Places, StandoutFitResult Fit)>();
        var used = new List<DatasetInfo>();
        foreach (var (dataset, s) in candidates)
        {
            ct.ThrowIfCancellationRequested();
            var rows = Enumerable.Range(0, ids.Count).Where(p => !double.IsNaN(s.Values[p]) && controls.All(c => !double.IsNaN(c.Values[p]))).ToArray();
            if (rows.Length < MinPlaces)
            {
                Skip($"fewer than {MinPlaces} places with every control");
                continue;
            }

            double[] y = [.. rows.Select(p => s.Values[p])];
            if (StandoutFit.MostlyOneValue(y))
            {
                Skip("mostly one value");
                continue;
            }

            var fit = StandoutFit.Fit(y, [.. controls.Select(c => (IReadOnlyList<double>)[.. rows.Select(p => c.Values[p])])]);
            if (fit is null)
            {
                Skip("no spread");
                continue;
            }

            indicators.Add(new StandoutIndicator(dataset.Id, s.IndicatorId, s.Period, fit.N, StandoutFit.Round(fit.RSquared, 3), StandoutFit.Round(fit.ResidualSd, 2)));
            fits.Add((rows, fit));
            used.Add(dataset);
        }

        var places = StandoutFit.Places(ids, fits, MinAbsZ, MaxPerPlace);
        var listed = places.Sum(p => p.Standouts.Count);
        var counts = places.GroupBy(p => p.Standouts.Count).OrderBy(g => g.Key).Select(g => $"{g.Key}: {g.Count()}");
        var datasetsOfControls = controls.Select(c => c.Control.Indicator.DatasetId).ToHashSet(StringComparer.Ordinal);
        issues.Info(LevelCode, string.Create(CultureInfo.InvariantCulture,
            $"{context}: {indicators.Count} indicators fitted on {string.Join(", ", controls.Select(c => $"{c.Control.Id} ({c.Control.Indicator.DatasetId}/{c.Control.Indicator.IndicatorId} {c.Control.Indicator.Period})"))}; " +
            $"left out: {(skipped.Count == 0 ? "none" : string.Join(", ", skipped.Select(k => $"{k.Value} {k.Key}")))}; " +
            $"{places.Count} of {ids.Count} places with |z| ≥ {MinAbsZ} on at least one ({listed} stand-outs listed, at most {MaxPerPlace} a place; places by count {(places.Count == 0 ? "none" : string.Join(", ", counts))}); " +
            $"{timer.Elapsed.TotalSeconds:0.00} s."), context);
        var credited = used.Concat(published.Where(d => datasetsOfControls.Contains(d.Id)));
        return empty with
        {
            Controls = [.. controls.Select(c => c.Control)],
            Indicators = indicators,
            Places = places,
            Credits = Credits(credited, level, pack.Code, issues),
        };
    }

    /// <summary>The credits of the controls' and the fitted indicators' datasets (ADR-0025), with the note on values the pipeline computed at this level.</summary>
    private ArtifactCredits Credits(IEnumerable<DatasetInfo> used, string level, string countryCode, IssueLog issues)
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
                issues.Warning(IssueCodes.CreditsSourceUnknown, $"{dataset.Id} names the source '{unknown}', which is not in the source registry: the stand-outs' credits cannot list it.");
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

    /// <summary>Writes a file, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun).</summary>
    private void Write(string path, StandoutsArtifact artifact)
    {
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<StandoutsArtifact>(stored, Json) is { } previous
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

        _store.Write(path, JsonSerializer.SerializeToUtf8Bytes(artifact, Json));
    }
}
