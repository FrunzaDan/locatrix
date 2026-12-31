using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;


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
/// <para>
/// The credits entries of the datasets are in one shared file (<see cref="PlaceSharedFiles"/>, contract 5), written so that
/// every place file goes with it at any moment of the run.
/// </para>
/// </summary>
public sealed class PlaceFilesBuilder(IArtifactStore store) : IPlaceFilesWriter
{
    /// <summary>The folder of a country's files, relative to the publish root.</summary>
    public static string FolderOf(string countryCode) => $"places/{countryCode}";

    /// <summary>The path of a place's file.</summary>
    public static string PathOf(string countryCode, string level, string id) => $"{FolderOf(countryCode)}/{level}/{id}.json";

    /// <summary>
    /// Above this, the step warns. It only guards against runaway growth (ADR-0037): the owner accepted the measured 449 MB
    /// on 2026-12-04 and raised the level from 1,024 to 1,536 MB on 2026-12-26, with 294 datasets at 1,083 MB.
    /// </summary>
    public const long WarnBytes = 1536L * 1024 * 1024;

    long IPlaceFilesWriter.WarnBytes => WarnBytes;

    internal static readonly string[] AllLevels =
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
        var previous = PreviousPlaceFiles.Read(store, input, places, paths, datasets, keys, format, geographyHash, bandsHash, out var fullReason);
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
            var found = new PlaceNeighbourReader(store).Read(input, places, neighbourIssues);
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
            bands = new PlaceBandReader(store).Read(input, datasets, places, placeIndex, bandIssues);
        }

        Repeat(issues, bandIssues.Issues);
        if (bands is null)
        {
            return null;
        }

        // The entries, a dataset at a time: the recomputed ones wait on disk, the copied ones in the published files, until
        // the files are composed. Per place, the datasets with an entry.
        var entriesTime = timer.Elapsed;
        using var spool = new PlaceEntrySpool();
        var withValues = places.Select((_, i) => previous?.Files[i].Datasets ?? new HashSet<string>(StringComparer.Ordinal)).ToArray();
        var datasetStates = new List<PlaceFilesState.DatasetState>();
        var recomputed = new List<string>();
        var valuesRead = 0;
        foreach (var dataset in datasets)
        {
            ct.ThrowIfCancellationRequested();
            if (previous?.Copy.Contains(dataset.Id) == true)
            {
                var kept = previous.State.Datasets.First(d => d.Id == dataset.Id);
                Repeat(issues, kept.Issues);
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
            var entries = PlaceDatasetEntries.Of(dataset, values, levelOf, country, bands, input.BuildTime.Year, ct);
            spool.Append(dataset.Id, entries);
            for (var i = 0; i < places.Count; i++)
            {
                if (entries[i] is not null)
                {
                    withValues[i].Add(dataset.Id);
                }
            }
        }

        // The credits entry of every dataset with a value for a place, once for all places.
        var contents = datasets.Where(d => withValues.Any(own => own.Contains(d.Id)))
            .ToDictionary(d => d.Id, d => PlaceCredits.Entry(d, input.Sources, input.LevelNames, issues), StringComparer.Ordinal);
        var sharedFiles = new PlaceSharedFiles(store, cc, [.. datasets.Where(d => contents.ContainsKey(d.Id)).Select(d => contents[d.Id])], registry);
        sharedFiles.WriteBoth();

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
            spool.Load(from, to);
            Parallel.For(from, to, new ParallelOptions { CancellationToken = ct }, i =>
            {
                var place = places[i];
                var missing = datasets.Where(d => d.GeoLevels.Contains(place.Level) && !withValues[i].Contains(d.Id)).Select(d => d.Id).ToList();
                var own = datasets.Where(d => withValues[i].Contains(d.Id)).Select(d => d.Id).ToList();
                var credits = PlaceCredits.Of([.. own.Select(id => contents[id])], registry);
                // The published file is read here, before the loop below writes the new one in its place.
                var copied = previous?.EntriesOf(store, paths[i], i);
                var entries = own.ConvertAll(id => previous?.Copy.Contains(id) == true ? copied![id].Bytes : spool.Entry(id, i));
                var peers = new PlacePeers(peersAt[place.Level], bands.Band(i));
                var content = PlaceFileJson.Write(place, credits, PlaceSharedFiles.ContentsPathOf(cc), peers, neighbours[i], entries, missing, out var versionAt);
                var hash = Convert.ToHexStringLower(SHA256.HashData(content))[..8];
                var previousVersion = previous is not null ? previous.Files[i].Version : store.Read(paths[i]) is { } old ? PlaceFileJson.VersionOf(old) : null;
                composed[i - from] = (content, versionAt, hash, previousVersion);
            });

            for (var i = from; i < to; i++)
            {
                var (content, versionAt, hash, previousVersion) = composed[i - from];
                composed[i - from] = default;
                var path = paths[i];
                var version = previousVersion?.EndsWith(hash, StringComparison.Ordinal) == true ? previousVersion : $"{date}-{hash}";
                var member = PlaceFileJson.VersionMember(version);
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

        // So is a file next to the shared one that this layout does not have.
        foreach (var path in store.List(FolderOf(cc)).Where(p =>
            p.LastIndexOf('/') == FolderOf(cc).Length && p.EndsWith(".json", StringComparison.Ordinal) && p != PlaceSharedFiles.ContentsPathOf(cc) && p != PlaceFilesState.PathOf(cc)))
        {
            store.Delete(path);
        }

        // Every place file is written: the credits entries only the files before went with go.
        sharedFiles.WriteFinal();
        total += sharedFiles.TotalBytes;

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
        return new PlaceFilesResult(new PlaceFiles(FolderOf(cc), levels, PlaceSharedFiles.ContentsPathOf(cc)), written, unchanged, removed, total, valuesRead, largest, mode);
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

}
