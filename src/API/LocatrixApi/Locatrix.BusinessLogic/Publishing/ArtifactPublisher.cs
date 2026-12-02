using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Publishing;

/// <summary>Outcome of a dataset builder that the publisher turns into artifacts.</summary>
public sealed record DatasetResult(string DatasetId, DatasetBuildOutput? Output, IssueLog Issues);

/// <summary>
/// Turns build results into the published artifact contract (ADR-0009) and writes it through
/// <see cref="IArtifactStore"/> (the web app's public data folder). Never deletes a previously published dataset
/// because of a failed build: it is kept and marked "stale".
/// </summary>
public sealed class ArtifactPublisher(IArtifactStore store)
{
    private static readonly JsonSerializerOptions Indented = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    public PublishedCatalog? ReadPreviousCatalog() =>
        store.Read("catalog.json") is { } bytes ? JsonSerializer.Deserialize<PublishedCatalog>(bytes, Indented) : null;

    public BuildReport? ReadPreviousReport() =>
        store.Read("build-report.json") is { } bytes ? JsonSerializer.Deserialize<BuildReport>(bytes, Indented) : null;

    /// <summary>Whether an artifact was published before (by this build or an earlier one).</summary>
    public bool Exists(string relativePath) => store.Exists(relativePath);

    /// <summary>Reads the observations a catalog entry points to (rows of [indicator, geo, period, value]).</summary>
    public IReadOnlyList<Observation> ReadObservations(DatasetInfo dataset)
    {
        var bytes = store.Read(dataset.ObservationsPath)
            ?? throw new FileNotFoundException($"Published observations not found: {dataset.ObservationsPath}");
        using var doc = JsonDocument.Parse(bytes);
        return ParseObservations(doc.RootElement);
    }

    public static List<Observation> ParseObservations(JsonElement artifact)
    {
        var columns = artifact.GetProperty("columns").EnumerateArray().Select(c => c.GetString()).ToList();
        if (!columns.SequenceEqual(["indicator", "geo", "period", "value"]))
        {
            throw new InvalidDataException($"Unexpected observation columns: {string.Join(", ", columns)}");
        }

        return artifact.GetProperty("rows").EnumerateArray()
            .Select(r => new Observation(r[0].GetString()!, r[1].GetString()!, r[2].GetString()!, r[3].GetDouble()))
            .ToList();
    }

    public void PublishGeography(GeographyReference geography)
    {
        var artifact = new GeographyArtifact(geography.CountryCode, geography.Edition, geography.SourceUrl, geography.Entities);
        Write(Path.Combine("geo", geography.CountryCode, "entities.json"), JsonSerializer.SerializeToUtf8Bytes(artifact, Compact));
    }

    public string PublishBoundaries(string countryCode, BoundaryArtifact boundaries)
    {
        var relative = $"geo/{countryCode}/boundaries-{boundaries.Level}.geojson";
        Write(relative, boundaries.GeoJson);
        return relative;
    }

    /// <returns>The catalog entry, or null when the dataset failed and nothing was published before.</returns>
    public DatasetInfo? PublishDataset(DatasetResult result, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        var previousEntry = previous?.Datasets.FirstOrDefault(d => d.Id == result.DatasetId);
        if (result.Output is null || result.Output.Observations.Count == 0)
        {
            return previousEntry is null ? null : previousEntry with { Status = DatasetStatus.Stale };
        }

        var draft = result.Output.Dataset;
        ValidateIndicators(draft);
        var observations = Deduplicate(result.Output.Observations, result.Issues);

        var rows = observations.Select(o => new object[] { o.IndicatorId, o.GeoId, o.Period, o.Value }).ToList();
        var hash = Convert.ToHexStringLower(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(rows, Compact)))[..8];
        var version = previousEntry?.Version.EndsWith(hash, StringComparison.Ordinal) == true
            ? previousEntry.Version
            : $"{buildTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}-{hash}";

