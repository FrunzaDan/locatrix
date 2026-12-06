using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Places;

/// <summary>What the place step needs of one country (ADR-0037).</summary>
/// <param name="Datasets">The catalog's datasets, in any order (written in catalog order; other countries' are skipped).</param>
/// <param name="Boundaries">Level → path of the level's published boundary GeoJSON (levels without boundaries have none).</param>
/// <param name="PopulationIndicators">The pack's population indicators, in order of preference.</param>
/// <param name="LevelNames">Level id → its name ("County"), for the credits' notes.</param>
/// <param name="Rebuilt">
/// The datasets this run rebuilt: an incremental run recomputes their entries and copies the others' from the published
/// files when nothing they depend on changed (ADR-0037, incremental amendment). Null: everything is recomputed.
/// </param>
public sealed record PlaceFilesInput(
    GeographyReference Geography,
    IReadOnlyList<DatasetInfo> Datasets,
    IReadOnlyDictionary<string, string> Boundaries,
    IReadOnlyList<IndicatorRef> PopulationIndicators,
    IReadOnlyList<SourceInfo> Sources,
    IReadOnlyDictionary<string, string> LevelNames,
    DateTimeOffset BuildTime,
    IReadOnlySet<string>? Rebuilt = null,
    string Code = "");

/// <summary>What the place step published.</summary>
/// <param name="Files">The catalog's entry (<see cref="CountryInfo.Places"/>).</param>
/// <param name="ValuesRead">Observations read, for the build report.</param>
/// <param name="Largest">The largest file's path and size.</param>
/// <param name="Mode">Incremental or full, and which datasets were recomputed.</param>
public sealed record PlaceFilesResult(
    PlaceFiles Files, int Written, int Unchanged, int Removed, long TotalBytes, int ValuesRead, (string Path, int Bytes) Largest, PlaceFilesMode Mode);

/// <summary>How the place files were made.</summary>
/// <param name="Incremental">True when some datasets' entries were copied from the published files.</param>
/// <param name="Reason">Why the run was full; empty when incremental.</param>
/// <param name="Recomputed">The datasets whose entries were computed from their observations, in catalog order.</param>
/// <param name="Copied">Number of datasets whose entries were copied from the published files.</param>
/// <param name="Dropped">Number of datasets in the published files that the catalog no longer has.</param>
public sealed record PlaceFilesMode(bool Incremental, string Reason, IReadOnlyList<string> Recomputed, int Copied, int Dropped);

/// <summary>
/// Writes one file per place at every level of a country, <c>places/&lt;CC&gt;/&lt;level&gt;/&lt;id&gt;.json</c> (ADR-0037):
/// each dataset's series for the place, every indicator's latest value with its rank, percentile, population-band rank,
/// country value and peers' average, the place's neighbours and the datasets without a value for it. Every value is
/// copied from the published observations, read one dataset at a time; ranks follow the web app's rules (ADR-0015,
/// ADR-0027). A file whose content did not change keeps its bytes and version; files of places that no longer exist are
/// removed. Any error writes nothing, so the previous files stay as they were.
/// <para>
/// Incremental (ADR-0037 amendment): with <see cref="PlaceFilesInput.Rebuilt"/>, a dataset not rebuilt whose key
/// (<see cref="PlaceFilesState.KeyOf"/>) equals the one in the files' state has its entries copied from the published files,
/// with the population bands and (when the boundaries are unchanged) the neighbours. A changed format, geography or
/// bands' input, a missing state or files that are not the ones it describes rebuild everything. Credits, the missing
/// datasets and the header are always worked out again from the catalog, so the output equals a full run byte for byte.
/// </para>
/// </summary>
public sealed class PlaceFilesBuilder(IArtifactStore store)
{
    /// <summary>The folder of a country's files, relative to the publish root.</summary>
    public static string FolderOf(string countryCode) => $"places/{countryCode}";

    /// <summary>The path of a place's file.</summary>
    public static string PathOf(string countryCode, string level, string id) => $"{FolderOf(countryCode)}/{level}/{id}.json";

    /// <summary>
    /// Above this, the step warns. The owner accepted the measured 449 MB in git (2026-12-04; ADR-0037), so this only
    /// guards against runaway growth.
    /// </summary>
    public const long WarnBytes = 1024L * 1024 * 1024;

    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private static readonly string[] AllLevels =
        [GeoLevels.Country, GeoLevels.Nuts1, GeoLevels.Nuts2, GeoLevels.Nuts3, GeoLevels.Lau, GeoLevels.Locality];

