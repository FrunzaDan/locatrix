using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Cnas;

public class CnasOutpatientDoctorsTests
{
    // Real rows of "Nr. medici ambulatoriu pe CAS la 30.06.2026.xlsx" (CNAS, read 2026-12-03).
    private const string Table = """
         |SITUAŢIA PE CASE DE ASIGURĂRI DE SĂNĂTATE A MEDICILOR DIN SPECIALITĂŢILE CLINICE LA DATA DE 30.06.2026| | |
        Nr.        crt.|CAS|Nr. medici aflati in contract cu CAS| |
         | |Specialisti|Primari|TOTAL
         |C0|C1|C2|C5=C1+C2
        1|ALBA|224|197|421
        4|BUCURESTI|2744|2062|4806
        14|CARAS|91|116|207
        43|AOPSNAJ|711|896|1607
        TOTAL  | |12885|14125|27010
        *) În col.C2, C3, C4 sunt număraţi medicii în contract cu CAS, ca persoane fizice| | | |
        """;

    [Fact]
    public void Reads_counties_keeps_the_national_total_and_reports_the_non_county_house()
    {
        var context = CountyFixtures.Context();

        var observations = CnasOutpatientDoctorsBuilder.ParseTable(CountyFixtures.Rows(Table), "2026-Q2", context);

        Assert.Equal(421, CountyFixtures.Value(observations, "outpatient_doctors", "RO121", "2026-Q2"));
        Assert.Equal(224, CountyFixtures.Value(observations, "outpatient_doctors_specialist", "RO121", "2026-Q2"));
        Assert.Equal(197, CountyFixtures.Value(observations, "outpatient_doctors_senior", "RO121", "2026-Q2"));
        Assert.Equal(207, CountyFixtures.Value(observations, "outpatient_doctors", "RO422", "2026-Q2"));
        Assert.Equal(27010, CountyFixtures.Value(observations, "outpatient_doctors", "RO", "2026-Q2"));
        Assert.Equal(12, observations.Count); // 3 counties + the country, 3 indicators; AOPSNAJ in none
        Assert.Contains(context.Issues.Issues, i => i.Code == "geo.not_a_county" && i.Message.Contains("AOPSNAJ", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched);
    }

    [Theory]
    [InlineData("Nr. medici ambulatoriu pe CAS la 30.06.2026.xlsx", "2026-Q2")]
    [InlineData("Nr medici din ambulatoriu clinic pe judete tr II 2021.xlsx", "2021-Q2")]
    [InlineData("Nr medici din ambulatoriu clinic, pe judete la data de 31.12.2021.xlsx", "2021-Q4")]
    [InlineData("Numar medici pe case de asigurări de sănătate din amb clinic trim. I 2024", "2024-Q1")]
    [InlineData("Venituri medici amb clinic tr I 2021 - cu program redus.xlsx", "2021-Q1")]
    [InlineData("Valoarea definitiva a punctelor si numarul de puncte", null)]
    public void Reads_the_quarter_from_the_resource_name(string name, string? expected) =>
        Assert.Equal(expected, CnasOutpatientDoctorsBuilder.QuarterOf(name));

    [Theory]
    [InlineData("Nr. medici ambulatoriu pe CAS la 31.03.2025.xlsx", true)]
    [InlineData("Numar medici pe case de asigurări de sănătate din amb clinic la 30.06.2023.xlsx", true)]
    [InlineData("Nr medici din ambulatoriu clinic pe judete tr I 2021.xlsx", true)]
    [InlineData("Nr. medici ambulatoriu pe specialitati la 30.06.2026.xlsx", false)]
    [InlineData("Venituri medici de medicina primara, pe judete in trim II 2022", false)]
    public void Selects_only_the_per_county_tables(string name, bool expected) =>
        Assert.Equal(expected, CnasOutpatientDoctorsBuilder.IsCountyTable(new CkanResource(name, "XLSX", "https://data.gov.ro/x.xlsx", null)));

    [Theory]
    [InlineData("2026-Q2", "2026")]
    [InlineData("2021-Q4", "2021")]
    [InlineData("2026", null)]
    [InlineData("2026-06", null)]
    public void Divides_a_quarter_by_the_population_of_its_year(string period, string? expected) =>
        Assert.Equal(expected, RatioPeriods.YearOfQuarter(period));
}
