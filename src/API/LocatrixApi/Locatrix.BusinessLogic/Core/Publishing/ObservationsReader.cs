using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>Reads published observations back (derived datasets and the two-source checks read their inputs this way).</summary>
public sealed class ObservationsReader(IArtifactStore store)
{
    /// <summary>
    /// Reads the observations a catalog entry points to, from one file or, for a dataset published in parts, from every
    /// part its manifest lists (ADR-0009, 2026-12-03 amendment); each file's sorted by indicator, place and period. Files of
    /// another contract throw (<see cref="ObservationDecoder"/>).
    /// </summary>
    /// <param name="indicators">The indicators to read; the others are skipped unread. Null for all.</param>
    public IReadOnlyList<Observation> Read(DatasetInfo dataset, IReadOnlySet<string>? indicators = null)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var observations = new List<Observation>();
        ReadFiles(store, dataset.ObservationsPath, (bytes, path) => ObservationDecoder.ReadObservations(bytes, path, observations, indicators));
        return observations;
    }

    /// <summary>Hands the dataset's file, then each yearly file it lists, to <paramref name="read"/>. A missing file throws.</summary>
    internal static void ReadFiles(IArtifactStore store, string observationsPath, Func<byte[], string, ObservationFile> read)
    {
        foreach (var (_, path) in read(Required(store, observationsPath), observationsPath).Parts ?? [])
        {
            read(Required(store, path), path);
        }
    }

    private static byte[] Required(IArtifactStore store, string path) =>
        store.Read(path) ?? throw new FileNotFoundException($"Published observations not found: {path}");
}
