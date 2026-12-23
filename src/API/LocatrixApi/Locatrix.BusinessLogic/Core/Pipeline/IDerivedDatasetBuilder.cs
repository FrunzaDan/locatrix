using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>A dataset as published by this or an earlier build, used as the input of a derived dataset.</summary>
/// <param name="LevelOf">A place's level by its geo id (null for an unknown place); null when the caller has no geography.</param>
public sealed record PublishedDataset(DatasetInfo Info, IReadOnlyList<Observation> Observations, Func<string, string?>? LevelOf = null);

/// <summary>
/// Builds a dataset from other published datasets instead of from a source (ratios, ADR-0012; point counts through
/// <see cref="IOverlayCountBuilder"/>, ADR-0045). Runs after every source dataset, so its inputs are the versions
/// published in the same build (or the previous version when an input is stale). Core runs it (<c>Steps/DerivedStep</c>);
/// the product modules implement it and register their builders (ADR-0059 amendment, wave 20).
/// </summary>
public interface IDerivedDatasetBuilder
{
    string DatasetId { get; }

    /// <summary>Every indicator id the builder publishes (see <see cref="IDatasetBuilder.IndicatorIds"/>).</summary>
    IReadOnlyCollection<string> IndicatorIds { get; }

    IReadOnlyList<string> InputDatasetIds { get; }

    DatasetBuildOutput Build(IReadOnlyDictionary<string, PublishedDataset> inputs, IssueLog issues);
}
