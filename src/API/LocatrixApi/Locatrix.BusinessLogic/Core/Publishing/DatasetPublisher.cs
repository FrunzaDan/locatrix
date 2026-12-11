using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>Outcome of a dataset builder that the publisher turns into artifacts.</summary>
public sealed record DatasetResult(string DatasetId, DatasetBuildOutput? Output, IssueLog Issues);

/// <summary>
/// Publishes a dataset build: checks its indicators, writes its observations with their credits
/// (<see cref="ObservationsWriter"/>) and returns its catalog entry. A failed or empty build keeps the previous entry,
/// marked stale (<see cref="StaleEntries"/>).
/// </summary>
/// <param name="sources">The source registry, for the credits.</param>
public sealed class DatasetPublisher(IArtifactStore store, IReadOnlyList<SourceInfo> sources)
{
    private readonly ObservationsWriter _writer = new(store);
    private readonly ItemsWriter _items = new(store);

    /// <param name="levelNames">The country's level id → name, for the credits' notes on computed levels.</param>
    /// <returns>The catalog entry, or null when the dataset failed and nothing was published before.</returns>
    public DatasetInfo? Publish(
        DatasetResult result, GeographyReference geography, IReadOnlyDictionary<string, string> levelNames,
        PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        ArgumentNullException.ThrowIfNull(result);
        ArgumentNullException.ThrowIfNull(geography);
        var previousEntry = previous?.Datasets.FirstOrDefault(d => d.Id == result.DatasetId);
        if (result.Output is null)
        {
            return StaleEntries.Keep(previousEntry);
        }

        // JSON has no NaN or ±Infinity: such a value is never published, and never silently (BE-02).
        var finite = ObservationRows.Finite(result.Output.Observations, result.Issues);
        if (finite.Count == 0)
        {
            StaleEntries.ReportEmpty(result.Issues, "observations", previousKept: previousEntry is not null);
            return StaleEntries.Keep(previousEntry);
        }

        var draft = result.Output.Dataset;
        IndicatorChecks.Validate(draft);
        var observations = ObservationRows.Deduplicate(finite, result.Issues);
        var table = ObservationRows.Table(observations);
        // Credits as top-level members (ADR-0025, 2026-12-04 amendment). They are part of the hashed content: a changed
        // source, licence or note changes the files, so it changes the version; an unchanged rebuild keeps both.
        var credits = PublishedCredits.ForDataset(draft, sources, levelNames, result.Issues);
        // The records behind the counts (ADR-0083) are part of the content: a renamed museum is a new version.
        var items = ItemsWriter.Check(draft, observations, result.Output.Items, geography, result.Issues);
        var version = ArtifactVersion.Next(previousEntry?.Version, ArtifactVersion.ContentHash(credits, table.Rows, items?.Json), buildTime);
        var relative = _writer.Write(draft.Id, version, credits, observations, table, geography, result.Issues);
        var itemsEntry = _items.Write(draft.Id, version, credits, items, result.Issues);

        var levels = observations
            .Select(o => geography.Matcher.ById(o.GeoId)?.Level)
            .Where(l => l is not null)
            .Distinct()
            .OrderBy(LevelRank)
            .ToList();

        return new DatasetInfo(
            draft.Id, draft.Title, draft.Description, draft.Category, draft.Tags, draft.SourceIds,
            geography.CountryCode, levels!, draft.TemporalResolution, draft.UpdateFrequency,
            observations.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal).ToList(),
            draft.Indicators,
            observations.Select(o => o.GeoId).Distinct().Count(),
            observations.Count,
            result.Issues.HasErrors || result.Issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published,
            version, relative,
            CatalogProvenance.Of(draft.SourceUrls, draft.RetrievedAt, draft.SourceUpdatedAt, geography.Edition, draft.Notes),
            ObservationFlags.Describe(observations, draft.FlagLabels, result.Issues, draft.SeriesBreakFlags, draft.CoverageGapFlags),
            draft.Licence)
        {
            Items = itemsEntry,
        };
    }

    private static int LevelRank(string? level) => level switch
    {
        GeoLevels.Lau => 0,
        GeoLevels.Nuts3 => 1,
        GeoLevels.Nuts2 => 2,
        GeoLevels.Nuts1 => 3,
        GeoLevels.Country => 4,
        _ => 5,
    };
}
