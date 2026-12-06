using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusBuildingAgeTests
{
    // Real rows of INS's RPL2021 table 7.8 (RPL2021_Tabel-7.8.xlsx, file of 2026-02-20, read 2026-12-05), as the .xlsx reader
    // returns them; cells separated by '|'. Every data row of the three sheets is kept (the sheet footer is not).
    private const string Header = """
        7.8. CLADIRI REZIDENTIALE1) DUPA PERIOADA CONSTRUIRII SI TIPUL CLADIRII REZIDENTIALE, PE MEDII DE REZIDENTA SI JUDETE, LA 1 DECEMBRIE 2021||||||||||||
        MEDIU DE REZIDENTA TIPUL CLADIRII REZIDENTIALE JUDET|CLADIRI REZIDENTIALE 1) TOTAL|PERIOADA CONSTRUIRII CLADIRII|||||||||||
        ||Inainte de 1919|1919 - 1945|1946 - 1960|1961 - 1970|1971 - 1980|1981 - 1990|1991 - 2000|2001 - 2010|2011 - 2015|2016 - 2021|Informatie nedisponibila
        A|1|2|3|4|5|6|7|8|9|10|11|12
        """;

    private const string Romania = """
        ROMANIA|5476700|95053|480557|1099869|1233256|585238|339637|382676|398690|190263|429078|242383
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL|
           1. CASA INDIVIDUALA|5182008|87480|461893|1066690|1163471|531228|299456|369782|373064|178791|408709|241444
           2. CASA CUPLATA (duplex)|50016|1881|4441|6017|6007|4879|2783|3731|7755|4242|8267|13
           3. CASA INSIRUITA (alipita)|73401|4858|10573|15614|13563|8585|4205|4922|5289|2339|3426|27
           4. BLOC DE APARTAMENTE|171275|834|3650|11548|50215|40546|33193|4241|12582|4891|8676|899
        URBAN|1495955|36011|127936|257146|352923|166640|102039|91505|133372|57972|122325|48086
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|1289142|29744|114790|237431|300388|125474|70530|84399|116506|51237|111285|47358
           2. CASA CUPLATA (duplex)|25715|1575|3283|3356|3101|2571|1158|1737|4003|1816|3110|5
           3. CASA INSIRUITA (alipita)|32050|3945|6534|6280|4880|2920|1187|1731|2244|974|1346|9
           4. BLOC DE APARTAMENTE|149048|747|3329|10079|44554|35675|29164|3638|10619|3945|6584|714
        RURAL|3980745|59042|352621|842723|880333|418598|237598|291171|265318|132291|306753|194297
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|3892866|57736|347103|829259|863083|405754|228926|285383|256558|127554|297424|194086
           2. CASA CUPLATA (duplex)|24301|306|1158|2661|2906|2308|1625|1994|3752|2426|5157|8
           3. CASA INSIRUITA (alipita)|41351|913|4039|9334|8683|5665|3018|3191|3045|1365|2080|18
           4. BLOC DE APARTAMENTE|22227|87|321|1469|5661|4871|4029|603|1963|946|2092|185
        """;

    private const string Alba = """
        ALBA|108438|3029|11241|26531|23464|13049|7655|5682|6925|3243|5712|1907
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|103655|2887|10953|25631|22568|12105|6903|5508|6656|3109|5429|1906
           2. CASA CUPLATA (duplex)|787|26|48|80|107|103|61|61|123|52|126|-
           3. CASA INSIRUITA (alipita)|1249|110|182|279|218|152|63|52|78|36|79|-
           4. BLOC DE APARTAMENTE|2747|6|58|541|571|689|628|61|68|46|78|1
        URBAN|45627|1360|3943|10068|10853|5204|3345|2209|3467|1578|2909|691
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|41632|1238|3731|9344|10110|4410|2677|2077|3240|1464|2651|690
           2. CASA CUPLATA (duplex)|638|22|42|60|80|79|43|45|106|47|114|-
           3. CASA INSIRUITA (alipita)|841|99|126|159|132|96|42|34|59|24|70|-
           4. BLOC DE APARTAMENTE|2516|1|44|505|531|619|583|53|62|43|74|1
        RURAL|62811|1669|7298|16463|12611|7845|4310|3473|3458|1665|2803|1216
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|62023|1649|7222|16287|12458|7695|4226|3431|3416|1645|2778|1216
           2. CASA CUPLATA (duplex)|149|4|6|20|27|24|18|16|17|5|12|-
           3. CASA INSIRUITA (alipita)|408|11|56|120|86|56|21|18|19|12|9|-
           4. BLOC DE APARTAMENTE|231|5|14|36|40|70|45|8|6|3|4|-
        """;

    private const string Bucharest = """
        MUNICIPIUL BUCURESTI|106721|1845|13537|16311|33575|8756|7858|4655|9019|4196|6174|795|
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|73562|1229|10613|14017|23404|3089|2813|3600|7075|2909|4030|783
           2. CASA CUPLATA (duplex)|2495|157|833|275|196|102|35|135|466|148|148|-
           3. CASA INSIRUITA (alipita)|3214|291|1034|667|353|150|66|140|266|90|157|-
           4. BLOC DE APARTAMENTE|27450|168|1057|1352|9622|5415|4944|780|1212|1049|1839|12
        URBAN|106721|1845|13537|16311|33575|8756|7858|4655|9019|4196|6174|795
          CLADIRI REZIDENTIALE (exclusiv spatii colective de locuit) - TOTAL
           1. CASA INDIVIDUALA|73562|1229|10613|14017|23404|3089|2813|3600|7075|2909|4030|783
           2. CASA CUPLATA (duplex)|2495|157|833|275|196|102|35|135|466|148|148|-
           3. CASA INSIRUITA (alipita)|3214|291|1034|667|353|150|66|140|266|90|157|-
           4. BLOC DE APARTAMENTE|27450|168|1057|1352|9622|5415|4944|780|1212|1049|1839|12
        """;

    private static List<string[]> Rows(params string[] blocks) =>
        blocks.SelectMany(b => b.Split('\n')).Where(l => l.Length > 0).Select(l => l.Split('|')).ToList();

    private static double? Value(List<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    [Fact]
    public void Reads_the_total_row_and_the_four_type_rows_before_the_urban_rows()
    {
        var row = CensusBuildingAgeBuilder.Read(Rows(Header, Alba));

        Assert.Equal("ALBA", row.Label);
        Assert.Equal(108438, row.Total);
        Assert.Equal([3029, 11241, 26531, 23464, 13049, 7655, 5682, 6925, 3243, 5712, 1907], row.Periods);
        Assert.Equal([103655, 787, 1249, 2747], row.Types);
    }

    [Fact]
    public void Reads_a_trailing_empty_cell_and_a_dash_as_nothing_and_zero()
    {
        var row = CensusBuildingAgeBuilder.Read(Rows(Header, Bucharest));

        Assert.Equal(795, row.Periods[^1]);
        Assert.Equal(0, CensusBuildingAgeBuilder.Read(Rows(Header, Alba)).Periods.Count(p => p is null));
        Assert.Equal(2495, row.Types[1]);
    }

    [Fact]
    public void Refuses_a_table_whose_periods_differ()
    {
        var wrong = Rows(Header.Replace("1919 - 1945", "1919 - 1950", StringComparison.Ordinal), Alba);

        Assert.Throws<InvalidDataException>(() => CensusBuildingAgeBuilder.Read(wrong));
    }

    [Fact]
    public void Publishes_INS_counts_and_sums_of_its_periods_for_counties_and_the_country_and_reports_differences()
    {
        var issues = new IssueLog();
        var sheets = new[] { new Worksheet("ROMANIA", Rows(Header, Romania)), new Worksheet("ALBA", Rows(Header, Alba)), new Worksheet("MUNICIPIUL BUCURESTI", Rows(Header, Bucharest)) };
        var observations = CensusBuildingAgeBuilder.Match(sheets, TestGeography.Create(), issues);

        Assert.Equal(108438, Value(observations, "residential_buildings", "RO121"));
        Assert.Equal(11241, Value(observations, "residential_buildings_1919_1945", "RO121"));
        Assert.Equal(787, Value(observations, "residential_buildings_duplex", "RO121"));
        Assert.Equal(3029 + 11241 + 26531 + 23464 + 13049 + 7655, Value(observations, "residential_buildings_built_before_1991", "RO121"));
        Assert.Equal(3243 + 5712, Value(observations, "residential_buildings_built_after_2010", "RO121"));
        Assert.Equal(108438 - 1907, Value(observations, "residential_buildings_period_known", "RO121"));
        Assert.Equal(10953, Value(observations, "residential_buildings_house_1919_1945", "RO121"));
        Assert.Equal(0, Value(observations, "residential_buildings_duplex_unknown", "RO121"));
        Assert.Equal(45627, Value(observations, "residential_buildings_urban", "RO121"));
        Assert.Equal(7298, Value(observations, "residential_buildings_rural_1919_1945", "RO121"));
        Assert.Equal(1216, Value(observations, "residential_buildings_rural_unknown", "RO121"));
        Assert.Equal(41632, Value(observations, "residential_buildings_house_urban", "RO121"));
        Assert.Equal(1238, Value(observations, "residential_buildings_house_urban_before_1919", "RO121"));
        Assert.Equal(0, Value(observations, "residential_buildings_duplex_rural_unknown", "RO121"));
        Assert.Equal(78, Value(observations, "residential_buildings_block_urban_2016_2021", "RO121") + Value(observations, "residential_buildings_block_rural_2016_2021", "RO121"));
        Assert.Equal(5476700, Value(observations, "residential_buildings", "RO"));
        Assert.Equal(5661, Value(observations, "residential_buildings_block_rural_1961_1970", "RO"));
        Assert.Equal(3980745, Value(observations, "residential_buildings_rural", "RO"));
        Assert.Equal(171275, Value(observations, "residential_buildings_block", "RO"));
        Assert.Equal(834, Value(observations, "residential_buildings_block_before_1919", "RO"));
        Assert.Equal(106721, Value(observations, "residential_buildings", "RO321"));
        // Only two counties are in this sample, so the national row differs from their sum, and the geography has more counties.
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("Total: the national value", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("2 matched counties", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Message.Contains("add up to", StringComparison.Ordinal));
    }

    [Fact]
    public void Bucharest_has_no_rural_row_so_no_rural_values_and_an_info_issue()
    {
        var issues = new IssueLog();
        var observations = CensusBuildingAgeBuilder.Match(
            [new Worksheet("ROMANIA", Rows(Header, Romania)), new Worksheet("MUNICIPIUL BUCURESTI", Rows(Header, Bucharest))], TestGeography.Create(), issues);

        Assert.Equal(106721, Value(observations, "residential_buildings_urban", "RO321"));
        Assert.Null(Value(observations, "residential_buildings_rural", "RO321"));
        Assert.Null(Value(observations, "residential_buildings_block_rural_1961_1970", "RO321"));
        Assert.Equal(9622, Value(observations, "residential_buildings_block_urban_1961_1970", "RO321"));
        Assert.Equal(27450, Value(observations, "residential_buildings_block", "RO321"));
        Assert.Contains(issues.Issues, i => i.Code == "value.no_row" && i.Message.Contains("RURAL", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Message.Contains("add up to", StringComparison.Ordinal) && i.Message.Contains("București", StringComparison.Ordinal));
    }

    [Fact]
    public void Reports_periods_that_do_not_add_up_without_correcting_them()
    {
        var issues = new IssueLog();
        var broken = Alba.Replace("ALBA|108438", "ALBA|108439", StringComparison.Ordinal);
        var observations = CensusBuildingAgeBuilder.Match(
            [new Worksheet("ROMANIA", Rows(Header, Romania)), new Worksheet("ALBA", Rows(Header, broken))], TestGeography.Create(), issues);

        Assert.Equal(108439, Value(observations, "residential_buildings", "RO121"));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("Alba: the construction periods add up to 108438", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("Alba: the building types add up to 108438", StringComparison.Ordinal));
    }
}
