using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Products.Places;

/// <summary>What an incremental run keeps in memory of a published place file: all but the entries, and which datasets to copy it has one of.</summary>
internal sealed record PreviousPlace(string Version, PopulationBand? Band, IReadOnlyList<string> Neighbours, HashSet<string> Datasets);

/// <summary>What an incremental run copies: the state, every place's published file (in the geography's order) and the datasets to copy.</summary>
internal sealed record PreviousPlaceFiles(PlaceFilesState State, PreviousPlace[] Files, HashSet<string> Copy)
{
    /// <summary>
    /// The entries to copy of a place, read from its published file again: all places' together are too much to keep
    /// (1.2 GB). A file that is no longer the one checked throws.
    /// </summary>
    public IReadOnlyDictionary<string, PreviousEntry> EntriesOf(IArtifactStore store, string path, int place) =>
        store.Read(path) is { } bytes && PreviousPlaceFile.Read(bytes, Copy) is { } file && file.Version == Files[place].Version
            ? file.Entries
            : throw new IOException($"{path} changed while the place files were being made from it.");

    /// <summary>
    /// The published files to copy from, or null (with the reason) when the run must recompute everything: no list of
    /// rebuilt datasets, no state, a changed format, geography or bands' input, nothing to copy, or files that are not the
    /// geography's places or not the ones the state describes.
    /// </summary>
    public static PreviousPlaceFiles? Read(IArtifactStore store,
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

        var onDisk = PlaceFilesBuilder.AllLevels.SelectMany(level => store.List($"{PlaceFilesBuilder.FolderOf(cc)}/{level}")).Where(p => p.EndsWith(".json", StringComparison.Ordinal));
        if (!onDisk.ToHashSet(StringComparer.Ordinal).SetEquals(paths))
        {
            reason = "the published place files are not the geography's places";
            return null;
        }

        var versionOf = datasets.Where(d => copy.Contains(d.Id)).ToDictionary(d => d.Id, d => d.Version, StringComparer.Ordinal);
        var read = new PreviousPlace?[places.Count];
        Parallel.For(0, places.Count, i =>
        {
            if (store.Read(paths[i]) is { } bytes && PreviousPlaceFile.Read(bytes, copy) is { } file && file.Entries.All(e => e.Value.Version == versionOf[e.Key]))
            {
                read[i] = new PreviousPlace(file.Version, file.Band, file.Neighbours, copy.Where(file.Entries.ContainsKey).ToHashSet(StringComparer.Ordinal));
            }
        });
        var files = new PreviousPlace[places.Count];
        for (var i = 0; i < places.Count; i++)
        {
            if (read[i] is not { } file)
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

        return new PreviousPlaceFiles(state, files, copy);
    }
}
