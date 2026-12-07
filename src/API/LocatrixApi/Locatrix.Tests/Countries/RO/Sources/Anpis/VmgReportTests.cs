using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpis;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Anpis;

/// <summary>
/// ANPIS's monthly VMG reports (data.gov.ro package <c>vmg</c>). Every sample line below is copied from the real files
/// (downloaded 2026-12-06), cut to Alba, București and Ilfov.
/// </summary>
public class VmgReportTests
{
    private const string Header2018 = "Judeţ;Populaţie;Beneficiari plătiţi;Beneficiari suspendaţi la sfârşit de lună;Suma totală plătită drepturi curente;Suma medie plătită drepturi curente;Alte plăţi";

    // 01/2018: Windows-1250, ';', no thousands separator, decimal comma.
    private const string January2018 = Header2018 + "\r\nALBA;379486;4394;127;1128748;256,88;5050\r\nBUCURESTI;2102912;262;29;55905;213,38;1103\r\nILFOV;407505;1448;89;378218;261,20;145\r\n";

    // 05/2019: '.' thousands, spaces, a negative in brackets.
    private const string May2019 = "Judeţ;Populaţie;Beneficiari plătiţi;Beneficiari suspendaţi la sfârşit de lună;Suma totală plătită drepturi curente;Alte plăţi\r\n" +
                                   "ALBA; 375.586 ; 3.769 ; 131 ; 948.839 ; (1.662)\r\nBUCURESTI; 2.131.034 ; 240 ; 21 ; 50.005 ; 1.307 \r\nILFOV; 437.192 ; 1.063 ; 99 ; 273.293 ; 1.452 \r\n";

    // 12/2023: ',' with quoted ',' thousands and '.' decimals; lost characters written as '?'.
    private const string December2023 = "Jude?,Popula?ie*,Beneficiari pl?ti?i,Suma total? pl?tit? drepturi curente,Suma medie pl?tit? drepturi curente\r\n" +
                                        "ALBA,\"325,231\",\" 3,498 \",\" 1,051,007 \", 300.46 \r\nBUCURESTI,\"1,731,132\", 268 ,\" 59,242 \", 221.05 \r\nILFOV,\"555,302\", 860 ,\" 253,842 \", 295.17\r\n";

