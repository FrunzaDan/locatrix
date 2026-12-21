using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Products.GapsSeries;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Products.GapsSeries;

/// <summary>
/// ADR-0071: a reused Gaps file is keyed by <see cref="GapsSeriesState.AnalysisVersion"/> and the step's own files. This
/// golden test pins the files of the four small datasets of <see cref="Published"/> (coverage gaps, a series break, a
/// value below 0, weighted rates, a one-file dataset), without their credits and contract version, which are keyed by
/// value. A change that alters them fails here until the version is bumped and the new hash pinned under it.
/// </summary>
public partial class GapsSeriesStepTests
{
    /// <summary>The files' hash for each version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "dea06cc08e20404868c6ad71b9dff7a8468302ca053b6bc361b63bd3ec47d3cf",
        // The same files, read from series instead of rows (contract 5).
        [2] = "dea06cc08e20404868c6ad71b9dff7a8468302ca053b6bc361b63bd3ec47d3cf",
    };

    [Fact]
    public void The_files_are_the_ones_pinned_for_the_analysis_version()
    {
        var (store, step, datasets) = Published();
        Run(step, datasets);

        var files = store.Files.Keys.Where(k => k.StartsWith("gaps/XF/", StringComparison.Ordinal) && k.Split('/').Length == 4).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["plain", "pop", "yearly"], files.Select(Path.GetFileNameWithoutExtension));
        var text = string.Join('\n', files.Select(f => f + "\n" + JsonSerializer.Serialize(
            JsonSerializer.Deserialize<GapsSeriesArtifact>(store.Files[f], Web)! with { SchemaVersion = 0, Credits = null }, Web)));
        var hash = Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(text)));

        Assert.True(Pinned.TryGetValue(GapsSeriesState.AnalysisVersion, out var pinned),
            $"No hash pinned for AnalysisVersion {GapsSeriesState.AnalysisVersion}: add [{GapsSeriesState.AnalysisVersion}] = \"{hash}\".");
        Assert.True(pinned == hash,
            $"The Gaps files of the sample changed ({hash}) while AnalysisVersion is still {GapsSeriesState.AnalysisVersion}: " +
            "bump it and pin the new hash under the new version, in the same change (ADR-0071).");
    }
}
