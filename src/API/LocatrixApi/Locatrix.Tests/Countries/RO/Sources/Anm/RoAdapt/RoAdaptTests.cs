using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm.RoAdapt;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Core.Specs;

namespace Locatrix.Tests.Countries.RO.Sources.Anm.RoAdapt;

/// <summary>
/// RO-ADAPT climate projections (wave 15 R, ADR-0041). The parser tests use real lines of RO-ADAPT's tables, fetched
/// 2026-12-04: Năsturelu (SIRUTA 153400, Teleorman) in <c>uat/tasAdjust_rcp45_year_50_19710101_21001231.csv</c> and the
/// Sud-Vest region ("4") in <c>reg/hwd_rcp45_year_50_19710101_21001231.csv</c>. The builder test serves generated
/// tables (one value per place and year) for a small geography.
/// </summary>
public sealed class RoAdaptTests : IDisposable
{
    private const string BasicHeader = "ID,date,p50,pmin,p01,p25,p75,p99,pmax,year,month";

    /// <summary>Năsturelu, mean temperature under RCP4.5, 1971–2000: every line of the window, as published.</summary>
    private static readonly string[] Nasturelu1971To2000 =
    [
        "\"153400\",1971/07/15,10.5,9.3,9.3,10.3,10.9,12.6,12.6,\"1971\",\"7\"",
        "\"153400\",1972/07/15,12.1,10.3,10.3,10.7,12.5,12.9,12.9,\"1972\",\"7\"",
        "\"153400\",1973/07/15,11.2,10.2,10.2,10.5,11.4,12.7,12.7,\"1973\",\"7\"",
        "\"153400\",1974/07/15,11,10.4,10.4,10.8,11.3,11.8,11.8,\"1974\",\"7\"",
        "\"153400\",1975/07/15,10.7,9.3,9.3,10.1,11.3,11.5,11.5,\"1975\",\"7\"",
        "\"153400\",1976/07/15,10.2,9,9,10.1,11.1,11.8,11.8,\"1976\",\"7\"",
        "\"153400\",1977/07/15,11.2,9.8,9.8,10.1,11.3,11.9,11.9,\"1977\",\"7\"",
        "\"153400\",1978/07/15,10.9,9.7,9.7,10.4,11.8,12.3,12.3,\"1978\",\"7\"",
        "\"153400\",1979/07/15,11.1,11,11,11.1,11.4,12.7,12.7,\"1979\",\"7\"",
        "\"153400\",1980/07/15,10.7,9.6,9.6,10.3,11.8,12.7,12.7,\"1980\",\"7\"",
        "\"153400\",1981/07/15,10.9,10.2,10.2,10.4,11.5,12.1,12.1,\"1981\",\"7\"",
        "\"153400\",1982/07/15,10.5,9,9,10.4,11.4,11.9,11.9,\"1982\",\"7\"",
        "\"153400\",1983/07/15,10.8,9.9,9.9,10.6,11.7,12.5,12.5,\"1983\",\"7\"",
        "\"153400\",1984/07/15,10.7,9.3,9.3,10.5,11.7,12,12,\"1984\",\"7\"",
        "\"153400\",1985/07/15,10.7,9.3,9.3,10.4,11.7,11.9,11.9,\"1985\",\"7\"",
        "\"153400\",1986/07/15,10.6,9.9,9.9,10.5,11.4,12,12,\"1986\",\"7\"",
        "\"153400\",1987/07/15,11.1,8.8,8.8,10.4,11.5,12.2,12.2,\"1987\",\"7\"",
        "\"153400\",1988/07/15,10.5,9.4,9.4,10.4,11.5,11.9,11.9,\"1988\",\"7\"",
        "\"153400\",1989/07/15,11.4,9.8,9.8,10.7,11.7,12.5,12.5,\"1989\",\"7\"",
        "\"153400\",1990/07/15,10.5,10,10,10.3,11.9,12.1,12.1,\"1990\",\"7\"",
        "\"153400\",1991/07/15,11.3,9.7,9.7,10.5,11.9,12.2,12.2,\"1991\",\"7\"",
        "\"153400\",1992/07/15,11.3,9.6,9.6,10.9,11.7,12.7,12.7,\"1992\",\"7\"",
        "\"153400\",1993/07/15,11.3,10.2,10.2,10.9,12.2,13.1,13.1,\"1993\",\"7\"",
        "\"153400\",1994/07/15,10.9,9.8,9.8,10.4,12.1,12.4,12.4,\"1994\",\"7\"",
        "\"153400\",1995/07/15,11,9.9,9.9,10.1,11.5,12.1,12.1,\"1995\",\"7\"",
        "\"153400\",1996/07/15,11.2,10.5,10.5,11,11.8,12.9,12.9,\"1996\",\"7\"",
        "\"153400\",1997/07/15,11.4,10.1,10.1,10.5,12.1,12.3,12.3,\"1997\",\"7\"",
        "\"153400\",1998/07/15,10.9,10,10,10.6,12.1,12.5,12.5,\"1998\",\"7\"",
        "\"153400\",1999/07/15,11.3,10.2,10.2,10.8,12.1,12.4,12.4,\"1999\",\"7\"",
        "\"153400\",2000/07/15,12.1,9.7,9.7,11.6,12.5,12.8,12.8,\"2000\",\"7\"",
    ];

