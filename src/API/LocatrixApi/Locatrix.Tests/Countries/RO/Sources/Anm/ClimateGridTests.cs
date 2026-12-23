using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Anm;

/// <summary>
/// ANM's daily climate grids (ADR-0068). The fixture <c>anm-tmax-2025-sample.nc</c> is a 6 × 5 cell window of every day
/// of ANM's <c>daily_tmax_synop_2025.nc</c> (downloaded 2026-12-07; rows 463–467, columns 488–493: lon 24.8978–24.9478,
/// lat 43.6689–43.7089, the Danube by Turnu Măgurele), written by PureHDF with the source's names, time units, chunking
/// (one day per chunk) and deflate level 9. 8 cells hold values, 22 lie outside ANM's mask (NaN). The expected sums were
/// read from the source file itself.
/// </summary>
public sealed class ClimateGridTests
{
    private static readonly string Sample = Path.Combine(AppContext.BaseDirectory, "Fixtures", "anm-tmax-2025-sample.nc");

    [Fact]
    public void Reads_every_day_of_the_sample_per_cell()
    {
        var year = ClimateGridReader.ReadYear(Sample, 2025, ClimateVariable.MaximumTemperature, TestContext.Current.CancellationToken);

        Assert.Equal(365, year.Days);
        Assert.Equal(6, year.Grid.Lon.Length);
        Assert.Equal(5, year.Grid.Lat.Length);
        Assert.Equal(24.897760186321463, year.Grid.Lon[0], 12);
        Assert.Equal(43.70890401434106, year.Grid.Lat[0], 12);
        Assert.Equal("Daily maximum air temperature 06 - 18 UTC", year.Title);
        Assert.Equal(8, year.ValidDays.Count(d => d == 365));
        Assert.Equal(22, year.ValidDays.Count(d => d == 0));
        Assert.Equal(7069.9, year.Sum[0], 2);
        Assert.Equal(82, year.ThresholdDays[0]);
        Assert.Equal(6932.4, year.Sum[7], 2);
        Assert.Equal(77, year.ThresholdDays[7]);
        Assert.Equal(0, year.Implausible);
        Assert.Equal(7069.9 / 365, ClimateYearReduction.CellValue(year, 0), 3);
    }

