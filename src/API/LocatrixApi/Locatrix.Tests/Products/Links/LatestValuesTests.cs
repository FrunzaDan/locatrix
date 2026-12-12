using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Products.Links;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Products.Links;

/// <summary>
/// <see cref="LatestValues.Read"/> over a dataset in yearly parts: a year where no unresolved indicator has values is
/// skipped (not the end of the read), so an indicator whose newest values are older than the others' is still found;
/// coverage gaps are left out only when asked.
/// </summary>
public class LatestValuesTests
{
    private const int Places = 40;
    private const int MinPlaces = 30;
    private static readonly string[] Columns = ["indicator", "geo", "period", "value", "flag"];

    private static string Place(int p) => $"XF_{p:00}";

    [Fact]
    public void An_indicator_whose_newest_values_are_older_than_the_others_is_still_read()
    {
        var store = new MemoryStore();
        // "fresh" has values in 2026 only; "old" in 2018 only. The parts between are broken: none may be read.
        var dataset = Publish(store, new Dictionary<int, string?>
        {
            [2018] = "old",
            [2019] = null,
            [2020] = null,
            [2021] = null,
            [2022] = null,
            [2026] = "fresh",
        });

        var read = Read(store, dataset, skipGaps: false);

        Assert.Equal(["fresh:2026", "old:2018"], read.Series.Select(s => $"{s.IndicatorId}:{s.Period}"));
        Assert.Equal(3, read.FilesRead); // the dataset file and the 2026 and 2018 parts
    }

    [Fact]
    public void Coverage_gaps_are_left_out_only_when_asked()
    {
        var store = new MemoryStore();
        var dataset = Publish(store, new Dictionary<int, string?> { [2026] = "fresh" });

        Assert.Equal(Places, Read(store, dataset, skipGaps: false).Series.Single().Count);
        var measured = Read(store, dataset, skipGaps: true).Series.Single();
        Assert.Equal(Places - 5, measured.Count);
        Assert.True(double.IsNaN(measured.Values[0]));
    }

    private static LatestRead Read(MemoryStore store, DatasetInfo dataset, bool skipGaps) =>
        LatestValues.Read(
            store, dataset, new HashSet<string>(["fresh", "old"], StringComparer.Ordinal),
            id => int.TryParse(id.AsSpan(3), NumberStyles.None, CultureInfo.InvariantCulture, out var p) ? ("lau", p) : null,
            new Dictionary<string, int> { ["lau"] = Places }, MinPlaces, skipGaps);

    /// <summary>One part per year: the indicator with values that year (places 0–4 are coverage gaps), or a broken file.</summary>
    private static DatasetInfo Publish(MemoryStore store, IReadOnlyDictionary<int, string?> years)
    {
        const string id = "money";
        var path = $"datasets/{id}/observations.json";
        foreach (var (year, indicator) in years)
        {
            var y = year.ToString(CultureInfo.InvariantCulture);
            store.Files[$"datasets/{id}/years/{y}.json"] = indicator is null
                ? "{ not json"u8.ToArray()
                : JsonSerializer.SerializeToUtf8Bytes(new
                {
                    datasetId = id,
                    year = y,
                    columns = Columns,
                    rows = Enumerable.Range(0, Places).Select(p => new object?[] { indicator, Place(p), y, p < 5 ? 0.0 : p, p < 5 ? "unmapped" : null }),
                });
        }

        var coverage = years.Where(y => y.Value is not null)
            .ToDictionary(y => y.Value!, y => new Dictionary<string, string[]> { ["lau"] = [y.Key.ToString(CultureInfo.InvariantCulture)] });
        store.Files[path] = JsonSerializer.SerializeToUtf8Bytes(new Dictionary<string, object>
        {
            ["datasetId"] = id,
            ["version"] = "v1",
            ["columns"] = Columns,
            ["parts"] = years.Keys.Order().Select(y => y.ToString(CultureInfo.InvariantCulture))
                .Select(y => new { year = y, path = $"datasets/{id}/years/{y}.json", observationCount = Places, hash = "00000000" }),
            ["coverage"] = coverage,
        });
        return IndicatorPairsTests.Dataset(id, IndicatorPairsTests.Indicator("fresh"), IndicatorPairsTests.Indicator("old")) with
        {
            GeoLevels = ["lau"],
            ObservationsPath = path,
            Flags = [new ObservationFlag("unmapped", "none mapped", 1, null, true)],
        };
    }

    private sealed class MemoryStore : IArtifactStore
    {
        public Dictionary<string, byte[]> Files { get; } = new(StringComparer.Ordinal);

        public bool Exists(string relativePath) => Files.ContainsKey(relativePath);

        public byte[]? Read(string relativePath) => Files.GetValueOrDefault(relativePath);

        public void Write(string relativePath, byte[] bytes) => Files[relativePath] = bytes;

        public IReadOnlyList<string> List(string relativeDirectory) => [];

        public void Delete(string relativePath) => Files.Remove(relativePath);
    }
}