    private readonly string _directory = Directory.CreateTempSubdirectory("locatrix-roadapt-").FullName;

    public void Dispose() => Directory.Delete(_directory, recursive: true);

    [Fact]
    public void Reads_the_median_and_the_asked_percentiles_of_a_basic_variable_by_header_name()
    {
        var rows = RoAdaptCsv.Read(new StringReader(BasicHeader + "\n" + string.Join("\n", Nasturelu1971To2000.Take(2))), "p50", "p25", "p75").ToList();

        Assert.Equal(
            [new RoAdaptCsv.Row("153400", 1971, 10.5, 10.3, 10.9), new RoAdaptCsv.Row("153400", 1972, 12.1, 10.7, 12.5)],
            rows);
    }

    [Fact]
    public void Reads_the_p10_and_p90_columns_of_an_index_file_and_the_year_not_the_date()
    {
        const string text = "ID,date,p50,pmin,p10,p90,pmax,year,month\r\n\"4\",1971/07/02,4,3,3,10.9,11,\"1971\",\"7\"\r\n\"4\",1972/07/01,4.4,3,3,10,10.9,\"1972\",\"7\"\r\n";

        var rows = RoAdaptCsv.Read(new StringReader(text), "p50", "p10", "p90").ToList();

        Assert.Equal([new RoAdaptCsv.Row("4", 1971, 4, 3, 10.9), new RoAdaptCsv.Row("4", 1972, 4.4, 3, 10)], rows);
    }

    [Fact]
    public void A_missing_percentile_column_or_a_bad_value_stops_the_read()
    {
        var noColumn = Assert.Throws<InvalidDataException>(() =>
            RoAdaptCsv.Read(new StringReader(BasicHeader + "\n" + Nasturelu1971To2000[0]), "p50", "p10", "p90").ToList());
        Assert.Contains("'p10'", noColumn.Message, StringComparison.Ordinal);

        Assert.Throws<InvalidDataException>(() =>
            RoAdaptCsv.Read(new StringReader(BasicHeader + "\n\"153400\",1971/07/15,NA,9.3,9.3,10.3,10.9,12.6,12.6,\"1971\",\"7\""), "p50", "p25", "p75").ToList());
    }

    [Fact]
    public void Rounds_the_mean_of_the_unrounded_values_not_the_mean_of_rounded_ones()
    {
        // 29 × 0.004 + 0.1 = 0.216, ÷ 30 = 0.0072 → published 0.01; rounded first (0.00 and 0.10) they would average 0.0033 → 0.00.
        var rows = Enumerable.Range(1971, 30).Select(y => new RoAdaptCsv.Row("1", y, y == 1971 ? 0.1 : 0.004, 0, 0)).ToList();

        var mean = Assert.Single(RoAdaptCsv.WindowMeans(rows, RoAdaptCsv.Windows).Means);

        Assert.Equal(0.0072, mean.Central, 9);
        Assert.Equal(0.01, RoAdaptClimateBuilder.Published(mean.Central));
        Assert.Equal(0.0, RoAdaptClimateBuilder.Published(rows.Average(r => RoAdaptClimateBuilder.Published(r.Central))));
    }

    [Fact]
    public void A_window_mean_averages_the_thirty_yearly_values_and_a_window_with_a_missing_year_is_left_out()
    {
        var rows = RoAdaptCsv.Read(new StringReader(BasicHeader + "\n" + string.Join("\n", Nasturelu1971To2000)), "p50", "p25", "p75").ToList();

        var full = RoAdaptCsv.WindowMeans(rows, RoAdaptCsv.Windows);
        // Hand-checked: the 30 p50 values add up to 330.0 (mean 11.0); p25 to 316.3 (10.5433…); p75 to 350.8 (11.6933…).
        // The means are not rounded; the builder rounds what it publishes to 2 decimals (10.54, 11.69).
        var mean = Assert.Single(full.Means);
        Assert.Equal(("153400", "1971-2000"), (mean.Id, mean.Period));
        Assert.Equal(11.0, mean.Central, 9);
        Assert.Equal(316.3 / 30, mean.Low, 9);
        Assert.Equal(350.8 / 30, mean.High, 9);
        Assert.Equal(10.54, RoAdaptClimateBuilder.Published(mean.Low));
        Assert.Equal(11.69, RoAdaptClimateBuilder.Published(mean.High));
        Assert.Equal(["153400 2021-2050", "153400 2041-2070", "153400 2071-2100"], full.Incomplete);
        Assert.Equal(30, full.Rows);

        var gap = RoAdaptCsv.WindowMeans(rows.Where(r => r.Year != 1985).Append(rows[0]), RoAdaptCsv.Windows);
        Assert.Empty(gap.Means);
        Assert.Contains("153400 1971-2000", gap.Incomplete);
        Assert.Equal(1, gap.Duplicates);
    }

