using System.Globalization;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

/// <param name="At">The one option read in each dimension besides the periods: dimension label → option label.</param>
/// <param name="SeriesBreaks">Breaks INS states in words for this indicator: its value of the year gets the flag.</param>
public sealed record TempoNationalIndicator(
    string Matrix, IReadOnlyDictionary<string, string> At, IndicatorDefinition Definition, IReadOnlyList<SeriesBreak>? SeriesBreaks = null);

/// <remarks>Read from a <c>tempo-national</c> spec file (<see cref="TempoNationalSpecFile"/>).</remarks>
public sealed record TempoNationalSpec(
    string DatasetId,
    string Title,
    string Description,
    string Category,
    IReadOnlyList<string> Tags,
    IReadOnlyList<TempoNationalIndicator> Indicators,
    IReadOnlyList<string> Notes);

/// <summary>
/// Builds a dataset from INS TEMPO matrices that have no place dimension (passengers by mode, airport traffic): yearly
/// values for the whole country. The generic builder of the <c>tempo-national</c> spec files: one instance per file.
///
/// Every indicator names one option of each dimension; a dimension with one option (most units) may be left out. A
/// dimension with several options that an indicator does not name stops the build: its values would otherwise be mixed.
/// Values are INS's own; nothing is added up, and a year INS gives no row for stays without a value (without counties to
/// add up, no total can prove a 0).
/// </summary>
public sealed class TempoNationalBuilder(TempoClient tempo, TempoNationalSpec spec) : IDatasetBuilder, IRomaniaSpecific
{
    public const string NationalNote = "The matrix has no counties or regions: INS publishes these figures for the whole country only.";

    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var observations = new List<Observation>();
        var urls = new List<string>();
        var notes = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;

        foreach (var group in spec.Indicators.GroupBy(i => i.Matrix, StringComparer.Ordinal))
        {
            var matrix = await tempo.GetMatrixAsync(group.Key, ct);
            var layout = NationalLayout.Of(group.Key, matrix, [.. group]);
            var table = await tempo.QueryAsync(group.Key, matrix, layout.Selection, ct);
            retrievedAt = table.RetrievedAt > retrievedAt ? table.RetrievedAt : retrievedAt;
            context.RowsRead += table.Rows.Count;
            urls.Add($"{TempoClient.BaseUrl}/matrix/{group.Key}");
            notes.Add($"INS TEMPO matrix {group.Key}: {matrix.MatrixName.Trim()}");
            var date = IsoDate(matrix.LastUpdate);
            updated = string.CompareOrdinal(updated, date) >= 0 ? updated : date;

            observations.AddRange(Read(table.Rows, layout, context.Geography.CountryCode, context.Issues, group.Key));
        }

        foreach (var indicator in spec.Indicators)
        {
            var values = observations.Count(o => o.IndicatorId == indicator.Definition.Id);
            if (values == 0)
            {
                context.Issues.Warning("source.no_values", $"{indicator.Matrix}: INS gives no value for '{indicator.Definition.Name}'.", indicator.Matrix);
            }
        }

        var breaks = spec.Indicators.SelectMany(i => (i.SeriesBreaks ?? []).Select(b => (i.Definition.Id, Break: b))).ToList();
        foreach (var (id, seriesBreak) in breaks)
        {
            var at = observations.FindIndex(o => o.IndicatorId == id && o.Period == Periods.Annual(seriesBreak.Year));
            if (at < 0)
            {
                context.Issues.Warning("value.series_break", $"{id} has no value in {seriesBreak.Year}, the year of its declared break '{seriesBreak.Code}'.");
                continue;
            }

            observations[at] = observations[at] with { Flag = seriesBreak.Code };
            context.Issues.Info("value.series_break", $"{id} {seriesBreak.Year} carries the flag '{seriesBreak.Code}' ({seriesBreak.Label}).");
        }

