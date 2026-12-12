using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Cnas;

public class CnasOutpatientIncomeTests
{
    // Real rows of "Venituri medici amb clinic-cu program redus-trim II 2026.xlsx" (CNAS, read 2026-12-03), first six of the
    // 45 specialties. Alba's "Chirurgie cardiovasculară" has a mean below its minimum (as published).
    private const string Table = """
        ||SITUAȚIA PE SPECIALITĂŢI/COMPETENŢE/ATESTATE DE STUDII COMPLEMENTARE A VENITURILOR BRUTE OBTINUTE DE MEDICII DE SPECIALITATE CU PROGRAM DE ACTIVITATE REDUS DIN AMBULATORIUL DE SPECIALITATE CLINIC, PENTRU ACTIVITATEA DESFASURATA ÎN TRIMESTRUL II 2026
        |
        Nr. crt.|Casa de Asigurări de Sănătate|Alergologie si imunologie clinica||||Anestezie și terapie intensivă||||Boli infecţioase||||Cardiologie||||Cardiologie pediatrica||||Chirurgie cardiovasculară|||
        ||Nr. medici|Venit minim/ trimestru|Venit mediu/ trimestru|Venit maxim/ trimestru|Nr. medici|Venit minim/ trimestru|Venit mediu/ trimestru|Venit maxim/ trimestru|Nr. medici|Venit minim/ trimestru|Venit mediu/ trimestru|Venit maxim/ trimestru|Nr. medici|Venit minim/ trimestru|Venit mediu/ trimestru|Venit maxim/ trimestru|Nr. medici|Venit minim/ trimestru|Venit mediu/ trimestru|Venit maxim/ trimestru|Nr. medici|Venit minim/ trimestru|Venit mediu/ trimestru|Venit maxim/ trimestru
        1|ALBA|1|79137.5|79137.5|79137.5|0|0|0|0|5|210.6|4689.48|17266.08|14|6138.6|30592.94|67901.11|0|0|0|0|2|26176.8|3011.15|33845.5
        4|BUCURESTI|14|468|30455.62|89350.56|0|0|0|0|6|1170|6987.89|27834.3|79|83.2|29397.65|142175.28|3|982.8|3989.7|6493.5|8|263.25|2498.76|7894.25
        14|CARAS|0|0|0|0|0|0|0|0|2|547.56|1302.08|2056.6|10|2140.32|16956.21|44475.6|0|0|0|0|0|0|0|0
        43|AOPSNAJ|3|21525.4|41694.47|68204.5|5|184.08|799.34|1404|15|140.4|4670.24|20239.44|70|99.84|26588.67|174954|0|0|0|0|5|4481.1|16520.4|52131.3
        """;