    /// <returns>The files published, or null when the step failed (an error in <paramref name="issues"/>; nothing written).</returns>
    public PlaceFilesResult? Build(PlaceFilesInput input, IssueLog issues, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(issues);
        var timer = Stopwatch.StartNew();
        var geography = input.Geography;
        var cc = geography.CountryCode;
        var places = geography.Entities.Where(e => e.CountryCode == cc).ToList();
        var placeIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < places.Count; i++)
        {
            if (!placeIndex.TryAdd(places[i].Id, i))
            {
                issues.Error("places.duplicate_id", $"The geography lists {places[i].Id} twice; place files not written.");
                return null;
            }
        }

        var levels = places.Select(p => p.Level).Distinct().OrderBy(l => Array.IndexOf(AllLevels, l)).ToList();
        var levelOf = places.Select(p => p.Level).ToArray();
        var peersAt = levels.ToDictionary(l => l, l => places.Count(p => p.Level == l), StringComparer.Ordinal);
        var country = places.FindIndex(p => p.Level == GeoLevels.Country);
        // Catalog order (category, then id) whatever order the run listed them in, so every run writes the same bytes.
        var datasets = input.Datasets.Where(d => d.CountryCode == cc)
            .OrderBy(d => d.Category, StringComparer.Ordinal).ThenBy(d => d.Id, StringComparer.Ordinal).ToList();
        var registry = input.Sources.ToDictionary(s => s.Id, StringComparer.Ordinal);
        var paths = places.Select(p => PathOf(cc, p.Level, p.Id)).ToArray();

        // What the files are computed from, for the state and the incremental checks.
        var format = PlaceFilesState.FormatOf(input.Code);
        var geographyHash = PlaceFilesState.GeographyOf(places);
        var bandsHash = PlaceFilesState.BandsOf(input.PopulationIndicators, datasets);
        var boundaryHashes = input.Boundaries.OrderBy(b => b.Key, StringComparer.Ordinal)
            .Select(b => new PlaceFilesState.LevelHash(b.Key, store.Read(b.Value) is { } bytes ? PlaceFilesState.Hash(bytes) : "-")).ToList();
        var keys = datasets.ToDictionary(d => d.Id, d => PlaceFilesState.KeyOf(d, input.BuildTime.Year), StringComparer.Ordinal);

        var readTimer = Stopwatch.StartNew();
        var previous = ReadPrevious(input, places, paths, datasets, keys, format, geographyHash, bandsHash, out var fullReason);
        readTimer.Stop();

        // Neighbours: copied when the boundaries they were found in are unchanged.
        var neighbourIssues = new IssueLog();
        IReadOnlyList<string>[] neighbours;
        var neighboursCopied = previous is not null && previous.State.Boundaries.SequenceEqual(boundaryHashes);
        if (neighboursCopied)
        {
            Repeat(neighbourIssues, previous!.State.NeighbourIssues);
            neighbours = [.. previous.Files.Select(f => f.Neighbours)];
        }
        else
        {
            var found = Neighbours(input, places, neighbourIssues);
            if (found is null)
            {
                Repeat(issues, neighbourIssues.Issues);
                return null;
            }

            neighbours = [.. places.Select(p => found.GetValueOrDefault(p.Level)?.GetValueOrDefault(p.Id) ?? [])];
        }

        Repeat(issues, neighbourIssues.Issues);

        // Population bands: copied with the files (their inputs are unchanged, or the run would be full).
        var bandIssues = new IssueLog();
        BandIndex? bands;
        if (previous is not null)
        {
            bands = new BandIndex(places.Count);
            for (var i = 0; i < places.Count; i++)
            {
                if (previous.Files[i].Band is { } band)
                {
                    bands.Set(i, band);
                }
            }

            Repeat(bandIssues, previous.State.BandIssues);
        }
        else
        {
            bands = Bands(input, datasets, places, placeIndex, bandIssues);
        }

        Repeat(issues, bandIssues.Issues);
        if (bands is null)
        {
            return null;
        }

