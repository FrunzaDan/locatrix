using System.Globalization;
using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ancpi;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Core.Formats;

namespace Locatrix.Tests.Countries.RO.Sources.Ancpi;

/// <summary>
/// ANCPI's "Volumul datelor imobilelor gestionate la nivel de UAT": real lines from the files of 1 February 2016 (CSV ',',
/// "COD SIRUTA"), 1 September 2020 (CSV ';', "NR_CRT") and 1 February 2024 (XLSX, numbers as text), downloaded from
/// data.gov.ro on 2026-12-04.
/// </summary>
public class AncpiCadastreTests
{
    private const string Csv201602 = """
        COD SIRUTA,JUDET,UAT,TIP_PROPRIETATE,NUMAR_IMOBILE_TEREN,SUPRAFATA_CADASTRATA_HA,SUPRAFATA_UAT_HA,NR_APARTAMENTE
        1213,ALBA,Aiud,extravilan,3898,2099.6577,13810.05,0
        1213,ALBA,Aiud,intravilan,16472,4958.9461,13810.05,4734
        1017,ALBA,Alba Iulia,extravilan,3895,3050.3607,10248.43,0
        1017,ALBA,Alba Iulia,intravilan,22348,2932.1727,10248.43,13372
        179141,BUCURESTI,Bucuresti Sectorul 1,extravilan,21,15.9915,6998.57,0
        179141,BUCURESTI,Bucuresti Sectorul 1,intravilan,47166,6886.9755,6998.57,99390
        179150,BUCURESTI,Bucuresti Sectorul 2,extravilan,6,.1559,3187.9,0
        179150,BUCURESTI,Bucuresti Sectorul 2,intravilan,27507,3266.6163,3187.9,105736
        """;

    private const string Csv202009 = "NR_CRT;SIRUTA;JUDET;UAT;TIP_PROPRIETATE;NUMAR_IMOBILE_TEREN;SUPRAFATA_CADASTRATA_HA;SUPRAFATA_UAT_HA;NR_APARTAMENTE\r\n"
        + "3;1213;ALBA;Aiud;extravilan;4796;2665.3714;13810.05;0\r\n"
        + "4;1213;ALBA;Aiud;intravilan;17242;5245.9178;13810.05;5005\r\n"
        + "241;26564;ARAD;Oradea;extravilan;1;.19;11524.45;0\r\n"
        + "781;29243;BIHOR;Dragane?ti;intravilan;1017;414.7582;3769.73;0\r\n"
        + "816;26564;BIHOR;Oradea;extravilan;3909;2303.3419;11524.45;0\r\n"
        + "817;26564;BIHOR;Oradea;intravilan;41799;6772.8781;11524.45;58871\r\n";

    private static readonly string[][] Xlsx202402 =
    [
        ["SIRUTA", "JUDET", "UAT", "TIP_PROPRIETATE", "NUMAR_IMOBILE_TEREN", "SUPRAFATA_CADASTRATA_HA", "SUPRAFATA_UAT_HA", "NR_APARTAMENTE"],
        ["1213", "ALBA", "Aiud", "extravilan", "7170", "5437.9478", "13810.05", "0"],
        ["1213", "ALBA", "Aiud", "intravilan", "17758", "5485.9478", "13810.05", "5214"],
        ["1017", "ALBA", "Alba Iulia", "extravilan", "6394", "4073.5881", "10248.43", "0"],
        ["1017", "ALBA", "Alba Iulia", "intravilan", "29907", "3864.5238", "10248.43", "21796"],
        ["26564", "ARAD", "Oradea", "extravilan", "1", ".19", "11524.45", "0"],
        ["26564", "BIHOR", "Oradea", "extravilan", "4376", "2623.4609", "11524.45", "0"],
        ["26564", "BIHOR", "Oradea", "intravilan", "45482", "7337.7484", "11524.45", "71194"],
        ["179141", "BUCURESTI", "Bucuresti Sectorul 1", "extravilan", "28", "16.3837", "6998.98", "0"],
        ["179141", "BUCURESTI", "Bucuresti Sectorul 1", "intravilan", "56486", "7330.3973", "6998.98", "135018"],
        ["179150", "BUCURESTI", "Bucuresti Sectorul 2", "extravilan", "0", "0", "3180.23", "0"],
        ["179150", "BUCURESTI", "Bucuresti Sectorul 2", "intravilan", "32087", "3402.8297", "3180.23", "142602"],
        ["179196", "BUCURESTI", "Bucuresti Sectorul 6", "intravilan", "32088", "3630.4641", "4116.66", "173775"],
    ];