    [Fact]
    public void The_windows_are_the_four_thirty_year_periods_and_the_default_is_the_one_containing_the_build_year()
    {
        Assert.Equal(["1971-2000", "2021-2050", "2041-2070", "2071-2100"], RoAdaptCsv.Windows.Select(w => w.Period));
        Assert.All(RoAdaptCsv.Windows, w => Assert.Equal(30, w.To - w.From + 1));
        Assert.Equal(1, Locatrix.BusinessLogic.Products.Places.ModelledPeriods.DefaultIndex([.. RoAdaptCsv.Windows.Select(w => w.Period)], 2026));
    }

    [Fact]
    public void Every_parameter_has_a_modelled_median_per_scenario_with_its_band_and_a_direction_only_on_heat_and_drought()
    {
        Assert.Equal(6, KindSpecs.RoAdapt.Count);
        Assert.Equal(6, KindSpecs.RoAdapt.Select(p => p.Slug).Distinct().Count());
        foreach (var parameter in KindSpecs.RoAdapt)
        {
            var builder = new RoAdaptClimateBuilder(parameter);
            Assert.Equal(6, builder.Indicators.Count);
            Assert.All(builder.Indicators, i =>
            {
                Assert.Equal(IndicatorKind.Modelled, i.Kind);
                Assert.True(i.Scenario is "RCP4.5" or "RCP8.5", i.Scenario);
                Assert.Equal(Aggregation.None, i.Aggregation);
                Assert.Equal(parameter.Slug is "hot-days" or "heat-waves" or "dry-spells" ? IndicatorDirection.LowerIsBetter : null, i.Direction); // ADR-0097
                Assert.Empty(i.DerivedLevels);
            });
            var central = builder.Indicators.Where(i => i.Band is not null).ToList();
            Assert.Equal(2, central.Count);
            foreach (var c in central)
            {
                var low = Assert.Single(builder.Indicators, i => i.Id == c.Band!.Low);
                var high = Assert.Single(builder.Indicators, i => i.Id == c.Band!.High);
                Assert.Equal((c.Scenario, c.Unit), (low.Scenario, low.Unit));
                Assert.Equal((c.Scenario, c.Unit), (high.Scenario, high.Unit));
                Assert.DoesNotContain("confidence", c.Band!.Label, StringComparison.OrdinalIgnoreCase);
            }
        }
    }

