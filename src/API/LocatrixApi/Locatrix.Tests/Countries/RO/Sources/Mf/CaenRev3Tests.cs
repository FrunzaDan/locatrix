using Locatrix.BusinessLogic.Countries.RO.Sources.Mf;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Countries.RO.Sources.Mf;

public class CaenRev3Tests
{
    // Rows of INS's table (September 2026): 0162 splits into Rev.3 0147 and 0162; 0164 continues 0163's Rev.3 class (a
    // merged cell); 7911 and 8299 give intermediation classes (*); 4689 has no Rev.2 class ("0" in the table).
    private const string Sample = "0162:0147 0162:0162 0163:0163 0164:0163 7911:5232* 7911:7911 8299:4791* 4711:4791* 4791:4719 -:4689";

    [Fact]
    public void Reads_pairs_with_continued_cells_intermediation_marks_and_classes_without_a_rev2_class()
    {
        var table = CaenRev3.Parse(Sample);

        Assert.Equal(["0162", "0163", "0164", "4711", "4791", "7911", "8299"], table.Rev2Classes.Order(StringComparer.Ordinal));
        Assert.Equal(["0163", "0164"], table.Rev3ToRev2["0163"].Order(StringComparer.Ordinal));
        Assert.Equal(["4711", "8299"], table.Rev3ToRev2["4791"].Order(StringComparer.Ordinal));
        Assert.Equal(["7911"], table.Rev3ToRev2["5232"]);
        Assert.Empty(table.Rev3ToRev2["4689"]);
    }

    [Theory]
    [InlineData("0162:")]
    [InlineData("162:0162")]
    [InlineData("0162-0162")]
    public void Refuses_a_pair_that_is_not_two_four_digit_classes(string pairs)
    {
        Assert.Throws<FormatException>(() => CaenRev3.Parse(pairs));
    }

    [Fact]
    public void The_published_table_has_every_class_of_both_revisions()
    {
        var table = CaenRev3.Correspondence;

        Assert.Equal(615, table.Rev2Classes.Count);
        Assert.Equal(651, table.Rev3ToRev2.Count);
        Assert.All(table.Rev2Classes, c => Assert.NotNull(CaenSections.SectionOf(c)));
    }

    [Theory]
    [InlineData("4941", "H")] // the same class in both revisions
    [InlineData("111", "A")] // MF drops the leading zero
    [InlineData("9531", "G")] // Rev.3 only: repair of motor vehicles, Rev.2 4520
    [InlineData("6210", "J")] // Rev.3 only: computer programming, Rev.2 6201
    [InlineData("4520", "G")] // Rev.2 only
    [InlineData("4791", "GN")] // Rev.2 internet retail; Rev.3 intermediation, from Rev.2 retail and 8299
    [InlineData("5320", "HS")] // Rev.3 5320 comes from Rev.2 5320 and 9601
    [InlineData("4689", "")] // a Rev.3 class INS gives no Rev.2 class
    [InlineData("0", "")]
    [InlineData("", "")]
    [InlineData("12345", "")]
    public void Gives_the_sections_a_code_of_either_revision_can_mean(string caen, string sections)
    {
        Assert.Equal(sections, CaenRev3.SectionsOf(caen, CaenRev3.Correspondence));
    }

    [Fact]
    public void Leaves_ambiguous_codes_out_of_every_section_and_reports_them_with_their_money()
    {
        var year = new MfYear { Year = 2025, Measures = [] };
        var placed = Statement("4941", employees: 3, turnover: 100);
        var ambiguous = Statement("4791", employees: 2, turnover: 50);
        year.Add("U1", "C1", "RO", placed, 'H' - 'A');
        year.Add("U1", "C1", "RO", ambiguous, -1);
        year.LeaveOutOfSections(" 4791", "GN", ambiguous);
        year.NoSection++;
        year.Filers = 2;

        var lines = Report(year);

        Assert.Equal(2, lines.Count);
        Assert.Contains("In a section: 1 of 2 filers (50.0 %), 3 of 5 employees (60.0 %), 100 of 150 lei net turnover (66.7 %)", lines[0], StringComparison.Ordinal);
        Assert.Contains("In no section: 1 filers, of which 1 with a code that can mean two or more sections (2 employees, 50 lei)", lines[0], StringComparison.Ordinal);
        Assert.Contains("4791 (sections G/N): 1 filers, 2 employees, 50 lei", lines[1], StringComparison.Ordinal);
    }

    [Fact]
    public void Flags_every_value_of_the_first_mixed_year_as_a_break()
    {
        var year = new MfYear { Year = 2025, Measures = [] };
        year.Add("U1", "C1", "RO", Statement("4941", 3, 100), 'H' - 'A');

        var values = MfStatementsCaenBuilder.Observe(year, ["C1", "RO"], MfStatementsCaenBuilder.BreakFlag).ToList();

        Assert.All(values, v => Assert.Equal(MfStatementsCaenBuilder.BreakFlag, v.Flag));
        Assert.Contains(new Observation("mf_caen_h_turnover", "U1", "2025", 100, MfStatementsCaenBuilder.BreakFlag), values);
        Assert.Equal(3 * 21 * 2 + 3, values.Count); // every section of the county and the country, section H of the UAT
    }

    private static IReadOnlyList<string> Report(MfYear year) => MfStatementsCaenBuilder.MixedReport(year, "RO");

    private static MfStatement Statement(string caen, double employees, double turnover)
    {
        var values = new double[MfStatementLayout.MeasureCount];
        values[(int)MfMeasure.Employees] = employees;
        values[(int)MfMeasure.NetTurnover] = turnover;
        return new MfStatement(1, caen, values);
    }
}
