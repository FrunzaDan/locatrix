namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm;

/// <summary>
/// One UAT's value for one variable and year: the mean over its complete cells of each cell's year (mean daily value for
/// temperatures, total for precipitation) and of each cell's threshold days. <paramref name="Cells"/> is 0 when a stand-in
/// cell gave the value (<see cref="ClimateCellTable.StandIn"/>).
/// </summary>
public sealed record ClimatePlaceValue(string Id, int Cells, double Value, double? Days);

/// <summary>
/// What one file (a variable's year) reduces to, kept in the disk cache by the file's SHA-256 (ADR-0068): the UATs'
/// values and the counts the build report needs.
/// </summary>
/// <param name="Grid">The grid's signature; <paramref name="GridText"/> describes it.</param>
/// <param name="Title">The file's title attribute: the window of its observation day.</param>
/// <param name="CellsComplete">Cells with a value on every day.</param>
/// <param name="CellsPartial">Cells with values on some days only: left out, reported.</param>
/// <param name="CellsPartialInPlaces">Of those, the cells whose centre lies in a UAT.</param>
/// <param name="CellsOutside">Complete cells whose centre lies in no UAT (abroad, at sea or on the Danube's far bank): not used.</param>
/// <param name="Implausible">Cell-days outside <see cref="ClimateGridReader.Plausible"/>, counted as missing.</param>
/// <param name="Missing">UATs with no complete cell and no complete stand-in cell: no value.</param>
public sealed record ClimateYearResult(
    int Year,
    ClimateVariable Variable,
    string Grid,
    string GridText,
    string Title,
    int Days,
    int CellsComplete,
    int CellsPartial,
    int CellsPartialInPlaces,
    int CellsOutside,
    long Implausible,
    IReadOnlyList<ClimatePlaceValue> Places,
    IReadOnlyList<string> Missing);

/// <summary>Turns a year of cell sums into UAT values through a cell → UAT table (ADR-0068).</summary>
public static class ClimateYearReduction
{
    public static ClimateYearResult Reduce(ClimateCellYear year, ClimateCellTable table)
    {
        ArgumentNullException.ThrowIfNull(year);
        ArgumentNullException.ThrowIfNull(table);
        if (table.Grid != year.Grid.Signature || table.CellPlace.Length != year.Grid.Cells)
        {
            throw new ArgumentException("The cell table belongs to another grid.", nameof(table));
        }

        var places = table.Places.Count;
        var cells = new int[places];
        var values = new double[places];
        var days = new double[places];
        int complete = 0, partial = 0, partialInPlaces = 0, outside = 0;
        var counts = year.Variable != ClimateVariable.Precipitation;
        for (var cell = 0; cell < year.Grid.Cells; cell++)
        {
            var valid = year.ValidDays[cell];
            if (valid == 0)
            {
                continue;
            }

            var place = table.CellPlace[cell];
            if (valid != year.Days)
            {
                partial++;
                partialInPlaces += place >= 0 ? 1 : 0;
                continue;
            }

            complete++;
            if (place < 0)
            {
                outside++;
                continue;
            }

            cells[place]++;
            values[place] += CellValue(year, cell);
            days[place] += year.ThresholdDays[cell];
        }

        var result = new List<ClimatePlaceValue>(places);
        var missing = new List<string>();
        for (var p = 0; p < places; p++)
        {
            var id = table.Places[p];
            if (cells[p] > 0)
            {
                result.Add(new ClimatePlaceValue(id, cells[p], values[p] / cells[p], counts ? days[p] / cells[p] : null));
            }
            else if (table.StandIn[p] is var stand and >= 0 && year.ValidDays[stand] == year.Days)
            {
                result.Add(new ClimatePlaceValue(id, 0, CellValue(year, stand), counts ? year.ThresholdDays[stand] : null));
            }
            else
            {
                missing.Add(id);
            }
        }

        return new ClimateYearResult(year.Year, year.Variable, year.Grid.Signature, year.Grid.Describe(), year.Title, year.Days,
            complete, partial, partialInPlaces, outside, year.Implausible, result, missing);
    }

    /// <summary>A complete cell's year: the mean daily value (temperatures) or the total (precipitation).</summary>
    public static double CellValue(ClimateCellYear year, int cell)
    {
        ArgumentNullException.ThrowIfNull(year);
        return year.Variable == ClimateVariable.Precipitation ? year.Sum[cell] : year.Sum[cell] / year.Days;
    }

    /// <summary>
    /// The mean over a group of UATs weighted by their cells (a county, the country): the mean over all the group's
    /// cells. Stand-in UATs (0 cells) do not weigh in. Null when the group has no cell.
    /// </summary>
    public static (double Value, double? Days, int Cells)? Mean(IEnumerable<ClimatePlaceValue> members)
    {
        ArgumentNullException.ThrowIfNull(members);
        double sum = 0, days = 0;
        var cells = 0;
        var counts = false;
        foreach (var m in members.Where(m => m.Cells > 0))
        {
            sum += m.Value * m.Cells;
            days += (m.Days ?? 0) * m.Cells;
            counts |= m.Days is not null;
            cells += m.Cells;
        }

        return cells == 0 ? null : (sum / cells, counts ? days / cells : null, cells);
    }
}
