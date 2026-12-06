using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries;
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
/// <param name="countries">The country packs, for the names of their levels in the credits (ADR-0032).</param>
public sealed class ArtifactPublisher(IArtifactStore store, IEnumerable<ICountryPack>? countries = null)
{
    private readonly IReadOnlyDictionary<string, IReadOnlyDictionary<string, string>> _levelNames =
        (countries ?? []).DistinctBy(c => c.Code, StringComparer.Ordinal)
            .ToDictionary(c => c.Code, CountryPacks.LevelNames, StringComparer.Ordinal);

    private static readonly JsonSerializerOptions Indented = new(JsonSerializerDefaults.Web) { WriteIndented = true };
    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    /// <summary>The published catalog as one (its core, details and texts files, ADR-0044); null when there is none.</summary>
    public PublishedCatalog? ReadPreviousCatalog() => CatalogFiles.Read(store.Read, store.List);

    /// <summary>
    /// The previous build report with each step's source files put back from <c>build-inputs.json</c> (ADR-0038,
    /// 2026-12-04 amendment); null when there is none.
    /// </summary>
    public BuildReport? ReadPreviousReport() =>
        store.Read("build-report.json") is { } bytes && JsonSerializer.Deserialize<BuildReport>(bytes, Indented) is { } report
            ? PublishedBuildInputs.Merge(report, PublishedBuildInputs.Parse(store.Read(PublishedBuildInputs.FileName)))
            : null;

    /// <summary>Whether an artifact was published before (by this build or an earlier one).</summary>
    public bool Exists(string relativePath) => store.Exists(relativePath);

    /// <summary>A published file's bytes (an overlay's GeoJSON or tiles, read by a point count, ADR-0045); null when absent.</summary>
    public byte[]? ReadArtifact(string relativePath) => store.Read(relativePath);

    /// <summary>
    /// Reads the observations a catalog entry points to (rows of [indicator, geo, period, value(, flag)]), from one file
    /// or, for a dataset published in parts, from every part its manifest lists (ADR-0009, 2026-12-03 amendment).
    /// </summary>
    public IReadOnlyList<Observation> ReadObservations(DatasetInfo dataset)
    {
        using var doc = JsonDocument.Parse(ReadRequired(dataset.ObservationsPath));
        if (!doc.RootElement.TryGetProperty("parts", out var parts))
        {
            return ParseObservations(doc.RootElement);
        }

        var observations = new List<Observation>();
        foreach (var part in parts.EnumerateArray())
        {
            using var partDoc = JsonDocument.Parse(ReadRequired(part.GetProperty("path").GetString()!));
            observations.AddRange(ParseObservations(partDoc.RootElement));
        }

        return observations;
    }

    /// <summary>
    /// Why a kept dataset's published files cannot stay as they are (ADR-0038), or null when they can: its observations
    /// file must be whole JSON naming the entry's dataset and version, and every yearly file its manifest lists must
    /// exist. The yearly files are not read: that would read most of the published data on every plain build. Files are
    /// written whole (a temporary file, then a rename), and the PublishedData test reads every published file.
    /// </summary>
    public string? PublishedProblem(DatasetInfo dataset)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        var path = dataset.ObservationsPath;
        if (store.Read(path) is not { } bytes)
        {
            return $"published file missing: {path}";
        }

