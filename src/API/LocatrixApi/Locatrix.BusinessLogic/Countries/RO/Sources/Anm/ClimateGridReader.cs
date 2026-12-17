using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using PureHDF;
using PureHDF.Selections;
using PureHDF.VOL.Native;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anm;

/// <summary>The three daily variables of ANM's climate grids, each one NetCDF-4 file per year (ADR-0068).</summary>
public enum ClimateVariable
{
    Precipitation,
    MinimumTemperature,
    MaximumTemperature,
}

/// <summary>
/// The coordinates of one file's grid: cell centres in degrees, longitude west to east, latitude as the file orders it
/// (north to south in every ANM file read so far). The data's dimensions are (time, lat, lon).
/// </summary>
public sealed record ClimateGrid(double[] Lon, double[] Lat)
{
    public int Cells => Lon.Length * Lat.Length;

    /// <summary>
    /// SHA-256 of the coordinates' bytes (hex): two files with the same signature have the same cells, so one cell → UAT
    /// table serves both. ANM's files are not all on one grid (1961: 972 × 483 cells; 2024–2025: 1,016 × 497).
    /// </summary>
    public string Signature { get; } = Hash(Lon, Lat);

    /// <summary>"1,016 × 497 cells, lon 20.0178–30.1678, lat 43.3789–48.3389".</summary>
    public string Describe() => string.Create(CultureInfo.InvariantCulture,
        $"{Lon.Length:N0} × {Lat.Length:N0} cells, lon {Lon.Min():0.0###}–{Lon.Max():0.0###}, lat {Lat.Min():0.0###}–{Lat.Max():0.0###}");

    private static string Hash(double[] lon, double[] lat)
    {
        ArgumentNullException.ThrowIfNull(lon);
        ArgumentNullException.ThrowIfNull(lat);
        var bytes = new byte[(lon.Length + lat.Length + 2) * sizeof(double)];
        var span = bytes.AsSpan();
        BitConverter.TryWriteBytes(span, (double)lon.Length);
        BitConverter.TryWriteBytes(span[8..], (double)lat.Length);
        Buffer.BlockCopy(lon, 0, bytes, 16, lon.Length * sizeof(double));
        Buffer.BlockCopy(lat, 0, bytes, 16 + (lon.Length * sizeof(double)), lat.Length * sizeof(double));
        return Convert.ToHexStringLower(SHA256.HashData(bytes));
    }
}

/// <summary>
/// One variable's year summed per grid cell: the sum of the valid daily values, the number of valid days and the days
/// past the variable's threshold (<see cref="ClimateGridReader.Threshold"/>). A cell outside ANM's mask has 0 valid days.
/// </summary>
public sealed class ClimateCellYear(ClimateGrid grid, int year, ClimateVariable variable, int days, string title)
{
    public ClimateGrid Grid { get; } = grid;

    public int Year { get; } = year;

    public ClimateVariable Variable { get; } = variable;

    /// <summary>The days in the file (the days of the year: checked when read).</summary>
    public int Days { get; } = days;

    /// <summary>The file's <c>title</c> attribute ("Daily maximum air temperature 06 - 18 UTC"): the observation day's window.</summary>
    public string Title { get; } = title;

    public double[] Sum { get; } = new double[grid.Cells];

    public short[] ValidDays { get; } = new short[grid.Cells];

    public short[] ThresholdDays { get; } = new short[grid.Cells];

    /// <summary>Cell-days with a value outside <see cref="ClimateGridReader.Plausible"/>: counted as missing, reported.</summary>
    public long Implausible { get; set; }
}

/// <summary>
/// Reads one of ANM's daily grid files (NetCDF-4, an HDF5 file) with PureHDF (MIT, managed code; ADR-0068): the
/// coordinates, the time axis (checked to be every day of the file's year once) and the daily values one day at a time,
/// each day being one deflate-compressed chunk, so a year never sits in memory whole. Values are 32-bit floats with NaN
/// as fill value (outside ANM's mask). Spike 2026-12-07: 1.0–2.0 s per file-year, 113 MB peak resident memory.
/// </summary>
public static class ClimateGridReader
{
    /// <summary>
    /// The reduction's version in its cache keys (ADR-0071): bump it in the same change as anything that may change a
    /// reduced year or a cell → UAT table (and add the new pinned hash in <c>ClimateGoldenTests</c>, which fails until then).
    /// </summary>
    public const int AnalysisVersion = 1;

