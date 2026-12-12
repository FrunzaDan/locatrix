using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anofm;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.Countries.RO.Sources.Anofm;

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

    [Fact]
    public void Leaves_out_a_month_whose_file_repeats_the_previous_month()
    {
        // data.gov.ro's May 2020 package holds the bytes of April 2020's file (verified in the raw cache).
        var (_, april) = Run(SemicolonLayout);
        var (_, march) = Run(SemicolonLayout.Replace("ALBA ; 5.942", "ALBA ; 5.943", StringComparison.Ordinal));
        var months = new Dictionary<string, IReadOnlyList<Observation>>(StringComparer.Ordinal)
        {
            ["2020-05"] = [.. april.Select(o => o with { Period = "2020-05" })],
            ["2020-04"] = [.. april.Select(o => o with { Period = "2020-04" })],
            ["2020-03"] = [.. march.Select(o => o with { Period = "2020-03" })],
        };
        var issues = new IssueLog();
        var copies = new List<(string Period, string Original)>();

        var kept = AnofmUnemploymentBuilder.LeaveOutCopies(months, issues, copies);

        Assert.Equal(["2020-03", "2020-04"], kept.Select(o => o.Period).Distinct().Order(StringComparer.Ordinal));
        Assert.Equal(april.Count + march.Count, kept.Count);
        Assert.Equal([("2020-05", "2020-04")], copies);
        var warning = Assert.Single(issues.Issues);
        Assert.Equal(IssueSeverity.Warning, warning.Severity);
        Assert.Equal(IssueCodes.DuplicateObservation, warning.Code);
        Assert.Contains("2020-05", warning.Message, StringComparison.Ordinal);
        Assert.Contains("2020-04", warning.Message, StringComparison.Ordinal);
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