    [Fact]
    public void Refuses_a_file_whose_days_are_not_the_year()
    {
        var error = Assert.Throws<InvalidDataException>(() => ClimateGridReader.ReadYear(Sample, 2024, ClimateVariable.MaximumTemperature, TestContext.Current.CancellationToken));

        Assert.Contains("expected the 366 days of 2024", error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("days since 2024-12-31T18:00:00", 2024, 12, 31, 18)]
    [InlineData("days since 1960-12-31 18:00:00", 1960, 12, 31, 18)]
    [InlineData("days since 2023-12-31T06:00:00", 2023, 12, 31, 6)]
    public void Reads_cf_time_units_as_anm_writes_them(string units, int year, int month, int day, int hour) =>
        Assert.Equal(new DateTime(year, month, day, hour, 0, 0, DateTimeKind.Utc), ClimateGridReader.Origin(units));

    [Fact]
    public void Refuses_other_time_units() =>
        Assert.Throws<InvalidDataException>(() => ClimateGridReader.Origin("hours since 1961-01-01"));

    [Theory]
    [InlineData(ClimateVariable.MaximumTemperature, 30f, true)]
    [InlineData(ClimateVariable.MaximumTemperature, 29.9f, false)]
    [InlineData(ClimateVariable.MinimumTemperature, -0.1f, true)]
    [InlineData(ClimateVariable.MinimumTemperature, 0f, false)]
    [InlineData(ClimateVariable.Precipitation, 50f, false)]
    public void Counts_hot_and_frost_days(ClimateVariable variable, float value, bool counted) =>
        Assert.Equal(counted, ClimateGridReader.Threshold(variable, value));

    [Fact]
    public void Gives_each_cell_the_uat_covering_its_centre_and_a_stand_in_to_a_uat_without_one()
    {
        var grid = ClimateGridReader.ReadGrid(Sample);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        // West: the first three columns of the first row; tiny: a square between cell centres of the second row.
        var west = Box(factory, 24.8928, 43.7039, 24.9228, 43.7139);
        var tiny = Box(factory, 24.9060, 43.6950, 24.9090, 43.6980);
        var polygons = new Dictionary<string, Geometry>(StringComparer.Ordinal) { ["RO_A"] = west, ["RO_B"] = tiny };

        var table = ClimateCellTable.Build(grid, polygons, p => polygons.FirstOrDefault(kv => kv.Value.Covers(p)).Key);

        Assert.Equal(["RO_A", "RO_B"], table.Places);
        Assert.Equal([0, 0, 0, -1, -1, -1], table.CellPlace[..6]);
        Assert.Equal(-1, table.StandIn[0]);
        Assert.Equal(7, table.StandIn[1]);

        var year = ClimateGridReader.ReadYear(Sample, 2025, ClimateVariable.MaximumTemperature, TestContext.Current.CancellationToken);
        var result = ClimateYearReduction.Reduce(year, table);

        var a = Assert.Single(result.Places, p => p.Id == "RO_A");
        Assert.Equal(3, a.Cells);
        Assert.Equal((7069.9 + 7073.2 + 7077.5) / 3 / 365, a.Value, 3);
        Assert.Equal((82 + 82 + 83) / 3.0, a.Days!.Value, 6);
        var b = Assert.Single(result.Places, p => p.Id == "RO_B");
        Assert.Equal(0, b.Cells);
        Assert.Equal(6932.4 / 365, b.Value, 3);
        Assert.Equal(8, result.CellsComplete);
        Assert.Equal(5, result.CellsOutside);
        Assert.Empty(result.Missing);
    }

    [Fact]
    public void Leaves_out_cells_with_values_on_some_days_only()
    {
        var grid = new ClimateGrid([20.0, 20.01], [45.0]);
        var table = new ClimateCellTable(grid.Signature, ["RO_A"], [0, 0], [-1]);
        var year = new ClimateCellYear(grid, 2025, ClimateVariable.Precipitation, 2, "test");
        ClimateGridReader.Add(year, [1f, 2f]);
        ClimateGridReader.Add(year, [3f, float.NaN]);
        ClimateGridReader.Add(year, [-5f, float.NaN]);

        var result = ClimateYearReduction.Reduce(year, table);

        var a = Assert.Single(result.Places);
        Assert.Equal(1, a.Cells);
        Assert.Equal(4, a.Value, 6);
        Assert.Null(a.Days);
        Assert.Equal(1, result.CellsPartial);
        Assert.Equal(1, result.CellsPartialInPlaces);
        Assert.Equal(1, result.Implausible);
    }

    [Fact]
    public void Weighs_county_and_national_means_by_cells_and_never_by_stand_ins()
    {
        var mean = ClimateYearReduction.Mean(
        [
            new ClimatePlaceValue("RO_A", 3, 10, 2),
            new ClimatePlaceValue("RO_B", 1, 14, 6),
            new ClimatePlaceValue("RO_C", 0, 100, 100),
        ]);

        Assert.NotNull(mean);
        Assert.Equal(11, mean.Value.Value, 9);
        Assert.Equal(3, mean.Value.Days!.Value, 9);
        Assert.Equal(4, mean.Value.Cells);
        Assert.Null(ClimateYearReduction.Mean([new ClimatePlaceValue("RO_C", 0, 1, null)]));
    }

    [Fact]
    public void Lists_the_package_files_by_variable_and_year()
    {
        CkanResource[] resources =
        [
            new("Precipitații 1961", "NetCDF", "https://opendata.meteoromania.ro/data/daily/precip/daily_precip_1961.nc", null),
            new("Tmax 1961", "NetCDF", "https://opendata.meteoromania.ro/data/daily/tmax/daily_tmax_synop_1961.nc", null),
            new("Tmin 1961", "NetCDF", "https://opendata.meteoromania.ro/data/daily/tmin/daily_tmin_synop_1961.nc", null),
            new("Other", "PDF", "https://opendata.meteoromania.ro/data/daily/readme.pdf", null),
        ];

        var files = ClimateUatBuilder.Resources(resources);

        Assert.Equal(
            [ClimateVariable.Precipitation, ClimateVariable.MinimumTemperature, ClimateVariable.MaximumTemperature],
            files.Select(f => f.Variable));
        Assert.All(files, f => Assert.Equal(1961, f.Year));
        Assert.Equal("1961–1963, 1965, 2024–2025", ClimateUatBuilder.Ranges([2025, 1962, 1961, 1963, 1965, 2024]));
    }

    [Fact]
    public void Publishes_uat_county_and_national_values_with_their_day_counts()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO317", "RO", GeoLevels.Nuts3, "Teleorman", "RO", RomanianCodes.Of(siruta: "349", nuts: "RO317", countyCode: "34")),
            new("RO_153400", "RO", GeoLevels.Lau, "Năsturelu", "RO317", RomanianCodes.Of(siruta: "153400", nuts: "RO317", lau: "RO_153400", countyCode: "34")),
            new("RO_151790", "RO", GeoLevels.Lau, "Municipiul Alexandria", "RO317", RomanianCodes.Of(siruta: "151790", nuts: "RO317", lau: "RO_151790", countyCode: "34")),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", entities, null, RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
        var context = new BuildContext(new NoRawStore(), geography, new IssueLog());
        ClimateYearResult Result(ClimateVariable variable, params ClimatePlaceValue[] places) =>
            new(2025, variable, "grid", "grid", "title", 365, 10, 0, 0, 0, 0, places, []);

        var observations = ClimateUatBuilder.Observations(
        [
            Result(ClimateVariable.MaximumTemperature, new("RO_151790", 3, 18.0, 70), new("RO_153400", 1, 19.0, 90)),
            Result(ClimateVariable.Precipitation, new("RO_151790", 3, 500.04, null), new("RO_153400", 1, 600.0, null)),
        ], context);

        double Value(string indicator, string geo) => Assert.Single(observations, o => o.IndicatorId == indicator && o.GeoId == geo).Value;
        Assert.Equal(18.25, Value("tmax_mean", "RO317"));
        Assert.Equal(75, Value("hot_days", "RO"));
        Assert.Equal(500.0, Value("precipitation_total", "RO_151790"));
        Assert.Equal(525.0, Value("precipitation_total", "RO"));
        Assert.DoesNotContain(observations, o => o.IndicatorId == "frost_days");
        Assert.All(observations, o => Assert.Equal("2025", o.Period));
    }