        var relative = $"datasets/{draft.Id}/observations.json";
        var payload = new { datasetId = draft.Id, version, columns = new[] { "indicator", "geo", "period", "value" }, rows };
        Write(relative, JsonSerializer.SerializeToUtf8Bytes(payload, Compact));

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
            new Provenance(draft.SourceUrls.Distinct().Take(20).ToList(), draft.RetrievedAt, draft.SourceUpdatedAt,
                geography.Edition,
                draft.SourceUrls.Count > 20 ? [.. draft.Notes, $"{draft.SourceUrls.Count} source files in total; first 20 listed."] : draft.Notes));
    }

    /// <returns>The catalog entry, or null when the overlay failed and nothing was published before.</returns>
    public OverlayInfo? PublishOverlay(
        string overlayId, OverlayBuildOutput? output, IssueLog issues, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        var previousEntry = previous?.Overlays?.FirstOrDefault(o => o.Id == overlayId);
        if (output is null || output.Features.Count == 0 || issues.HasErrors)
        {
            return previousEntry is null ? null : previousEntry with { Status = DatasetStatus.Stale };
        }

        var duplicates = output.Features.GroupBy(f => f.Id, StringComparer.Ordinal).Where(g => g.Count() > 1).Select(g => g.Key).ToList();
        if (duplicates.Count > 0)
        {
            throw new InvalidDataException($"Overlay {overlayId} has duplicate feature ids: {string.Join(", ", duplicates.Take(10))}");
        }

        var draft = output.Overlay;
        ValidateStyle(draft);
        var bytes = OverlayGeoJson.Write(output);
        var archive = draft.Tiles is null ? null : OverlayTiling.Archive(output);
        var hash = Convert.ToHexStringLower(SHA256.HashData([.. bytes, .. archive ?? []]))[..8];
        var version = previousEntry?.Version.EndsWith(hash, StringComparison.Ordinal) == true
            ? previousEntry.Version
            : $"{buildTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}-{hash}";

        var relative = $"overlays/{draft.Id}/features.geojson";
        Write(relative, bytes);
        issues.Info("overlay.size", $"{output.Features.Count} features, {bytes.Length / 1024} KB.");
        OverlayTiles? tiles = null;
        if (archive is not null && draft.Tiles is { } spec)
        {
            tiles = new OverlayTiles($"overlays/{draft.Id}/tiles.pmtiles", OverlayTiling.LayerName(draft), spec.MinZoom, spec.MaxZoom);
            Write(tiles.Path, archive);
            issues.Info("overlay.tiles", $"Vector tiles, zoom {spec.MinZoom}–{spec.MaxZoom}: {archive.Length / 1024} KB.");
            if (archive.Length > OverlayTiling.WarnBytes)
            {
                issues.Warning("overlay.tiles.size",
                    $"The tile archive is {archive.Length / (1024 * 1024)} MB, above {OverlayTiling.WarnBytes / (1024 * 1024)} MB: reconsider the zooms or the hosting (ADR-0016).");
            }
        }

        return new OverlayInfo(
            draft.Id, draft.Title, draft.Description, draft.Category, geography.CountryCode, draft.Geometry, draft.SourceIds, draft.Period,
            output.Features.Count, issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published, version, relative,
            draft.Properties, draft.Style,
            new Provenance(draft.SourceUrls.Distinct().Take(20).ToList(), draft.RetrievedAt, draft.SourceUpdatedAt, geography.Edition,
                draft.SourceUrls.Count > 20 ? [.. draft.Notes, $"{draft.SourceUrls.Count} source files in total; first 20 listed."] : draft.Notes),
            tiles);
    }

    /// <summary>
    /// A direction compares a place with the national value, which only makes sense for values that do not grow with
    /// the size of the place (ADR-0015): never for counts or totals.
    /// </summary>
    public static void ValidateIndicators(DatasetDraft draft)
    {
        foreach (var indicator in draft.Indicators.Where(i => i.Direction is not null))
        {
            if (indicator.Direction is not (IndicatorDirection.HigherIsBetter or IndicatorDirection.LowerIsBetter))
            {
                throw new InvalidDataException($"{draft.Id}/{indicator.Id}: unknown direction '{indicator.Direction}'.");
            }

            if (indicator.Aggregation != Aggregation.None)
            {
                throw new InvalidDataException(
                    $"{draft.Id}/{indicator.Id}: a direction needs a rate, per-person value or share (aggregation 'none'), not '{indicator.Aggregation}'.");
            }
        }
    }

    /// <summary>
    /// Style hints must name declared properties: numbers for size and measures (the web app relies on it). Value
    /// bands belong to numbers, rise strictly, use known ratings and end with one open band. A group is never blank.
    /// </summary>
    public static void ValidateStyle(OverlayDraft draft)
    {
        foreach (var property in draft.Properties.Where(p => p.Bands is not null))
        {
            var bands = property.Bands!;
            var bounds = bands.Take(bands.Count - 1).Select(b => b.UpTo).ToList();
            if (property.Kind != OverlayPropertyKind.Number
                || bands.Count < 2
                || bands[^1].UpTo is not null
                || bounds.Any(b => b is null || !double.IsFinite(b.Value))
                || bounds.Zip(bounds.Skip(1)).Any(pair => pair.Second <= pair.First)
                || bands.Any(b => !BandRating.All.Contains(b.Rating) || string.IsNullOrWhiteSpace(b.Label)))
            {
                throw new InvalidDataException(
                    $"Overlay {draft.Id}: the bands of '{property.Id}' must be on a number, rise strictly, use the ratings {string.Join("/", BandRating.All)} and end with one open band.");
            }
        }

        if (draft.Properties.FirstOrDefault(p => p.Group is not null && string.IsNullOrWhiteSpace(p.Group)) is { } blank)
        {
            throw new InvalidDataException($"Overlay {draft.Id}: the group of '{blank.Id}' is blank.");
        }

        var kinds = draft.Properties.ToDictionary(p => p.Id, p => p.Kind, StringComparer.Ordinal);
        void Require(string? id, string role, string? kind)
        {
            if (id is null)
            {
                return;
            }

            if (!kinds.TryGetValue(id, out var actual) || (kind is not null && actual != kind))
            {
                throw new InvalidDataException(
                    $"Overlay {draft.Id}: style {role} '{id}' is not a declared {kind ?? "property"}.");
            }
        }

        if (draft.Tiles is { } spec)
        {
            if (spec.MinZoom < 0 || spec.MaxZoom > 16 || spec.MaxZoom < spec.MinZoom)
            {
                throw new InvalidDataException($"Overlay {draft.Id}: tile zooms {spec.MinZoom}–{spec.MaxZoom} must lie within 0–16 and rise.");
            }

            // The web app classes a measure from every feature's value, which a tiled overlay never downloads.
            if (draft.Style.Measures is { Count: > 0 })
            {
                throw new InvalidDataException($"Overlay {draft.Id}: a tiled overlay cannot declare measures (ADR-0016).");
            }
        }

        Require(draft.Style.ColorBy, "colorBy", null);
        Require(draft.Style.SizeBy, "sizeBy", OverlayPropertyKind.Number);
        foreach (var measure in draft.Style.Measures ?? [])
        {
            Require(measure, "measure", OverlayPropertyKind.Number);
        }
    }

    public void PublishCatalog(PublishedCatalog catalog) =>
        Write("catalog.json", JsonSerializer.SerializeToUtf8Bytes(catalog, Indented));

    public void PublishReport(BuildReport report) =>
        Write("build-report.json", JsonSerializer.SerializeToUtf8Bytes(report, Indented));

    public static CountryInfo RomaniaCountryInfo(
        GeographyReference geography,
        IReadOnlyDictionary<string, string> boundaries,
        IReadOnlyDictionary<string, string> boundarySources,
        double[]? bbox) => new(
        geography.CountryCode, "Romania", geography.Edition,
        [
            new GeoLevelInfo(GeoLevels.Country, "Country", false),
            new GeoLevelInfo(GeoLevels.Nuts3, "County", boundaries.ContainsKey(GeoLevels.Nuts3)),
            new GeoLevelInfo(GeoLevels.Lau, "Municipality (UAT)", boundaries.ContainsKey(GeoLevels.Lau)),
        ],
        $"geo/{geography.CountryCode}/entities.json", boundaries, boundarySources, bbox);

    public static IReadOnlyList<SourceInfo> Sources => SourceRegistry.All;

    private static List<Observation> Deduplicate(IReadOnlyList<Observation> observations, IssueLog issues)
    {
        var result = new List<Observation>(observations.Count);
        var seen = new HashSet<(string, string, string)>();
        foreach (var o in observations
                     .OrderBy(o => o.IndicatorId, StringComparer.Ordinal)
                     .ThenBy(o => o.GeoId, StringComparer.Ordinal)
                     .ThenBy(o => o.Period, StringComparer.Ordinal))
        {
            if (!seen.Add((o.IndicatorId, o.GeoId, o.Period)))
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"Duplicate observation {o.IndicatorId}/{o.GeoId}/{o.Period}; first kept.");
                continue;
            }

            result.Add(o);
        }

        return result;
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

    private void Write(string relativePath, byte[] bytes) => store.Write(relativePath, bytes);
}
