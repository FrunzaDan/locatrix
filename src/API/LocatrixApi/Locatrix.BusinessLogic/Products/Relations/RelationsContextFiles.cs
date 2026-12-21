using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Relations;

/// <summary>
/// Takes a level's relations file apart for the evidence of one chosen pair (ADR-0091): the context file and one file per
/// indicator with an earlier period. Pure: every number is the relations file's own, none is computed or rounded again.
/// </summary>
public static class RelationsContextFiles
{
    /// <summary>The path of a level's context file.</summary>
    public static string ContextOf(string countryCode, string level) => $"relations/{countryCode}/{level}.context.json";

    /// <summary>The folder of a level's earlier files.</summary>
    public static string EarlierFolderOf(string countryCode, string level) => $"relations/{countryCode}/{level}";

    /// <summary>The path of an indicator's earlier file.</summary>
    public static string EarlierOf(string countryCode, string level, string datasetId, string indicatorId) =>
        $"{EarlierFolderOf(countryCode, level)}/{datasetId}.{indicatorId}.json";

    /// <summary>The context file and the earlier files (by path) of a relations file.</summary>
    /// <param name="artifact">The level's relations file.</param>
    /// <param name="contextCredits">The credits of the controls', population's and register ratio's datasets.</param>
    /// <param name="earlierCredits">The credits of one dataset, by id.</param>
    public static (RelationsContextArtifact Context, IReadOnlyDictionary<string, RelationsEarlierArtifact> Earlier) Of(
        RelationsArtifact artifact, ArtifactCredits? contextCredits, Func<string, ArtifactCredits?> earlierCredits)
    {
        ArgumentNullException.ThrowIfNull(artifact);
        ArgumentNullException.ThrowIfNull(earlierCredits);
        var earlier = new SortedDictionary<string, RelationsEarlierArtifact>(StringComparer.Ordinal);
        var indicators = new List<RelationsContextIndicator>(artifact.Indicators.Count);
        foreach (var i in artifact.Indicators)
        {
            RelationsEarlierFile? pointer = null;
            if (i.EarlierPeriod is { } period && i.EarlierValues is { } values)
            {
                var path = EarlierOf(artifact.CountryCode, artifact.Level, i.DatasetId, i.IndicatorId);
                var file = new RelationsEarlierArtifact(
                    RelationsEarlierArtifact.CurrentSchemaVersion, artifact.GeneratedAt, "", artifact.CountryCode, artifact.Level,
                    i.DatasetId, i.IndicatorId, period, values, earlierCredits(i.DatasetId));
                file = file with { Hash = HashOf(file, artifact.Places) };
                earlier.Add(path, file);
                pointer = new RelationsEarlierFile(period, path, file.Hash);
            }

            indicators.Add(new RelationsContextIndicator(i.DatasetId, i.IndicatorId, i.Period, i.Families, i.Inputs, i.PerInhabitant, pointer));
        }

        var context = new RelationsContextArtifact(
            RelationsContextArtifact.CurrentSchemaVersion, artifact.GeneratedAt, artifact.CountryCode, artifact.Level, artifact.Places, artifact.Parents,
            [.. artifact.Controls.Select(c => new RelationsContextControl(c.Id, c.Indicator,
                artifact.Indicators.First(i => i.DatasetId == c.Indicator.DatasetId && i.IndicatorId == c.Indicator.IndicatorId).Values))],
            artifact.Population, artifact.PopulationIndicator, artifact.RegisterRatio, indicators, contextCredits);
        return (context, earlier);
    }

    /// <summary>
    /// The hash of a file's content and of the places its values are in the order of: the values name no place, so with
    /// another list of places a copy kept under the old hash would give them to the wrong ones. Without the time it was
    /// written, so an unchanged rerun keeps it.
    /// </summary>
    /// <param name="file">The earlier file.</param>
    /// <param name="places">The context file's places.</param>
    public static string HashOf(RelationsEarlierArtifact file, IReadOnlyList<string> places)
    {
        ArgumentNullException.ThrowIfNull(file);
        ArgumentNullException.ThrowIfNull(places);
        var content = JsonSerializer.SerializeToUtf8Bytes(new { File = file with { GeneratedAt = default, Hash = "" }, Places = places }, RelationsStep.Json);
        return Convert.ToHexStringLower(SHA256.HashData(content))[..8];
    }
}