    private static GeographyReference Geography()
    {
        GeoEntity[] entities =
        [
            new("RO", "RO", GeoLevels.Country, "Romania", null, RomanianCodes.Of(nuts: "RO")),
            new("RO121", "RO", GeoLevels.Nuts3, "Alba", "RO", RomanianCodes.Of(siruta: "10", nuts: "RO121", countyCode: "1")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", RomanianCodes.Of(siruta: "403", nuts: "RO321", countyCode: "40")),
            new("RO322", "RO", GeoLevels.Nuts3, "Ilfov", "RO", RomanianCodes.Of(siruta: "234", nuts: "RO322", countyCode: "23")),
        ];
        return new GeographyReference("RO", "TEST", "test://siruta", entities, null, RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
    }

    [Fact]
    public void Reads_numbers_in_both_conventions()
    {
        Assert.True(VmgReport.TryParse(" 2.131.034 ", '.', out var a));
        Assert.Equal(2131034, a);
        Assert.True(VmgReport.TryParse("256,88", '.', out var b));
        Assert.Equal(256.88, b);
        Assert.True(VmgReport.TryParse("(1.662)", '.', out var c));
        Assert.Equal(-1662, c);
        Assert.True(VmgReport.TryParse("-6693", '.', out var d));
        Assert.Equal(-6693, d);
        Assert.True(VmgReport.TryParse(" 1,051,007 ", ',', out var e));
        Assert.Equal(1051007, e);
        Assert.True(VmgReport.TryParse(" 300.46 ", ',', out var f));
        Assert.Equal(300.46, f);
        Assert.True(VmgReport.TryParse("  ", ',', out var empty));
        Assert.Null(empty);
        Assert.False(VmgReport.TryParse("NaN", ',', out _));
        Assert.False(VmgReport.TryParse("n/a", '.', out _));
    }

    [Fact]
    public void Decodes_windows_1250_and_utf8()
    {
        Encoding.RegisterProvider(CodePagesEncodingProvider.Instance);
        Assert.StartsWith("Judeţ;Populaţie", VmgReport.Decode(Encoding.GetEncoding(1250).GetBytes(January2018)), StringComparison.Ordinal);
        Assert.StartsWith("Judeţ;Populaţie", VmgReport.Decode([0xEF, 0xBB, 0xBF, .. Encoding.UTF8.GetBytes(January2018)]), StringComparison.Ordinal);
    }

    [Fact]
    public void Reads_every_layout_with_its_columns()
    {
        var problems = new List<VmgProblem>();
        var january = VmgReport.Read(January2018, "2018-01", problems)!;
        Assert.Equal(6, january.Columns.Count);
        Assert.Equal(256.88, january.Rows[0].Values[VmgColumn.AverageAmount]);
        Assert.Equal(5050, january.Rows[0].Values[VmgColumn.OtherPayments]);

        var may = VmgReport.Read(May2019, "2019-05", problems)!;
        Assert.Equal(-1662, may.Rows[0].Values[VmgColumn.OtherPayments]);
        Assert.Equal(3769, may.Rows[0].Values[VmgColumn.Paid]);

        var december = VmgReport.Read(December2023, "2023-12", problems)!;
        Assert.DoesNotContain(VmgColumn.Suspended, december.Columns);
        Assert.Equal(1051007, december.Rows[0].Values[VmgColumn.AmountPaid]);
        Assert.Equal(300.46, december.Rows[0].Values[VmgColumn.AverageAmount]);
        Assert.Empty(problems);

        // 01/2021: the header is split over lines inside quotes.
        var split = VmgReport.Read("Judet;Populatie;Beneficiari platiti;\"Beneficiari suspendati la\nsfarsit de luna\";\"Suma totala platita drepturi\ncurente\"\r\nBUCURESTI;1.832.883;240;18;47.285\r\n", "2021-01", problems)!;
        Assert.Equal(18, split.Rows[0].Values[VmgColumn.Suspended]);
    }

    [Fact]
    public void Reads_the_2022_report_with_titles_numbering_total_and_footnotes()
    {
        const string february2022 = "Agen?ia Na?ional? pentru Pl??i ?i Inspec?ie Social?;;;;;;;;;;\r\n;;;;;;;;;;\r\nRAPORT  PRIVIND AJUTOR SOCIAL (VENIT MINIM GARANTAT);;;;;;;;;;\r\n" +
                                    "Luna de raportare: FEBRUARIE/2022;;;;;;;;;;\r\n;;;;;;;;;;\r\nJude?;Popula?ie*;Beneficiari pl?ti?i;Suma total? pl?tit? drepturi curente;Suma medie pl?tit? drepturi curente;;;;;;\r\n" +
                                    ";;1;2;3;;;;;;\r\nALBA;323.778; 3.423 ; 877.918 ; 256,48 ;;;;;;\r\nILFOV;486.644; 885 ; 226.800 ; 256,27 ;;;;;;\r\n" +
                                    "TOTAL; 19.317.984 ; 159.753 ; 41.650.764 ;260,72;;;;;;\r\nLegend?:;;;;;;;;;;\r\n1 reprezint? beneficiarii (familii si persoane singure) curen?i propu?i a fi pl?ti?i.;;;;;;;;;;\r\n *Populatia rezidenta la 1 ianuarie 2020;;;;;;;;;;\r\n";
        var problems = new List<VmgProblem>();
        var month = VmgReport.Read(february2022, "2022-02", problems)!;
        Assert.Equal(["ALBA", "ILFOV"], month.Rows.Select(r => r.Name));
        Assert.Equal(159753, month.Total!.Values[VmgColumn.Paid]);
        Assert.Equal(260.72, month.Total.Values[VmgColumn.AverageAmount]);
        Assert.Empty(problems);
    }

    [Fact]
    public void Refuses_another_benefit_and_drops_columns_the_header_does_not_name()
    {
        // 11/2018 (icc11-2018.csv): the child-raising allowance.
        var problems = new List<VmgProblem>();
        Assert.Null(VmgReport.Read("Judeţ;Populaţie;Beneficiari plătiţi;Beneficiari suspendaţi la sfârşit de lună;Suma totală plătită drepturi curente;Alte plăţi;Medie zile prestaţie\r\nALBA;379486;3474;257;5636392;172306;29,27979275\r\n", "2018-11", problems));
        Assert.Contains("Medie zile", Assert.Single(problems).Message, StringComparison.Ordinal);

        // 05/2018: seven values under six headings: "Alte plati" (holding the average) is not read.
        problems.Clear();
        var may = VmgReport.Read("Judet;Populatie;Beneficiari platiti;Beneficiari suspendati la sfarsit de luna;Suma totala platita drepturi curente;Alte plati\r\nALBA;379486;4088;266;1034904;253,16;4307\r\n", "2018-05", problems)!;
        Assert.DoesNotContain(VmgColumn.OtherPayments, may.Columns);
        Assert.Equal(1034904, may.Rows[0].Values[VmgColumn.AmountPaid]);
        Assert.Contains("Alte plati", Assert.Single(problems).Message, StringComparison.Ordinal);

        // A header-less file is not read.
        problems.Clear();
        Assert.Null(VmgReport.Read("ALBA;379486;4260;205;1089636;255,78;1134\r\n", "2019-04", problems));
        Assert.Single(problems);
    }

    [Fact]
    public void Assembles_months_with_national_sums_and_leaves_out_a_repeated_month()
    {
        const string april2018 = "Judet;Populatie;Beneficiari platiti;Beneficiari suspendati la sfarsit de luna;Suma totala platita drepturi curente;Alte plati\r\nALBA;379486;4260;205;1089636;255,78;1134\r\nBUCURESTI;2102912;254;24;54261;213,63;3702\r\nILFOV;407505;1334;144;347457;260,46;1387\r\n";
        const string april2019 = "ALBA;379486;4260;205;1089636;255,78;1134\r\nBUCURESTI;2102912;254;24;54261;213,63;3702\r\nILFOV;407505;1334;144;347457;260,46;1387\r\n";
        var problems = new List<VmgProblem>();
        var (observations, months, columns, rows) = VmgSeries.Assemble(
            [("2018-01", January2018), ("2018-04", april2018), ("2019-04", april2019), ("2023-12", December2023), ("2023-13", "")], Geography(), problems);

        Assert.Equal(["2018-01", "2018-04", "2023-12"], months);
        Assert.Contains(problems, p => p.Message.StartsWith("2019-04: the file repeats the data of 2018-04", StringComparison.Ordinal));
        Assert.Equal(9, rows);
        Assert.Contains(problems, p => p.Message.StartsWith("2023-13: no header row", StringComparison.Ordinal));
        Assert.Equal(4394 + 262 + 1448, observations.Single(o => o.GeoId == "RO" && o.Period == "2018-01" && o.IndicatorId == "vmg_beneficiaries_paid").Value);
        Assert.Equal(262, observations.Single(o => o.GeoId == "RO321" && o.Period == "2018-01" && o.IndicatorId == "vmg_beneficiaries_paid").Value);
        Assert.DoesNotContain(observations, o => o.GeoId == "RO" && o.IndicatorId == "vmg_average_amount");
        Assert.DoesNotContain(observations, o => o.Period == "2018-04" && o.IndicatorId == "vmg_other_payments");
        Assert.Equal(["2018-01", "2018-04"], columns[VmgColumn.Suspended]);
    }

    [Fact]
    public void Reports_unmatched_rows_with_their_months_and_sums()
    {
        var problems = new List<VmgProblem>();
        VmgSeries.Assemble([("2023-12", December2023.Replace("ILFOV", "ILFOVX", StringComparison.Ordinal))], Geography(), problems);
        var unmatched = Assert.Single(problems, p => p.Code == IssueCodes.GeoUnmatched);
        Assert.Contains("'ILFOVX' matches no county: 1 months (2023-12) left out, 860 beneficiaries paid and 253,842 lei", unmatched.Message, StringComparison.Ordinal);
        Assert.Contains(problems, p => p.Message.Contains("2 of 3 counties", StringComparison.Ordinal));
    }

    [Fact]
    public void Years_are_means_and_sums_of_twelve_months_only()
    {
        var monthly = Enumerable.Range(1, 12)
            .SelectMany(m => new[]
            {
                new Domain.Observations.Observation("m_paid", "RO121", $"2020-{m:D2}", m),
                new Domain.Observations.Observation("m_amount", "RO121", $"2020-{m:D2}", 10),
            })
            .Where(o => !(o.IndicatorId == "m_amount" && o.Period == "2020-05"))
            .Append(new Domain.Observations.Observation("m_paid", "RO121", "2021-01", 5))
            .ToList();
        var months = monthly.Select(o => o.Period).ToHashSet(StringComparer.Ordinal);
        var issues = new IssueLog();

        var years = AnpisVmgYearlyBuilder.Years(monthly, months, [("m_paid", "y_paid", true), ("m_amount", "y_amount", false)], issues);

        var paid = Assert.Single(years);
        Assert.Equal(("y_paid", "2020", 6.5), (paid.IndicatorId, paid.Period, paid.Value));
        Assert.Contains(issues.Issues, i => i.Message.StartsWith("2021 is not published", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Message.StartsWith("y_amount 2020: 1 places have fewer than 12 months", StringComparison.Ordinal));
    }

    [Fact]
    public void A_resource_name_gives_its_month()
    {
        Assert.Equal("2019-04", VmgSeries.PeriodOf("Statistica beneficiari ajutor social 04/2019"));
        Assert.Equal("2018-04", VmgSeries.PeriodOf("Statistica beneficiari ajutor social  04/2018"));
        Assert.Null(VmgSeries.PeriodOf("Statistica beneficiari ajutor social 13/2019"));
        Assert.Null(VmgSeries.PeriodOf(null));
    }
}
