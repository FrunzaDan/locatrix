using System.Globalization;
using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Places;

namespace Locatrix.BusinessLogic.Places;

/// <summary>What the place step needs of one country (ADR-0037).</summary>
/// <param name="Datasets">The catalog's datasets, in catalog order (other countries' are skipped).</param>
/// <param name="Boundaries">Level → path of the level's published boundary GeoJSON (levels without boundaries have none).</param>
/// <param name="PopulationIndicators">The pack's population indicators, in order of preference.</param>
/// <param name="LevelNames">Level id → its name ("County"), for the credits' notes.</param>
public sealed record PlaceFilesInput(
    GeographyReference Geography,
    IReadOnlyList<DatasetInfo> Datasets,
    IReadOnlyDictionary<string, string> Boundaries,
    IReadOnlyList<IndicatorRef> PopulationIndicators,
    IReadOnlyList<SourceInfo> Sources,
    IReadOnlyDictionary<string, string> LevelNames,
    DateTimeOffset BuildTime);

/// <summary>What the place step published.</summary>
/// <param name="Files">The catalog's entry (<see cref="CountryInfo.Places"/>).</param>
/// <param name="ValuesRead">Observations read, for the build report.</param>
/// <param name="Largest">The largest file's path and size.</param>
public sealed record PlaceFilesResult(
    PlaceFiles Files, int Written, int Unchanged, int Removed, long TotalBytes, int ValuesRead, (string Path, int Bytes) Largest);

/// <summary>
/// Writes one file per place at every level of a country, <c>places/&lt;CC&gt;/&lt;level&gt;/&lt;id&gt;.json</c> (ADR-0037):
/// each dataset's series for the place, every indicator's latest value with its rank, percentile, population-band rank,
/// country value and peers' average, the place's neighbours and the datasets without a value for it. Every value is
/// copied from the published observations, read one dataset at a time; ranks follow the web app's rules (ADR-0015,
/// ADR-0027). A file whose content did not change keeps its bytes and version; files of places that no longer exist are
/// removed. Any error writes nothing, so the previous files stay as they were.
/// </summary>
public sealed class PlaceFilesBuilder(IArtifactStore store)
{
    /// <summary>The folder of a country's files, relative to the publish root.</summary>
    public static string FolderOf(string countryCode) => $"places/{countryCode}";

    /// <summary>The path of a place's file.</summary>
    public static string PathOf(string countryCode, string level, string id) => $"{FolderOf(countryCode)}/{level}/{id}.json";

    /// <summary>
    /// Above this, the step warns. The owner accepted the measured 449 MB in git (2026-12-04; ADR-0037), so this only
    /// guards against runaway growth.
    /// </summary>
    public const long WarnBytes = 1024L * 1024 * 1024;

    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private static readonly string[] AllLevels =
        [GeoLevels.Country, GeoLevels.Nuts1, GeoLevels.Nuts2, GeoLevels.Nuts3, GeoLevels.Lau, GeoLevels.Locality];

