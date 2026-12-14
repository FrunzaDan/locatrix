using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The pipeline's one entry to the published files (the web app's public data folder, through
/// <see cref="IArtifactStore"/>): turns build results into the artifact contract (ADR-0009) and reads published files
/// back. A facade over the focused classes of this folder, each one concern: <see cref="DatasetPublisher"/>,
/// <see cref="OverlayPublisher"/>, <see cref="GeographyPublisher"/>, <see cref="CatalogPublisher"/>,
/// <see cref="BuildReportFiles"/>, <see cref="ObservationsReader"/>, <see cref="KeptDatasetCheck"/> and
/// <see cref="FormerFolders"/>. Never deletes a
/// previously published dataset because of a failed build: it is kept and marked "stale" (<see cref="StaleEntries"/>).
/// </summary>
/// <param name="countries">The country packs, for the names of their levels in the credits (ADR-0032).</param>
public sealed class ArtifactPublisher(IArtifactStore store, IEnumerable<ICountryPack>? countries = null)
{
    private readonly IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> _levelNames =
        (countries ?? []).DistinctBy(c => c.Code, StringComparer.Ordinal)
            .ToDictionary(c => c.Code, CountryPacks.LevelNames, StringComparer.Ordinal);

    private readonly DatasetPublisher _datasets = new(store, Sources);
    private readonly OverlayPublisher _overlays = new(store, Sources);
    private readonly GeographyPublisher _geography = new(store, Sources);
    private readonly CatalogPublisher _catalog = new(store);
    private readonly BuildReportFiles _report = new(store);
    private readonly ObservationsReader _observations = new(store);
    private readonly KeptDatasetCheck _kept = new(store);
    private readonly FormerFolders _former = new(store);

    /// <summary>The source registry the credits are built from.</summary>
    public static IReadOnlyList<SourceInfo> Sources => SourceRegistry.All;

    /// <inheritdoc cref="StaleEntries.BuildEmpty"/>
    public const string BuildEmpty = StaleEntries.BuildEmpty;

    /// <inheritdoc cref="ObservationRows.ObservationNonFinite"/>
    public const string ObservationNonFinite = ObservationRows.ObservationNonFinite;

    /// <inheritdoc cref="CatalogPublisher.Read"/>
    public PublishedCatalog? ReadPreviousCatalog() => _catalog.Read();

    /// <inheritdoc cref="BuildReportFiles.Read"/>
    public BuildReport? ReadPreviousReport() => _report.Read();

    /// <summary>Whether an artifact was published before (by this build or an earlier one).</summary>
    public bool Exists(string relativePath) => store.Exists(relativePath);

    /// <summary>A published file's bytes (an overlay's GeoJSON or tiles, read by a point count, ADR-0045); null when absent.</summary>
    public byte[]? ReadArtifact(string relativePath) => store.Read(relativePath);

    /// <inheritdoc cref="ObservationsReader.Read"/>
    public IReadOnlyList<Observation> ReadObservations(DatasetInfo dataset) => _observations.Read(dataset);

    /// <inheritdoc cref="KeptDatasetCheck.Problem"/>
    public string? PublishedProblem(DatasetInfo dataset) => _kept.Problem(dataset);

    /// <inheritdoc cref="KeptDatasetCheck.Parts"/>
    public IReadOnlyList<string> DatasetParts(DatasetInfo dataset) => _kept.Parts(dataset);

    /// <summary>The files directly in a published folder (relative paths with '/'), or none when it does not exist.</summary>
    public IReadOnlyList<string> ListArtifacts(string relativeDirectory) => store.List(relativeDirectory);

    /// <summary>Deletes a published file (a missing one is not an error): the keep check's damaged file, before its step runs.</summary>
    public void DeleteArtifact(string relativePath) => store.Delete(relativePath);

    /// <inheritdoc cref="ObservationsReader.Parse"/>
    public static List<Observation> ParseObservations(JsonElement artifact) => ObservationsReader.Parse(artifact);

    /// <inheritdoc cref="GeographyPublisher.PublishEntities"/>
    public void PublishGeography(GeographyReference geography, IssueLog issues) => _geography.PublishEntities(geography, issues);

    /// <summary>Writes a boundary level's GeoJSON with its credits, which name the level as the country's pack does.</summary>
    /// <returns>The file's path.</returns>
    public string PublishBoundaries(string countryCode, BoundaryArtifact boundaries, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(boundaries);
        return _geography.PublishBoundaries(
            countryCode, boundaries, LevelNames(countryCode).GetValueOrDefault(boundaries.Level, boundaries.Level), issues);
    }

    /// <inheritdoc cref="GeographyPublisher.PublishBoundaryTiles"/>
    public BoundaryTiles PublishBoundaryTiles(string countryCode, string level, BoundaryTileArchive tiles, IssueLog issues) =>
        _geography.PublishBoundaryTiles(countryCode, level, tiles, issues);

    /// <returns>The catalog entry, or null when the dataset failed and nothing was published before.</returns>
    public DatasetInfo? PublishDataset(DatasetResult result, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        ArgumentNullException.ThrowIfNull(geography);
        return _datasets.Publish(result, geography, LevelNames(geography.CountryCode), previous, buildTime);
    }

    /// <returns>The catalog entry, or null when the overlay failed and nothing was published before.</returns>
    public OverlayInfo? PublishOverlay(
        string overlayId, OverlayBuildOutput? output, IssueLog issues, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime) =>
        _overlays.Publish(overlayId, output, issues, geography, previous, buildTime);

    /// <inheritdoc cref="CatalogPublisher.Publish"/>
    public bool PublishCatalog(PublishedCatalog catalog, IReadOnlySet<(string Kind, string Id)>? retired = null, IssueLog? issues = null) =>
        _catalog.Publish(catalog, retired, issues);

    /// <inheritdoc cref="FormerFolders.Delete"/>
    public IReadOnlyList<string> DeleteFormerFolders(PublishedCatalog catalog) => _former.Delete(catalog);

    /// <inheritdoc cref="BuildReportFiles.Write"/>
    public void PublishReport(BuildReport report) => _report.Write(report);

    /// <summary>
    /// A country's level id → its name in the catalog ("County"), for the credits' notes on computed levels. Empty for a
    /// country without a pack: the notes then name the level ids.
    /// </summary>
    public IReadOnlyDictionary<string, string> LevelNames(string countryCode) =>
        _levelNames.GetValueOrDefault(countryCode) ?? new Dictionary<string, string>();

    /// <inheritdoc cref="ObservationFlags.Describe"/>
    public static IReadOnlyList<ObservationFlag>? DescribeFlags(
        IReadOnlyList<Observation> observations,
        IReadOnlyDictionary<string, string>? labels,
        IssueLog issues,
        IReadOnlyCollection<string>? seriesBreaks = null,
        IReadOnlyCollection<string>? coverageGaps = null) =>
        ObservationFlags.Describe(observations, labels, issues, seriesBreaks, coverageGaps);

    /// <inheritdoc cref="IndicatorChecks.Validate"/>
    public static void ValidateIndicators(DatasetDraft draft) => IndicatorChecks.Validate(draft);

    /// <inheritdoc cref="OverlayStyleChecks.Validate"/>
    public static void ValidateStyle(OverlayDraft draft) => OverlayStyleChecks.Validate(draft);
}