        var labels = breaks.Select(b => b.Break).DistinctBy(b => b.Code, StringComparer.Ordinal).ToDictionary(b => b.Code, b => b.Label, StringComparer.Ordinal);
        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags,
            [SourceRegistry.InsTempo.Id], TemporalResolution.Annual, "Annual", [.. spec.Indicators.Select(i => i.Definition)], urls, retrievedAt, updated,
            [.. notes, .. spec.Notes, NationalNote],
            FlagLabels: labels.Count == 0 ? null : labels,
            SeriesBreakFlags: labels.Count == 0 ? null : [.. labels.Keys]);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>The rows of the indicators' options as observations of the country; other combinations of the query are skipped.</summary>
    public static IReadOnlyList<Observation> Read(IReadOnlyList<string[]> rows, NationalLayout layout, string country, IssueLog issues, string code)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(layout);
        ArgumentNullException.ThrowIfNull(issues);
        var result = new Dictionary<(string Indicator, int Year), double>();
        foreach (var row in rows)
        {
            if (row.Length != layout.Dimensions + 1)
            {
                issues.Warning(IssueCodes.SourceSchemaChanged, $"A pivot row has {row.Length} columns instead of {layout.Dimensions + 1}; left out.", code);
                continue;
            }

            if (!layout.IndicatorByOptions.TryGetValue(layout.KeyOf(row), out var indicator))
            {
                continue;
            }

            var year = TempoLocalityBuilder.ParseYear(row[layout.YearsAt]);
            if (year < 0 || TempoLocalityBuilder.ParseValue(row[^1]) is not { } value)
            {
                issues.Warning(IssueCodes.ValueInvalid, $"Invalid value '{row[^1]}' for {indicator} ({row[layout.YearsAt].Trim()}); left out.", code);
                continue;
            }

            if (!result.TryAdd((indicator, year), value))
            {
                issues.Warning(IssueCodes.DuplicateObservation, $"{indicator} {year} is given twice; the first value is kept.", code);
            }
        }

        return [.. result.Select(kv => new Observation(kv.Key.Indicator, country, Periods.Annual(kv.Key.Year), kv.Value))];
    }

    private static string? IsoDate(string? ddMMyyyy) =>
        DateOnly.TryParseExact(ddMMyyyy, "dd-MM-yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)
            ? d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
            : ddMMyyyy;

    /// <summary>One matrix's query and how its rows map to the indicators.</summary>
    /// <param name="Selection">The option ids asked for, per dimension in the matrix's order.</param>
    /// <param name="IndicatorByOptions">The options of a row, periods left out (<see cref="KeyOf"/>) → indicator id.</param>
    public sealed record NationalLayout(
        int Dimensions, int YearsAt, IReadOnlyList<IReadOnlyList<int>> Selection, IReadOnlyDictionary<string, string> IndicatorByOptions)
    {
        public static NationalLayout Of(string code, TempoMatrix matrix, IReadOnlyList<TempoNationalIndicator> indicators)
        {
            ArgumentNullException.ThrowIfNull(matrix);
            ArgumentNullException.ThrowIfNull(indicators);
            var dims = matrix.Dimensions;
            var years = Enumerable.Range(0, dims.Count)
                .Where(i => NameNormalizer.Key(dims[i].Label) is var key && (key == "ANI" || key.StartsWith("PERIOADE", StringComparison.Ordinal)))
                .ToList();
            if (years.Count != 1)
            {
                throw new InvalidDataException($"{code}: expected one period dimension ('Ani' or 'Perioade'); found {string.Join(", ", dims.Select(d => d.Label.Trim()))}.");
            }

            if (dims.FirstOrDefault(d => NameNormalizer.Key(d.Label) is var key && (key.Contains("JUDETE", StringComparison.Ordinal) || key.Contains("LOCALITATI", StringComparison.Ordinal))) is { } places)
            {
                throw new InvalidDataException($"{code}: '{places.Label.Trim()}' is a place dimension; use the tempo-county or tempo-locality kind.");
            }

            var yearIds = dims[years[0]].Options.Where(o => NameNormalizer.Key(o.Label).StartsWith("ANUL ", StringComparison.Ordinal)).Select(o => o.Id).ToList();
            if (yearIds.Count == 0)
            {
                throw new InvalidDataException($"{code}: no annual period ('Anul …') in '{dims[years[0]].Label.Trim()}'.");
            }

            var selected = dims.Select(_ => new List<int>()).ToList();
            var byOptions = new Dictionary<string, string>(StringComparer.Ordinal);
            foreach (var indicator in indicators)
            {
                var at = indicator.At.ToDictionary(kv => NameNormalizer.Key(kv.Key), kv => kv.Value, StringComparer.Ordinal);
                var options = new List<string>();
                for (var i = 0; i < dims.Count; i++)
                {
                    if (i == years[0])
                    {
                        continue;
                    }

                    var label = dims[i].Label.Trim();
                    TempoOption option;
                    if (at.Remove(NameNormalizer.Key(label), out var wanted))
                    {
                        option = dims[i].Options.FirstOrDefault(o => NameNormalizer.Key(o.Label) == NameNormalizer.Key(wanted))
                                 ?? throw new InvalidDataException($"{code}: option '{wanted}' not found in '{label}'.");
                    }
                    else
                    {
                        option = dims[i].Options.Count == 1
                            ? dims[i].Options[0]
                            : throw new InvalidDataException($"{code}: {indicator.Definition.Id} names no option of '{label}', which has {dims[i].Options.Count}.");
                    }

                    options.Add(NameNormalizer.Key(option.Label));
                    if (!selected[i].Contains(option.Id))
                    {
                        selected[i].Add(option.Id);
                    }
                }

                if (at.Count > 0)
                {
                    throw new InvalidDataException($"{code}: {indicator.Definition.Id} names '{string.Join("', '", at.Keys)}', not a dimension besides the periods ({string.Join(", ", dims.Select(d => d.Label.Trim()))}).");
                }

                if (!byOptions.TryAdd(string.Join('|', options), indicator.Definition.Id))
                {
                    throw new InvalidDataException($"{code}: {indicator.Definition.Id} reads the same options as {byOptions[string.Join('|', options)]}.");
                }
            }

            selected[years[0]] = yearIds;
            return new NationalLayout(dims.Count, years[0], selected, byOptions);
        }

        /// <summary>A row's options besides the period, in the matrix's order, as one comparable string.</summary>
        public string KeyOf(string[] row) =>
            string.Join('|', row.Take(Dimensions).Where((_, i) => i != YearsAt).Select(NameNormalizer.Key));
    }
}
