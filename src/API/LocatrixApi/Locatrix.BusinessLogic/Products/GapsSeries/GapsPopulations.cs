using System.Collections.Concurrent;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.GapsSeries;

/// <summary>
/// The populations a country's rates are weighted by (<see cref="GapsWeights"/>): each population dataset read once, its
/// values by place index with coverage gaps left out (ADR-0027, as the web app's <c>splitCoverageGaps</c>). A population
/// published as one file, or one that cannot be read, weights nothing (reported to every dataset that asks for it): the web
/// app then finds no weighted measures for those periods and reads every year itself. Safe to use from several threads.
/// </summary>
public sealed class GapsPopulations(
    IArtifactStore store, IReadOnlyList<DatasetInfo> datasets, Func<string, (string Level, int Index)?> placeOf,
    IReadOnlyDictionary<string, int> placeCounts)
{
    /// <summary>Info: a population that weights nothing (published as one file, or unreadable).</summary>
    public const string UnusedCode = "gaps-series.population-unused";

    private readonly ConcurrentDictionary<string, Lazy<(GapsSeriesRead? Read, BuildIssue? Problem)>> _reads = new(StringComparer.Ordinal);

    /// <summary>
    /// For a rate's periods at a level: period → the population's index in <paramref name="used"/> (added on first use), its
    /// period and its values by place index; null when no period has a population of its year.
    /// </summary>
    /// <param name="problems">Gets the issue of each population asked for that weights nothing, once.</param>
    public Func<string, (int Population, string Period, IReadOnlyList<double> Weights)?>? WeightsOf(
        string countryCode, string level, IReadOnlyList<string> periods, List<GapsPopulation> used, List<BuildIssue> problems)
    {
        ArgumentNullException.ThrowIfNull(used);
        ArgumentNullException.ThrowIfNull(problems);
        var sources = GapsWeights.Sources(datasets, countryCode, level, periods);
        if (sources.Count == 0)
        {
            return null;
        }

        return period =>
        {
            if (!sources.TryGetValue(period, out var source) || Weights(source, level, problems) is not { } weights)
            {
                return null;
            }

            var key = new GapsPopulation(source.Population.Dataset.Id, source.Population.Dataset.Version, source.Population.Indicator.Id);
            var index = used.IndexOf(key);
            if (index < 0)
            {
                used.Add(key);
                index = used.Count - 1;
            }

            return (index, source.Period, weights);
        };
    }

    private double[]? Weights(GapsWeightSource source, string level, List<BuildIssue> problems)
    {
        var dataset = source.Population.Dataset;
        var (read, problem) = _reads.GetOrAdd(dataset.Id, _ => new(() => Read(dataset))).Value;
        if (problem is not null && !problems.Contains(problem))
        {
            problems.Add(problem);
        }

        if (read is null || !read.Values.TryGetValue((source.Population.Indicator.Id, level, source.Period), out var at))
        {
            return null;
        }

        var gaps = (dataset.Flags ?? []).Where(f => f.CoverageGap == true).Select(f => f.Code).ToHashSet(StringComparer.Ordinal);
        var weights = (double[])at.Values.Clone();
        for (var i = 0; i < weights.Length; i++)
        {
            if (at.Flags[i] is { } flag && gaps.Contains(flag))
            {
                weights[i] = double.NaN;
            }
        }

        return weights;
    }

    private (GapsSeriesRead? Read, BuildIssue? Problem) Read(DatasetInfo dataset)
    {
        try
        {
            var concepts = dataset.Indicators.Where(i => i.Concept is { } c && GapsWeights.PopulationConcepts.Contains(c)).Select(i => i.Id).ToHashSet(StringComparer.Ordinal);
            var read = GapsSeriesReader.Read(store, dataset.ObservationsPath, concepts, placeOf, placeCounts);
            return (read, read is not null ? null : new BuildIssue(IssueSeverity.Info, UnusedCode,
                $"{dataset.Id} is published as one file: it weights no rate in the Gaps series (the web app weights those periods itself).", dataset.Id));
        }
        catch (Exception ex) when (ex is FileNotFoundException or JsonException or InvalidDataException or KeyNotFoundException or InvalidOperationException)
        {
            return (null, new BuildIssue(IssueSeverity.Warning, UnusedCode,
                $"{dataset.Id} could not be read ({ex.Message}): it weights no rate in the Gaps series (the web app weights those periods itself).", dataset.Id));
        }
    }
}