    /// <returns>The files published, or null when the step failed (an error in <paramref name="issues"/>; nothing written).</returns>
    public PlaceFilesResult? Build(PlaceFilesInput input, IssueLog issues, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(input);
        ArgumentNullException.ThrowIfNull(issues);
        var geography = input.Geography;
        var cc = geography.CountryCode;
        var places = geography.Entities.Where(e => e.CountryCode == cc).ToList();
        var placeIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        for (var i = 0; i < places.Count; i++)
        {
            if (!placeIndex.TryAdd(places[i].Id, i))
            {
                issues.Error("places.duplicate_id", $"The geography lists {places[i].Id} twice; place files not written.");
                return null;
            }
        }

        var levels = places.Select(p => p.Level).Distinct().OrderBy(l => Array.IndexOf(AllLevels, l)).ToList();
        var levelOf = places.Select(p => p.Level).ToArray();
        var peersAt = levels.ToDictionary(l => l, l => places.Count(p => p.Level == l), StringComparer.Ordinal);
        var country = places.FindIndex(p => p.Level == GeoLevels.Country);
        var datasets = input.Datasets.Where(d => d.CountryCode == cc).ToList();
        var registry = input.Sources.ToDictionary(s => s.Id, StringComparer.Ordinal);

        var neighbours = Neighbours(input, places, issues);
        if (neighbours is null)
        {
            return null;
        }

        var bands = Bands(input, datasets, places, placeIndex, issues);
        if (bands is null)
        {
            return null;
        }

        // Per place: its datasets' entries (serialized as they come, in catalog order) and their credits.
        var entries = places.Select(_ => new List<byte[]>()).ToArray();
        var contents = places.Select(_ => new List<CreditContent>()).ToArray();
        var withValues = places.Select(_ => new HashSet<string>(StringComparer.Ordinal)).ToArray();
        var valuesRead = 0;
        foreach (var dataset in datasets)
        {
            ct.ThrowIfCancellationRequested();
            PublishedValues values;
            try
            {
                values = PublishedValues.Read(store, dataset, placeIndex);
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException)
            {
                issues.Error("places.read_failed", $"{dataset.Id}: {ex.Message}; place files not written.");
                return null;
            }

            valuesRead += values.Count;
            foreach (var (id, count) in values.UnknownIndicators)
            {
                issues.Warning("places.unknown_indicator", $"{dataset.Id}: {count} values of indicator '{id}', which the catalog does not list, left out of the place files.");
            }

            foreach (var (id, count) in values.UnknownPlaces.OrderBy(p => p.Key, StringComparer.Ordinal).Take(20))
            {
                issues.Warning("places.unknown_place", $"{dataset.Id}: {count} values of '{id}', which the geography does not have, left out of the place files.");
            }

            AddDataset(dataset, values, places, levelOf, peersAt, country, bands, entries, contents, withValues, input, issues);
        }

        // The files, in the geography's order. Their content is hashed without the version; an unchanged one keeps it.
        var date = input.BuildTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture);
        int written = 0, unchanged = 0;
        long total = 0;
        (string Path, int Bytes) largest = ("", 0);
        for (var i = 0; i < places.Count; i++)
        {
            var place = places[i];
            var missing = datasets.Where(d => d.GeoLevels.Contains(place.Level) && !withValues[i].Contains(d.Id)).Select(d => d.Id).ToList();
            var credits = PlaceCredits.Of(contents[i], registry);
            var peers = new PlacePeers(peersAt[place.Level], bands.Band(i));
            var placeNeighbours = neighbours.GetValueOrDefault(place.Level)?.GetValueOrDefault(place.Id) ?? [];
            var content = Write(place, null, credits, peers, placeNeighbours, entries[i], missing);
            var hash = Convert.ToHexStringLower(SHA256.HashData(content))[..8];
            var path = PathOf(cc, place.Level, place.Id);
            var previousVersion = store.Read(path) is { } previous ? VersionOf(previous) : null;
            var version = previousVersion?.EndsWith(hash, StringComparison.Ordinal) == true ? previousVersion : $"{date}-{hash}";
            var bytes = Write(place, version, credits, peers, placeNeighbours, entries[i], missing);
            entries[i] = [];
            total += bytes.Length;
            if (bytes.Length > largest.Bytes)
            {
                largest = (path, bytes.Length);
            }

            if (version == previousVersion)
            {
                unchanged++;
            }
            else
            {
                store.Write(path, bytes);
                written++;
            }
        }

        // Files of places that no longer exist (or of a level the country no longer has) are removed.
        var current = places.Select(p => PathOf(cc, p.Level, p.Id)).ToHashSet(StringComparer.Ordinal);
        var removed = 0;
        foreach (var level in AllLevels)
        {
            foreach (var path in store.List($"{FolderOf(cc)}/{level}").Where(p => p.EndsWith(".json", StringComparison.Ordinal) && !current.Contains(p)))
            {
                store.Delete(path);
                removed++;
            }
        }

