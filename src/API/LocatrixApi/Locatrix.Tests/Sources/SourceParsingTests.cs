using System.Text;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Eurostat;
using Locatrix.BusinessLogic.Sources.InsTempo;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Sources;

public class JsonStatReaderTests
{
    [Fact]
    public void Decodes_sparse_row_major_values()
    {
        const string json = """
        {"label":"Population","updated":"2026-11-19","id":["unit","geo","time"],"size":[1,2,2],
         "dimension":{"unit":{"category":{"index":{"NR":0}}},
                      "geo":{"category":{"index":{"RO111":0,"RO321":1}}},
                      "time":{"category":{"index":{"2024":0,"2025":1}}}},
         "value":{"0":555957,"1":556894,"3":1709191}}
        """;

        var data = JsonStatReader.Read(Encoding.UTF8.GetBytes(json));

        Assert.Equal("2026-11-19", data.Updated);
        Assert.Equal(3, data.Cells.Count); // index 2 (RO321/2024) is missing in the sparse map
        var last = data.Cells.Single(c => c.Value == 1709191);
        Assert.Equal(("RO321", "2025"), (last.Categories["geo"], last.Categories["time"]));
    }

    [Fact]
    public void Throws_on_api_error_payload() =>
        Assert.Throws<InvalidDataException>(() => JsonStatReader.Read(Encoding.UTF8.GetBytes("""{"error":{"status":400}}""")));
}

public class AnofmParsingTests
{
    [Theory]
    [InlineData("Şomajul înregistrat - iunie 2026", "2026-06")]
    [InlineData("Şomajul înregistrat, mai 2019", "2019-05")]
    [InlineData("somajul-inregistrat-dcembrie-2021", "2021-12")]
    [InlineData("somajul-inregistrat-sepembrie-2019", "2019-09")]
    [InlineData("somajul-inregistrat-mai2020", "2020-05")]
    [InlineData("Șomajul înregistrat", null)]
    public void Parses_period_from_irregular_titles_and_names(string text, string? expected) =>
        Assert.Equal(expected, AnofmUnemploymentBuilder.ParsePeriod(text));

    // CKAN licence ids of ANOFM's packages on data.gov.ro (package_search, verified 2026-12-02): "CC-BY-4.0" from June 2020,
    // "uk-ogl" (shown as OGL-ROU-1.0) for August 2018 and January 2019 – May 2020.
    [Theory]
    [InlineData("CC-BY-4.0", "anofm")]
    [InlineData("uk-ogl", "anofm-ogl")]
    [InlineData("notspecified", null)]
    [InlineData(null, null)]
    public void Picks_the_catalog_source_by_the_licence_of_each_package(string? ckanLicence, string? expected)
    {
        Assert.Equal(expected, AnofmUnemploymentBuilder.SourceForLicence(ckanLicence)?.Id);
        Assert.All(new[] { SourceRegistry.Anofm, SourceRegistry.AnofmOgl }, s => Assert.Equal(CommercialUse.Allowed, s.Licence.CommercialUse));
        Assert.Contains("Licenței pentru Guvernare Deschisă v1.0", SourceRegistry.AnofmOgl.Attribution, StringComparison.Ordinal);
        Assert.Equal("https://data.gov.ro/pages/licence", SourceRegistry.AnofmOgl.Licence.Url);
    }

    [Fact]
    public void Writes_months_as_runs_of_consecutive_months()
    {
        // The OGL-ROU-1.0 months published in the 2026-12-02 build: no August 2019 package, May 2019 without a rate file.
        string[] months = ["2018-08", "2019-01", "2019-02", "2019-03", "2019-04", "2019-06", "2019-07", "2019-09", "2019-10", "2019-11", "2019-12", "2020-01", "2020-02", "2020-03", "2020-04", "2020-05"];

        Assert.Equal("2018-08, 2019-01 – 2019-04, 2019-06 – 2019-07, 2019-09 – 2020-05", AnofmUnemploymentBuilder.MonthRanges(months));
        Assert.Equal("", AnofmUnemploymentBuilder.MonthRanges([]));
    }

