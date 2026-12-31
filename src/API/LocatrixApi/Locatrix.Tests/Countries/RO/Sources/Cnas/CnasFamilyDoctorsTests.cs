using Locatrix.BusinessLogic.Countries.RO.Sources.Cnas;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Cnas;

public class CnasFamilyDoctorsTests
{
    // Real rows of "Veniturile medicilor de familie tr I 2021.xlsx" (CNAS, read 2026-12-03): ten classes of list size; the
    // TOTAL row is numbered like a house; OPSNAJ has doctors in two classes without income.
    private const string Table2021 = """
        Nr. crt.|Judet|Sub 500 asigurati||||500 - 1000||||1001 - 1500||||1501 - 2000||||2001 - 2200||||2201 - 2500||||2501 - 3000||||3001 -  3500|||| 3501 - 4000||||PESTE 4000|||
        ||Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu ***/ trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.|Nr. Medici**)|Venit min. / trim.|Venit mediu ***/ trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu ***/ trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.|Nr. Medici**|Venit min. / trim.|Venit mediu*** / trim.|Venit maxim / trim.
        1|Alba|2|5613.11|14240.7|22868.29|38|18271.25|39614.3|80811.16|68|34637.88|57420.89|92752.05|57|49175.17|72193.15|99837.05|10|60079.33|78894.42|96614.39|12|66230.23|88967.27|108165.53|3|77997.4|90233.73|105922.61|1|116111.78|116111.78|116111.78|1|123310.84|123310.84|123310.84|0|0|0|0
        11|Caras|1|11132.2|11132.2|11132.2|8|21728.84|42147.67|69964.95|41|33324.83|54126.62|75798.42|42|48570.38|67405.78|83684.79|13|58579.78|72302.94|88146.37|10|61525.72|84267.72|99914.88|14|84642.26|95151.56|100236.3|10|68473.14|93721.35|111166.02|0|0|0|0|0|0|0|0
        44|OPSNAJ|112|1279.9|10467.24|17119.07|153|14569.97|32412.79|62855.53|148|26779.31|46796.94|69369.95|131|31227.59|57721.07|90110.77|34|59940.22|74289.11|90384.96|23|51586.8|79288.02|86686.5|23|70523.84|89292.39|105486.4|12|77875.34|89970.5|105632.44|5|0|0|0|1|0|0|0
        45|Total |168|560963.93|676008|809399.7|1355|1005477.6|1684476.49|2530393.46|3313|1376653.14|2293592.95|3511543.78|2925|1923105.21|2885759.39|4129398.26|798|2569604.37|3358855.92|4322930.6|799|2753004.34|3641666.2|4665990.76|573|3203395.69|4071652.93|5040406.23|220|3262638.5|3897161.29|4462957.61|70|2765674.9|2827126.8|3035088.1|37|1588900.94|1787356.49|1988190.77
        """;

    // Real rows of "Venituri medici de medicina primara-trim II 2026.xlsx": eleven classes with a total income column, a
    // "Total Medici" column, AOPSNAJ without data, TOTAL in the first column.
    private const string Table2026 = """
        Nr. crt.|CAS|Sub 500 asigurati|||||500 - 1000|||||1001 - 1500|||||1501 - 2000|||||2001 - 2200|||||2201 - 2500|||||2501 - 3000|||||3001 -  3500||||| 3501 - 4000|||||4001-4500|||||PESTE 4500|||||||||
        ||Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|Nr. Medici|Venit minim / medic/ trimestru (lei)|Venit mediu/ medic/trimestru (lei)||Venit maxim/medic/ trimestru (lei)|||Total Medici|Medici din 1.4 trim II|
        1|ALBA|0|0|0|0|0|34|30715.34|85761.9|2915904.6|143259.88|52|72417.32|115593.08|6010840.16|175656.41|46|96081.68|143197.67|6587092.82|194442.96|14|106185.05|163752.71|2292537.94|229822.84|11|148465.84|184452.31|2028975.41|222323.26|10|45438.98|169522.08|1695220.8|207621.86|3|145904.42|182623.93|547871.79|203016.21|1|249426.01|249426.01|249426.01|249426.01|0|0|0|0|0|0|0|0|0|0|||171|172|-1
        43|AOPSNAJ|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|0|||0|645|-645
        """;

    /// <summary>A house's row under another name and, when <paramref name="noData"/>, with 0 doctors in every class of four columns (its incomes stay).</summary>
    private static string[] House(string[] row, string name, bool noData = false) =>
        [.. row.Select((cell, i) => i == 1 ? name : noData && i >= 2 && (i - 2) % 4 == 0 ? "0" : cell)];

