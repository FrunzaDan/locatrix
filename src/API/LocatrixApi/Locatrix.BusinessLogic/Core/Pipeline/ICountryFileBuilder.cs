using Locatrix.BusinessLogic.Core.Geography;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// A derived dataset that reads, beside its input datasets, one country file another step publishes (the place centres,
/// ADR-0105; the distance from a large city, ADR-0146). It is rebuilt with that step (ADR-0034), and its fingerprint holds
/// the file's hash (ADR-0038), so a new grid moves the distances too. The step must run before the derived datasets.
/// </summary>
public interface ICountryFileBuilder : IDerivedDatasetBuilder
{
    /// <summary>The step that writes the file.</summary>
    string FileStepId { get; }

    /// <summary>The file's published path, relative to the data root.</summary>
    string FilePath { get; }

    /// <param name="file">The published file's content.</param>
    DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, byte[] file, GeographyReference geography, IssueLog issues);
}