    // Layout 1 (verified, e.g. 2026): ';' separator, Romanian number format.
    private const string SemicolonLayout =
        "JUDET; Numar total someri ; Numar total someri femei  ; Numar total someri barbati  ; Numar  someri indemnizati  ; Numar someri neindemnizati ;  Rata somajului (%)  ;  Rata somajului Feminina (%)  ;  Rata somajului Masculina (%)  ;\r\n" +
        "ALBA ; 5.942     ; 3.010     ; 2.932     ; 1.736     ; 4.206     ; 3,90     ; 4,48     ; 3,45     ;\r\n" +
        "CARA?-SEVERIN; 1.000     ; 500     ; 500     ; 100     ; 900     ; 2,10     ; 2,00     ; 2,20     ;\r\n" +
        "MUN. BUC.; 3.058     ; 1.500     ; 1.558     ; 1.000     ; 2.058     ; 0,50     ; 0,60     ; 0,40     ;\r\n" +
        "Total ; 10.000     ; 5.010     ; 4.990     ; 2.836     ; 7.164     ; 3,20     ; 3,30     ; 3,10     ;\r\n;;;;;;;;;\r\n";

    // Layout 2 (verified, e.g. 2022): ',' separator, quoted thousands, '.' decimals.
    private const string CommaLayout =
        "JUDET, Numar total someri , Numar total someri femei  , Numar total someri barbati  , Numar  someri indemnizati  , Numar someri neindemnizati ,  Rata somajului (%)  ,  Rata somajului Feminina (%)  ,  Rata somajului Masculina (%)  ,\r\n" +
        "ALBA ,\" 5,320     \",\" 2,567     \",\" 2,753     \",\" 1,960     \",\" 3,360     \", 3.37     , 3.61     , 3.18     ,\r\n" +
        ",,,,,,,,,\r\n";

    [Fact]
    public void Parses_semicolon_layout_with_romanian_numbers_and_damaged_names()
    {
        var (context, output) = Run(SemicolonLayout);

        Assert.Equal(5942, Value(output, "unemployed_total", "RO121"));
        Assert.Equal(3.90, Value(output, "unemployment_rate", "RO121"), 6);
        Assert.Equal(1000, Value(output, "unemployed_total", "RO422")); // wildcard
        Assert.Equal(3058, Value(output, "unemployed_total", "RO321")); // alias
        Assert.Equal(10000, Value(output, "unemployed_total", "RO"));   // national "Total" row
        Assert.DoesNotContain(context.Issues.Issues, i => i.Severity != IssueSeverity.Info);
    }

    [Fact]
    public void Parses_comma_layout_with_english_numbers()
    {
        Assert.Equal(',', AnofmUnemploymentBuilder.DetectDelimiter(CommaLayout));
        var (_, output) = Run(CommaLayout);

        Assert.Equal(5320, Value(output, "unemployed_total", "RO121"));
        Assert.Equal(3.37, Value(output, "unemployment_rate", "RO121"), 6);
    }

    [Fact]
    public void Flags_county_sum_that_disagrees_with_national_total()
    {
        var inconsistent = SemicolonLayout.Replace("Total ; 10.000", "Total ; 20.000", StringComparison.Ordinal);
        var (context, _) = Run(inconsistent);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange);
    }

    [Fact]
    public void Drops_county_rates_when_the_source_repeats_the_national_rate_for_every_county()
    {
        var repeated = SemicolonLayout
            .Replace("3,90     ; 4,48     ; 3,45", "3,20     ; 4,48     ; 3,45", StringComparison.Ordinal)
            .Replace("2,10     ; 2,00     ; 2,20", "3,20     ; 2,00     ; 2,20", StringComparison.Ordinal)
            .Replace("0,50     ; 0,60     ; 0,40", "3,20     ; 0,60     ; 0,40", StringComparison.Ordinal);
        var (context, output) = Run(repeated);

        Assert.DoesNotContain(output, o => o.IndicatorId == "unemployment_rate" && o.GeoId != "RO");
        Assert.Equal(3.20, Value(output, "unemployment_rate", "RO"), 2);
        Assert.Equal(4.48, Value(output, "unemployment_rate_female", "RO121"), 2);
        Assert.Equal(5942, Value(output, "unemployed_total", "RO121"));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("same unemployment_rate", StringComparison.Ordinal));
    }

    [Fact]
    public void Reports_unknown_counties_instead_of_dropping_them_silently()
    {
        var (context, output) = Run(SemicolonLayout.Replace("ALBA ;", "ATLANTIDA ;", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("ATLANTIDA", StringComparison.Ordinal));
        Assert.DoesNotContain(output, o => o.GeoId == "RO121");
    }

    private static (BuildContext Context, List<Observation> Output) Run(string csv)
    {
        using var http = new HttpClient();
        using var raw = new RawStore(http, new RawStoreOptions(), NullLogger<RawStore>.Instance);
        var context = new BuildContext(raw, TestGeography.Create(), new IssueLog());
        var output = new List<Observation>();
        AnofmUnemploymentBuilder.ParseMonth(csv, "2026-06", context, output);
        return (context, output);
    }

    private static double Value(List<Observation> output, string indicator, string geo) =>
        output.Single(o => o.IndicatorId == indicator && o.GeoId == geo).Value;
}