    /// <summary>
    /// The reduction's own code (with <see cref="ClimateCellTable"/>, <see cref="ClimateYearReduction"/> and the locator
    /// that gives a cell its UAT), for cache keys. The inputs are keyed by what they are: each file by its SHA-256, the grid
    /// by its signature and the UAT polygons by their hash.
    /// </summary>
    public static readonly IReadOnlyList<string> CodePaths =
    [
        "Locatrix.BusinessLogic/Countries/RO/Sources/Anm/ClimateGridReader.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Anm/ClimateCellTable.cs",
        "Locatrix.BusinessLogic/Countries/RO/Sources/Anm/ClimateYearReduction.cs",
        "Locatrix.BusinessLogic/Core/Geography/LowestLevelLocator.cs",
        "Locatrix.BusinessLogic/Core/Geography/PointInAreaIndex.cs",
    ];

    /// <summary>The packages the reduction computes with (their versions from <c>Directory.Packages.props</c> are in the key).</summary>
    public static readonly IReadOnlyList<string> Packages = ["NetTopologySuite", "PureHDF"];

    /// <summary>The code part of the reduction's cache keys (<see cref="Core.Pipeline.StepCode.AnalysisHash"/>).</summary>
    public static string CodeHash { get; } = Core.Pipeline.StepCode.AnalysisHash(AnalysisVersion, CodePaths, Packages);

    /// <summary>The variable's name inside ANM's files.</summary>
    public static string DatasetName(ClimateVariable variable) => variable switch
    {
        ClimateVariable.Precipitation => "daily_precipitation",
        ClimateVariable.MinimumTemperature => "daily_minimum_temp",
        _ => "daily_maximum_temp",
    };

    /// <summary>Whether a daily value counts towards the variable's day count: maximum ≥ 30 °C, minimum &lt; 0 °C; none for precipitation.</summary>
    public static bool Threshold(ClimateVariable variable, float value) => variable switch
    {
        ClimateVariable.MaximumTemperature => value >= 30f,
        ClimateVariable.MinimumTemperature => value < 0f,
        _ => false,
    };

    /// <summary>The values taken as real: −60 to 60 °C, 0 to 1,000 mm a day (Romania's records lie well inside).</summary>
    public static bool Plausible(ClimateVariable variable, float value) => variable == ClimateVariable.Precipitation
        ? value is >= 0f and <= 1000f
        : value is >= -60f and <= 60f;

    /// <summary>Reads the grid only (cheap: the coordinates are two small contiguous arrays).</summary>
    public static ClimateGrid ReadGrid(string path)
    {
        using var file = H5File.OpenRead(path);
        return ReadGrid(file);
    }

    /// <summary>Sums the year of <paramref name="variable"/> in the file per cell. The file must hold every day of <paramref name="year"/> once.</summary>
    public static ClimateCellYear ReadYear(string path, int year, ClimateVariable variable, CancellationToken ct = default)
    {
        using var file = H5File.OpenRead(path);
        var grid = ReadGrid(file);
        var data = file.Dataset(DatasetName(variable));
        var dims = data.Space.Dimensions;
        if (dims.Length != 3 || (int)dims[1] != grid.Lat.Length || (int)dims[2] != grid.Lon.Length)
        {
            throw new InvalidDataException($"{DatasetName(variable)} has dimensions [{string.Join(", ", dims)}], not (time, {grid.Lat.Length} lat, {grid.Lon.Length} lon).");
        }

        if (data.Type.Class != H5DataTypeClass.FloatingPoint || data.Type.Size != 4)
        {
            throw new InvalidDataException($"{DatasetName(variable)} holds {data.Type.Class} of {data.Type.Size} bytes, not 32-bit floats.");
        }

        var days = DaysOf(file, year);
        if ((int)dims[0] != days.Count)
        {
            throw new InvalidDataException($"{DatasetName(variable)} has {dims[0]} time steps; the time axis has {days.Count}.");
        }

        var title = file.AttributeExists("title") ? file.Attribute("title").Read<string>() : "";
        var result = new ClimateCellYear(grid, year, variable, days.Count, title);
        var cells = (ulong)grid.Cells;
        var day = new float[grid.Cells];
        for (var t = 0; t < days.Count; t++)
        {
            ct.ThrowIfCancellationRequested();
            var selection = new HyperslabSelection(rank: 3, starts: [(ulong)t, 0, 0], blocks: [1, dims[1], dims[2]]);
            data.Read(day, fileSelection: selection, memoryDims: [cells]);
            Add(result, day);
        }

        return result;
    }

