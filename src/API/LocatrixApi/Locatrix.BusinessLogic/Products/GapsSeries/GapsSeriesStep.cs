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
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Microsoft.Extensions.Logging;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>
/// The Gaps tab's measures over time (wave F3, plan question 4): for every dataset published per year (ADR-0009), every
/// ranked indicator (not sensitive, not categorical, ADR-0048) at every level with at least <see cref="GapsMeasures.MinPlaces"/>
/// places, each period's spread (<see cref="GapsMeasures"/>), written to <c>gaps/&lt;CC&gt;/&lt;level&gt;/&lt;dataset id&gt;.json</c>
/// and listed in <c>gaps/&lt;CC&gt;/index.json</c>. The web app reads that small file for the line over time instead of
/// every yearly file. One report step, <c>gaps-series</c>: a dependent of every dataset (ADR-0034), kept when the
/// datasets' versions, the geography and the code are unchanged (ADR-0038); when it runs, only the datasets whose own
/// inputs changed are read again (<see cref="GapsSeriesState"/>), all of them with <c>--only</c> or <c>--force</c>. An unreadable dataset is a warning and is not
/// listed (the web app then reads it as before); a dataset published as one file is not listed (it is loaded whole anyway).
/// </summary>
public sealed class GapsSeriesStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "gaps-series";

    /// <summary>Info: a country's counts (datasets, files, indicators, periods, bytes, time).</summary>
    public const string SummaryCode = "gaps-series.country";

    /// <summary>Info: how many datasets were computed and why, and how many had their files reused.</summary>
    public const string ModeCode = "gaps-series.mode";

    /// <summary>Warning: a dataset that could not be read; it is not listed.</summary>
    public const string UnreadableCode = "gaps-series.unreadable";

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly IArtifactStore _store;
    private readonly ArtifactPublisher _publisher;
    private readonly IReadOnlyList<ICountryPack> _countries;

    public GapsSeriesStep(IArtifactStore store, ArtifactPublisher publisher, IEnumerable<ICountryPack> countries)
    {
        ArgumentNullException.ThrowIfNull(countries);
        _store = store ?? throw new ArgumentNullException(nameof(store));
        _publisher = publisher ?? throw new ArgumentNullException(nameof(publisher));
        _countries = [.. countries];
    }

    string IPipelineStep.Id => StepId;

    /// <summary>With the other products found by the build, after the place files.</summary>
    public PipelinePhase Phase => PipelinePhase.Links;

    public bool Active => _countries.Count > 0;

    /// <summary>A country's index.</summary>
    public static string IndexOf(string countryCode) => $"gaps/{countryCode}/index.json";

    /// <summary>A dataset's file at a level.</summary>
    public static string FileOf(string countryCode, string level, string datasetId) => $"gaps/{countryCode}/{level}/{datasetId}.json";

    /// <summary>Every dataset the pipeline builds (ADR-0034).</summary>
    public IReadOnlySet<string>? DependsOn(IReadOnlyList<IPipelineStep> steps) =>
        steps.Where(s => s.Phase is PipelinePhase.Datasets or PipelinePhase.Derived).Select(s => s.Id).ToHashSet(StringComparer.Ordinal);

    /// <summary>The indexes the step writes, one per country with a geography.</summary>
    public IReadOnlyList<string> Files(IReadOnlyDictionary<string, GeographyReference> geographies)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        return [.. _countries.Where(c => geographies.ContainsKey(c.Code)).Select(c => IndexOf(c.Code))];
    }

    /// <summary>Every file the indexes list, and the indexes (as published now).</summary>
    public IReadOnlyList<string> AllFiles(IReadOnlyDictionary<string, GeographyReference> geographies)
    {
        var files = new List<string>();
        foreach (var index in Files(geographies))
        {
            files.Add(index);
            if (_store.Read(index) is { } bytes && JsonSerializer.Deserialize<GapsSeriesIndex>(bytes, Json) is { } read)
            {
                files.AddRange(read.Files.Select(f => f.Path));
            }
        }

        return files;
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
            reason => context.Logger.LogInformation("Computing the Gaps measures over time ({Reason})", reason),
            ex => context.Logger.LogError(ex, "The Gaps series step failed."),
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token,
                everything: !context.Options.MayKeep(context.Selection, StepId))))
        {
            AllFiles = () => AllFiles(context.Geographies),
        }, ct);
    }

    /// <summary>What the files are made from (ADR-0038): the code, every country's geography, and every dataset's version and status.</summary>
    public FingerprintParts Fingerprint(IReadOnlyDictionary<string, string> geographyHashes, IReadOnlyList<DatasetInfo> datasets)
    {
        ArgumentNullException.ThrowIfNull(geographyHashes);
        ArgumentNullException.ThrowIfNull(datasets);
        var spec = string.Create(CultureInfo.InvariantCulture, $"options {GapsMeasures.MinPlaces}\n");
        var countries = _countries.Select(c => c.Code).Order(StringComparer.Ordinal);
        return new FingerprintParts(StepCode.HashOf(typeof(GapsSeriesStep)), string.Join(" ", countries.Select(c => $"{c}={geographyHashes.GetValueOrDefault(c) ?? "-"}")))
        {
            Spec = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(spec))),
            Datasets = datasets.ToDictionary(d => d.Id, d => StepFingerprint.DatasetPart(d), StringComparer.Ordinal),
        };
    }

    /// <summary>Computes and writes every country's files and index (a file whose bytes would not change is not rewritten).</summary>
    /// <param name="everything">Reuse no dataset's files (<c>--only</c>, <c>--force</c>).</param>
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct,
        bool everything = false)
    {
        ArgumentNullException.ThrowIfNull(geographies);
        ArgumentNullException.ThrowIfNull(datasets);
        var timer = Stopwatch.StartNew();
        var issues = new IssueLog();
        var valuesRead = 0;
        var written = 0;
        foreach (var pack in _countries)
        {
            ct.ThrowIfCancellationRequested();
            if (!geographies.TryGetValue(pack.Code, out var geography))
            {
                issues.Info(SummaryCode, $"No geography of {pack.Code} was loaded: no Gaps series written.", pack.Code);
                continue;
            }

            var (files, read) = Country(pack, geography, datasets, buildTime, everything, issues, ct);
            valuesRead += read;
            written += files;
        }

        var status = issues.HasErrors ? DatasetStatus.Failed : issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published;
        return new BuildStepResult(StepId, StepId, status, buildTime, timer.ElapsedMilliseconds, valuesRead, written, issues.Issues);
    }

    /// <summary>Whether an indicator is drawn by the Gaps tab: ranked (neither sensitive nor categorical, ADR-0048).</summary>
    public static bool IsRanked(IndicatorDefinition indicator)
    {
        ArgumentNullException.ThrowIfNull(indicator);
        return indicator.Sensitivity is null && (indicator.Categories?.Count ?? 0) == 0;
    }

    private (int Files, int ValuesRead) Country(
        ICountryPack pack, GeographyReference geography, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, bool everything,
        IssueLog issues, CancellationToken ct)
    {
        var timer = Stopwatch.StartNew();
        var levels = new Dictionary<string, List<string>>(StringComparer.Ordinal);
        foreach (var level in pack.Levels(new Dictionary<string, string>()).Select(l => l.Id))
        {
            // The order of the geography (the web app's entities file): the sums follow it.
            var ids = geography.AtLevel(level).Select(e => e.Id).ToList();
            if (ids.Count >= GapsMeasures.MinPlaces)
            {
                levels[level] = ids;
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

        var placeCounts = levels.ToDictionary(l => l.Key, l => l.Value.Count, StringComparer.Ordinal);
        var run = new CountryRun(pack.Code, levels, placeCounts, id => placeOf.TryGetValue(id, out var place) ? place : null,
            new GapsPopulations(_store, datasets, id => placeOf.TryGetValue(id, out var place) ? place : null, placeCounts));
        var candidates = datasets
            .Where(d => d.CountryCode == pack.Code && d.Status != DatasetStatus.Failed && d.GeoLevels.Any(placeCounts.ContainsKey) && d.Indicators.Any(IsRanked))
            .OrderBy(d => d.Id, StringComparer.Ordinal)
            .ToList();

        // What each dataset's files would be computed from now, against what the published ones were (GapsSeriesState).
        var places = GapsSeriesState.PlacesOf(levels);
        var populations = GapsSeriesState.PopulationsOf(datasets, pack.Code);
        var statePath = GapsSeriesState.PathOf(pack.Code);
        var state = _store.Read(statePath);
        var previous = GapsSeriesState.Read(state);
        var fullReason = everything ? "asked for"
            : previous is null ? "no state of the published files"
            : previous.Code != GapsSeriesState.CodeOf ? "the step's code changed"
            : previous.Places != places ? "the country's places changed"
            : null;
        var recorded = new Dictionary<string, GapsSeriesState.DatasetState>(StringComparer.Ordinal);
        foreach (var dataset in fullReason is null ? previous!.Datasets : [])
        {
            recorded[dataset.Id] = dataset;
        }

        // Read and computed a few at a time, the next free thread taking the next dataset; written in order afterwards.
        var results = new DatasetRun[candidates.Count];
        Parallel.ForEach(
            Partitioner.Create(Enumerable.Range(0, candidates.Count), EnumerablePartitionerOptions.NoBuffering),
            new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Math.Clamp(Environment.ProcessorCount / 2, 1, 4) },
            i =>
            {
                var dataset = candidates[i];
                var log = new IssueLog();
                var credits = Credits(dataset, log);
                var key = GapsSeriesState.KeyOf(dataset, credits, populations);
                var known = recorded.GetValueOrDefault(dataset.Id);
                var size = known?.Key == key ? SizeAsRecorded(known) : null;
                results[i] = size is { } bytes
                    ? new DatasetRun(known!, known!.Issues) { Size = bytes }
                    : Compute(dataset, credits, key, log.Issues, run) with
                    {
                        Computed = known is null ? "new or not read before" : known.Key != key ? "changed" : "with a file missing or changed",
                    };
            });

        var entries = new List<GapsSeriesFile>();
        var written = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (dataset, result) in candidates.Zip(results))
        {
            // A population that weights nothing is said once, not by every rate that asked for it.
            foreach (var issue in result.Issues.Where(i => i.Code != GapsPopulations.UnusedCode || !issues.Issues.Contains(i)))
            {
                Repeat(issues, issue);
            }

            foreach (var (path, bytes) in result.Files)
            {
                if (_store.Read(path) is not { } stored || !stored.AsSpan().SequenceEqual(bytes))
                {
                    _store.Write(path, bytes);
                }
            }

            foreach (var file in result.State?.Files ?? [])
            {
                written.Add(file.Path);
                entries.Add(new GapsSeriesFile(dataset.Id, dataset.Version, file.Level, file.Path, file.Sha256[..8], file.Indicators));
            }
        }

        WriteIndex(new GapsSeriesIndex(GapsSeriesIndex.CurrentSchemaVersion, buildTime, pack.Code, GapsMeasures.MinPlaces, entries));
        foreach (var level in levels.Keys)
        {
            foreach (var stale in _store.List($"gaps/{pack.Code}/{level}").Where(f => f.EndsWith(".json", StringComparison.Ordinal) && !written.Contains(f)))
            {
                _store.Delete(stale);
            }
        }

        // The state, last: until then the previous one stays, whose SHA-256 values do not match a file written since.
        var newState = new GapsSeriesState(GapsSeriesState.CodeOf, places, [.. results.Where(r => r.Complete).Select(r => r.State!)]).ToBytes();
        if (state is null || !state.AsSpan().SequenceEqual(newState))
        {
            _store.Write(statePath, newState);
        }

        issues.Info(ModeCode, Mode(pack.Code, candidates, results, fullReason), pack.Code);
        var states = results.Select(r => r.State).OfType<GapsSeriesState.DatasetState>().ToList();
        issues.Info(SummaryCode, string.Create(CultureInfo.InvariantCulture,
            $"{pack.Code}: {entries.Count} files ({entries.Select(e => e.DatasetId).Distinct(StringComparer.Ordinal).Count()} datasets published per year; {states.Count(s => s.OneFile)} published as one file left out), " +
            $"{entries.Sum(e => e.Indicators)} indicator series ({states.Sum(s => s.WeightedSeries)} rates also weighted by population), {states.Sum(s => s.Periods)} periods; " +
            $"read {results.Sum(r => r.BytesRead) / 1048576.0:0.0} MB, {results.Sum(r => r.Size) / 1024.0:0} kB in all; {timer.Elapsed.TotalSeconds:0.0} s."), pack.Code);
        return (entries.Count, states.Sum(s => s.Values));
    }

    /// <summary>What a country's datasets are read against: its levels with their places, and its populations.</summary>
    private sealed record CountryRun(
        string CountryCode, IReadOnlyDictionary<string, List<string>> Levels, IReadOnlyDictionary<string, int> PlaceCounts,
        Func<string, (string Level, int Index)?> PlaceOf, GapsPopulations Populations);

    /// <summary>A dataset's files, computed or reused.</summary>
    /// <param name="State">What the state records; null when the dataset could not be read.</param>
    private sealed record DatasetRun(GapsSeriesState.DatasetState? State, IReadOnlyList<BuildIssue> Issues)
    {
        /// <summary>Why it was computed; null when its files were reused.</summary>
        public string? Computed { get; init; }

        /// <summary>The computed files, to write.</summary>
        public IReadOnlyList<(string Path, byte[] Bytes)> Files { get; init; } = [];

        /// <summary>The bytes of all its files.</summary>
        public long Size { get; init; }

        public long BytesRead { get; init; }

        /// <summary>Whether everything it needed could be read: only then the next run may reuse it.</summary>
        public bool Complete => State is not null && !Issues.Any(i => i.Code == GapsPopulations.UnusedCode && i.Severity == IssueSeverity.Warning);
    }

    /// <summary>The size of a recorded dataset's files, or null when one is missing or has another SHA-256 than recorded.</summary>
    private long? SizeAsRecorded(GapsSeriesState.DatasetState recorded)
    {
        long size = 0;
        foreach (var file in recorded.Files)
        {
            if (_store.Read(file.Path) is not { } bytes || Convert.ToHexStringLower(SHA256.HashData(bytes)) != file.Sha256)
            {
                return null;
            }

            size += bytes.Length;
        }

        return size;
    }

    /// <summary>Reads a dataset and computes its files (not yet written).</summary>
    private DatasetRun Compute(DatasetInfo dataset, ArtifactCredits credits, string key, IReadOnlyList<BuildIssue> creditIssues, CountryRun run)
    {
        var ranked = dataset.Indicators.Where(IsRanked).Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
        GapsSeriesRead? read;
        try
        {
            read = GapsSeriesReader.Read(_store, dataset.ObservationsPath, ranked, run.PlaceOf, run.PlaceCounts);
        }
        catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
        {
            return new DatasetRun(null, [new BuildIssue(IssueSeverity.Warning, UnreadableCode,
                $"{dataset.Id} could not be read ({ex.Message}): its Gaps series is not listed; the web app reads its yearly files.", dataset.Id)]);
        }

        if (read is null)
        {
            return new DatasetRun(new GapsSeriesState.DatasetState(dataset.Id, key, OneFile: true, 0, 0, 0, [], []), []);
        }

        var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var breakCodes = (dataset.Flags ?? []).Where(f => f.SeriesBreak == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var problems = new List<BuildIssue>();
        var files = new List<(string Path, byte[] Bytes)>();
        var fileStates = new List<GapsSeriesState.FileState>();
        var periodsWritten = 0;
        var weightedSeries = 0;
        foreach (var level in dataset.GeoLevels.Where(run.PlaceCounts.ContainsKey).Order(StringComparer.Ordinal))
        {
            var used = new List<GapsPopulation>();
            var indicators = dataset.Indicators.Where(i => ranked.Contains(i.Id)).OrderBy(i => i.Id, StringComparer.Ordinal)
                .Select(i => Indicator(i.Id, level, run.Levels[level], read, gapCodes, breakCodes,
                    GapsWeights.IsRate(i) && read.Coverage.TryGetValue((i.Id, level), out var periods)
                        ? run.Populations.WeightsOf(run.CountryCode, level, periods, used, problems)
                        : null))
                .OfType<GapsSeriesIndicator>()
                .ToList();
            if (indicators.Count == 0)
            {
                continue;
            }

            var path = FileOf(run.CountryCode, level, dataset.Id);
            var bytes = JsonSerializer.SerializeToUtf8Bytes(
                new GapsSeriesArtifact(GapsSeriesArtifact.CurrentSchemaVersion, run.CountryCode, level, dataset.Id, dataset.Version, indicators, credits,
                    used.Count > 0 ? used : null), Json);
            files.Add((path, bytes));
            fileStates.Add(new GapsSeriesState.FileState(level, path, Convert.ToHexStringLower(SHA256.HashData(bytes)), indicators.Count));
            periodsWritten += indicators.Sum(i => i.Periods.Count);
            weightedSeries += indicators.Count(i => i.WithoutWeight is not null);
        }

        IReadOnlyList<BuildIssue> issues = [.. creditIssues, .. problems];
        var values = read.Values.Values.Sum(v => v.Values.Count(double.IsFinite));
        return new DatasetRun(new GapsSeriesState.DatasetState(dataset.Id, key, OneFile: false, values, periodsWritten, weightedSeries, issues, fileStates), issues)
        {
            Files = files,
            Size = files.Sum(f => (long)f.Bytes.Length),
            BytesRead = read.BytesRead,
        };
    }

    /// <summary>What was computed and why, in words.</summary>
    private static string Mode(string countryCode, IReadOnlyList<DatasetInfo> candidates, IReadOnlyList<DatasetRun> results, string? fullReason)
    {
        if (fullReason is not null)
        {
            return $"{countryCode}: all {results.Count} datasets computed ({fullReason}).";
        }

        var computed = candidates.Zip(results).Where(r => r.Second.Computed is not null).GroupBy(r => r.Second.Computed!, r => r.First.Id, StringComparer.Ordinal)
            .Select(g => $"{g.Count()} {g.Key}: {string.Join(", ", g.Take(5))}{(g.Count() > 5 ? $" and {g.Count() - 5} more" : "")}").ToList();
        var reused = results.Count(r => r.Computed is null);
        return $"{countryCode}: {results.Count - reused} of {results.Count} datasets computed{(computed.Count > 0 ? $" ({string.Join("; ", computed)})" : "")}, " +
            $"{reused} with files reused (the same version, definitions, credits, populations, places and code).";
    }

    /// <summary>Adds an issue to a log as it was.</summary>
    private static void Repeat(IssueLog to, BuildIssue issue)
    {
        if (issue.Severity == IssueSeverity.Warning)
        {
            to.Warning(issue.Code, issue.Message, issue.Context);
        }
        else
        {
            to.Info(issue.Code, issue.Message, issue.Context);
        }
    }

    /// <summary>
    /// One indicator's measures at a level, every period the manifest lists there; null when it lists none. With
    /// <paramref name="weightsOf"/> (a rate), each period with a population of its year is also weighted.
    /// </summary>
    /// <param name="weightsOf">period → the population's index in the file, its period and its values by place index (NaN: none); null for a period with none.</param>
    public static GapsSeriesIndicator? Indicator(
        string indicatorId, string level, IReadOnlyList<string> ids, GapsSeriesRead read, IReadOnlySet<string> gapCodes, IReadOnlySet<string> breakCodes,
        Func<string, (int Population, string Period, IReadOnlyList<double> Weights)?>? weightsOf = null)
    {
        ArgumentNullException.ThrowIfNull(ids);
        ArgumentNullException.ThrowIfNull(read);
        ArgumentNullException.ThrowIfNull(gapCodes);
        ArgumentNullException.ThrowIfNull(breakCodes);
        if (!read.Coverage.TryGetValue((indicatorId, level), out var periods) || periods.Count == 0)
        {
            return null;
        }

        var gapPlaces = new HashSet<int>();
        var gapFlags = new SortedSet<string>(StringComparer.Ordinal);
        var rows = new List<GapsPeriod>();
        var withoutWeight = new HashSet<int>();
        var weighted = 0;
        foreach (var period in periods)
        {
            var measured = new List<(string Id, double Value)>();
            var byIndex = new List<(int Index, double Value)>();
            var codes = new SortedSet<string>(StringComparer.Ordinal);
            if (read.Values.TryGetValue((indicatorId, level, period), out var at))
            {
                for (var i = 0; i < ids.Count; i++)
                {
                    if (double.IsNaN(at.Values[i]))
                    {
                        continue;
                    }

                    if (at.Flags[i] is { } flag)
                    {
                        codes.Add(flag);
                        if (gapCodes.Contains(flag))
                        {
                            gapPlaces.Add(i);
                            gapFlags.Add(flag);
                            continue;
                        }
                    }

                    measured.Add((ids[i], at.Values[i]));
                    byIndex.Add((i, at.Values[i]));
                }
            }

            var weights = weightsOf?.Invoke(period);
            if (weights is not null)
            {
                weighted++;
            }

            rows.Add(GapsMeasures.Summarise(period, measured) with
            {
                BreakFlag = codes.FirstOrDefault(breakCodes.Contains),
                Weighted = weights is { } w ? GapsWeights.Measures(w.Population, w.Period, byIndex, w.Weights, withoutWeight) : null,
            });
        }

        return new GapsSeriesIndicator(indicatorId, rows, gapPlaces.Count > 0 ? gapPlaces.Count : null, gapFlags.Count > 0 ? [.. gapFlags] : null,
            weighted > 0 ? withoutWeight.Count : null);
    }

    /// <summary>The dataset's credits (ADR-0025).</summary>
    private static ArtifactCredits Credits(DatasetInfo dataset, IssueLog issues)
    {
        var registry = ArtifactPublisher.Sources;
        foreach (var unknown in dataset.SourceIds.Where(id => registry.All(s => s.Id != id)))
        {
            issues.Warning(IssueCodes.CreditsSourceUnknown, $"{dataset.Id} names the source '{unknown}', which is not in the source registry: the Gaps series' credits cannot list it.");
        }

        var licence = dataset.Licence is { } l ? new LicenceRef(l.Id, l.Name, l.Url) : null;
        var content = new CreditContent("dataset", dataset.Id, dataset.Title, licence, [.. dataset.SourceIds.Where(id => registry.Any(s => s.Id == id))], null);
        var sources = content.Sources.Select(id => registry.First(s => s.Id == id)).ToList();
        return new ArtifactCredits(
            string.Join(" · ", sources.Select(s => s.Attribution).Distinct(StringComparer.Ordinal)),
            null,
            [.. sources.Select(s => new CreditSource(s.Id, s.Name, s.Publisher, s.Url, s.Attribution, s.Licence))],
            [content],
            PublishedCredits.Disclaimer);
    }

    /// <summary>Writes an index, unless it holds the same apart from <c>generatedAt</c> (no churn on an unchanged rerun).</summary>
    private void WriteIndex(GapsSeriesIndex index)
    {
        var path = IndexOf(index.CountryCode);
        if (_store.Read(path) is { } stored)
        {
            try
            {
                if (JsonSerializer.Deserialize<GapsSeriesIndex>(stored, Json) is { } previous
                    && JsonSerializer.SerializeToUtf8Bytes(index with { GeneratedAt = previous.GeneratedAt }, Json).AsSpan().SequenceEqual(stored))
                {
                    return;
                }
            }
            catch (JsonException)
            {
                // An unreadable old index is simply replaced.
            }
        }

        _store.Write(path, JsonSerializer.SerializeToUtf8Bytes(index, Json));
    }
}