        // Per place: its datasets' entries (serialized as they come, in catalog order) and their credits.
        var entriesTime = timer.Elapsed;
        var entries = places.Select(_ => new List<byte[]>()).ToArray();
        var contents = places.Select(_ => new List<CreditContent>()).ToArray();
        var withValues = places.Select(_ => new HashSet<string>(StringComparer.Ordinal)).ToArray();
        var datasetStates = new List<PlaceFilesState.DatasetState>();
        var recomputed = new List<string>();
        var valuesRead = 0;
        foreach (var dataset in datasets)
        {
            ct.ThrowIfCancellationRequested();
            var contentCache = new Dictionary<string, CreditContent>(StringComparer.Ordinal);
            if (previous?.Copy.Contains(dataset.Id) == true)
            {
                var kept = previous.State.Datasets.First(d => d.Id == dataset.Id);
                Repeat(issues, kept.Issues);
                for (var i = 0; i < places.Count; i++)
                {
                    if (previous.Files[i].Entries.TryGetValue(dataset.Id, out var entry))
                    {
                        entries[i].Add(entry.Bytes);
                        withValues[i].Add(dataset.Id);
                        contents[i].Add(ContentOf(dataset, levelOf[i], entry.IndicatorIds, contentCache, input, issues));
                    }
                }

                datasetStates.Add(kept);
                continue;
            }

            PublishedValues values;
            try
            {
                values = PublishedValues.Read(store, dataset, placeIndex);
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException)
            {
                issues.Error("places.read_failed", $"{dataset.Id}: {ex.Message}; place files not written.");
                return null;
            }

            valuesRead += values.Count;
            recomputed.Add(dataset.Id);
            var readIssues = new IssueLog();
            foreach (var (id, count) in values.UnknownIndicators)
            {
                readIssues.Warning("places.unknown_indicator", $"{dataset.Id}: {count} values of indicator '{id}', which the catalog does not list, left out of the place files.");
            }

            foreach (var (id, count) in values.UnknownPlaces.OrderBy(p => p.Key, StringComparer.Ordinal).Take(20))
            {
                readIssues.Warning("places.unknown_place", $"{dataset.Id}: {count} values of '{id}', which the geography does not have, left out of the place files.");
            }

            Repeat(issues, readIssues.Issues);
            datasetStates.Add(new PlaceFilesState.DatasetState(dataset.Id, keys[dataset.Id], readIssues.Issues));
            AddDataset(dataset, values, places, levelOf, country, bands, entries, contents, withValues, contentCache, input, issues);
        }

        // The files, in the geography's order, composed in parallel a chunk at a time and written in order. Their content
        // is hashed without the version; an unchanged one keeps it (and its bytes are not even put together).
        entriesTime = timer.Elapsed - entriesTime;
        var writeStart = timer.Elapsed;
        var date = input.BuildTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        int written = 0, unchanged = 0;
        long total = 0;
        (string Path, int Bytes) largest = ("", 0);
        var versions = new List<(string Path, string Version)>(places.Count);
        const int Chunk = 256;
        var composed = new (byte[] Content, int VersionAt, string Hash, string? PreviousVersion)[Chunk];
        for (var from = 0; from < places.Count; from += Chunk)
        {
            var to = Math.Min(places.Count, from + Chunk);
            Parallel.For(from, to, new ParallelOptions { CancellationToken = ct }, i =>
            {
                var place = places[i];
                var missing = datasets.Where(d => d.GeoLevels.Contains(place.Level) && !withValues[i].Contains(d.Id)).Select(d => d.Id).ToList();
                var credits = PlaceCredits.Of(contents[i], registry);
                var peers = new PlacePeers(peersAt[place.Level], bands.Band(i));
                var content = Write(place, credits, peers, neighbours[i], entries[i], missing, out var versionAt);
                var hash = Convert.ToHexStringLower(SHA256.HashData(content))[..8];
                var previousVersion = previous is not null ? previous.Files[i].Version : store.Read(paths[i]) is { } old ? VersionOf(old) : null;
                composed[i - from] = (content, versionAt, hash, previousVersion);
                entries[i] = [];
            });

            for (var i = from; i < to; i++)
            {
                var (content, versionAt, hash, previousVersion) = composed[i - from];
                composed[i - from] = default;
                var path = paths[i];
                var version = previousVersion?.EndsWith(hash, StringComparison.Ordinal) == true ? previousVersion : $"{date}-{hash}";
                var member = VersionMember(version);
                var length = content.Length + member.Length;
                total += length;
                versions.Add((path, version));
                if (length > largest.Bytes)
                {
                    largest = (path, length);
                }

                if (version == previousVersion)
                {
                    unchanged++;
                }
                else
                {
                    store.Write(path, [.. content.AsSpan(0, versionAt), .. member, .. content.AsSpan(versionAt)]);
                    written++;
                }
            }
        }