    /// <summary>
    /// Alba (Aiud, Alba Iulia), Bihor (Oradea) and Bucharest, with real SIRUTA 2026-S1 codes and locality → UAT links
    /// (Bucharest sectors 1, 2 and 6), so county and national sums can be complete.
    /// </summary>
    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
            new("RO111", "RO", GeoLevels.Nuts3, "Bihor", "RO", RomanianCodes.Of(siruta: "52", nuts: "RO111", countyCode: "5")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO_1017", "RO", GeoLevels.Lau, "Municipiul Alba Iulia", "RO121", RomanianCodes.Of(siruta: "1017", lau: "RO_1017")),
            new("RO_1213", "RO", GeoLevels.Lau, "Municipiul Aiud", "RO121", RomanianCodes.Of(siruta: "1213", lau: "RO_1213")),
            new("RO_26564", "RO", GeoLevels.Lau, "Municipiul Oradea", "RO111", RomanianCodes.Of(siruta: "26564", lau: "RO_26564")),
            new("RO_179132", "RO", GeoLevels.Lau, "Municipiul București", "RO321", RomanianCodes.Of(siruta: "179132", lau: "RO_179132")),
        ];
        var parents = new Dictionary<string, string> { ["179141"] = "179132", ["179150"] = "179132", ["179196"] = "179132" };
        return new GeographyReference("RO", "TEST", "test://siruta", entities, parents, RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    private static AncpiCadastreTable XlsxTable()
    {
        var strings = Xlsx202402.SelectMany(r => r).Distinct().ToList();
        var sheet = new StringBuilder();
        for (var r = 0; r < Xlsx202402.Length; r++)
        {
            sheet.Append(CultureInfo.InvariantCulture, $"<row r=\"{r + 1}\">");
            for (var c = 0; c < Xlsx202402[r].Length; c++)
            {
                sheet.Append(CultureInfo.InvariantCulture, $"<c r=\"{(char)('A' + c)}{r + 1}\" t=\"s\"><v>{strings.IndexOf(Xlsx202402[r][c])}</v></c>");
            }

            sheet.Append("</row>");
        }

        return AncpiCadastreFile.ReadTable(XlsxReaderTests.Workbook(sheet.ToString(), [.. strings]));
    }

    private static AncpiCadastreMonth Parse(AncpiCadastreTable table, string period, IssueLog? issues = null) =>
        AncpiCadastreFile.ParseMonth(table, period, issues ?? new IssueLog())!;

    [Theory]
    [InlineData("https://data.gov.ro/dataset/e48d/resource/69c3/download/ancpivolum201602.csv", "2016-02")]
    [InlineData("https://data.gov.ro/dataset/9a59/resource/2867/download/ancpi_volum_202001.csv", "2020-01")]
    [InlineData("https://data.gov.ro/dataset/0644/resource/e8f1/download/20240201_volum_date_sgg_e3.xlsx", "2024-02")]
    [InlineData("https://data.gov.ro/dataset/x/resource/y/download/volum.csv", null)]
    public void Takes_the_month_from_the_date_in_the_file_name(string url, string? expected) =>
        Assert.Equal(expected, AncpiCadastreFile.PeriodOfFile(url));

    [Fact]
    public void Reads_the_2016_csv_with_its_cod_siruta_column()
    {
        var table = AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes(Csv201602));
        var month = Parse(table, "2016-02");

        Assert.Equal("CSV ','", table.Format);
        Assert.StartsWith("CSV ',', columns COD SIRUTA, JUDET, UAT", month.Layout, StringComparison.Ordinal);
        Assert.Equal(8, month.Rows.Count);
        Assert.Equal(new AncpiCadastreRow("179150", "BUCURESTI", "Bucuresti Sectorul 2", false, 6, 0.1559, 3187.9, 0), month.Rows[6]);
        Assert.Equal(new AncpiCadastreRow("1213", "ALBA", "Aiud", true, 16472, 4958.9461, 13810.05, 4734), month.Rows[1]);
    }

    [Fact]
    public void Reads_the_semicolon_csv_with_a_row_number_column()
    {
        var table = AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes(Csv202009));
        var month = Parse(table, "2020-09");

