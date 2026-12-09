using Locatrix.BusinessLogic.Countries.RO.Sources.Mf;

namespace Locatrix.Tests.Countries.RO.Sources.Mf;

public class MfStatementLayoutTests
{
    // Real column specifications (data.gov.ro, read 2026-12-09): webblbsslan2008.csv (full statements 2008–2015, 21
    // columns), webuu2014.csv (abbreviated 2014: i16 mislabelled "Pierdere neta"), webir2018.csv ("Patrimoniul regiei;12")
    // and web_uu_an2025.csv (20 columns).
    private const string Full2008 = """
        cui;cui;
        caen;caen;
        ACTIVE IMOBILIZATE - TOTAL ;i1;
        ACTIVE CIRCULANTE - TOTAL, din care:;i2;
        Stocuri - total;i3;
        Creante;i4;
        Casa si conturi la banci;i5;
        CHELTUIELI IN AVANS;i6;
        DATORII;i7;
        VENITURI IN AVANS;i8;
        PROVIZIOANE;i9;
        CAPITALURI - TOTAL, din care:;i10;
        Capital subscris varsat;i11;
        Patrimoniul regiei ;i12;
        Patrimoniul public ;i13;
        Cifra de afaceri neta;i14;
        VENITURI TOTALE;i15;
        CHELTUIELI TOTALE;i16;
        Profit brut;i17;
        Pierdere bruta;i18;
        Profit net;i19;
        Pierdere neta;i20;
        Numar mediu de salariati;i21;
        """;

    private const string Abbreviated2014 = """
        cui;cui
        caen;caen
        ACTIVE IMOBILIZATE - TOTAL ;i1
        ACTIVE CIRCULANTE - TOTAL, din care:;i2
        Stocuri;i3
        Creante;i4
        Casa si conturi la banci;i5
        CHELTUIELI IN AVANS;i6
        DATORII ;i7
        VENITURI IN AVANS;i8
        PROVIZIOANE;i9
        CAPITALURI - TOTAL, din care:;i10
        Capital ;i11
        Cifra de afaceri neta;i12
        VENITURI TOTALE;i13
        CHELTUIELI TOTALE;i14
        Profit brut;i15
        Pierdere neta;i16
        Profit net;i17
        Pierdere  neta;i18
        Numar mediu de salariati;i19
        """;

    private const string Ifrs2018 = """
        CUI;CUI
        CAEN;CAEN
        ACTIVE IMOBILIZATE - TOTAL ;i1
        ACTIVE CIRCULANTE - TOTAL, din care:;i2
        Stocuri;i3
        Creante;i4
        Casa si conturi la bănci;i5
        CHELTUIELI IN AVANS;i6
        DATORII ;i7
        VENITURI IN AVANS;i8
        PROVIZIOANE;i9
        CAPITALURI - TOTAL, din care:;i10
        Capital subscris varsat;i11
        Patrimoniul regiei;12
        Cifra de afaceri neta;i13
        VENITURI TOTALE;i14
        CHELTUIELI TOTALE;i15
        Profit brut;i16
        Pierdere bruta;i17
        Profit net;i18
        Pierdere  neta;i19
        Numar mediu de salariati;i20
        """;

    [Fact]
    public void Reads_the_full_layout_of_2008_with_both_patrimonies()
    {
        var layout = MfStatementLayout.Parse(Full2008);
        Assert.Equal(21, layout.Columns.Count);
        Assert.Equal(MfMeasure.Stocks, layout.Columns[2]);
        Assert.Equal(MfMeasure.PublicPatrimony, layout.Columns[12]);
        Assert.Equal(MfMeasure.NetTurnover, layout.Columns[13]);
        Assert.Equal(MfMeasure.Employees, layout.Columns[20]);
        Assert.Empty(layout.Notes);
    }

    [Fact]
    public void Reads_the_mislabelled_gross_loss_of_2014_and_reports_it()
    {
        var layout = MfStatementLayout.Parse(Abbreviated2014);
        Assert.Equal(19, layout.Columns.Count);
        Assert.Equal(MfMeasure.SubscribedCapital, layout.Columns[10]);
        Assert.Equal(MfMeasure.NetTurnover, layout.Columns[11]);
        Assert.Equal(MfMeasure.GrossLoss, layout.Columns[15]);
        Assert.Equal(MfMeasure.NetLoss, layout.Columns[17]);
        Assert.Single(layout.Notes);
    }