        string? id = null;
        string? version = null;
        var parts = new List<string>();
        try
        {
            var reader = new Utf8JsonReader(bytes, isFinalBlock: true, state: default);
            if (!reader.Read() || reader.TokenType != JsonTokenType.StartObject)
            {
                return $"published file unreadable (not a JSON object): {path}";
            }

            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
            {
                var name = reader.GetString();
                reader.Read();
                switch (name)
                {
                    case "datasetId" when reader.TokenType == JsonTokenType.String:
                        id = reader.GetString();
                        break;
                    case "version" when reader.TokenType == JsonTokenType.String:
                        version = reader.GetString();
                        break;
                    case "parts" when reader.TokenType == JsonTokenType.StartArray:
                        while (reader.Read() && reader.TokenType == JsonTokenType.StartObject)
                        {
                            while (reader.Read() && reader.TokenType == JsonTokenType.PropertyName)
                            {
                                var partName = reader.GetString();
                                reader.Read();
                                if (partName == "path" && reader.TokenType == JsonTokenType.String)
                                {
                                    parts.Add(reader.GetString()!);
                                }
                                else
                                {
                                    reader.Skip();
                                }
                            }
                        }

                        break;
                    default:
                        reader.Skip();
                        break;
                }
            }

            // Whole: the object closed and nothing follows it (a cut file fails above or here).
            if (reader.TokenType != JsonTokenType.EndObject || reader.Read())
            {
                return $"published file unreadable (not one whole JSON object): {path}";
            }
        }
        catch (JsonException)
        {
            return $"published file unreadable (cut short or not JSON): {path}";
        }

        if (id != dataset.Id || version != dataset.Version)
        {
            return $"published file is not the catalog's: {path} has {id ?? "no id"} version {version ?? "none"}, the catalog {dataset.Id} version {dataset.Version}";
        }

