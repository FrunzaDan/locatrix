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
/// datasets' versions, the geography and the code are unchanged (ADR-0038). An unreadable dataset is a warning and is not
/// listed (the web app then reads it as before); a dataset published as one file is not listed (it is loaded whole anyway).
/// </summary>
public sealed class GapsSeriesStep : IPipelineStep
{
    /// <summary>The report step's id and kind; also an id <c>--only</c> accepts.</summary>
    public const string StepId = "gaps-series";

    /// <summary>Info: a country's counts (datasets, files, indicators, periods, bytes, time).</summary>
    public const string SummaryCode = "gaps-series.country";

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
            (_, token) => Task.FromResult(Run(context.Geographies, context.Datasets, context.BuildTime, token)))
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
    public BuildStepResult Run(
        IReadOnlyDictionary<string, GeographyReference> geographies, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, CancellationToken ct)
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

            var (files, read) = Country(pack, geography, datasets, buildTime, issues, ct);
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
        ICountryPack pack, GeographyReference geography, IReadOnlyList<DatasetInfo> datasets, DateTimeOffset buildTime, IssueLog issues, CancellationToken ct)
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
        var entries = new List<GapsSeriesFile>();
        var written = new HashSet<string>(StringComparer.Ordinal);
        var valuesRead = 0;
        long bytesRead = 0;
        long bytesWritten = 0;
        var oneFile = 0;
        var indicatorsWritten = 0;
        var periodsWritten = 0;
        var weightedSeries = 0;
        var populations = new GapsPopulations(_store, datasets, id => placeOf.TryGetValue(id, out var place) ? place : null, placeCounts, issues);
        foreach (var dataset in datasets
            .Where(d => d.CountryCode == pack.Code && d.Status != DatasetStatus.Failed && d.GeoLevels.Any(placeCounts.ContainsKey))
            .OrderBy(d => d.Id, StringComparer.Ordinal))
        {
            ct.ThrowIfCancellationRequested();
            var ranked = dataset.Indicators.Where(IsRanked).Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
            if (ranked.Count == 0)
            {
                continue;
            }

            GapsSeriesRead? read;
            try
            {
                read = GapsSeriesReader.Read(_store, dataset.ObservationsPath, ranked,
                    id => placeOf.TryGetValue(id, out var place) ? place : null, placeCounts);
            }
            catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
            {
                issues.Warning(UnreadableCode, $"{dataset.Id} could not be read ({ex.Message}): its Gaps series is not listed; the web app reads its yearly files.", dataset.Id);
                continue;
            }

            if (read is null)
            {
                oneFile++;
                continue;
            }

            bytesRead += read.BytesRead;
            valuesRead += read.Values.Values.Sum(v => v.Values.Count(double.IsFinite));
            var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
            var breakCodes = (dataset.Flags ?? []).Where(f => f.SeriesBreak == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
            var credits = Credits(dataset, issues);
            foreach (var level in dataset.GeoLevels.Where(placeCounts.ContainsKey).Order(StringComparer.Ordinal))
            {
                var used = new List<GapsPopulation>();
                var indicators = dataset.Indicators.Where(i => ranked.Contains(i.Id)).OrderBy(i => i.Id, StringComparer.Ordinal)
                    .Select(i => Indicator(i.Id, level, levels[level], read, gapCodes, breakCodes,
                        GapsWeights.IsRate(i) && read.Coverage.TryGetValue((i.Id, level), out var periods)
                            ? populations.WeightsOf(pack.Code, level, periods, used)
                            : null))
                    .OfType<GapsSeriesIndicator>()
                    .ToList();
                if (indicators.Count == 0)
                {
                    continue;
                }

                weightedSeries += indicators.Count(i => i.WithoutWeight is not null);
                var path = FileOf(pack.Code, level, dataset.Id);
                var artifact = new GapsSeriesArtifact(GapsSeriesArtifact.CurrentSchemaVersion, pack.Code, level, dataset.Id, dataset.Version, indicators, credits,
                    used.Count > 0 ? used : null);
                var bytes = JsonSerializer.SerializeToUtf8Bytes(artifact, Json);
                if (_store.Read(path) is not { } stored || !stored.AsSpan().SequenceEqual(bytes))
                {
                    _store.Write(path, bytes);
                }

                written.Add(path);
                bytesWritten += bytes.Length;
                indicatorsWritten += indicators.Count;
                periodsWritten += indicators.Sum(i => i.Periods.Count);
                entries.Add(new GapsSeriesFile(dataset.Id, dataset.Version, level, path, Convert.ToHexStringLower(SHA256.HashData(bytes))[..8], indicators.Count));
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

        issues.Info(SummaryCode, string.Create(CultureInfo.InvariantCulture,
            $"{pack.Code}: {entries.Count} files ({entries.Select(e => e.DatasetId).Distinct(StringComparer.Ordinal).Count()} datasets published per year; {oneFile} published as one file left out), " +
            $"{indicatorsWritten} indicator series ({weightedSeries} rates also weighted by population), {periodsWritten} periods; read {bytesRead / 1048576.0:0.0} MB, wrote {bytesWritten / 1024.0:0} kB; {timer.Elapsed.TotalSeconds:0.0} s."), pack.Code);
        return (entries.Count, valuesRead);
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