        Assert.Equal("CSV ';'", table.Format);
        Assert.Contains("columns NR_CRT, SIRUTA", month.Layout, StringComparison.Ordinal);
        Assert.Equal(6, month.Rows.Count);
        Assert.Equal(new AncpiCadastreRow("26564", "ARAD", "Oradea", false, 1, 0.19, 11524.45, 0), month.Rows[2]);
        Assert.Equal("Dragane?ti", month.Rows[3].Name);
    }

    [Fact]
    public void Reads_the_xlsx_whose_numbers_are_text()
    {
        var table = XlsxTable();
        var month = Parse(table, "2024-02");

        Assert.Equal("XLSX", table.Format);
        Assert.Equal(12, month.Rows.Count);
        Assert.Equal(new AncpiCadastreRow("1017", "ALBA", "Alba Iulia", true, 29907, 3864.5238, 10248.43, 21796), month.Rows[3]);
    }

    [Fact]
    public void Leaves_out_and_reports_unreadable_rows_and_tables_without_the_columns()
    {
        var issues = new IssueLog();
        var month = Parse(AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes(
            "SIRUTA,JUDET,UAT,TIP_PROPRIETATE,NUMAR_IMOBILE_TEREN,SUPRAFATA_CADASTRATA_HA,SUPRAFATA_UAT_HA,NR_APARTAMENTE\n"
            + "1213,ALBA,Aiud,extravilan,3898,2099.6577,13810.05,0\n"
            + "1213,ALBA,Aiud,curti,10,1,13810.05,0\n"
            + "1017,ALBA,Alba Iulia,intravilan,1.234,2932.1727,10248.43,13372\n"
            + "X1,ALBA,Alba Iulia,intravilan,1,1,1,1\n")), "2016-06", issues);

        Assert.Single(month.Rows);
        var warning = Assert.Single(issues.Issues);
        Assert.Equal(IssueCodes.ValueInvalid, warning.Code);
        Assert.StartsWith("3 row(s)", warning.Message, StringComparison.Ordinal);

        var none = new IssueLog();
        Assert.Null(AncpiCadastreFile.ParseMonth(AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes("SIRUTA,TIP_PROPRIETATE,NUMAR_IMOBILE_TEREN\n1213,intravilan,3\n")), "2016-07", none));
        Assert.Contains(none.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("SUPRAFATA_UAT_HA", StringComparison.Ordinal));
    }

    [Fact]
    public void Counts_sectors_in_their_uat_and_adds_up_a_row_repeated_under_a_second_county()
    {
        var log = new AncpiCadastreMatchLog();
        var uats = AncpiCadastreFile.ToUats(Parse(XlsxTable(), "2024-02"), Geography(), log);

        Assert.Equal(["RO_1017", "RO_1213", "RO_179132", "RO_26564"], uats.Keys.Order(StringComparer.Ordinal));

        // Sectors 1, 2 and 6 (6 has no extravilan row): 28 + 56,486 + 0 + 32,087 + 32,088 properties.
        var bucharest = uats["RO_179132"];
        Assert.Equal(120_689, bucharest.Properties);
        Assert.Equal(120_661, bucharest.Intravilan);
        Assert.Equal(28, bucharest.Extravilan);
        Assert.Equal(451_395, bucharest.Apartments);
        Assert.Equal(6998.98 + 3180.23 + 4116.66, bucharest.UatAreaHa!.Value, 6);
        Assert.Equal(Math.Round((16.3837 + 7330.3973 + 0 + 3402.8297 + 3630.4641) / (6998.98 + 3180.23 + 4116.66) * 100, 2), bucharest.ShareOfUat);

        // Oradea: its extravilan row under ARAD (1 property, 0.19 ha) and under BIHOR (4,376, 2,623.4609 ha), added up.
        var oradea = uats["RO_26564"];
        Assert.Equal(4377, oradea.Extravilan);
        Assert.Equal(45_482, oradea.Intravilan);
        Assert.Equal(0.19 + 2623.4609 + 7337.7484, oradea.AreaHa, 6);
        Assert.Equal(11524.45, oradea.UatAreaHa);

        Assert.Equal(["179141 'Bucuresti Sectorul 1' → RO_179132 (Municipiul București)", "179150 'Bucuresti Sectorul 2' → RO_179132 (Municipiul București)", "179196 'Bucuresti Sectorul 6' → RO_179132 (Municipiul București)"], log.Localities.Keys);
        Assert.Equal(["26564 'Oradea' extravilan (ARAD, BIHOR)"], log.Repeated.Keys);
        Assert.Equal(["179196 'Bucuresti Sectorul 6': intravilan row only"], log.OneKind.Keys);
        Assert.Empty(log.Unknown);
    }

    [Fact]
    public void Reports_codes_that_are_neither_a_uat_nor_a_locality()
    {
        var log = new AncpiCadastreMatchLog();
        var uats = AncpiCadastreFile.ToUats(Parse(AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes(Csv202009)), "2020-09"), Geography(), log);
        var issues = new IssueLog();
        log.Report(issues, ["2020-09"]);

        Assert.DoesNotContain("29243", string.Join(",", uats.Keys), StringComparison.Ordinal);
        Assert.Equal(["29243 'Dragane?ti' (BIHOR)"], log.Unknown.Keys);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Severity == IssueSeverity.Warning
            && i.Message.Contains("29243 'Dragane?ti' (BIHOR): 2020-09", StringComparison.Ordinal));
    }

    [Fact]
    public void Leaves_out_the_locality_rows_of_a_uat_that_has_its_own_row()
    {
        var log = new AncpiCadastreMatchLog();
        var month = new AncpiCadastreMonth("2016-02", "test",
        [
            new("179132", "BUCURESTI", "Bucuresti", true, 100, 10, 50, 5),
            new("179141", "BUCURESTI", "Bucuresti Sectorul 1", true, 47166, 6886.9755, 6998.57, 99390),
        ]);

        var uats = AncpiCadastreFile.ToUats(month, Geography(), log);

        Assert.Equal(100, uats["RO_179132"].Properties);
        Assert.Single(log.Conflicts);
    }

    [Fact]
    public void Sums_counties_and_the_country_only_when_complete_with_the_share_as_a_ratio_of_sums()
    {
        var geography = Geography();
        var uats = AncpiCadastreFile.ToUats(Parse(XlsxTable(), "2024-02"), geography, new AncpiCadastreMatchLog());
        var incomplete = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);

        var rows = AncpiCadastreFile.Observations("2024-02", uats, geography, incomplete).ToList();
        double Value(string indicator, string geo) => Assert.Single(rows, o => o.IndicatorId == indicator && o.GeoId == geo).Value;

        Assert.Equal(7170 + 17758 + 6394 + 29907, Value("cadastre_land_properties", "RO121"));
        Assert.Equal(Math.Round((5437.9478 + 5485.9478 + 4073.5881 + 3864.5238) / (13810.05 + 10248.43) * 100, 2), Value("cadastre_registered_area_share", "RO121"));
        Assert.Equal(Math.Round(5437.9478 + 5485.9478, 2), Value("cadastre_registered_area", "RO_1213"));
        Assert.Equal(61_229 + 49_859 + 120_689, Value("cadastre_land_properties", "RO"));
        Assert.Empty(incomplete);

        uats.Remove("RO_1213");
        var partial = AncpiCadastreFile.Observations("2024-03", uats, geography, incomplete).ToList();
        Assert.DoesNotContain(partial, o => o.GeoId is "RO121" or "RO");
        Assert.Contains(partial, o => o.GeoId == "RO111");
        Assert.Equal(["2024-03"], incomplete["RO121 (Alba)"]);
    }

    [Theory]
    [InlineData(509_825.62, 12_360.59, false, false)] // Pișchia, 2024-02: 41 times its own area
    [InlineData(16_750.33, 8_243.27, false, false)] // Medgidia, 2024-02: 203.2 %
    [InlineData(7_889.58, 4_500, true, true)] // I.C. Brătianu, 2024-02: 175.3 %, published as computed
    public void An_area_above_twice_the_uats_own_is_withheld_with_the_sums_it_raises(double registered, double own, bool uatShown, bool countyShown)
    {
        AncpiCadastreUat Uat(double area, double uatArea) => new(100, 60, 40, area, uatArea, 5);
        var uats = new Dictionary<string, AncpiCadastreUat>(StringComparer.Ordinal) { ["RO_1017"] = Uat(registered, own), ["RO_1213"] = Uat(5_000, 100_000), ["RO_26564"] = Uat(10, 100), ["RO_179132"] = Uat(10, 100) };
        var withheld = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);

        var rows = AncpiCadastreFile.Observations("2024-02", uats, Geography(), new(StringComparer.Ordinal), withheld).ToList();

        bool Shown(string geo) => rows.Any(o => o.GeoId == geo && o.IndicatorId == "cadastre_registered_area_share") && rows.Any(o => o.GeoId == geo && o.IndicatorId == "cadastre_registered_area");
        Assert.Equal((uatShown, countyShown, true), (Shown("RO_1017"), Shown("RO121"), Shown("RO_1213")));
        Assert.Equal(200, rows.Single(o => o.GeoId == "RO121" && o.IndicatorId == "cadastre_land_properties").Value);
        Assert.Equal(!uatShown, withheld.Keys.Any(k => k.StartsWith("RO_1017 (", StringComparison.Ordinal)));
    }

    [Fact]
    public void A_county_keeps_its_share_when_such_a_uat_hardly_raises_it()
    {
        var uats = new Dictionary<string, AncpiCadastreUat>(StringComparer.Ordinal)
        {
            ["RO_1017"] = new(1, 1, 0, 210, 100, 0),
            ["RO_1213"] = new(1, 1, 0, 5_000, 9_900, 0),
            ["RO_26564"] = new(1, 1, 0, 10, 100, 0),
            ["RO_179132"] = new(1, 1, 0, 10, 100, 0),
        };
        var issues = new IssueLog();
        var withheld = new SortedDictionary<string, SortedSet<string>>(StringComparer.Ordinal);

        var rows = AncpiCadastreFile.Observations("2024-02", uats, Geography(), new(StringComparer.Ordinal), withheld).ToList();
        AncpiCadastreBuilder.ReportWithheld(withheld, issues);

        Assert.Equal(52.1, rows.Single(o => o.GeoId == "RO121" && o.IndicatorId == "cadastre_registered_area_share").Value);
        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, "source.value_withheld"), (issue.Severity, issue.Code));
        Assert.Contains("RO_1017 (", issue.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("RO121", issue.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Leaves_out_a_month_that_repeats_an_earlier_one()
    {
        var first = Parse(AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes(Csv201602)), "2016-10");
        var copy = first with { Period = "2017-10", Layout = "CSV ',', columns SIRUTA, …" };
        var other = Parse(AncpiCadastreFile.ReadTable(Encoding.UTF8.GetBytes(Csv202009)), "2017-11");
        var issues = new IssueLog();
        var notes = new List<string>();

        var kept = AncpiCadastreBuilder.LeaveOutCopies(
            new Dictionary<string, AncpiCadastreMonth> { ["2017-10"] = copy, ["2016-10"] = first, ["2017-11"] = other }, issues, notes);

        Assert.Equal(["2016-10", "2017-11"], kept.Select(m => m.Period));
        Assert.Equal(IssueCodes.DuplicateObservation, Assert.Single(issues.Issues).Code);
        Assert.Equal(["Months left out because their file repeats another month's values: 2017-10 (= 2016-10)."], notes);
    }

    [Fact]
    public void Finds_a_month_far_below_both_neighbours()
    {
        // National counts of land properties as built from the files of January to April 2020.
        (string, double)[] totals = [("2020-01", 10_642_426), ("2020-02", 9_430_489), ("2020-03", 10_906_750), ("2020-04", 10_993_639)];
        Assert.Equal(["2020-02"], AncpiCadastreBuilder.InconsistentMonths(totals, AncpiCadastreBuilder.InconsistentDrop));

        // A small fall (a correction) is kept; so is a series that only grows.
        Assert.Empty(AncpiCadastreBuilder.InconsistentMonths([("2020-01", 100), ("2020-02", 99), ("2020-03", 101)], 0.02));
        Assert.Equal(["2024-02"], AncpiCadastreBuilder.InconsistentMonths([("2024-01", 100), ("2024-02", 90)], 0.02));
    }

    [Fact]
    public void Maps_each_package_licence_to_its_source()
    {
        Assert.Same(SourceRegistry.AncpiCadastre, AncpiCadastreBuilder.SourceForLicence("CC-BY-4.0"));
        Assert.Same(SourceRegistry.AncpiCadastreOgl, AncpiCadastreBuilder.SourceForLicence("uk-ogl"));
        Assert.Null(AncpiCadastreBuilder.SourceForLicence("notspecified"));
    }
}