    [Fact]
    public void Reads_the_2021_layout_and_keeps_counts_without_an_income_average_where_a_class_has_no_income()
    {
        var context = CountyFixtures.Context();

        var table = CnasFamilyDoctorsBuilder.ReadTable(CountyFixtures.Rows(Table2021), "2021-Q1", context.Issues);
        var observations = CnasFamilyDoctorsBuilder.Observations(table, null, "2021-Q1", context);

        Assert.Equal(3, table.Rows.Count); // the numbered "Total" row is the TOTAL row, not a house
        Assert.Equal(192, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO121", "2021-Q1"));
        Assert.Equal(62084.01, CountyFixtures.Value(observations, "family_doctor_mean_income", "RO121", "2021-Q1"));
        Assert.Equal(139, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO422", "2021-Q1"));
        Assert.Equal(67989.2, CountyFixtures.Value(observations, "family_doctor_mean_income", "RO422", "2021-Q1"));
        // The table has two of the three counties of the test geography: no national value.
        Assert.Null(CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO", "2021-Q1"));
        Assert.Null(CountyFixtures.Value(observations, "family_doctor_mean_income", "RO", "2021-Q1"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("6 of 642", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_the_2026_layout_with_total_income_columns_and_reports_a_house_without_data()
    {
        var context = CountyFixtures.Context();

        var table = CnasFamilyDoctorsBuilder.ReadTable(CountyFixtures.Rows(Table2026), "2026-Q2", context.Issues);
        var observations = CnasFamilyDoctorsBuilder.Observations(table, null, "2026-Q2", context);

        Assert.Equal(171, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO121", "2026-Q2"));
        Assert.Equal(130572.34, CountyFixtures.Value(observations, "family_doctor_mean_income", "RO121", "2026-Q2"));
        Assert.Equal(171, table.Rows[0].TotalColumn);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceMissingResource && i.Message.StartsWith("AOPSNAJ", StringComparison.Ordinal));
    }

    [Fact]
    public void The_country_is_the_sum_of_the_county_houses_whether_the_national_house_sent_data_or_not()
    {
        var lines = CountyFixtures.Rows(Table2021);
        List<string[]> rows = [lines[0], lines[1], lines[2], lines[3], House(lines[2], "București")];
        var opsnaj = lines.Single(l => l[1].Trim() == "OPSNAJ");

        foreach (List<string[]> table in new[] { rows, [.. rows, opsnaj], [.. rows, House(opsnaj, "OPSNAJ", noData: true)] })
        {
            var context = CountyFixtures.Context();
            var observations = CnasFamilyDoctorsBuilder.Observations(CnasFamilyDoctorsBuilder.ReadTable(table, "2021-Q1", context.Issues), null, "2021-Q1", context);

            Assert.Equal(192 + 139 + 192, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO", "2021-Q1"));
            Assert.NotNull(CountyFixtures.Value(observations, "family_doctor_mean_income", "RO", "2021-Q1"));
        }
    }

    [Fact]
    public void A_county_with_no_doctor_in_any_class_sent_no_data_and_has_no_value_nor_has_the_country()
    {
        // As Prahova in 2022-Q2: 0 doctors in every class beside real incomes.
        var context = CountyFixtures.Context();
        var lines = CountyFixtures.Rows(Table2021);
        List<string[]> rows = [lines[0], lines[1], lines[2], lines[3], House(lines[2], "București", noData: true)];

        var observations = CnasFamilyDoctorsBuilder.Observations(CnasFamilyDoctorsBuilder.ReadTable(rows, "2021-Q1", context.Issues), null, "2021-Q1", context);

        Assert.Equal(["RO121", "RO422"], observations.Select(o => o.GeoId).Distinct().Order(StringComparer.Ordinal));
        Assert.Equal(192, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO121", "2021-Q1"));
        Assert.Contains(context.Issues.Issues, i => i.Severity == IssueSeverity.Warning && i.Message.StartsWith("RO321 ('București'): 0 doctors in every class", StringComparison.Ordinal));
    }

    [Fact]
    public void A_duplicated_county_row_is_reported_and_counted_once_in_the_county_and_the_national_total()
    {
        // The 2021 table's header, Alba, Caraș and Alba's row as Bucharest (OPSNAJ and TOTAL left out), Caraș twice.
        var lines = CountyFixtures.Rows(Table2021);
        List<string[]> once = [lines[0], lines[1], lines[2], lines[3], House(lines[2], "București")];
        List<string[]> twice = [.. once, lines[3]];
        var reference = CountyFixtures.Context();
        var context = CountyFixtures.Context();

        var expected = CnasFamilyDoctorsBuilder.Observations(CnasFamilyDoctorsBuilder.ReadTable(once, "2021-Q1", reference.Issues), null, "2021-Q1", reference);
        var observations = CnasFamilyDoctorsBuilder.Observations(CnasFamilyDoctorsBuilder.ReadTable(twice, "2021-Q1", context.Issues), null, "2021-Q1", context);

        Assert.Equal(139, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO422", "2021-Q1"));
        Assert.Equal(192 + 139 + 192, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO", "2021-Q1"));
        Assert.Equal(CountyFixtures.Value(expected, "family_doctor_mean_income", "RO", "2021-Q1"), CountyFixtures.Value(observations, "family_doctor_mean_income", "RO", "2021-Q1"));
        Assert.NotNull(CountyFixtures.Value(observations, "family_doctor_mean_income", "RO", "2021-Q1"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.DuplicateObservation && i.Message.Contains("RO422", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("Veniturile medicilor de familie tr I 2021.xlsx", true)]
    [InlineData("Venituri medici de medicina primara, pe judete in trim II 2022", true)]
    [InlineData("Venituri medici de medicina primara-TRIM IV 2025", true)]
    [InlineData("Venituri medici amb clinic cu program de 7 ore si peste trim II 2026", false)]
    [InlineData("Nr. medici ambulatoriu pe CAS la 30.06.2026.xlsx", false)]
    public void Selects_the_family_doctor_income_tables(string name, bool expected) =>
        Assert.Equal(expected, CnasFamilyDoctorsBuilder.IsIncomeTable(new CkanResource(name, "XLSX", "https://data.gov.ro/x.xlsx", null)));
}