        return new PlaceFilesResult(new PlaceFiles(FolderOf(cc), levels), written, unchanged, removed, total, valuesRead, largest);
    }

    /// <summary>
    /// Adds one dataset to every place with a value: its periods, each indicator's values and flags lined up with them, and
    /// the latest value's rank among the level's places in that period.
    /// </summary>
    private static void AddDataset(
        DatasetInfo dataset, PublishedValues values, List<GeoEntity> places, string[] levelOf, Dictionary<string, int> peersAt, int country,
        BandIndex bands, List<byte[]>[] entries, List<CreditContent>[] contents, HashSet<string>[] withValues, PlaceFilesInput input, IssueLog issues)
    {
        var n = values.Count;
        if (n == 0)
        {
            return;
        }

        var placeCount = places.Count;
        var periodCount = values.Periods.Count;
        var indicatorCount = dataset.Indicators.Count;
        var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var isGap = values.Flags.Select(f => f is not null && gapCodes.Contains(f)).ToArray();

        // The latest period of each place and indicator.
        var latestPeriod = new int[indicatorCount * placeCount];
        Array.Fill(latestPeriod, -1);
        for (var r = 0; r < n; r++)
        {
            var cell = (values.Indicator(r) * placeCount) + values.Place(r);
            latestPeriod[cell] = Math.Max(latestPeriod[cell], values.Period(r));
        }

        // Ranks: rows grouped by indicator and period; within a group, the peers are the places of the same level.
        var latest = new PlaceLatest?[indicatorCount * placeCount];
        var byPeriod = SortedRows(n, r => ((long)values.Indicator(r) * periodCount) + values.Period(r));
        foreach (var (start, end) in Groups(byPeriod, r => ((long)values.Indicator(r) * periodCount) + values.Period(r)))
        {
            var first = byPeriod[start];
            var indicatorIndex = values.Indicator(first);
            var period = values.Period(first);
            var indicator = dataset.Indicators[indicatorIndex];
            var rows = byPeriod[start..end];
            if (!rows.Any(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
            {
                continue;
            }

            var countryAt = country < 0 ? -1 : Array.FindIndex(rows, r => values.Place(r) == country);
            var countryRow = countryAt < 0 ? -1 : rows[countryAt];
            foreach (var atLevel in rows.GroupBy(r => levelOf[values.Place(r)], StringComparer.Ordinal))
            {
                var measured = atLevel.Where(r => !isGap[values.Flag(r)]).ToList();
                var table = new RankTable(measured.Select(values.Value), indicator.Direction);
                var bandTables = measured
                    .Where(r => bands.IndexOf(values.Place(r)) > 0)
                    .GroupBy(r => bands.IndexOf(values.Place(r)))
                    .ToDictionary(g => g.Key, g => new RankTable(g.Select(values.Value), indicator.Direction));
                var average = table.Mean is { } mean ? Math.Round(mean, Math.Min(15, indicator.Decimals + 2), MidpointRounding.AwayFromZero) : (double?)null;
                foreach (var r in atLevel.Where(r => latestPeriod[(indicatorIndex * placeCount) + values.Place(r)] == period))
                {
                    var place = values.Place(r);
                    var value = values.Value(r);
                    var gap = isGap[values.Flag(r)];
                    int? rank = gap ? null : table.RankOf(value);
                    var band = bands.IndexOf(place);
                    var bandTable = band > 0 ? bandTables.GetValueOrDefault(band) : null;
                    latest[(indicatorIndex * placeCount) + place] = new PlaceLatest(
                        values.Periods[period], value, values.Flags[values.Flag(r)], rank, table.Count, RankTable.Percentile(rank, table.Count),
                        band > 0 && !gap ? bandTable?.RankOf(value) : null,
                        band > 0 ? bandTable?.Count ?? 0 : null,
                        countryRow >= 0 ? values.Value(countryRow) : null,
                        countryRow >= 0 ? values.Flags[values.Flag(countryRow)] : null,
                        average);
                }
            }
        }

        // Series: rows grouped by place, then indicator, periods ascending.
        var contentCache = new Dictionary<string, CreditContent>(StringComparer.Ordinal);
        var byPlace = SortedRows(n, r => (((long)values.Place(r) * indicatorCount) + values.Indicator(r)) * periodCount + values.Period(r));
        foreach (var (start, end) in Groups(byPlace, r => values.Place(r)))
        {
            var place = values.Place(byPlace[start]);
            var rows = byPlace[start..end];
            var periods = rows.Select(values.Period).Distinct().Order().ToArray();
            var column = new Dictionary<int, int>();
            for (var i = 0; i < periods.Length; i++)
            {
                column[periods[i]] = i;
            }

            var indicators = new List<PlaceIndicator>();
            foreach (var group in rows.GroupBy(values.Indicator))
            {
                var series = new double?[periods.Length];
                var flags = new string?[periods.Length];
                foreach (var r in group)
                {
                    series[column[values.Period(r)]] = values.Value(r);
                    flags[column[values.Period(r)]] = values.Flags[values.Flag(r)];
                }

                indicators.Add(new PlaceIndicator(
                    dataset.Indicators[group.Key].Id, series, flags.Any(f => f is not null) ? flags : null,
                    latest[(group.Key * placeCount) + place]));
            }

            var entry = new PlaceDataset(dataset.Id, dataset.Version, [.. periods.Select(p => values.Periods[p])], indicators);
            entries[place].Add(JsonSerializer.SerializeToUtf8Bytes(entry, Compact));
            withValues[place].Add(dataset.Id);
            var level = levelOf[place];
            var key = $"{level}|{string.Join(',', indicators.Select(i => i.Id))}";
            if (!contentCache.TryGetValue(key, out var content))
            {
                // A missing source is reported once per dataset.
                var contentIssues = contentCache.Count == 0 ? issues : new IssueLog();
                contentCache[key] = content = PlaceCredits.Content(
                    dataset, dataset.Indicators.Where(i => indicators.Any(p => p.Id == i.Id)), level, input.Sources, input.LevelNames, contentIssues);
            }

            contents[place].Add(content);
        }
    }

    /// <summary>Row numbers 0…n−1 sorted by a key (stable for equal keys).</summary>
    private static int[] SortedRows(int n, Func<int, long> key)
    {
        var rows = Enumerable.Range(0, n).ToArray();
        var keys = rows.Select(key).ToArray();
        Array.Sort(keys, rows);
        return rows;
    }

    /// <summary>The runs of equal keys in sorted rows, as [start, end).</summary>
    private static IEnumerable<(int Start, int End)> Groups(int[] sorted, Func<int, long> key)
    {
        var start = 0;
        for (var i = 1; i <= sorted.Length; i++)
        {
            if (i == sorted.Length || key(sorted[i]) != key(sorted[start]))
            {
                yield return (start, i);
                start = i;
            }
        }
    }

    /// <summary>Level → place id → neighbour ids, for the levels with published boundaries; null after an error.</summary>
    private Dictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>>? Neighbours(
        PlaceFilesInput input, List<GeoEntity> places, IssueLog issues)
    {
        var result = new Dictionary<string, IReadOnlyDictionary<string, IReadOnlyList<string>>>(StringComparer.Ordinal);
        foreach (var (level, path) in input.Boundaries.OrderBy(b => b.Key, StringComparer.Ordinal))
        {
            try
            {
                var bytes = store.Read(path) ?? throw new FileNotFoundException($"Published boundaries not found: {path}");
                var repaired = new List<string>();
                var polygons = PlaceNeighbours.ReadPolygons(bytes, repaired);
                if (repaired.Count > 0)
                {
                    issues.Info("places.polygon_repaired",
                        $"{level}: {repaired.Count} published polygons were invalid and repaired before looking for neighbours ({string.Join(", ", repaired.Take(10))}).");
                }

                var ids = places.Where(p => p.Level == level).Select(p => p.Id).ToHashSet(StringComparer.Ordinal);
                var known = polygons.Where(p => ids.Contains(p.Id)).ToList();
                var without = ids.Except(known.Select(p => p.Id)).Order(StringComparer.Ordinal).ToList();
                if (without.Count > 0)
                {
                    issues.Warning("places.no_polygon", $"{level}: {without.Count} places have no published polygon and no neighbours ({string.Join(", ", without.Take(10))}).");
                }

                result[level] = PlaceNeighbours.Of(known);
            }
            catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException
                                           or NetTopologySuite.Geometries.TopologyException)
            {
                issues.Error("places.neighbours_failed", $"{level}: {ex.Message}; place files not written.");
                return null;
            }
        }

        return result;
    }

    /// <summary>
    /// The population band of each place (ADR-0037): for a level with at least <see cref="PopulationBands.MinimumPlaces"/>
    /// places, the first of the pack's population indicators with values at the level, cut in its latest period there.
    /// </summary>
    private BandIndex? Bands(PlaceFilesInput input, List<DatasetInfo> datasets, List<GeoEntity> places, Dictionary<string, int> placeIndex, IssueLog issues)
    {
        var index = new BandIndex(places.Count);
        var read = new Dictionary<string, PublishedValues>(StringComparer.Ordinal);
        foreach (var level in places.Select(p => p.Level).Distinct())
        {
            if (places.Count(p => p.Level == level) < PopulationBands.MinimumPlaces)
            {
                continue;
            }

            foreach (var reference in input.PopulationIndicators)
            {
                var dataset = datasets.FirstOrDefault(d => d.Id == reference.DatasetId);
                var indicator = dataset?.Indicators.Select((i, n) => (i.Id, n)).FirstOrDefault(i => i.Id == reference.IndicatorId);
                if (dataset is null || indicator is not { Id: not null } found || !dataset.GeoLevels.Contains(level))
                {
                    continue;
                }

                if (!read.TryGetValue(dataset.Id, out var values))
                {
                    try
                    {
                        read[dataset.Id] = values = PublishedValues.Read(store, dataset, placeIndex);
                    }
                    catch (Exception ex) when (ex is IOException or InvalidDataException or JsonException or InvalidOperationException or KeyNotFoundException)
                    {
                        issues.Error("places.read_failed", $"{dataset.Id}: {ex.Message}; place files not written.");
                        return null;
                    }
                }

                var gapCodes = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
                var rows = Enumerable.Range(0, values.Count)
                    .Where(r => values.Indicator(r) == found.n && places[values.Place(r)].Level == level
                                && !(values.Flags[values.Flag(r)] is { } flag && gapCodes.Contains(flag)))
                    .ToList();
                if (rows.Count == 0)
                {
                    continue;
                }

                var period = rows.Max(values.Period);
                var cut = PopulationBands.Cut([.. rows.Where(r => values.Period(r) == period).Select(r => (places[values.Place(r)].Id, values.Value(r)))]);
                foreach (var (id, band) in cut)
                {
                    index.Set(placeIndex[id], new PopulationBand(dataset.Id, found.Id, values.Periods[period], band.Index, PopulationBands.Of, band.From, band.To, band.Count));
                }

                issues.Info("places.bands", $"{level}: {cut.Count} of {places.Count(p => p.Level == level)} places in {PopulationBands.Of} population bands by {dataset.Id}/{found.Id}, {values.Periods[period]}.");
                break;
            }
        }

        return index;
    }

    /// <summary>The band of each place by index; 0 = none.</summary>
    private sealed class BandIndex(int count)
    {
        private readonly PopulationBand?[] _bands = new PopulationBand?[count];

        public void Set(int place, PopulationBand band) => _bands[place] = band;

        public PopulationBand? Band(int place) => _bands[place];

        public int IndexOf(int place) => _bands[place]?.Index ?? 0;
    }

    /// <summary>The file's JSON in the contract's member order; the version is left out when null (for the hash).</summary>
    private static byte[] Write(
        GeoEntity place, string? version, ArtifactCredits credits, PlacePeers peers, IReadOnlyList<string> neighbours,
        List<byte[]> datasets, List<string> missing)
    {
        using var buffer = new MemoryStream();
        using (var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = Compact.Encoder }))
        {
            writer.WriteStartObject();
            writer.WriteString("id", place.Id);
            writer.WriteString("name", place.Name);
            writer.WriteString("level", place.Level);
            writer.WriteString("countryCode", place.CountryCode);
            if (place.ParentId is { } parent)
            {
                writer.WriteString("parentId", parent);
            }

            if (version is not null)
            {
                writer.WriteString("version", version);
            }

            PublishedCredits.WriteMembers(writer, credits, Compact);
            writer.WritePropertyName("peers");
            JsonSerializer.Serialize(writer, peers, Compact);
            writer.WritePropertyName("neighbours");
            JsonSerializer.Serialize(writer, neighbours, Compact);
            writer.WriteStartArray("datasets");
            foreach (var entry in datasets)
            {
                writer.WriteRawValue(entry, skipInputValidation: true);
            }

            writer.WriteEndArray();
            writer.WritePropertyName("missing");
            JsonSerializer.Serialize(writer, missing, Compact);
            writer.WriteEndObject();
        }

        return buffer.ToArray();
    }

    /// <summary>The <c>version</c> of a published place file; null when it has none or cannot be read.</summary>
    public static string? VersionOf(byte[] file)
    {
        ArgumentNullException.ThrowIfNull(file);
        try
        {
            var reader = new Utf8JsonReader(file);
            while (reader.Read())
            {
                if (reader.TokenType == JsonTokenType.PropertyName && reader.CurrentDepth == 1)
                {
                    if (reader.ValueTextEquals("version"u8))
                    {
                        reader.Read();
                        return reader.TokenType == JsonTokenType.String ? reader.GetString() : null;
                    }

                    reader.Read();
                    reader.Skip();
                }
            }
        }
        catch (JsonException)
        {
            // A damaged file gets a new version and is rewritten.
        }

        return null;
    }
}