    /// <summary>Adds one day's values (row-major lat × lon) to the year's sums.</summary>
    public static void Add(ClimateCellYear year, ReadOnlySpan<float> day)
    {
        ArgumentNullException.ThrowIfNull(year);
        if (day.Length != year.Grid.Cells)
        {
            throw new ArgumentException($"A day of {day.Length} values on a grid of {year.Grid.Cells} cells.", nameof(day));
        }

        for (var i = 0; i < day.Length; i++)
        {
            var value = day[i];
            if (float.IsNaN(value))
            {
                continue;
            }

            if (!Plausible(year.Variable, value))
            {
                year.Implausible++;
                continue;
            }

            year.Sum[i] += value;
            year.ValidDays[i]++;
            if (Threshold(year.Variable, value))
            {
                year.ThresholdDays[i]++;
            }
        }
    }

    /// <summary>
    /// The dates of the time axis (CF <c>days since …</c>; ANM writes "days since 2024-12-31T18:00:00" or "days since
    /// 1960-12-31 18:00:00" with values 1 … N): each is the calendar date of its time stamp; they must be every day of
    /// <paramref name="year"/>, each once.
    /// </summary>
    public static IReadOnlyList<DateOnly> DaysOf(NativeFile file, int year)
    {
        ArgumentNullException.ThrowIfNull(file);
        var time = file.Dataset("time");
        var units = time.Attribute("units").Read<string>();
        var origin = Origin(units);
        double[] values = time.Type.Class == H5DataTypeClass.FixedPoint
            ? [.. time.Read<int[]>().Select(v => (double)v)]
            : time.Type.Size == 4 ? [.. time.Read<float[]>().Select(v => (double)v)] : time.Read<double[]>();
        var dates = values.Select(v => DateOnly.FromDateTime(origin.AddDays(v))).ToList();
        var expected = DateTime.IsLeapYear(year) ? 366 : 365;
        var distinct = dates.Distinct().Count();
        if (dates.Count != expected || distinct != expected || dates.Any(d => d.Year != year))
        {
            throw new InvalidDataException(string.Create(CultureInfo.InvariantCulture,
                $"The time axis ({units}) holds {dates.Count} steps, {distinct} distinct dates from {dates.Min():yyyy-MM-dd} to {dates.Max():yyyy-MM-dd}; expected the {expected} days of {year}."));
        }

        return dates;
    }

    /// <summary>The origin of CF time units "days since yyyy-MM-dd[T| ]HH:mm:ss"; any other unit is refused.</summary>
    public static DateTime Origin(string units)
    {
        ArgumentNullException.ThrowIfNull(units);
        const string prefix = "days since ";
        if (!units.StartsWith(prefix, StringComparison.Ordinal) ||
            !DateTime.TryParse(units[prefix.Length..].Trim(), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var origin))
        {
            throw new InvalidDataException($"Time units \"{units}\" are not \"days since <date>\".");
        }

        return origin;
    }

    private static ClimateGrid ReadGrid(NativeFile file)
    {
        var lon = Coordinates(file, "lon");
        var lat = Coordinates(file, "lat");
        Regular(lon, "lon");
        Regular(lat, "lat");
        return new ClimateGrid(lon, lat);
    }

    private static double[] Coordinates(NativeFile file, string name)
    {
        var dataset = file.Dataset(name);
        return dataset.Type.Size == 4 ? [.. dataset.Read<float[]>().Select(v => (double)v)] : dataset.Read<double[]>();
    }

    /// <summary>The cell lookup assumes evenly spaced centres (0.01° in every ANM file read so far); anything else is refused.</summary>
    private static void Regular(double[] axis, string name)
    {
        if (axis.Length < 2)
        {
            throw new InvalidDataException($"{name} has {axis.Length} values.");
        }

        var step = axis[1] - axis[0];
        for (var i = 2; i < axis.Length; i++)
        {
            if (Math.Abs(axis[i] - axis[i - 1] - step) > Math.Abs(step) * 1e-3)
            {
                throw new InvalidDataException(string.Create(CultureInfo.InvariantCulture, $"{name} is not evenly spaced at index {i} ({axis[i - 1]} → {axis[i]}, step {step})."));
            }
        }
    }
}
