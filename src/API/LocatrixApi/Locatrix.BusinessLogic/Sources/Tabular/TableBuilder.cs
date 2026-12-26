using System.Globalization;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Sources.Tabular;

/// <summary>
/// Builds one <c>table</c> spec (ADR-0061): downloads each input, reads its rows below the header, finds each row's place
/// (<see cref="TablePlaces"/>) and period, and reads one value per indicator column. Nothing is dropped silently: rows
/// without a place, unmatched places, bad periods, unreadable or negative values and repeated rows are in the build report.
/// Rows of one place and period add up for sum indicators (localities of one municipality); for others the first is kept.
/// </summary>
public sealed class TableBuilder(TableSpec spec) : IDatasetBuilder
{
    public string DatasetId => spec.DatasetId;

    public IReadOnlyCollection<string> IndicatorIds => [.. spec.Indicators.Select(i => i.Definition.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var observations = new List<Observation>();
        var urls = new List<string>();
        var retrievedAt = DateTimeOffset.MinValue;
        string? updated = null;
        foreach (var input in spec.Inputs)
        {
            var file = await TabularInput.ResolveAsync(context.Raw, spec.SourceId, input.Input, context.Issues, ct);
            urls.Add(file.File.Url);
            retrievedAt = file.File.RetrievedAt > retrievedAt ? file.File.RetrievedAt : retrievedAt;
            var date = UpdatedOn(file);
            updated = string.CompareOrdinal(date, updated) > 0 ? date : updated;
            observations.AddRange(ReadRows(TableFileReader.ReadRows(file.File, spec.Format), input.Period, context));
        }

        if (observations.Count == 0)
        {
            throw new InvalidDataException($"{spec.DatasetId}: no value read from {string.Join(", ", urls)}.");
        }

        observations.AddRange(SumUp(observations, context));
        var draft = new DatasetDraft(
            spec.DatasetId, spec.Title, spec.Description, spec.Category, spec.Tags, [spec.SourceId], spec.TemporalResolution,
            spec.UpdateFrequency, [.. spec.Indicators.Select(i => i.Definition)], urls, retrievedAt, updated, spec.Notes);
        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>
    /// The observations of one file's rows (as the format readers return them); <paramref name="period"/> is the input's
    /// period, null when the spec's period rule applies. Public for tests.
    /// </summary>
    public List<Observation> ReadRows(IReadOnlyList<string[]> rows, string? period, BuildContext context)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(context);
        var headerIndex = spec.Format.HeaderRow - 1;
        if (headerIndex >= rows.Count)
        {
            throw new InvalidDataException($"{spec.DatasetId}: the file has {rows.Count} rows, no header row {spec.Format.HeaderRow}.");
        }

        var header = rows[headerIndex];
        var geoColumn = Column(header, spec.Geo.Column);
        var parentColumn = spec.Geo.ParentColumn is { } parent ? Column(header, parent) : -1;
        var periodColumn = period is null && spec.Period?.Column is { } periodName ? Column(header, periodName) : -1;
        var columns = spec.Indicators.Select(i => (Indicator: i, Index: Column(header, i.Column))).ToList();
        var fixedPeriod = period ?? (spec.Period?.Year is { } year ? Periods.Annual(year) : null);
        var places = new TablePlaces(spec.Geo, context);
        var values = new Dictionary<(string Indicator, string Geo, string Period), double>();
        var log = new TableRowLog(spec.DatasetId, fixedPeriod ?? "");
        for (var r = headerIndex + 1; r < rows.Count; r++)
        {
            var row = rows[r];
            if (row.All(string.IsNullOrWhiteSpace))
            {
                continue;
            }

            context.RowsRead++;
            var rowPeriod = fixedPeriod ?? TablePeriods.Read(Cell(row, periodColumn));
            if (rowPeriod is null)
            {
                log.BadPeriods.Add($"row {r + 1} '{Cell(row, periodColumn)}'");
                continue;
            }

            var cell = Cell(row, geoColumn);
            if (cell.Length == 0)
            {
                log.WithoutPlace.Add(r + 1);
                continue;
            }

            if (places.Find(cell, parentColumn < 0 ? null : Cell(row, parentColumn), rowPeriod) is not { } place)
            {
                continue;
            }

            foreach (var (indicator, index) in columns)
            {
                if (ReadValue(Cell(row, index), indicator, $"{place.Id} {rowPeriod}", log) is not { } value)
                {
                    continue;
                }

                var key = (indicator.Definition.Id, place.Id, rowPeriod);
                if (!values.TryGetValue(key, out var earlier))
                {
                    values[key] = value;
                }
                else if (indicator.Definition.Aggregation == Aggregation.Sum)
                {
                    values[key] = earlier + value;
                    log.Added.Add($"{place.Id} {rowPeriod}");
                }
                else
                {
                    log.Repeated.Add($"{indicator.Definition.Id} {place.Id} {rowPeriod}");
                }
            }
        }

        log.Report(context.Issues);
        return [.. values.Select(v => new Observation(v.Key.Indicator, v.Key.Geo, v.Key.Period, v.Value))];
    }

    /// <summary>
    /// With <c>sumUp</c>, the sum indicators' values of the levels above the rows' level where every place has one; a value
    /// the file gives itself (a TOTAL row) is kept and compared with the sum.
    /// </summary>
    private List<Observation> SumUp(IReadOnlyList<Observation> observations, BuildContext context)
    {
        if (!spec.Geo.SumUp)
        {
            return [];
        }

        var geography = context.Geography;
        var sums = spec.Indicators.Where(i => i.Definition.Aggregation == Aggregation.Sum).Select(i => i.Definition.Id).ToHashSet(StringComparer.Ordinal);
        var atLevel = observations.Where(o => sums.Contains(o.IndicatorId) && geography.Matcher.ById(o.GeoId)?.Level == spec.Geo.Level).ToList();
        var derived = spec.Geo.Level == GeoLevels.Lau
            ? [.. LevelSums.Derive(atLevel, geography, context.Issues, context.Country.StatisticsOffice)]
            : CountrySums(atLevel, geography, context.Issues);
        var given = observations.ToDictionary(o => (o.IndicatorId, o.GeoId, o.Period), o => o.Value);
        var result = new List<Observation>();
        foreach (var sum in derived)
        {
            if (!given.TryGetValue((sum.IndicatorId, sum.GeoId, sum.Period), out var own))
            {
                result.Add(sum);
            }
            else if (Math.Abs(own - sum.Value) > 0.5)
            {
                context.Issues.Warning(IssueCodes.ValueOutOfRange,
                    string.Create(CultureInfo.InvariantCulture, $"{sum.IndicatorId} {sum.GeoId} {sum.Period}: the file gives {own}; its places add up to {sum.Value}. The file's value is published."), sum.Period);
            }
        }

        return result;
    }

    private static List<Observation> CountrySums(IReadOnlyList<Observation> counties, GeographyReference geography, IssueLog issues)
    {
        var expected = geography.AtLevel(GeoLevels.Nuts3).Count();
        var result = new List<Observation>();
        foreach (var group in counties.GroupBy(o => (o.IndicatorId, o.Period)))
        {
            if (group.Count() == expected)
            {
                result.Add(new Observation(group.Key.IndicatorId, geography.CountryCode, group.Key.Period, group.Sum(o => o.Value)));
            }
            else
            {
                issues.Warning(IssueCodes.SourceMissingPeriod, $"{group.Key.IndicatorId} {group.Key.Period}: {group.Count()} of {expected} counties have a value; no national sum.", group.Key.Period);
            }
        }

        return result;
    }

    private static double? ReadValue(string cell, TableIndicator indicator, string where, TableRowLog log)
    {
        if (cell.Length == 0)
        {
            log.Empty[indicator.Definition.Id] = log.Empty.GetValueOrDefault(indicator.Definition.Id) + 1;
            return null;
        }

        if (!Numbers.TryParseFinite(cell, out var value))
        {
            log.Unreadable.Add($"{indicator.Definition.Id} {where} '{cell}'");
            return null;
        }

        if (indicator.Definition.Categories is { } categories && !categories.Any(c => c.Code == value))
        {
            log.Unreadable.Add($"{indicator.Definition.Id} {where} '{cell}' (not a category)");
            return null;
        }

        if (value < 0 && !indicator.AllowNegative)
        {
            log.Negative.Add($"{indicator.Definition.Id} {where} {value.ToString(CultureInfo.InvariantCulture)}");
            return null;
        }

        return value;
    }

    private int Column(string[] header, string name)
    {
        var key = NameNormalizer.Key(name);
        var found = Enumerable.Range(0, header.Length).Where(c => NameNormalizer.Key(header[c]) == key).ToList();
        return found.Count == 1
            ? found[0]
            : throw new InvalidDataException(
                $"{spec.DatasetId}: {(found.Count == 0 ? "no" : "more than one")} column '{name}' in header row {spec.Format.HeaderRow} ({string.Join(" | ", header.Select(h => h.Trim()))}).");
    }

    private static string Cell(string[] row, int index) => index >= 0 && index < row.Length ? row[index].Trim() : "";

    /// <summary>The date the input was last changed: the CKAN package's modification date, else the server's Last-Modified header.</summary>
    private static string? UpdatedOn(TabularInputFile file) =>
        file.Package?.MetadataModified is { Length: >= 10 } modified
            ? modified[..10]
            : DateTimeOffset.TryParse(file.File.LastModified, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var date)
                ? date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture)
                : null;
}
