using Locatrix.BusinessLogic.Countries.RO.Sources.Ms;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Ms;

public class HospitalBedsOlderFilesTests
{
    // Real rows of "SPITALE (UNITĂŢI- PATURI) la 31.XII.2014" (package unitati-sanitare-si-paturi-in-unitati-sanitare):
    // "UNITĂŢI" and "PATURI" in the same row as "JUDEŢUL"; the national row's name is in the second column.
    private const string Table2014 = """
         | | SPITALE | | | | | | | SPITALE PE FORURI TUTELARE | | | | |
         |   JUDEŢUL | UNITĂŢI | | | PATURI | | | | Ministerul Sănătății | | Administraţia Locală | | Academia Română |
         | | TOTAL | din care: | | TOTAL | la %o | din care: | | | | | | |
         | | | urban | rural | | loc. | urban | rural | unităţi | paturi | unit | paturi | unit | paturi
         | Total Ţară | 329 | 298 | 31 | 117053 | 5.25 | 108406 | 8647 | 53 | 26322 | 276 | 89818 | 1 | 913
        1 | Alba | 9 | 9 | 0 | 2053 | 5.356788744742363 | 2053 | 0 | 0 | 0 | 9 | 2053 | 0 | 0
        42 | M.Bucureşti | 42 | 42 | 0 | 16916 | 8.014205363775565 | 16916 | 0 | 22 | 10255 | 19 | 5748 | 1 | 913
        """;

    // Real rows of sheet "Spitale" of the list of units with beds on 31 December 2015: county subtotal rows (first cell
    // empty or blank), hospitals (numbered) and sections (no unit count) under them.
    private const string List2015 = """
         | | |
        Lista unităților cu paturi publice din unitățile Ministerului Sănătății, Administrației Locale și a Academiei Române la 31 decembrie 2015 | | |
         | | Nr. Unitati cu paturi | Nr. Paturi
         | TOTAL | 330 | 116885
         | ALBA | 9 | 2049
        1 | U.SPIT.JUD.DE URGENŢĂ ALBA-IULIA (A.L.) | | 758
         | CARAS SEVERIN | 5 | 1743
          | BUCURESTI | 42 | 16966
         | CENTRUL DE SĂNĂTATE R.A.T.B.(AL) | | 67
        """;

    [Fact]
    public void Reads_the_2014_table_with_units_and_beds_in_the_county_header_row()
    {
        var context = CountyFixtures.Context();

        var observations = HospitalBedsCountyBuilder.ParseTable(CountyFixtures.Rows(Table2014), "2014", context);

        Assert.Equal(117053, CountyFixtures.Value(observations, "hospital_beds", "RO", "2014"));
        Assert.Equal(329, CountyFixtures.Value(observations, "hospitals", "RO", "2014"));
        Assert.Equal(2053, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2014"));
        Assert.Equal(16916, CountyFixtures.Value(observations, "hospital_beds", "RO321", "2014"));
        Assert.Equal(6, observations.Count);
    }

    [Fact]
    public void Reads_the_county_subtotals_of_the_list_of_units_with_beds()
    {
        var context = CountyFixtures.Context();
        var rows = CountyFixtures.Rows(List2015);

        var observations = HospitalBedsCountyBuilder.ParseUnitList(rows, "2015", context);

        Assert.Equal(116885, CountyFixtures.Value(observations, "hospital_beds", "RO", "2015"));
        Assert.Equal(9, CountyFixtures.Value(observations, "hospitals", "RO121", "2015"));
        Assert.Equal(2049, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2015"));
        Assert.Equal(1743, CountyFixtures.Value(observations, "hospital_beds", "RO422", "2015"));
        Assert.Equal(16966, CountyFixtures.Value(observations, "hospital_beds", "RO321", "2015"));
        Assert.Equal(8, observations.Count);
        Assert.Equal("2015", HospitalBedsCountyBuilder.ListPeriodOf(rows[1][0]));
    }

    [Theory]
    [InlineData("SPITALE (UNITĂŢI- PATURI) la 31.XII.2014", "https://data.gov.ro/d/x/download/spitale-uniti-paturi-la-31.xii.2014.xls", HospitalBedsCountyBuilder.HospitalFile.Table)]
    [InlineData("Lista unitatilor cu paturi aflate in subordinea Ministerului Sanatatii, autoritati locale, Academia Romana", "https://data.gov.ro/d/x/download/lista-unitatilor-cu-paturi-ms-al-acad-rom-31-12-2015.xlsx", HospitalBedsCountyBuilder.HospitalFile.UnitList)]
    [InlineData("PATURI CLINICE IN SPITALE PE SPECIALITATI LA 31.XII.2014", "https://data.gov.ro/d/x/download/paturi-clinice.xls", HospitalBedsCountyBuilder.HospitalFile.Other)]
    [InlineData("JUDETUL ALBA.xls", "https://data.gov.ro/d/x/download/judetul-alba.xls", HospitalBedsCountyBuilder.HospitalFile.Other)]
    public void Tells_the_county_tables_and_lists_from_the_other_files(string name, string url, HospitalBedsCountyBuilder.HospitalFile expected) =>
        Assert.Equal(expected, HospitalBedsCountyBuilder.KindOf(new CkanResource(name, "XLS", url, null)));

    [Theory]
    [InlineData("https://data.gov.ro/d/x/download/lista-unitatilor-cu-paturi-ms-al-acad-rom-31-12-2018.xlsx", "2018")]
    [InlineData("Lista unităților cu paturi publice … la 31 decembrie 2018", "2018")]
    [InlineData("Lista unitatilor cu paturi aflate in subordinea Ministerului Sanatatii", null)]
    public void Reads_the_year_of_a_list(string text, string? expected) =>
        Assert.Equal(expected, HospitalBedsCountyBuilder.ListPeriodOf(text));
}