    [Fact]
    public void Publishes_counts_and_weighted_means_but_no_mean_for_a_house_with_an_inconsistent_specialty()
    {
        var context = CountyFixtures.Context();
        var rows = CountyFixtures.Rows(Table);

        var table = CnasOutpatientIncomeBuilder.ReadTable(rows, "2026-Q2", context.Issues);
        var observations = CnasOutpatientIncomeBuilder.Observations(table, null, CnasOutpatientIncomeBuilder.Programme.Reduced, "2026-Q2", context);

        Assert.Equal("2026-Q2", CnasOutpatientIncomeBuilder.TitleQuarter(rows));
        Assert.Equal(110, CountyFixtures.Value(observations, "outpatient_doctors_reduced", "RO321", "2026-Q2"));
        Assert.Equal(25660.72, CountyFixtures.Value(observations, "outpatient_doctor_mean_income_reduced", "RO321", "2026-Q2"));
        Assert.Equal(12, CountyFixtures.Value(observations, "outpatient_doctors_reduced", "RO422", "2026-Q2"));
        Assert.Equal(14347.19, CountyFixtures.Value(observations, "outpatient_doctor_mean_income_reduced", "RO422", "2026-Q2"));
        Assert.Equal(22, CountyFixtures.Value(observations, "outpatient_doctors_reduced", "RO121", "2026-Q2"));
        Assert.Null(CountyFixtures.Value(observations, "outpatient_doctor_mean_income_reduced", "RO121", "2026-Q2"));
        Assert.Equal(22 + 110 + 12 + 98, CountyFixtures.Value(observations, "outpatient_doctors_reduced", "RO", "2026-Q2"));
        Assert.Null(CountyFixtures.Value(observations, "outpatient_doctor_mean_income_reduced", "RO", "2026-Q2"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("Chirurgie cardiovasculară: 2 doctors, min 26176.8, mean 3011.15, max 33845.5", StringComparison.Ordinal));
    }

    [Fact]
    public void A_duplicated_county_row_is_reported_and_counted_once_in_the_county_and_the_national_total()
    {
        // The table's headers, Bucharest and Caraș (both consistent, so the national mean is defined), Caraș twice.
        var lines = CountyFixtures.Rows(Table);
        List<string[]> once = [lines[0], lines[1], lines[2], lines[3], lines[5], lines[6]];
        List<string[]> twice = [.. once, lines[6]];
        var reference = CountyFixtures.Context();
        var context = CountyFixtures.Context();

        var expected = CnasOutpatientIncomeBuilder.Observations(CnasOutpatientIncomeBuilder.ReadTable(once, "2026-Q2", reference.Issues), null, CnasOutpatientIncomeBuilder.Programme.Reduced, "2026-Q2", reference);
        var observations = CnasOutpatientIncomeBuilder.Observations(CnasOutpatientIncomeBuilder.ReadTable(twice, "2026-Q2", context.Issues), null, CnasOutpatientIncomeBuilder.Programme.Reduced, "2026-Q2", context);

        Assert.Equal(12, CountyFixtures.Value(observations, "outpatient_doctors_reduced", "RO422", "2026-Q2"));
        Assert.Equal(110 + 12, CountyFixtures.Value(observations, "outpatient_doctors_reduced", "RO", "2026-Q2"));
        Assert.Equal(CountyFixtures.Value(expected, "outpatient_doctor_mean_income_reduced", "RO", "2026-Q2"), CountyFixtures.Value(observations, "outpatient_doctor_mean_income_reduced", "RO", "2026-Q2"));
        Assert.NotNull(CountyFixtures.Value(observations, "outpatient_doctor_mean_income_reduced", "RO", "2026-Q2"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.DuplicateObservation && i.Message.Contains("RO422", StringComparison.Ordinal));
    }

    [Fact]
    public void Recognises_a_table_that_repeats_the_previous_one()
    {
        var issues = new IssueLog();
        var table = CnasOutpatientIncomeBuilder.ReadTable(CountyFixtures.Rows(Table), "2023-Q2", issues);
        var same = CnasOutpatientIncomeBuilder.ReadTable(CountyFixtures.Rows(Table), "2023-Q3", issues);
        var changed = CnasOutpatientIncomeBuilder.ReadTable(CountyFixtures.Rows(Table.Replace("14|CARAS|0", "14|CARAS|1", StringComparison.Ordinal)), "2023-Q3", issues);

        Assert.True(CnasOutpatientIncomeBuilder.IsCopy(same, table));
        Assert.False(CnasOutpatientIncomeBuilder.IsCopy(changed, table));
    }

    // Real (minimum, mean, maximum) triples of CNAS's outpatient income tables, 2023 Q2 – 2026 Q2.
    [Theory]
    [InlineData(210.6, 4689.48, 17266.08, CnasOutpatientIncomeBuilder.RangeCheck.Inside)]
    [InlineData(47253.36, 47253.6, 47253.36, CnasOutpatientIncomeBuilder.RangeCheck.Rounding)]
    [InlineData(26176.8, 3011.15, 33845.5, CnasOutpatientIncomeBuilder.RangeCheck.Outside)]
    [InlineData(1250, 1250, 0, CnasOutpatientIncomeBuilder.RangeCheck.Outside)]
    [InlineData(0, 0, 0, CnasOutpatientIncomeBuilder.RangeCheck.Outside)]
    public void Checks_a_mean_against_its_range(double min, double mean, double max, CnasOutpatientIncomeBuilder.RangeCheck expected) =>
        Assert.Equal(expected, CnasOutpatientIncomeBuilder.InRange(min, mean, max));

    [Theory]
    [InlineData("Venituri medici amb clinic-cu program de 7 ore si peste- trim II 2026.xlsx", CnasOutpatientIncomeBuilder.Programme.FullDay)]
    [InlineData("Venituri medici amb clinic tr III 2021-cu activitate de 7 ore si peste.xlsx", CnasOutpatientIncomeBuilder.Programme.FullDay)]
    [InlineData("Venituri medici amb clinic-cu program redus-TRIM IV 2025", CnasOutpatientIncomeBuilder.Programme.Reduced)]
    [InlineData("Venituri medici de medicina primara-trim II 2026.xlsx", null)]
    public void Reads_the_working_programme_from_the_name(string name, CnasOutpatientIncomeBuilder.Programme? expected) =>
        Assert.Equal(expected, CnasOutpatientIncomeBuilder.ProgrammeOf(name));
}
