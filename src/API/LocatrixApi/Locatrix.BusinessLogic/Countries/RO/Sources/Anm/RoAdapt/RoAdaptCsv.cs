using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Text;
namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;

/// <summary>
/// RO-ADAPT's yearly tables (<c>data/table/csv/{uat,jud,reg}/&lt;code&gt;_&lt;rcp&gt;_year_50_19710101_21001231.csv</c>, checked
/// 2026-12-04): one row per place and year, <c>ID,date,p50,…,year,month</c>. <c>ID</c> is the UAT's SIRUTA code, the
/// county's ISO 3166-2:RO letters ("DB", "B") or the development region's number ("1"–"8"). The percentile columns differ
/// by parameter: <c>p50,pmin,p01,p25,p75,p99,pmax</c> for the basic variables, <c>p50,pmin,p10,p90,pmax</c> for the
/// indices. Values have one decimal, with a point.
/// </summary>
public static class RoAdaptCsv
{
    /// <summary>One row read: the place's id in the file, the year and the three columns asked for.</summary>
    public sealed record Row(string Id, int Year, double Central, double Low, double High);

    /// <summary>
    /// Streams the rows of a table, reading <paramref name="central"/>, <paramref name="low"/> and <paramref name="high"/>
    /// by their header names. A header without one of them, or a row whose year or values do not parse, throws
    /// <see cref="InvalidDataException"/> (the source changed: the step fails and the published version stays).
    /// </summary>
    public static IEnumerable<Row> Read(TextReader reader, string central, string low, string high)
    {
        ArgumentNullException.ThrowIfNull(reader);
        int[]? columns = null;
        var line = 0;
        foreach (var record in CsvReader.Stream(reader, ','))
        {
            line++;
            var fields = record.Fields;
            if (columns is null)
            {
                columns = [Column(fields, "ID"), Column(fields, "year"), Column(fields, central), Column(fields, low), Column(fields, high)];
                continue;
            }

            if (fields.Length == 1 && fields[0].Length == 0)
            {
                continue;
            }

            if (fields.Length <= columns.Max())
            {
                throw new InvalidDataException($"Line {line} has {fields.Length} fields; the header has more.");
            }

            var id = fields[columns[0]].Trim();
            if (id.Length == 0 || !int.TryParse(fields[columns[1]], NumberStyles.None, CultureInfo.InvariantCulture, out var year))
            {
                throw new InvalidDataException($"Line {line} has no place id or no year: '{string.Join(',', fields)}'.");
            }

            yield return new Row(id, year, Number(fields[columns[2]], line), Number(fields[columns[3]], line), Number(fields[columns[4]], line));
        }

        if (columns is null)
        {
            throw new InvalidDataException("The table is empty.");
        }
    }

    private static int Column(string[] header, string name)
    {
        var index = Array.FindIndex(header, h => h.Trim().Equals(name, StringComparison.Ordinal));
        return index >= 0
            ? index
            : throw new InvalidDataException($"The header has no column '{name}': {string.Join(',', header)}.");
    }

    private static double Number(string text, int line) =>
        Numbers.TryParseFinite(text, out var value)
            ? value
            : throw new InvalidDataException($"Line {line}: '{text}' is not a number.");

    /// <summary>A 30-year window: its period id ("2021-2050") and first and last year.</summary>
    public sealed record Window(string Period, int From, int To);

    /// <summary>The windows Locatrix publishes (owner, wave 15 Q16): the reference period and three future ones.</summary>
    public static IReadOnlyList<Window> Windows { get; } =
    [
        new("1971-2000", 1971, 2000),
        new("2021-2050", 2021, 2050),
        new("2041-2070", 2041, 2070),
        new("2071-2100", 2071, 2100),
    ];

    /// <summary>A place's means over one window.</summary>
    public sealed record WindowMean(string Id, string Period, double Central, double Low, double High);

    /// <summary>What <see cref="WindowMeans"/> found: the means, and each place and window it left out for missing years.</summary>
    public sealed record WindowResult(IReadOnlyList<WindowMean> Means, IReadOnlyList<string> Incomplete, int Rows, int Duplicates);

    /// <summary>
    /// The mean of each column over each window's years, per place. A place lacking any year of a window gets no value
    /// for that window (listed in <see cref="WindowResult.Incomplete"/>); a second row for the same place and year is
    /// counted in <see cref="WindowResult.Duplicates"/> and ignored. Not rounded: the builder rounds the published values
    /// (<see cref="RoAdaptClimateBuilder.Published"/>), so no mean is taken of rounded numbers.
    /// </summary>
    public static WindowResult WindowMeans(IEnumerable<Row> rows, IReadOnlyList<Window> windows)
    {
        ArgumentNullException.ThrowIfNull(rows);
        ArgumentNullException.ThrowIfNull(windows);
        var byPlace = new Dictionary<string, Dictionary<int, Row>>(StringComparer.Ordinal);
        var count = 0;
        var duplicates = 0;
        foreach (var row in rows)
        {
            count++;
            if (!byPlace.TryGetValue(row.Id, out var years))
            {
                byPlace[row.Id] = years = [];
            }

            if (!years.TryAdd(row.Year, row))
            {
                duplicates++;
            }
        }

        var means = new List<WindowMean>();
        var incomplete = new List<string>();
        foreach (var (id, years) in byPlace.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            foreach (var window in windows)
            {
                var inWindow = Enumerable.Range(window.From, window.To - window.From + 1).Select(y => years.GetValueOrDefault(y)).ToList();
                if (inWindow.Any(r => r is null))
                {
                    incomplete.Add($"{id} {window.Period}");
                    continue;
                }

                means.Add(new WindowMean(id, window.Period, inWindow.Average(r => r!.Central), inWindow.Average(r => r!.Low), inWindow.Average(r => r!.High)));
            }
        }

        return new WindowResult(means, incomplete, count, duplicates);
    }
}
