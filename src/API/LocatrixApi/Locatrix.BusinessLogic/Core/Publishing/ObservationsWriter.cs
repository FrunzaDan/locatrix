using System.Globalization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// Writes a dataset's <c>observations.json</c>: one file with its rows, or, above <see cref="SplitBytes"/>, a manifest
/// and one file per year (ADR-0009, 2026-12-03 amendment). Either way the credits come before the data (ADR-0025).
/// </summary>
public sealed class ObservationsWriter(IArtifactStore store)
{
    /// <summary>
    /// An observations file larger than this is published as one file per year plus a manifest, so no single download
    /// grows with every year a source adds, and a map of one year loads that year only (1 MiB since 2026-12-10: the
    /// place page's Overview map loaded 5 MB of population, 35 years, to colour one; ADR-0009 amendment).
    /// </summary>
    public const int SplitBytes = 1024 * 1024;

    /// <summary>The path of a dataset's observations file (or manifest).</summary>
    public static string PathOf(string datasetId) => $"datasets/{datasetId}/observations.json";

    /// <summary>Writes the observations (sorted, as <paramref name="table"/> has them) and returns the file's path.</summary>
    /// <param name="issues">Gets an info line when the rows are split into yearly files.</param>
    public string Write(
        string datasetId, string version, ArtifactCredits credits, IReadOnlyList<Observation> observations, ObservationTable table,
        GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(table);
        ArgumentNullException.ThrowIfNull(issues);
        var relative = PathOf(datasetId);
        var single = ArtifactJson.Write(PublishedJson.Compact, [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("version", version)], credits,
            [("columns", table.Columns), ("rows", table.Rows)]);
        var partsFolder = $"datasets/{datasetId}/years";
        if (single.Length <= SplitBytes)
        {
            store.Write(relative, single);
            RemoveStaleParts(partsFolder, keep: []);
            return relative;
        }

        var parts = WriteParts(datasetId, credits, observations, table, partsFolder);
        var coverage = ObservationManifest.Coverage(observations, geography);
        var earlier = ObservationManifest.Earlier(observations);
        store.Write(relative, ArtifactJson.Write(PublishedJson.Compact, [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("version", version)], credits,
            [("columns", table.Columns), ("parts", parts), ("coverage", coverage), ("earlier", earlier)]));
        issues.Info(IssueCodes.ObservationsSplit,
            string.Create(CultureInfo.InvariantCulture, $"{single.Length / (1024.0 * 1024):0.0} MB of observations published as {parts.Count} yearly files (above {SplitBytes / (1024 * 1024)} MB)."));
        return relative;
    }

    /// <summary>
    /// Writes one observations file per year (every period starts with its four-digit year), without the dataset's
    /// version, so a year whose rows and credits did not change keeps its bytes. Rows keep their order (indicator, geo, period).
    /// </summary>
    private List<ObservationPart> WriteParts(
        string datasetId, ArtifactCredits credits, IReadOnlyList<Observation> observations, ObservationTable table, string folder)
    {
        var parts = new List<ObservationPart>();
        var byYear = observations
            .Select((o, i) => (Year: YearOf(o.Period, datasetId), Row: table.Rows[i]))
            .GroupBy(x => x.Year, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal);
        foreach (var year in byYear)
        {
            var path = $"{folder}/{year.Key}.json";
            var yearRows = year.Select(x => x.Row).ToList();
            // Each part carries the dataset's credits too: a file passed on alone still names its sources.
            var bytes = ArtifactJson.Write(PublishedJson.Compact, [("schemaVersion", ContractVersion.Current), ("datasetId", datasetId), ("year", year.Key)], credits,
                [("columns", table.Columns), ("rows", yearRows)]);
            store.Write(path, bytes);
            parts.Add(new ObservationPart(year.Key, path, yearRows.Count, ArtifactVersion.FileHash(bytes)));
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