    /// <summary>Romania with Teleorman (two UATs) in Sud-Muntenia and București (one UAT) in București-Ilfov.</summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO31", "RO", GeoLevels.Nuts2, "Sud-Muntenia", "RO", RomanianCodes.Of(nuts: "RO31")),
            new("RO32", "RO", GeoLevels.Nuts2, "București-Ilfov", "RO", RomanianCodes.Of(nuts: "RO32")),
            new("RO317", "RO", GeoLevels.Nuts3, "Teleorman", "RO", RomanianCodes.Of(siruta: "349", nuts: "RO317", countyCode: "34")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO_153400", "RO", GeoLevels.Lau, "Năsturelu", "RO317", RomanianCodes.Of(siruta: "153400", nuts: "RO317", lau: "RO_153400", countyCode: "34")),
            new("RO_151790", "RO", GeoLevels.Lau, "Municipiul Alexandria", "RO317", RomanianCodes.Of(siruta: "151790", nuts: "RO317", lau: "RO_151790", countyCode: "34")),
            new("RO_179132", "RO", GeoLevels.Lau, "Municipiul București", "RO321", RomanianCodes.Of(siruta: "179132", nuts: "RO321", lau: "RO_179132", countyCode: "40")),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, null, RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    /// <summary>A table of every year 1971–2100 for the places given, p50 = base + (year − 1971) ÷ 10, p25 = p50 − 1, p75 = p50 + 1.</summary>
    private static string Table(params (string Id, double Base)[] places)
    {
        var text = new StringBuilder(BasicHeader).Append('\n');
        foreach (var (id, start) in places)
        {
            for (var year = 1971; year <= 2100; year++)
            {
                var p50 = start + ((year - 1971) / 10.0);
                text.Append(CultureInfo.InvariantCulture, $"\"{id}\",{year}/07/15,{p50},0,0,{p50 - 1},{p50 + 1},99,99,\"{year}\",\"7\"\n");
            }
        }

        return text.ToString();
    }

    [Fact]
    public async Task Publishes_each_level_from_its_own_file_and_gives_Bucharest_its_county_value()
    {
        var files = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var scenario in RoAdaptClimateBuilder.Scenarios)
        {
            var add = scenario.File == "rcp85" ? 100 : 0;
            files[RoAdaptClimateBuilder.FileUrl("tasAdjust", scenario.File, "uat")] =
                Table(("153400", 10 + add), ("151790", 11 + add), ("179141", 12 + add), ("179150", 12 + add));
            files[RoAdaptClimateBuilder.FileUrl("tasAdjust", scenario.File, "jud")] = Table(("TR", 20 + add), ("B", 30 + add));
            files[RoAdaptClimateBuilder.FileUrl("tasAdjust", scenario.File, "reg")] = Table(("3", 40 + add), ("8", 50 + add));
        }

        var issues = new IssueLog();
        var builder = new RoAdaptClimateBuilder(KindSpecs.RoAdaptOf("temperature"));
        var output = await builder.BuildAsync(new BuildContext(new CannedRawStore(files, _directory), Geography(), issues), CancellationToken.None);

        double Value(string indicator, string geo, string period) =>
            Assert.Single(output.Observations, o => o.IndicatorId == indicator && o.GeoId == geo && o.Period == period).Value;

        // Window means of base + (year − 1971) ÷ 10: 1971–2000 → base + 1.45; 2071–2100 → base + 11.45.
        Assert.Equal(11.45, Value("temperature_rcp45", "RO_153400", "1971-2000"), 6);
        Assert.Equal(10.45, Value("temperature_rcp45_p25", "RO_153400", "1971-2000"), 6);
        Assert.Equal(12.45, Value("temperature_rcp45_p75", "RO_153400", "1971-2000"), 6);
        Assert.Equal(122.45, Value("temperature_rcp85", "RO_151790", "2071-2100"), 6);
        Assert.Equal(21.45, Value("temperature_rcp45", "RO317", "1971-2000"), 6);
        Assert.Equal(41.45, Value("temperature_rcp45", "RO31", "1971-2000"), 6);
        Assert.Equal(51.45, Value("temperature_rcp45", "RO32", "1971-2000"), 6);
        // Bucharest: not in the UAT file (its sectors are); the county's value, never the sectors'.
        Assert.Equal(Value("temperature_rcp45", "RO321", "2021-2050"), Value("temperature_rcp45", "RO_179132", "2021-2050"));
        Assert.DoesNotContain(output.Observations, o => o.GeoId == "RO");

        // Every value and band edge is published with at most 2 decimals.
        Assert.All(output.Observations, o => Assert.Equal(Math.Round(o.Value, 2), o.Value));
        Assert.Equal(3 * 2 * 4 * 7, output.Observations.Count);
        Assert.Equal(builder.IndicatorIds.Order(StringComparer.Ordinal), output.Observations.Select(o => o.IndicatorId).Distinct().Order(StringComparer.Ordinal));
        Assert.Equal(6, output.Dataset.SourceUrls.Count);
        Assert.Equal("2023-09-18", output.Dataset.SourceUpdatedAt);
        Assert.Equal(Categories.Climate, output.Dataset.Category);
        Assert.Equal(builder.Notes, output.Dataset.Notes);
        Assert.Equal(RoAdaptClimateBuilder.CommonNotes, output.Dataset.Notes.Take(RoAdaptClimateBuilder.CommonNotes.Count));
        Assert.Contains(issues.Issues, i => i.Code == "roadapt.not_a_place" && i.Message.Contains("179141", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "roadapt.uat_from_county" && i.Context == "RO_179132");
        Assert.DoesNotContain(issues.Issues, i => i.Severity == Domain.Build.IssueSeverity.Warning);
    }

    /// <summary>Serves each URL's text; an unknown URL is a 404.</summary>
    private sealed class CannedRawStore(Dictionary<string, string> files, string directory) : IRawStore
    {
        public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            if (!files.TryGetValue(url, out var text))
            {
                throw new SourceUnavailableException(url, 404);
            }

            var path = Path.Combine(directory, $"{Guid.NewGuid():N}.csv");
            File.WriteAllText(path, text);
            return Task.FromResult(new RawFile(url, path, "test", DateTimeOffset.UnixEpoch, FromCache: false) { LastModified = "Mon, 18 Sep 2023 17:59:31 GMT" });
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();
    }
}