    [Fact]
    public void The_first_year_of_the_new_grid_carries_the_series_break_flag()
    {
        Locatrix.Domain.Observations.Observation[] observations = [new("tmin_mean", "RO", "2022", 5.0), new("tmin_mean", "RO", "2023", 6.0), new("tmin_mean", "RO", "2024", 6.5)];

        var flagged = ClimateUatBuilder.FlagSeriesBreak(observations, ClimateUatBuilder.GridBreak);

        Assert.Equal(2023, ClimateUatBuilder.GridBreak.Year);
        Assert.Null(flagged[0].Flag);
        Assert.Equal(ClimateUatBuilder.GridBreak.Code, flagged[1].Flag);
        Assert.Null(flagged[2].Flag);
    }

    [Theory]
    [InlineData("tmax_mean", false)]
    [InlineData("hot_days", false)]
    [InlineData("tmin_mean", true)]
    [InlineData("frost_days", true)]
    [InlineData("precipitation_total", true)]
    public void Only_figures_the_new_grid_makes_incomparable_carry_the_flag(string indicator, bool flagged)
    {
        var value = Assert.Single(ClimateUatBuilder.FlagSeriesBreak([new(indicator, "RO", "2023", 1.0)], ClimateUatBuilder.GridBreak));

        Assert.Equal(flagged ? ClimateUatBuilder.GridBreak.Code : null, value.Flag);
    }

    private static Polygon Box(GeometryFactory factory, double x0, double y0, double x1, double y1) =>
        factory.CreatePolygon([new(x0, y0), new(x1, y0), new(x1, y1), new(x0, y1), new(x0, y0)]);

    private sealed class NoRawStore : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) => throw new NotSupportedException();

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