        return parts.FirstOrDefault(p => !store.Exists(p)) is { } missing ? $"published yearly file missing: {missing}" : null;
    }

    private byte[] ReadRequired(string relativePath) =>
        store.Read(relativePath) ?? throw new FileNotFoundException($"Published observations not found: {relativePath}");

    /// <summary>
    /// An observations file larger than this is published as one file per year plus a manifest (ADR-0009, 2026-12-03
    /// amendment), so no single download or git object grows with every year a source adds.
    /// </summary>
    public const int SplitBytes = 5 * 1024 * 1024;

    /// <summary>
    /// Parses an observations artifact. The <c>flag</c> column is optional (ADR-0009, 2026-12-02 amendment): artifacts
    /// published before it, and datasets whose source sets no flags, have four columns.
    /// </summary>
    public static List<Observation> ParseObservations(JsonElement artifact)
    {
        var columns = artifact.GetProperty("columns").EnumerateArray().Select(c => c.GetString()).ToList();
        if (!columns.SequenceEqual(Columns) && !columns.SequenceEqual(FlaggedColumns))
        {
            throw new InvalidDataException($"Unexpected observation columns: {string.Join(", ", columns)}");
        }

        return artifact.GetProperty("rows").EnumerateArray()
            .Select(r => new Observation(r[0].GetString()!, r[1].GetString()!, r[2].GetString()!, r[3].GetDouble(),
                r.GetArrayLength() > 4 && r[4].ValueKind == JsonValueKind.String ? r[4].GetString() : null))
            .ToList();
    }

    private static readonly string[] Columns = ["indicator", "geo", "period", "value"];
    private static readonly string[] FlaggedColumns = [.. Columns, "flag"];

    /// <summary>Writes <c>geo/&lt;CC&gt;/entities.json</c>, its credits after the ids (ADR-0025 amendment).</summary>
    /// <param name="issues">Gets a warning for a register source the registry does not have.</param>
    public void PublishGeography(GeographyReference geography, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(geography);
        var credits = PublishedCredits.ForGeography(geography, Sources, issues);
        var artifact = new GeographyArtifact(
            geography.CountryCode, geography.Edition, geography.SourceUrl,
            credits.Attribution, credits.Licence, credits.Sources, credits.Contents, credits.Disclaimer,
            geography.Entities);
        Write(Path.Combine("geo", geography.CountryCode, "entities.json"), JsonSerializer.SerializeToUtf8Bytes(artifact, Compact));
    }

    /// <summary>Writes a boundary level's GeoJSON with its credits between <c>type</c> and <c>features</c> (ADR-0025 amendment).</summary>
    /// <param name="issues">Gets a warning for a source the registry does not have.</param>
    public string PublishBoundaries(string countryCode, BoundaryArtifact boundaries, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(boundaries);
        var relative = $"geo/{countryCode}/boundaries-{boundaries.Level}.geojson";
        var credits = PublishedCredits.ForBoundaries(
            boundaries.Level, LevelNames(countryCode).GetValueOrDefault(boundaries.Level, boundaries.Level), boundaries.SourceId, Sources, issues);
        Write(relative, BoundaryCredits.Add(boundaries.GeoJson, credits, Compact));
        return relative;
    }

    /// <summary>
    /// Writes a boundary level's vector tiles and bounds file next to its GeoJSON (ADR-0016, 2026-12-02 amendment). The
    /// archive's size goes to the build report; above <see cref="OverlayTiling.WarnBytes"/> it is a warning.
    /// </summary>
    public BoundaryTiles PublishBoundaryTiles(string countryCode, string level, BoundaryTileArchive tiles, IssueLog issues)
    {
        var entry = new BoundaryTiles(
            $"geo/{countryCode}/boundaries-{level}.pmtiles", tiles.Layer, tiles.MinZoom, tiles.MaxZoom, $"geo/{countryCode}/bounds-{level}.json");
        Write(entry.Path, tiles.Archive);
        Write(entry.BoundsPath, tiles.Bounds);
        if (tiles.Archive.Length > OverlayTiling.WarnBytes)
        {
            issues.Warning("geo.tiles.size",
                $"The {level} tile archive is {tiles.Archive.Length / (1024 * 1024)} MB, above {OverlayTiling.WarnBytes / (1024 * 1024)} MB: reconsider the zooms or the hosting (ADR-0016).");
        }

        return entry;
    }

    /// <returns>The catalog entry, or null when the dataset failed and nothing was published before.</returns>
    public DatasetInfo? PublishDataset(DatasetResult result, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        var previousEntry = previous?.Datasets.FirstOrDefault(d => d.Id == result.DatasetId);
        if (result.Output is null)
        {
            return previousEntry is null ? null : previousEntry with { Status = DatasetStatus.Stale };
        }

        // JSON has no NaN or ±Infinity: such a value is never published, and never silently (BE-02).
        var finite = Finite(result.Output.Observations, result.Issues);
        if (finite.Count == 0)
        {
            result.Issues.Error(BuildEmpty, previousEntry is null
                ? "The builder returned no observations to publish; nothing was published."
                : "The builder returned no observations to publish; the previous version is kept.");
            return previousEntry is null ? null : previousEntry with { Status = DatasetStatus.Stale };
        }

        var draft = result.Output.Dataset;
        ValidateIndicators(draft);
        var observations = Deduplicate(finite, result.Issues);

        // The flag column is written only when a value has a flag, so unflagged datasets keep their bytes and versions.
        var flagged = observations.Any(o => o.Flag is not null);
        var rows = observations
            .Select(o => flagged
                ? new object?[] { o.IndicatorId, o.GeoId, o.Period, o.Value, o.Flag }
                : new object?[] { o.IndicatorId, o.GeoId, o.Period, o.Value })
            .ToList();
        // Credits as top-level members (ADR-0025, 2026-12-04 amendment). They are part of the hashed content: a changed
        // source, licence or note changes the files, so it changes the version; an unchanged rebuild keeps both.
        var credits = PublishedCredits.ForDataset(draft, Sources, LevelNames(geography.CountryCode), result.Issues);
        var hash = ContentHash(credits, rows);
        var version = previousEntry?.Version.EndsWith(hash, StringComparison.Ordinal) == true
            ? previousEntry.Version
            : $"{buildTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}-{hash}";

        var relative = $"datasets/{draft.Id}/observations.json";
        var columns = flagged ? FlaggedColumns : Columns;
        var single = ArtifactJson.Write(Compact, [("datasetId", draft.Id), ("version", version)], credits, [("columns", columns), ("rows", rows)]);
        var partsFolder = $"datasets/{draft.Id}/years";
        if (single.Length <= SplitBytes)
        {
            Write(relative, single);
            RemoveStaleParts(partsFolder, keep: []);
        }
        else
        {
            var parts = PublishParts(draft, credits, observations, rows, columns, partsFolder);
            var coverage = Coverage(observations, geography);
            var earlier = Earlier(observations);
            Write(relative, ArtifactJson.Write(Compact, [("datasetId", draft.Id), ("version", version)], credits,
                [("columns", columns), ("parts", parts), ("coverage", coverage), ("earlier", earlier)]));
            result.Issues.Info(IssueCodes.ObservationsSplit,
                $"{single.Length / (1024 * 1024)} MB of observations published as {parts.Count} yearly files (above {SplitBytes / (1024 * 1024)} MB).");
        }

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
                draft.SourceUrls.Count > 20 ? [.. draft.Notes, $"{draft.SourceUrls.Count} source files in total; first 20 listed."] : draft.Notes),
            DescribeFlags(observations, draft.FlagLabels, result.Issues, draft.SeriesBreakFlags, draft.CoverageGapFlags),
            draft.Licence);
    }

    /// <summary>
    /// Writes one observations file per year (every period starts with its four-digit year), without the dataset's
    /// version, so a year whose rows and credits did not change keeps its bytes. Rows keep their order (indicator, geo, period).
    /// </summary>
    private List<ObservationPart> PublishParts(
        DatasetDraft draft, ArtifactCredits credits, List<Observation> observations, List<object?[]> rows, string[] columns, string folder)
    {
        var parts = new List<ObservationPart>();
        var byYear = observations
            .Select((o, i) => (Year: YearOf(o.Period, draft.Id), Row: rows[i]))
            .GroupBy(x => x.Year, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal);
        foreach (var year in byYear)
        {
            var path = $"{folder}/{year.Key}.json";
            var yearRows = year.Select(x => x.Row).ToList();
            // Each part carries the dataset's credits too: a file passed on alone still names its sources.
            var bytes = ArtifactJson.Write(Compact, [("datasetId", draft.Id), ("year", year.Key)], credits, [("columns", columns), ("rows", yearRows)]);
            Write(path, bytes);
            parts.Add(new ObservationPart(year.Key, path, yearRows.Count, Convert.ToHexStringLower(SHA256.HashData(bytes))[..8]));
        }

        RemoveStaleParts(folder, keep: [.. parts.Select(p => p.Path)]);
        return parts;
    }

    /// <summary>
    /// For a dataset published in parts: each indicator's periods with at least one value, per geographic level, so a
    /// view can list the periods it may show and then load only the years it needs (ADR-0009, 2026-12-03 amendment).
    /// </summary>
    public static SortedDictionary<string, SortedDictionary<string, List<string>>> Coverage(
        IEnumerable<Observation> observations, GeographyReference geography)
    {
        var coverage = new SortedDictionary<string, SortedDictionary<string, List<string>>>(StringComparer.Ordinal);
        foreach (var byIndicator in observations.GroupBy(o => o.IndicatorId, StringComparer.Ordinal))
        {
            var byLevel = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var level in byIndicator.GroupBy(o => geography.Matcher.ById(o.GeoId)?.Level))
            {
                if (level.Key is null)
                {
                    continue;
                }

                byLevel[level.Key] = [.. level.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal)];
            }

            coverage[byIndicator.Key] = byLevel;
        }

        return coverage;
    }

    /// <summary>
    /// For a dataset published in parts: per indicator, the places whose last row is in a year before the indicator's
    /// last year, grouped by that year. Every other place with a row has its last one in the indicator's last year, so
    /// a place's profile loads the years of its latest values in one go (ADR-0009, 2026-12-03 amendment).
    /// </summary>
    public static SortedDictionary<string, SortedDictionary<string, List<string>>> Earlier(IEnumerable<Observation> observations)
    {
        var earlier = new SortedDictionary<string, SortedDictionary<string, List<string>>>(StringComparer.Ordinal);
        foreach (var byIndicator in observations.GroupBy(o => o.IndicatorId, StringComparer.Ordinal))
        {
            var lastYearOf = byIndicator
                .GroupBy(o => o.GeoId, StringComparer.Ordinal)
                .ToDictionary(g => g.Key, g => g.Select(o => o.Period[..4]).Max(StringComparer.Ordinal)!, StringComparer.Ordinal);
            var last = lastYearOf.Values.Max(StringComparer.Ordinal)!;
            var byYear = new SortedDictionary<string, List<string>>(StringComparer.Ordinal);
            foreach (var (geoId, year) in lastYearOf.Where(p => p.Value != last).OrderBy(p => p.Key, StringComparer.Ordinal))
            {
                if (!byYear.TryGetValue(year, out var places))
                {
                    byYear[year] = places = [];
                }

                places.Add(geoId);
            }

            if (byYear.Count > 0)
            {
                earlier[byIndicator.Key] = byYear;
            }
        }

        return earlier;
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

    /// <summary>
    /// The status flags the published values carry, each with the source's label and a count (ADR-0009 amendment).
    /// A code the source did not describe is published bare and reported, never dropped. Null when no value has a flag.
    /// A code in <paramref name="seriesBreaks"/> (the source's code for a break in the time series) is marked as such,
    /// and so is a code in <paramref name="coverageGaps"/> ("none recorded" where coverage is incomplete, ADR-0027).
    /// </summary>
    public static IReadOnlyList<ObservationFlag>? DescribeFlags(
        IReadOnlyList<Observation> observations,
        IReadOnlyDictionary<string, string>? labels,
        IssueLog issues,
        IReadOnlyCollection<string>? seriesBreaks = null,
        IReadOnlyCollection<string>? coverageGaps = null)
    {
        var flags = observations
            .Where(o => o.Flag is not null)
            .GroupBy(o => o.Flag!, StringComparer.Ordinal)
            .OrderBy(g => g.Key, StringComparer.Ordinal)
            .Select(g => new ObservationFlag(
                g.Key, labels?.GetValueOrDefault(g.Key), g.Count(),
                seriesBreaks?.Contains(g.Key, StringComparer.Ordinal) == true ? true : null,
                coverageGaps?.Contains(g.Key, StringComparer.Ordinal) == true ? true : null))
            .ToList();
        foreach (var unknown in flags.Where(f => string.IsNullOrWhiteSpace(f.Label)))
        {
            issues.Warning(IssueCodes.SourceFlagUnknown,
                $"{unknown.Count} values carry the status flag '{unknown.Code}', which the source does not describe; published with the code only.");
        }

        return flags.Count > 0 ? flags : null;
    }

    /// <returns>The catalog entry, or null when the overlay failed and nothing was published before.</returns>
    public OverlayInfo? PublishOverlay(
        string overlayId, OverlayBuildOutput? output, IssueLog issues, GeographyReference geography, PublishedCatalog? previous, DateTimeOffset buildTime)
    {
        var previousEntry = previous?.Overlays?.FirstOrDefault(o => o.Id == overlayId);
        if (output is not null && output.Features.Count == 0)
        {
            issues.Error(BuildEmpty, previousEntry is null
                ? "The builder returned no features to publish; nothing was published."
                : "The builder returned no features to publish; the previous version is kept.");
        }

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
        // Credits as RFC 7946 foreign members (ADR-0025, 2026-12-04 amendment); hashed with the rest of the file.
        var bytes = OverlayGeoJson.Write(output, PublishedCredits.ForOverlay(draft, Sources, issues));
        var archive = draft.Tiles is null ? null : output.Archive ?? OverlayTiling.Archive(output);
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
            output.FeatureCount ?? output.Features.Count, issues.HasWarnings ? DatasetStatus.Partial : DatasetStatus.Published, version, relative,
            draft.Properties, draft.Style,
            new Provenance(draft.SourceUrls.Distinct().Take(20).ToList(), draft.RetrievedAt, draft.SourceUpdatedAt, geography.Edition,
                draft.SourceUrls.Count > 20 ? [.. draft.Notes, $"{draft.SourceUrls.Count} source files in total; first 20 listed."] : draft.Notes),
            tiles,
            draft.Licence,
            draft.Time);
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

        ValidateConcepts(draft);
        foreach (var indicator in draft.Indicators.Where(i => i.Reference is not null))
        {
            ValidateReference(draft.Id, indicator);
        }
    }

    /// <summary>
    /// Concepts (ADR-0057): known ones only, at most one indicator per concept in a dataset. The web app divides by
    /// them, so a population is a count of persons and an area is in km², both summed up the levels and observed (a
    /// modelled value is never a denominator).
    /// </summary>
    public static void ValidateConcepts(DatasetDraft draft)
    {
        foreach (var indicator in draft.Indicators.Where(i => i.Concept is not null))
        {
            var unit = indicator.Concept switch
            {
                IndicatorConcept.PopulationResident or IndicatorConcept.PopulationDomicile => "persons",
                IndicatorConcept.AreaKm2 => "km²",
                _ => throw new InvalidDataException($"{draft.Id}/{indicator.Id}: unknown concept '{indicator.Concept}'."),
            };
            string? problem =
                indicator.Unit != unit ? $"concept '{indicator.Concept}' needs unit '{unit}', not '{indicator.Unit}'"
                : indicator.Aggregation != Aggregation.Sum ? $"concept '{indicator.Concept}' needs aggregation 'sum'"
                : indicator.Kind == IndicatorKind.Modelled ? $"concept '{indicator.Concept}' cannot be modelled"
                : null;
            if (problem is not null)
            {
                throw new InvalidDataException($"{draft.Id}/{indicator.Id}: {problem}.");
            }
        }

        var repeated = draft.Indicators.Where(i => i.Concept is not null).GroupBy(i => i.Concept).FirstOrDefault(g => g.Count() > 1);
        if (repeated is not null)
        {
            throw new InvalidDataException($"{draft.Id}: concept '{repeated.Key}' on more than one indicator ({string.Join(", ", repeated.Select(i => i.Id))}).");
        }
    }

    /// <summary>
    /// A cited reference (ADR-0057) needs a direction (which side of it is better), aggregation none, a finite value,
    /// texts and an absolute https URL. A value in a percent unit lies in 0–100 (a target is never a share above the
    /// whole), and a year in force is a plausible calendar year: both catch a target typed in the wrong unit or field.
    /// </summary>
    public static void ValidateReference(string datasetId, IndicatorDefinition indicator)
    {
        var reference = indicator.Reference!;
        string? problem =
            indicator.Direction is null ? "a cited reference needs a direction"
            : indicator.Aggregation != Aggregation.None ? "a cited reference needs aggregation 'none'"
            : !double.IsFinite(reference.Value) ? "the reference value is not a finite number"
            : string.IsNullOrWhiteSpace(reference.Label) || string.IsNullOrWhiteSpace(reference.Citation) ? "the reference needs a label and a citation"
            : !Uri.TryCreate(reference.Url, UriKind.Absolute, out var url) || url.Scheme != Uri.UriSchemeHttps || string.IsNullOrEmpty(url.Host)
                ? "the reference URL must be an absolute https URL"
            : IsPercentUnit(indicator.Unit) && reference.Value is < 0 or > 100 ? $"the reference {reference.Value} is not a percentage (0–100) like the unit '{indicator.Unit}'"
            : reference.InForceFrom is < 1900 or > 2100 ? $"the reference's year in force {reference.InForceFrom} is not a calendar year (1900–2100)"
            : null;
        if (problem is not null)
        {
            throw new InvalidDataException($"{datasetId}/{indicator.Id}: {problem}.");
        }
    }

    /// <summary>A share of a whole: "%", "percent", "% of GDP", "% of area".</summary>
    private static bool IsPercentUnit(string unit) =>
        unit is "%" or "percent" || unit.StartsWith("% ", StringComparison.Ordinal);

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

        // Severity ranks categories from less to more severe (1–3), for every category or none.
        var categories = draft.Style.Categories ?? [];
        if (categories.Any(c => c.Severity is not null)
            && (categories.Any(c => c.Severity is not (>= 1 and <= 3)) || draft.Style.ColorBy is null))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: category severities must be 1–3 on every category of a colorBy property.");
        }

        // Ordered classes are neutral (no severity) and need categories to order.
        if (draft.Style.Ordered is not null
            && (draft.Style.Ordered != true || draft.Style.ColorBy is null || categories.Count == 0 || categories.Any(c => c.Severity is not null)))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: ordered must be true, on the categories of a colorBy property, without severities.");
        }

        // A hue is for neutral categories or a single colour: never over a severity ranking or ordered classes.
        if (draft.Style.Hue is { } hue
            && (!OverlayHue.All.Contains(hue) || draft.Style.Ordered is not null || categories.Any(c => c.Severity is not null)))
        {
            throw new InvalidDataException($"Overlay {draft.Id}: hue '{hue}' must be one of {string.Join(", ", OverlayHue.All)}, without ordered classes or severities.");
        }

        Require(draft.Style.ColorBy, "colorBy", null);
        Require(draft.Style.SizeBy, "sizeBy", OverlayPropertyKind.Number);
        // Overlays by year (ADR-0045): a declared date property at a known resolution.
        if (draft.Time is { } time)
        {
            if (!OverlayTimeResolution.All.Contains(time.Resolution))
            {
                throw new InvalidDataException($"Overlay {draft.Id}: time resolution '{time.Resolution}' must be one of {string.Join(", ", OverlayTimeResolution.All)}.");
            }

            Require(time.Property, "time property", OverlayPropertyKind.Date);
        }

        foreach (var measure in draft.Style.Measures ?? [])
        {
            Require(measure, "measure", OverlayPropertyKind.Number);
        }
    }

    /// <summary>
    /// Writes the catalog's files (<see cref="CatalogFiles"/>, ADR-0044) and its changelog entries. A catalog whose files
    /// all equal the ones on disk apart from <c>generatedAt</c> (every step kept or rebuilt to the same files, ADR-0038)
    /// keeps the files' bytes, their time included: <c>generatedAt</c> says when the catalog's content last changed.
    /// Otherwise every file is written with the new time, and a texts or descriptions file the catalog no longer has (a
    /// language or a dataset gone) is deleted, so the files on disk are always of one build.
    /// </summary>
    /// <param name="retired">Catalog entries whose builder no longer exists: they stay, and the changelog reports each as removed once.</param>
    /// <returns>Whether the catalog's files were written.</returns>
    public bool PublishCatalog(PublishedCatalog catalog, IReadOnlySet<(string Kind, string Id)>? retired = null)
    {
        ArgumentNullException.ThrowIfNull(catalog);
        var previous = ReadPreviousCatalog();
        // The changelog compares with the catalog still on disk, so it goes first (ADR-0034, 2026-12-04 amendment).
        var changelog = PublishedChangelog.UpdateFile(store.Read(PublishedChangelog.FileName), previous, catalog, retired);
        if (changelog is not null)
        {
            Write(PublishedChangelog.FileName, changelog);
        }

        var stale = store.List(CatalogFiles.TextsFolder).Concat(store.List(CatalogFiles.DescriptionsFolder))
            .Where(p => p.EndsWith(".json", StringComparison.Ordinal)).ToHashSet(StringComparer.Ordinal);
        if (previous is not null && store.Exists(PublishedChangelog.FileName)
            && CatalogFiles.Serialize(catalog with { GeneratedAt = previous.GeneratedAt }) is var same
            && same.Count == stale.Count + 2
            && same.All(f => store.Read(f.Path) is { } stored && stored.AsSpan().SequenceEqual(f.Bytes)))
        {
            return false;
        }

        foreach (var (path, bytes) in CatalogFiles.Serialize(catalog))
        {
            Write(path, bytes);
            stale.Remove(path);
        }

        foreach (var path in stale)
        {
            store.Delete(path);
        }

        return true;
    }

    /// <summary>
    /// Writes the build report without the steps' source file lists, and the lists to <c>build-inputs.json</c> next to it
    /// (ADR-0038, 2026-12-04 amendment). The sidecar goes first, so a report never names fingerprints whose lists are not
    /// written yet.
    /// </summary>
    public void PublishReport(BuildReport report)
    {
        var (published, inputs) = PublishedBuildInputs.Split(report);
        Write(PublishedBuildInputs.FileName, PublishedBuildInputs.Serialize(inputs));
        Write("build-report.json", JsonSerializer.SerializeToUtf8Bytes(published, Indented));
    }

    public static IReadOnlyList<SourceInfo> Sources => SourceRegistry.All;

    /// <summary>
    /// A country's level id → its name in the catalog ("County"), for the credits' notes on computed levels. Empty for a
    /// country without a pack: the notes then name the level ids.
    /// </summary>
    public IReadOnlyDictionary<string, string> LevelNames(string countryCode) =>
        _levelNames.GetValueOrDefault(countryCode) ?? new Dictionary<string, string>();

    /// <summary>
    /// The version's hash: the first 8 hex digits of the SHA-256 of the credits and then the rows, each as compact JSON
    /// (ADR-0009; credits since the ADR-0025 amendment of 2026-12-04). How the rows are split into files plays no part.
    /// </summary>
    public static string ContentHash(ArtifactCredits credits, IReadOnlyList<object?[]> rows)
    {
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        sha.AppendData(JsonSerializer.SerializeToUtf8Bytes(credits, Compact));
        sha.AppendData(JsonSerializer.SerializeToUtf8Bytes(rows, Compact));
        return Convert.ToHexStringLower(sha.GetHashAndReset())[..8];
    }

    /// <summary>A builder returned no observations (or no overlay features) to publish: an error, so the report says why.</summary>
    public const string BuildEmpty = "build.empty";

    /// <summary>Values that are not finite numbers (NaN, ±Infinity) were dropped before publishing: an error.</summary>
    public const string ObservationNonFinite = "observation.non-finite";

    /// <summary>How many dropped values an <see cref="ObservationNonFinite"/> issue names.</summary>
    private const int NonFiniteExamples = 5;

    /// <summary>The observations with a finite value; the others are dropped with one error that counts them and names a few.</summary>
    private static IReadOnlyList<Observation> Finite(IReadOnlyList<Observation> observations, IssueLog issues)
    {
        var dropped = observations.Where(o => !double.IsFinite(o.Value)).ToList();
        if (dropped.Count == 0)
        {
            return observations;
        }

        var examples = dropped.Take(NonFiniteExamples)
            .Select(o => $"{o.IndicatorId}/{o.GeoId}/{o.Period} = {o.Value.ToString(CultureInfo.InvariantCulture)}");
        issues.Error(ObservationNonFinite,
            $"{dropped.Count} value(s) are not finite numbers (NaN or ±Infinity) and were not published, e.g. {string.Join(", ", examples)}.");
        return [.. observations.Where(o => double.IsFinite(o.Value))];
    }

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