        var writeTime = timer.Elapsed - writeStart;
        // Files of places that no longer exist (or of a level the country no longer has) are removed.
        var current = paths.ToHashSet(StringComparer.Ordinal);
        var removed = 0;
        foreach (var level in AllLevels)
        {
            foreach (var path in store.List($"{FolderOf(cc)}/{level}").Where(p => p.EndsWith(".json", StringComparison.Ordinal) && !current.Contains(p)))
            {
                store.Delete(path);
                removed++;
            }
        }

        // The state, last: files written but no new state are found out by its files' hash next time.
        var state = new PlaceFilesState(format, geographyHash, boundaryHashes, bandsHash, PlaceFilesState.FilesOf(versions),
            neighbourIssues.Issues, bandIssues.Issues, datasetStates).ToBytes();
        var statePath = PlaceFilesState.PathOf(cc);
        if (store.Read(statePath) is not { } oldState || !oldState.AsSpan().SequenceEqual(state))
        {
            store.Write(statePath, state);
        }

        var dropped = previous?.State.Datasets.Count(d => !keys.ContainsKey(d.Id)) ?? 0;
        var mode = new PlaceFilesMode(previous is not null, previous is null ? fullReason : "", recomputed, datasets.Count - recomputed.Count, dropped);
        issues.Info("places.mode", Describe(mode, neighboursCopied, previous is null ? 0 : places.Count, readTimer.Elapsed, entriesTime, writeTime, timer.Elapsed));
        return new PlaceFilesResult(new PlaceFiles(FolderOf(cc), levels), written, unchanged, removed, total, valuesRead, largest, mode);
    }

    /// <summary>The build report's line on how the files were made.</summary>
    private static string Describe(PlaceFilesMode mode, bool neighboursCopied, int filesRead, TimeSpan read, TimeSpan entries, TimeSpan write, TimeSpan step)
    {
        var times = $"entries {entries.TotalSeconds:0.0} s, files composed and written {write.TotalSeconds:0.0} s; step {step.TotalSeconds:0.0} s.";
        var ids = mode.Recomputed.Count == 0 ? "" : $" ({string.Join(", ", mode.Recomputed.Take(20))}{(mode.Recomputed.Count > 20 ? ", …" : "")})";
        return mode.Incremental
            ? $"Incremental: {mode.Recomputed.Count} datasets recomputed{ids}, {mode.Copied} copied from the published place files, " +
              $"{mode.Dropped} dropped (no longer in the catalog); bands copied, neighbours {(neighboursCopied ? "copied" : "recomputed (boundaries changed)")}; " +
              $"{filesRead} files read in {read.TotalSeconds:0.0} s, {times}"
            : $"Full rebuild ({mode.Reason}): {mode.Recomputed.Count} datasets recomputed; {times}";
    }

    /// <summary>What an incremental run copies: the state, every place's published file (in the geography's order) and the datasets to copy.</summary>
    private sealed record Previous(PlaceFilesState State, PreviousPlaceFile[] Files, HashSet<string> Copy);

    /// <summary>
    /// The published files to copy from, or null (with the reason) when the run must recompute everything: no list of
    /// rebuilt datasets, no state, a changed format, geography or bands' input, nothing to copy, or files that are not the
    /// geography's places or not the ones the state describes.
    /// </summary>
    private Previous? ReadPrevious(
        PlaceFilesInput input, List<GeoEntity> places, string[] paths, List<DatasetInfo> datasets, Dictionary<string, string> keys,
        string format, string geographyHash, string bandsHash, out string reason)
    {
        var cc = input.Geography.CountryCode;
        if (input.Rebuilt is not { } rebuilt)
        {
            reason = "requested";
            return null;
        }

        var state = PlaceFilesState.Read(store.Read(PlaceFilesState.PathOf(cc)));
        reason = state is null ? "no state of the published place files"
            : state.Format != format ? "the place-file format changed"
            : state.Geography != geographyHash ? "the geography changed"
            : state.Bands != bandsHash ? "a population band input changed"
            : "";
        if (state is null || reason.Length > 0)
        {
            return null;
        }

        var stateKeys = state.Datasets.ToDictionary(d => d.Id, d => d.Key, StringComparer.Ordinal);
        var copy = datasets.Where(d => !rebuilt.Contains(d.Id) && stateKeys.GetValueOrDefault(d.Id) == keys[d.Id]).Select(d => d.Id).ToHashSet(StringComparer.Ordinal);
        if (copy.Count == 0)
        {
            reason = "no dataset left to copy";
            return null;
        }

        var onDisk = AllLevels.SelectMany(level => store.List($"{FolderOf(cc)}/{level}")).Where(p => p.EndsWith(".json", StringComparison.Ordinal));
        if (!onDisk.ToHashSet(StringComparer.Ordinal).SetEquals(paths))
        {
            reason = "the published place files are not the geography's places";
            return null;
        }

        var versionOf = datasets.Where(d => copy.Contains(d.Id)).ToDictionary(d => d.Id, d => d.Version, StringComparer.Ordinal);
        var read = new PreviousPlaceFile?[places.Count];
        Parallel.For(0, places.Count, i => read[i] = store.Read(paths[i]) is { } bytes ? PreviousPlaceFile.Read(bytes, copy) : null);
        var files = new PreviousPlaceFile[places.Count];
        for (var i = 0; i < places.Count; i++)
        {
            if (read[i] is not { } file || file.Entries.Any(e => e.Value.Version != versionOf[e.Key]))
            {
                reason = $"{paths[i]} cannot be read or does not match its state";
                return null;
            }

            files[i] = file;
        }

        if (PlaceFilesState.FilesOf(files.Select((f, i) => (paths[i], f.Version))) != state.Files)
        {
            reason = "the published place files changed since they were written";
            return null;
        }

        return new Previous(state, files, copy);
    }

    /// <summary>Adds issues to a log as they were.</summary>
    private static void Repeat(IssueLog to, IEnumerable<BuildIssue> issues)
    {
        foreach (var issue in issues.ToList())
        {
            switch (issue.Severity)
            {
                case IssueSeverity.Error:
                    to.Error(issue.Code, issue.Message, issue.Context);
                    break;
                case IssueSeverity.Warning:
                    to.Warning(issue.Code, issue.Message, issue.Context);
                    break;
                default:
                    to.Info(issue.Code, issue.Message, issue.Context);
                    break;
            }
        }
    }

    /// <summary>
    /// A dataset's credits content entry for a file of a level holding some of its indicators, once per level and set of
    /// indicators; a missing source is reported once per dataset (by the first entry worked out).
    /// </summary>
    private static CreditContent ContentOf(
        DatasetInfo dataset, string level, IReadOnlyList<string> indicatorIds, Dictionary<string, CreditContent> cache, PlaceFilesInput input, IssueLog issues)
    {
        var key = $"{level}|{string.Join(',', indicatorIds)}";
        if (!cache.TryGetValue(key, out var content))
        {
            var contentIssues = cache.Count == 0 ? issues : new IssueLog();
            cache[key] = content = PlaceCredits.Content(
                dataset, dataset.Indicators.Where(i => indicatorIds.Contains(i.Id, StringComparer.Ordinal)), level, input.Sources, input.LevelNames, contentIssues);
        }

        return content;
    }

    /// <summary>
    /// Adds one dataset to every place with a value: its periods, each indicator's values and flags lined up with them, and
    /// the latest value's rank among the level's places in that period.
    /// </summary>
    private static void AddDataset(
        DatasetInfo dataset, PublishedValues values, List<GeoEntity> places, string[] levelOf, int country, BandIndex bands,
        List<byte[]>[] entries, List<CreditContent>[] contents, HashSet<string>[] withValues, Dictionary<string, CreditContent> contentCache,
        PlaceFilesInput input, IssueLog issues)
    {
        var n = values.Count;
        if (n == 0)
        {
            return;
        }

        var placeCount = places.Count;
        var periodCount = values.Periods.Count;
        var indicatorCount = dataset.Indicators.Count;
        var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var isGap = values.Flags.Select(f => f is not null && gapCodes.Contains(f)).ToArray();

        // The latest period of each place and indicator; for a modelled indicator (ADR-0041) the period of the place's
        // values that contains the build year, else the nearest later one (never simply its last period).
        var latestPeriod = new int[indicatorCount * placeCount];
        Array.Fill(latestPeriod, -1);
        var modelled = dataset.Indicators.Select(ModelledPeriods.IsModelled).ToArray();
        var modelledPeriods = modelled.Any(m => m) ? new List<int>?[indicatorCount * placeCount] : null;
        for (var r = 0; r < n; r++)
        {
            var cell = (values.Indicator(r) * placeCount) + values.Place(r);
            if (modelled[values.Indicator(r)])
            {
                (modelledPeriods![cell] ??= []).Add(values.Period(r));
                continue;
            }

            latestPeriod[cell] = Math.Max(latestPeriod[cell], values.Period(r));
        }

        if (modelledPeriods is not null)
        {
            var year = input.BuildTime.Year;
            for (var cell = 0; cell < modelledPeriods.Length; cell++)
            {
                if (modelledPeriods[cell] is { } own)
                {
                    own.Sort();
                    latestPeriod[cell] = own[ModelledPeriods.DefaultIndex([.. own.Select(p => values.Periods[p])], year)];
                }
            }
        }

        // Ranks: rows grouped by indicator and period; within a group, the peers are the places of the same level.
        var latest = new PlaceLatest?[indicatorCount * placeCount];
        var byPeriod = SortedRows(n, r => ((long)values.Indicator(r) * periodCount) + values.Period(r));
        foreach (var (start, end) in Groups(byPeriod, r => ((long)values.Indicator(r) * periodCount) + values.Period(r)))
        {
            var first = byPeriod[start];
            var indicatorIndex = values.Indicator(first);
            var period = values.Period(first);
            var indicator = dataset.Indicators[indicatorIndex];
            var rows = byPeriod[start..end];
            if (!rows.Any(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
            {
                continue;
            }

            var countryAt = country < 0 ? -1 : Array.FindIndex(rows, r => values.Place(r) == country);
            var countryRow = countryAt < 0 ? -1 : rows[countryAt];
            foreach (var atLevel in rows.GroupBy(r => levelOf[values.Place(r)], StringComparer.Ordinal))
            {
                var measured = atLevel.Where(r => !isGap[values.Flag(r)]).ToList();
                var table = new RankTable(measured.Select(values.Value), indicator.Direction);
                var bandTables = measured
                    .Where(r => bands.IndexOf(values.Place(r)) > 0)
                    .GroupBy(r => bands.IndexOf(values.Place(r)))
                    .ToDictionary(g => g.Key, g => new RankTable(g.Select(values.Value), indicator.Direction));
                // Sensitive and categorical indicators (ADR-0048) and band edges (ADR-0041) get no rank, percentile or
                // band rank; codes no average.
                var ranked = PlaceRankPolicy.IsRanked(indicator, dataset.Indicators);
                var average = table.Mean is { } mean && !PlaceRankPolicy.IsCategorical(indicator)
                    ? Math.Round(mean, Math.Min(15, indicator.Decimals + 2), MidpointRounding.AwayFromZero)
                    : (double?)null;
                foreach (var r in atLevel.Where(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
                {
                    var place = values.Place(r);
                    var value = values.Value(r);
                    var gap = isGap[values.Flag(r)];
                    int? rank = gap || !ranked ? null : table.RankOf(value);
                    var band = ranked ? bands.IndexOf(place) : 0;
                    var bandTable = band > 0 ? bandTables.GetValueOrDefault(band) : null;
                    latest[(indicatorIndex * placeCount) + place] = new PlaceLatest(
                        values.Periods[period], value, values.Flags[values.Flag(r)], rank, table.Count, RankTable.Percentile(rank, table.Count),
                        band > 0 && !gap ? bandTable?.RankOf(value) : null,
                        band > 0 ? bandTable?.Count ?? 0 : null,
                        countryRow >= 0 ? values.Value(countryRow) : null,
                        countryRow >= 0 ? values.Flags[values.Flag(countryRow)] : null,
                        average);
                }
            }
        }

        // Series: rows grouped by place, then indicator, periods ascending.
        var byPlace = SortedRows(n, r => (((long)values.Place(r) * indicatorCount) + values.Indicator(r)) * periodCount + values.Period(r));
        foreach (var (start, end) in Groups(byPlace, r => values.Place(r)))
        {
            var place = values.Place(byPlace[start]);
            var rows = byPlace[start..end];
            var periods = rows.Select(values.Period).Distinct().Order().ToArray();
            var column = new Dictionary<int, int>();
            for (var i = 0; i < periods.Length; i++)
            {
                column[periods[i]] = i;
            }

            var indicators = new List<PlaceIndicator>();
            foreach (var group in rows.GroupBy(values.Indicator))
            {
                var series = new double?[periods.Length];
                var flags = new string?[periods.Length];
                foreach (var r in group)
                {
                    series[column[values.Period(r)]] = values.Value(r);
                    flags[column[values.Period(r)]] = values.Flags[values.Flag(r)];
                }

                indicators.Add(new PlaceIndicator(
                    dataset.Indicators[group.Key].Id, series, flags.Any(f => f is not null) ? flags : null,
                    latest[(group.Key * placeCount) + place]));
            }

            var entry = new PlaceDataset(dataset.Id, dataset.Version, [.. periods.Select(p => values.Periods[p])], indicators);
            entries[place].Add(JsonSerializer.SerializeToUtf8Bytes(entry, Compact));
            withValues[place].Add(dataset.Id);
            contents[place].Add(ContentOf(dataset, levelOf[place], [.. indicators.Select(i => i.Id)], contentCache, input, issues));
        }
    }

    /// <summary>Row numbers 0…n−1 sorted by a key (stable for equal keys).</summary>
    private static int[] SortedRows(int n, Func<int, long> key)
    {
        var rows = Enumerable.Range(0, n).ToArray();
        var keys = rows.Select(key).ToArray();
        Array.Sort(keys, rows);
        return rows;
    }

    /// <summary>The runs of equal keys in sorted rows, as [start, end).</summary>
    private static IEnumerable<(int Start, int End)> Groups(int[] sorted, Func<int, long> key)
    {
        var start = 0;
        for (var i = 1; i <= sorted.Length; i++)
        {
            if (i == sorted.Length || key(sorted[i]) != key(sorted[start]))
            {
                yield return (start, i);
                start = i;
            }
        }
    }

    /// <summary>Level → place id → neighbour ids, for the levels with published boundaries; null after an error.</summary>
    private Dictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>>? Neighbours(
        PlaceFilesInput input, List<GeoEntity> places, IssueLog issues)
    {
        var result = new Dictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>>(StringComparer.Ordinal);
        foreach (var (level, path) in input.Boundaries.OrderBy(b => b.Key, StringComparer.Ordinal))
        {
            try
            {
                var bytes = store.Read(path) ?? throw new FileNotFoundException($"Published boundaries not found: {path}");
                var repaired = new List<string>();
                var polygons = PlaceNeighbours.ReadPolygons(bytes, repaired);
                if (repaired.Count > 0)
                {
                    issues.Info("places.polygon_repaired",
                        $"{level}: {repaired.Count} published polygons were invalid and repaired before looking for neighbours ({string.Join(", ", repaired.Take(10))}).");
                }

                var ids = places.Where(p => p.Level == level).Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
                var known = polygons.Where(p => ids.Contains(p.Id)).ToList();
                var without = ids.Except(known.Select(p => p.Id)).Order(StringComparer.Ordinal).ToList();
                if (without.Count > 0)
                {
                    issues.Warning("places.no_polygon", $"{level}: {without.Count} places have no published polygon and no neighbours ({string.Join(", ", without.Take(10))}).");
                }

                result[level] = PlaceNeighbours.Of(known);
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException
                                           or NetTopologySuite.Geometries.TopologyException)
            {
                issues.Error("places.neighbours_failed", $"{level}: {ex.Message}; place files not written.");
                return null;
            }
        }

        return result;
    }

    /// <summary>
    /// The population band of each place (ADR-0037): for a level with at least <see cref="PopulationBands.MinimumPlaces"/>
    /// places, the first of the pack's population indicators with values at the level, cut in its latest period there.
    /// </summary>
    private BandIndex? Bands(PlaceFilesInput input, List<DatasetInfo> datasets, List<GeoEntity> places, Dictionary<string, int> placeIndex, IssueLog issues)
    {
        var index = new BandIndex(places.Count);
        var read = new Dictionary<string, PublishedValues>(StringComparer.Ordinal);
        foreach (var level in places.Select(p => p.Level).Distinct())
        {
            if (places.Count(p => p.Level == level) < PopulationBands.MinimumPlaces)
            {
                continue;
            }

            foreach (var reference in input.PopulationIndicators)
            {
                var dataset = datasets.FirstOrDefault(d => d.Id == reference.DatasetId);
                var indicator = dataset?.Indicators.Select((i, n) => (i.Id, n)).FirstOrDefault(i => i.Id == reference.IndicatorId);
                if (dataset is null || indicator is not { Id: not null } found || !dataset.GeoLevels.Contains(level))
                {
                    continue;
                }

                if (!read.TryGetValue(dataset.Id, out var values))
                {
                    try
                    {
                        read[dataset.Id] = values = PublishedValues.Read(store, dataset, placeIndex);
                    }
                    catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException)
                    {
                        issues.Error("places.read_failed", $"{dataset.Id}: {ex.Message}; place files not written.");
                        return null;
                    }
                }

                var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
                var rows = Enumerable.Range(0, values.Count)
                    .Where(r => values.Indicator(r) == found.n && places[values.Place(r)].Level == level
                                && !(values.Flags[values.Flag(r)] is { } flag && gapCodes.Contains(flag)))
                    .ToList();
                if (rows.Count == 0)
                {
                    continue;
                }

                // The pack's list is only an order of preference (ADR-0057): each entry must be a population by concept.
                if (dataset.Indicators[found.n].Concept is not (IndicatorConcept.PopulationResident or IndicatorConcept.PopulationDomicile))
                {
                    issues.Warning("places.band_concept", $"{dataset.Id}/{found.Id} bands places by population but carries no population concept (ADR-0057).");
                }

                var period = rows.Max(values.Period);
                var cut = PopulationBands.Cut([.. rows.Where(r => values.Period(r) == period).Select(r => (places[values.Place(r)].Id, values.Value(r)))]);
                foreach (var (id, band) in cut)
                {
                    index.Set(placeIndex[id], new PopulationBand(dataset.Id, found.Id, values.Periods[period], band.Index, PopulationBands.Of, band.From, band.To, band.Count));
                }

                issues.Info("places.bands", $"{level}: {cut.Count} of {places.Count(p => p.Level == level)} places in {PopulationBands.Of} population bands by {dataset.Id}/{found.Id}, {values.Periods[period]}.");
                break;
            }
        }

        return index;
    }

    /// <summary>The band of each place by index; 0 = none.</summary>
    private sealed class BandIndex(int count)
    {
        private readonly PopulationBand?[] _bands = new PopulationBand?[count];

        public void Set(int place, PopulationBand band) => _bands[place] = band;

        public PopulationBand? Band(int place) => _bands[place];

        public int IndexOf(int place) => _bands[place]?.Index ?? 0;
    }

    /// <summary>
    /// The file's JSON in the contract's member order without its version (what the version hashes);
    /// <paramref name="versionAt"/> is where <see cref="VersionMember"/> goes.
    /// </summary>
    private static byte[] Write(
        GeoEntity place, ArtifactCredits credits, PlacePeers peers, IReadOnlyList<string> neighbours,
        List<byte[]> datasets, List<string> missing, out int versionAt)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = Compact.Encoder }))
        {
            writer.WriteStartObject();
            writer.WriteString("id", place.Id);
            writer.WriteString("name", place.Name);
            writer.WriteString("level", place.Level);
            writer.WriteString("countryCode", place.CountryCode);
            if (place.ParentId is { } parent)
            {
                writer.WriteString("parentId", parent);
            }

            writer.Flush();
            versionAt = (int)buffer.Length;
            PublishedCredits.WriteMembers(writer, credits, Compact);
            writer.WritePropertyName("peers");
            JsonSerializer.Serialize(writer, peers, Compact);
            writer.WritePropertyName("neighbours");
            JsonSerializer.Serialize(writer, neighbours, Compact);
            writer.WriteStartArray("datasets");
            foreach (var entry in datasets)
            {
                writer.WriteRawValue(entry, skipInputValidation: true);
            }

            writer.WriteEndArray();
            writer.WritePropertyName("missing");
            JsonSerializer.Serialize(writer, missing, Compact);
            writer.WriteEndObject();
        }

        return buffer.ToArray();
    }

    /// <summary>The version member as the writer would write it after the header: <c>,"version":"…"</c>.</summary>
    private static byte[] VersionMember(string version)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = Compact.Encoder }))
        {
            writer.WriteStartObject();
            writer.WriteString("x", "");
            writer.WriteString("version", version);
            writer.WriteEndObject();
        }

        // {"x":"","version":"…"} → ,"version":"…"
        return buffer.ToArray()[7..^1];
    }

    /// <summary>The <c>version</c> of a published place file; null when it has none or cannot be read.</summary>
    public static string? VersionOf(byte[] file)
    {
        ArgumentNullException.ThrowIfNull(file);
        try
        {
            var reader = new Utf8JsonReader(file);
            while (reader.Read())
            {
                if (reader.TokenType == JsonTokenType.PropertyName && reader.CurrentDepth == 1)
                {
                    if (reader.ValueTextEquals("version"u8))
                    {
                        reader.Read();
                        return reader.TokenType == JsonTokenType.String ? reader.GetString() : null;
                    }

                    reader.Read();
                    reader.Skip();
                }
            }
        }
        catch (JsonException)
        {
            // A damaged file gets a new version and is rewritten.
        }

        return null;
    }
}
