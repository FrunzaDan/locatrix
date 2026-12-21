using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Writes a dataset's <c>observations.json</c>: one file with its values (<see cref="ObservationLayout"/>), or, above
/// <see cref="SplitBytes"/>, a manifest and one file per year (ADR-0009, 2026-12-03 amendment). Either way the credits
/// come before the data (ADR-0025).
/// </summary>
public sealed class ObservationsWriter(IArtifactStore store)
{
    /// <summary>
    /// An observations file larger than this is published as one file per year plus a manifest, so no single download
    /// grows with every year a source adds, and a map of one year loads that year only. 96 KiB since contract 5 (it was
    /// 1 MiB of rows, about ten times the bytes): the largest round size at which every dataset split before stays split,
    /// measured over all of them, so no map of one year got a larger download (ADR-0009, 2026-12-21 amendment).
    /// </summary>
    public const int SplitBytes = 96 * 1024;

    /// <summary>The path of a dataset's observations file (or manifest).</summary>
    public static string PathOf(string datasetId) => $"datasets/{datasetId}/observations.json";

    /// <summary>Writes the observations and returns the file's path.</summary>
    /// <param name="observations">At most one per indicator, place and period, sorted by them.</param>
    /// <param name="issues">Gets an info line when the values are split into yearly files.</param>
    public string Write(
        string datasetId, string version, ArtifactCredits credits, IReadOnlyList<Observation> observations,
        GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(observations);
        ArgumentNullException.ThrowIfNull(issues);
        var relative = PathOf(datasetId);
        var single = ArtifactJson.Write(PublishedJson.Compact, [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("version", version)], credits,
            ObservationLayout.Members(observations));
        var partsFolder = $"datasets/{datasetId}/years";
        if (single.Length <= SplitBytes)
        {
            store.Write(relative, single);
            RemoveStaleParts(partsFolder, keep: []);
            return relative;
        }

        var parts = WriteParts(datasetId, credits, observations, partsFolder);
        var coverage = ObservationManifest.Coverage(observations, geography);
        var earlier = ObservationManifest.Earlier(observations);
        store.Write(relative, ArtifactJson.Write(PublishedJson.Compact, [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("version", version)], credits,
            [("columns", ObservationRows.ColumnsOf(observations)), ("parts", parts), ("coverage", coverage), ("earlier", earlier)]));
        issues.Info(IssueCodes.ObservationsSplit,
            string.Create(CultureInfo.InvariantCulture, $"{single.Length / 1024.0:0} KB of observations published as {parts.Count} yearly files (above {SplitBytes / 1024} KB)."));
        return relative;
    }

    /// <summary>
    /// Writes one observations file per year (every period starts with its four-digit year), without the dataset's
    /// version, so a year whose values and credits did not change keeps its bytes.
    /// </summary>
    private List<ObservationPart> WriteParts(
        string datasetId, ArtifactCredits credits, IReadOnlyList<Observation> observations, string folder)
    {
        var parts = new List<ObservationPart>();
        var byYear = observations
            .GroupBy(o => YearOf(o.Period, datasetId), StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal);
        foreach (var year in byYear)
        {
            var path = $"{folder}/{year.Key}.json";
            var ofYear = year.ToList();
            // Each part carries the dataset's credits too: a file passed on alone still names its sources.
            var bytes = ArtifactJson.Write(PublishedJson.Compact, [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("year", year.Key)], credits,
                ObservationLayout.Members(ofYear));
            store.Write(path, bytes);
            parts.Add(new ObservationPart(year.Key, path, ofYear.Count, ArtifactVersion.FileHash(bytes)));
        }

        RemoveStaleParts(folder, keep: [.. parts.Select(p => p.Path)]);
        return parts;
    }

    private static string YearOf(string period, string datasetId) =>
        period.Length >= 4 && period[..4].All(char.IsAsciiDigit) && (period.Length == 4 || period[4] == '-')
            ? period[..4]
            : throw new InvalidDataException($"{datasetId}: period '{period}' does not start with a four-digit year.");

    /// <summary>Deletes yearly files a dataset no longer has (a year dropped, or the dataset fits one file again).</summary>
    private void RemoveStaleParts(string folder, ICollection<string> keep)
    {
        foreach (var path in store.List(folder).Where(p => !keep.Contains(p)))
        {
            store.Delete(path);
        }
    }
}