public class TempoTests
{
    [Fact]
    public void Parses_pivot_table()
    {
        const string text = "Varste, Sexe, Judete, Localitati , Ani, UM, Valoare\n" +
                            "Total, Total, Alba, 1017 MUNICIPIUL ALBA IULIA, Anul 2024, Numar persoane, 74219\n";
        var table = TempoTable.Parse(text, 7);
        Assert.Equal("1017 MUNICIPIUL ALBA IULIA", Assert.Single(table.Rows)[3]);
    }

    [Fact]
    public void Rejects_unexpected_table_shape() =>
        Assert.Throws<InvalidDataException>(() => TempoTable.Parse("A, B\n1, 2\n", 7));

    [Fact]
    public void Derives_county_totals_only_when_all_uats_have_values()
    {
        var geography = TestGeography.Create();
        Observation[] uats =
        [
            new("population_domicile", "RO_1017", "2024", 70000),
            new("population_domicile", "RO_1213", "2024", 25000),
            new("population_domicile", "RO_1017", "2025", 71000), // Aiud missing in 2025
            new("population_domicile", "RO_179132", "2024", 2000000),
        ];

        var issues = new IssueLog();
        var derived = TempoUatPopulationBuilder.DeriveSums(uats, geography, issues).ToList();

        Assert.Contains(derived, o => o is { GeoId: "RO121", Period: "2024", Value: 95000 });
        Assert.DoesNotContain(derived, o => o is { GeoId: "RO121", Period: "2025" });
        Assert.Contains(issues.Issues, i => i.Message.Contains("RO121 2025", StringComparison.Ordinal));
        // Caraș-Severin has no UATs in the fixture, so no national total can be derived.
        Assert.DoesNotContain(derived, o => o.GeoId == "RO");
    }

    [Fact]
    public void Publishes_INS_county_and_national_totals_where_a_county_has_uats_without_a_value_and_checks_complete_sums()
    {
        // Values as in POP107D (2026-12-03): Alba Iulia 1992 = 72432. Aiud has no 1992 value here, as for a UAT created
        // later; INS's own county and national totals are then published. A complete 2024 sum that differs from INS's
        // total is published and reported.
        var geography = TestGeography.Create();
        Observation[] uats =
        [
            new("population_domicile", "RO_1017", "1992", 72432),
            new("population_domicile", "RO_1017", "2024", 70000),
            new("population_domicile", "RO_1213", "2024", 25000),
        ];
        var ins = new Dictionary<(string, string), double>
        {
            [("RO121", "1992")] = 100000,
            [("RO", "1992")] = 22800000,
            [("RO121", "2024")] = 95001,
        };

        var issues = new IssueLog();
        var derived = TempoUatPopulationBuilder.DeriveSums(uats, geography, issues, ins).ToList();

        Assert.Contains(derived, o => o is { GeoId: "RO121", Period: "1992", Value: 100000 });
        Assert.Contains(derived, o => o is { GeoId: "RO", Period: "1992", Value: 22800000 });
        Assert.Contains(derived, o => o is { GeoId: "RO121", Period: "2024", Value: 95000 });
        Assert.Contains(issues.Issues, i => i.Code == "value.ins_total_used" && i.Message.Contains("RO121 1992 (1/2)", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("RO121 2024", StringComparison.Ordinal));
    }
}
