using Locatrix.BusinessLogic.Countries.RO.Sources.Ms;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Ms;

public class HealthUnitsHistoryTests
{
    // Real rows of sheet "tab103-110" ("NUMĂR UNITATI SANITARE PE JUDEŢE ÎN SECTORUL PUBLIC", package resurse-unitatipaturi):
    // tables 103 and 109 with the TOTAL row and three counties; 109 has extra columns after its closing "crt.".
    private const string Sheet = """
        103. NUMĂR SPITALE PE JUDEŢE ÎN SECTORUL PUBLIC, ÎN ROMÂNIA,|||||||||||||ÎN ANII 1970,1980,1989,1990,1995-2014|||||||||||||||
        Nr.|Judeţul|||||||||||||||||||||||||Nr.||
        crt.||1970|1980|1989|1990|1995|1996|1997|1998|1999|2000|2001|2002|2003|2004|2005|2006|2007|2008|2009|2010|2011|2012|2013|2014|crt.||
         |TOTAL|587|416|425|423|412|413|416|414|425|439|442|442|422|416|421|419|425|427|431|428|368|364|365|366| ||
        1|Alba|11|9|10|10|9|10|10|10|10|10|10|10|9|9|10|10|10|10|10|10|9|9|9|9|1||
        11|Caraş-Sev.|13|8|8|8|8|8|8|8|8|8|8|8|8|8|8|8|8|8|8|8|5|5|5|5|11||
        42|M.Bucureşti|59|55|52|50|56|56|51|50|52|53|53|51|49|50|51|51|52|52|53|54|51|50|50|50|42||
        Sursa: Institutul Naţional de Statistică + CNSISP - INSP||||||||||||||||||||||||||||
        109. NUMĂR PATURI*/ ÎN SPITALE PE JUDEŢE, ÎN ROMÂNIA |||||||||||||ÎN ANII 1970,1980,1989,1990,1995-2014|||||||||||||||
        Nr.|Judeţul|||||||||||||||||||||||||Nr.||
        crt.||1970|1980|1989|1990|1995|1996|1997|1998|1999|2000|2001|2002|2003|2004|2005|2006|2007|2008|2009|2010|2011|2012|2013|2014|crt.|2014|
         |TOTAL|142245|194845|206908|207001|173311|170954|166411|164526|164156|166817|167888|162588|142676|142029|142377|141225|137029|137016|137534|129268|125147|125456|125798|125369| |19908574|6.297236557475187
        1|Alba|2052|3406|3931|3973|3368|3348|3133|3104|3046|2945|2953|2896|2386|2386|2529|2479|2516|2521|2531|2163|2038|2058|2058|2053|1|336783|6.095913392303055
        11|Caraş-Sev.|2505|3650|3686|3686|2917|2881|2752|2752|2752|2752|2752|2619|2201|2201|2211|2211|2074|2080|2080|1904|1743|1743|1743|1743|11|287528|6.062018307782199
        25|Ilfov|...|...|...|...|...|...|937|937|997|1724|1822|2245|1970|1909|1618|1618|1566|1576|1581|1505|1370|1420|1420|1420|25||
        Sursa: Institutul Naţional de Statistică + CNSISP - INSP||||||||||||||||||||||||||||
        """;

    [Fact]
    public void Reads_each_table_by_its_number_and_skips_the_years_without_data()
    {
        var context = CountyFixtures.Context();

        var observations = HealthUnitsHistoryBuilder.ParseSheet(CountyFixtures.Rows(Sheet), context);

        Assert.Equal(587, CountyFixtures.Value(observations, "public_hospitals", "RO", "1970"));
        Assert.Equal(5, CountyFixtures.Value(observations, "public_hospitals", "RO422", "2014"));
        Assert.Equal(50, CountyFixtures.Value(observations, "public_hospitals", "RO321", "2014"));
        Assert.Equal(125369, CountyFixtures.Value(observations, "public_hospital_beds", "RO", "2014"));
        Assert.Equal(2052, CountyFixtures.Value(observations, "public_hospital_beds", "RO121", "1970"));
        Assert.Equal(4 * 24 + 3 * 24, observations.Count); // 103: country + 3 counties; 109: country + 2 (Ilfov is not in the test geography)
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("Table 104", StringComparison.Ordinal));
    }

    // Real rows of table 107 (crèches) of the same sheet: "-" in 1970 (the cell is padded with spaces), "…" in 2014. The
    // Caraş-Sev. row is the real Tulcea row (TULCEA is not in the test geography), renamed so the "-" cell is read.
    private const string Creches = """
        107. NUMĂR CREŞE PE JUDEŢE ÎN SECTORUL PUBLIC, ÎN ROMÂNIA,  |||||||||||||ÎN ANII 1970,1980,1989,1990,1995-2014|||||||||||||||
        Nr.|Judeţul|||||||||||||||||||||||||Nr.||
        crt.||1970|1980|1989|1990|1995|1996|1997|1998|1999|2000|2001|2002|2003|2004|2005|2006|2007|2008|2009|2010|2011|2012|2013|2014|crt.||
         |TOTAL|430|902|847|840|573|546|464|425|388|358|348|288|294|289|291|273|272|274|283|285|286|297|334|…| ||
        1|Alba|7|20|17|16|13|12|9|5|2|2|2|2|2|2|2|2|2|2|2|2|2|2|2|…|1||
        11|Caraş-Sev.|                     -|9|10|10|6|5|4|3|3|3|3|3|3|3|3|3|3|4|4|4|4|4|4|…|38||
        Sursa: Institutul Naţional de Statistică ||||||||||||||||||||||||||||
        """;

    [Fact]
    public void Reads_the_yearbook_signs_as_the_ins_legend_defines_them_never_as_zero()
    {
        var context = CountyFixtures.Context();

        var observations = HealthUnitsHistoryBuilder.ParseSheet(CountyFixtures.Rows(Creches), context);

        // "-" = not applicable, "..." = data not available (INS, "Simboluri folosite"): no value at all, not 0.
        Assert.Null(CountyFixtures.Value(observations, "public_creches", "RO422", "1970"));
        Assert.Null(CountyFixtures.Value(observations, "public_creches", "RO121", "2014"));
        Assert.Equal(9, CountyFixtures.Value(observations, "public_creches", "RO422", "1980"));
        Assert.Equal(430, CountyFixtures.Value(observations, "public_creches", "RO", "1970"));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("\"-\" (not applicable), 1 place-years: RO422 1970", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("\"...\" (data not available), 3 place-years", StringComparison.Ordinal));
        Assert.Equal("\"-\" (not applicable)", HealthUnitsHistoryBuilder.Signs["-"]);
    }

    [Fact]
    public void Counts_of_units_say_the_yearbook_gives_only_totals_and_pharmacies_name_a_list()
    {
        // ADR-0084: units are counted without a list; beds and the published rate are no list of things.
        var indicators = HealthUnitsHistoryBuilder.Tables.Select(t => t.Indicator).ToDictionary(i => i.Id, StringComparer.Ordinal);
        Assert.Equal(new Locatrix.Domain.Catalog.IndicatorListing(), indicators["public_hospitals"].Listing);
        Assert.Equal(new Locatrix.Domain.Catalog.RelatedItems("ro-osm-pharmacies", "pharmacies"), indicators["pharmacies"].Listing?.Related);
        Assert.Null(indicators["public_hospital_beds"].Listing);
        Assert.Null(indicators["hospital_beds_per_1000_published"].Listing);
    }
}