    [Fact]
    public void Reads_a_code_without_its_letter()
    {
        var layout = MfStatementLayout.Parse(Ifrs2018);
        Assert.Equal(20, layout.Columns.Count);
        Assert.Equal(MfMeasure.StatePatrimony, layout.Columns[11]);
        Assert.Contains(layout.Notes, n => n.Contains("'12'", StringComparison.Ordinal));
    }

    [Fact]
    public void Stops_on_an_unknown_line()
    {
        Assert.Throws<InvalidDataException>(() => MfStatementLayout.Parse("cui;cui\nCifra de afaceri bruta;i1\n"));
    }

    [Fact]
    public void Reads_rows_by_the_layout_with_negatives_and_blanks()
    {
        // Real rows of web_uu_an2014.txt (2026-12-09); CUIs replaced.
        string[] lines =
        [
            "CUI,CAEN,I1,I2,I3,I4,I5,I6,I7,I8,I9,I10,I11,I12,I13,I14,I15,I16,I17,I18,I19",
            "1001,6820,76651,50500,10208,5368,34924,,6608,,,120543,5922,21901,44256,40792,3464,0,2137,0,0",
            "1002,4932,,265,,,265,,2038,,,-1773,200,1280,1280,3215,0,1935,0,1973,0",
            "1003,4711,,51237,47671,2544,1022,,62885,,,-11648,226,64736,64736,63523,1213,0,0,733,1",
            "1004,4711,1,2",
        ];
        var bad = new List<MfBadRow>();
        var rows = MfStatementReader.Read(lines, MfStatementLayout.Parse(Abbreviated2014), bad).ToList();
        Assert.Equal(3, rows.Count);
        Assert.Equal(21901, rows[0].Values[(int)MfMeasure.NetTurnover]);
        Assert.Equal(-1773, rows[1].Values[(int)MfMeasure.Equity]);
        Assert.Equal(1935, rows[1].Values[(int)MfMeasure.GrossLoss]);
        Assert.Equal(1973, rows[1].Values[(int)MfMeasure.NetLoss]);
        Assert.Equal(1, rows[2].Values[(int)MfMeasure.Employees]);
        Assert.Equal(0, rows[2].Values[(int)MfMeasure.PublicPatrimony]);
        Assert.Single(bad);
    }

    [Fact]
    public void Stops_when_the_header_does_not_match_the_specification()
    {
        string[] lines = ["CUI,CAEN,I1,I2", "1,2,3,4"];
        Assert.Throws<InvalidDataException>(() => MfStatementReader.Read(lines, MfStatementLayout.Parse(Abbreviated2014), []).ToList());
    }

    [Fact]
    public void Leaves_out_impossible_money_and_zeroes_impossible_employee_counts()
    {
        double[] Values(double turnover, double employees)
        {
            var v = new double[MfStatementLayout.MeasureCount];
            v[(int)MfMeasure.NetTurnover] = turnover;
            v[(int)MfMeasure.Employees] = employees;
            return v;
        }

        Assert.False(MfStatementReader.Plausible(new MfStatement(1, "4120", Values(300000000000000, 0)), out _));
        var placeholder = new MfStatement(2, "4120", Values(1000, 999999999999999));
        Assert.True(MfStatementReader.Plausible(placeholder, out var dropped));
        Assert.True(dropped);
        Assert.Equal(0, placeholder.Values[(int)MfMeasure.Employees]);
        Assert.True(MfStatementReader.Plausible(new MfStatement(3, "4120", Values(-5000, -1)), out dropped));
        Assert.True(dropped);
        Assert.True(MfStatementReader.Plausible(new MfStatement(4, "4120", Values(-5000, 12)), out dropped));
        Assert.False(dropped);
    }

    [Fact]
    public void Refuses_a_file_cut_short()
    {
        var path = Path.GetTempFileName();
        try
        {
            File.WriteAllText(path, "CUI,CAEN\r\n1,2");
            Assert.Throws<InvalidDataException>(() => MfStatementReader.RequireComplete(path, "test"));
            File.WriteAllText(path, "CUI,CAEN\r\n1,2\r\n");
            MfStatementReader.RequireComplete(path, "test");
        }
        finally
        {
            File.Delete(path);
        }
    }
}
