using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Specs;
using Locatrix.BusinessLogic.Text;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;

namespace Locatrix.Tests.Datasets;

/// <summary>The older files and the extra tables of the county series (DRPCIV 2012–2023, Ministry of Health, CNAS).</summary>
public class RegisteredVehiclesOldFilesTests
{
    // Real rows of "parc_auto_2014.csv" (read 2026-12-03): UTF-8 BOM, the county in VALUE_NAME, the count in COUNT(*).
    private const string Fleet2014 =
        "﻿\"VALUE_NAME\",\"RAR_CATEGORY\",\"VEHICLE_COMM_CATEG\",\"VEHICLE_BRAND\",\"COMMERCIAL_DESCRIPTION\",\"COUNT(*)\"\r\n" +
        "\"ALBA\",\"AUTOBUZ\",\"M2\",\"IVECO\",\"DAILY\",\"18\"\r\n" +
        "\"ALBA\",\"AUTOTURISM\",\"M1\",\"DACIA\",\"1100\",\"1\"\r\n" +
        "\"ALBA\",\"AUTOTURISM\",\"M1\",\"DACIA\",\"1300\",\"5\"\r\n" +
        "\"CARAS SEVERIN\",\"AUTOTURISM\",\"M1\",\"ALFA ROMEO\",\"145\",\"10\"\r\n" +
        "\"BUCURESTI\",\"REMORCA\",\"O1\",\"81024\",\"\",\"1\"\r\n";

    // Real rows of "parc_auto_2012.csv": JUDET, CATEGORIE_NATIONALA and the count in TOTAL.
    private const string Fleet2012 =
        "\"JUDET\",\"CATEGORIE_NATIONALA\",\"CATEGORIA_COMUNITARA\",\"MARCA\",\"DESCRIERE_COMERCIALA\",\"TOTAL\"\r\n" +
        "\"ALBA\",\"AUTOBUZ\",\"M2\",\"IVECO\",\"DAILY\",\"18\"\r\n" +
        "\"ALBA\",\"AUTOTURISM\",\"M1\",\"DACIA\",\"DUSTER\",\"91\"\r\n" +
        "\"ALBA\",\"AUTOTURISM\",\"M1\",\"DACIA\",\"LOGAN\",\"3995\"\r\n" +
        "\"BUCURESTI\",\"MOTOCICLETA\",\"L1e\",\"YAMAHA\",\"\",\"1\"\r\n";

    [Fact]
    public void Reads_the_2014_layout_with_the_county_in_value_name_and_no_fuel()
    {
        var file = RegisteredVehiclesBuilder.ReadFile(RegisteredVehiclesBuilder.Decode(System.Text.Encoding.UTF8.GetBytes(Fleet2014)), "2014", new IssueLog());

        Assert.False(file.HasFuel);
        Assert.Equal(24, file.ByCounty["ALBA"].Vehicles);
        Assert.Equal(6, file.ByCounty["ALBA"].PassengerCars);
        Assert.Equal(10, file.ByCounty["CARAS SEVERIN"].PassengerCars);
        Assert.Equal(1, file.ByCounty["BUCURESTI"].Vehicles);
        Assert.Equal(0, file.ByCounty["ALBA"].ElectricCars);
    }

    [Fact]
    public void Reads_the_2012_layout_with_the_count_in_total()
    {
        var file = RegisteredVehiclesBuilder.ReadFile(Fleet2012, "2012", new IssueLog());

        Assert.False(file.HasFuel);
        Assert.Equal(4104, file.ByCounty["ALBA"].Vehicles);
        Assert.Equal(4086, file.ByCounty["ALBA"].PassengerCars);
        Assert.Equal(0, file.ByCounty["BUCURESTI"].PassengerCars);
    }

    [Fact]
    public void Dates_the_2012_2014_files_from_their_description_when_the_name_has_the_same_year()
    {
        // Real name and description of the 2013 resource; the second is a made-up mismatch.
        var issues = new IssueLog();
        var real = new CkanResource("parc_auto_2013.csv", "CSV", "http://data.gov.ro/storage/f/2014-06-20T12%3A53%3A27.088Z/parc-auto-2013.csv", null,
            "Situatia cuprinde parcul auto la 31.12.2013.\r\nCategorii de date: judet, categorie nationala vehicul, categorie comunitara vehicul, marca, de");
        var mismatch = real with { Name = "parc_auto_2012.csv" };

        Assert.Equal("2013", RegisteredVehiclesBuilder.PeriodOf(real, issues));
        Assert.Null(RegisteredVehiclesBuilder.PeriodOf(mismatch, issues));
        Assert.Null(RegisteredVehiclesBuilder.PeriodOf(real with { Description = null }, issues));
        Assert.Contains(issues.Issues, i => i.Code == "source.period_from_description" && i.Message.Contains("31.12.2013", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged);
    }
}

public class PassengerCarsByAgeTests
{
    // Real rows of sheet "B" of "2012parcautopublicat.xls" (DRPCIV, read 2026-12-03): diesel before petrol, one band set.
    private const string Bucharest2012 = """
        MINISTERUL AFACERILOR INTERNE | | BUCURESTI | | | | | | |
        DIRECTIA REGIM PERMISE DE CONDUCERE SI INMATRICULARE A VEHICULELOR | | | | | | | | |
        PARC AUTO 2012 | Numar | Vechime (ani) | | | | | | Carburant |
         | | 0-2 | 3-5 | 6-10 | 11-15 | 16-20 | >20 | Motorina | Benzina
           AUTOBUZ | 4124 | 249 | 1701 | 1389 | 229 | 264 | 292 | 4116 | 6
           AUTOTURISM | 892551 | 84879 | 196081 | 318080 | 118278 | 58370 | 116863 | 329997 | 561802
        """;

    // Real rows of "2022_parc_auto.xlsx": EU category row, petrol before diesel, two band sets; the Bucharest sheet is
    // titled with its county code 40 instead of its name.
    private static Worksheet Sheet2022(string name, string title, string carRow) => new(name, CountyFixtures.Rows($"""
        MINISTERUL AFACERILOR INTERNE | | | | | | | | {title} | | | | | | |
        DIRECTIA REGIM PERMISE DE CONDUCERE SI INMATRICULARE A VEHICULELOR | | | | | | | | | | | | | | |
        PARC AUTO LA 31.12.2022 | | | | | | | | | | | | | | |
        CATEGORIA | Numar | Vechime (ani) | | | | | | Carburant | | | | Vechime (ani) | | |
         | | 0--2 | 3--5 | 6--10 | 11--15 | 16--20 | >20 | Benzina | Motorina | Electric | Hibrid01(benzina+electric) | 0--4 | 5--8 | 9--12 | peste 12
         | | | | | | | | | | | Hibrid02(motorina+electric) | | | |
        {carRow}
        """));

    [Fact]
    public void Reads_the_passenger_car_row_of_a_2012_sheet()
    {
        var issues = new IssueLog();

        var observations = PassengerCarsByAgeBuilder.ReadSheet(new Worksheet("B", CountyFixtures.Rows(Bucharest2012)), "RO321", "2012", issues);

        Assert.Equal(892551, CountyFixtures.Value(observations, "cars_summary_total", "RO321", "2012"));
        Assert.Equal(84879, CountyFixtures.Value(observations, "cars_age_0_2", "RO321", "2012"));
        Assert.Equal(116863, CountyFixtures.Value(observations, "cars_age_over_20", "RO321", "2012"));
        Assert.Equal(329997, CountyFixtures.Value(observations, "cars_diesel", "RO321", "2012"));
        Assert.Equal(561802, CountyFixtures.Value(observations, "cars_petrol", "RO321", "2012"));
        Assert.Null(CountyFixtures.Value(observations, "cars_age_over_12", "RO321", "2012"));
        Assert.Equal(9, observations.Count);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Reads_a_2022_workbook_with_the_national_sheet_and_a_sheet_titled_with_a_county_code()
    {
        var context = CountyFixtures.Context();
        Worksheet[] sheets =
        [
            Sheet2022("TOTAL", "TOTAL", "Autoturisme (M1, M1G)    | 7865186 | 246401 | 447330 | 808640 | 1543357 | 2384002 | 2435456 | 3711866 | 3946451 | 24691 | 127331 | 535924 | 641583 | 799620 | 5888059"),
            Sheet2022("AB", "ALBA", "Autoturisme (M1, M1G)    | 140134 | 2125 | 4064 | 10852 | 25848 | 46067 | 51178 | 58764 | 79623 | 252 | 885 | 4720 | 7165 | 13069 | 115180"),
            Sheet2022("B", "40", "Autoturisme (M1, M1G)    | 1256122 | 124604 | 189669 | 200338 | 223082 | 263686 | 254743 | 655886 | 514968 | 10402 | 59251 | 252678 | 198122 | 134995 | 670327"),
            Sheet2022("CS", "CARAS SEVERIN", "Autoturisme (M1, M1G)    | 103116 | 1182 | 2871 | 6547 | 18379 | 33530 | 40607 | 48398 | 53751 | 112 | 395 | 3096 | 4577 | 8111 | 87332"),
        ];

        var observations = PassengerCarsByAgeBuilder.ReadWorkbook(sheets, "2022", context);

        Assert.Equal(7865186, CountyFixtures.Value(observations, "cars_summary_total", "RO", "2022"));
        Assert.Equal(1256122, CountyFixtures.Value(observations, "cars_summary_total", "RO321", "2022"));
        Assert.Equal(670327, CountyFixtures.Value(observations, "cars_age_over_12", "RO321", "2022"));
        Assert.Equal(58764, CountyFixtures.Value(observations, "cars_petrol", "RO121", "2022"));
        Assert.Equal(79623, CountyFixtures.Value(observations, "cars_diesel", "RO121", "2022"));
        Assert.Equal(40607, CountyFixtures.Value(observations, "cars_age_over_20", "RO422", "2022"));
        Assert.Equal(4 * 13, observations.Count);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoFuzzyMatch && i.Message.Contains("county code", StringComparison.Ordinal));
        // Three counties only: the national sheet is not their sum, which is reported.
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.StartsWith("cars_summary_total", StringComparison.Ordinal));
    }

    [Fact]
    public void Reports_age_bands_that_do_not_add_up_to_the_count()
    {
        // Real national row of 2012: the bands add up to one car less than the count.
        const string national = """
            MINISTERUL AFACERILOR INTERNE  |  | TOTAL |  |  |  |  |  |  |
            PARC AUTO 2012 | Numar | Vechime (ani) |  |  |  |  |  | Carburant |
             |  | 0-2 | 3-5 | 6-10 | 11-15 | 16-20 | >20 | Motorina | Benzina
               AUTOTURISM | 4485148 | 149327 | 543928 | 1398441 | 975075 | 649266 | 769110 | 1479473 | 3003790
            TOTAL  | 5710773 | 202030 | 677031 | 1732940 | 1232107 | 824574 | 1042090 | 2181167 | 3241213
            """;
        var issues = new IssueLog();

        PassengerCarsByAgeBuilder.ReadSheet(new Worksheet("TOTAL_FISIER_verificat", CountyFixtures.Rows(national)), "RO", "2012", issues);

        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.StartsWith("RO: age bands 0-2", StringComparison.Ordinal));
    }
}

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

public class HospitalBeds2016CountyFileTests
{
    private const string Name = "Situatia unităţilor sanitare şi paturi in unitati sanitare - 31 decembrie 2016 - ";

    // Real first rows (columns 0–2) of the 2016 files for Alba and Bucharest (MS, package
    // unitati-sanitare-si-paturi-in-unitati-sanitare-31-decembrie-2016, read 2026-12-03).
    private const string Alba = """
        01|judeţul A L B A|populaţia la 1 ianuarie 2016
        ||333450
        Nr. crt.|UNITATE|PATURI ÎN SPITALE FĂRĂ ÎNSOŢI-TORI
        |A|1
        |TOTAL JUDEŢ|2049
        |la %0 locuitori|6.144849302744039
        1|U.SPIT.JUD.DE URGENŢĂ ALBA-IULIA (A.L.)|758
        2|U.SPIT.ORĂŞENESC ABRUD (A.L.)|85
        """;

    private const string Bucharest = """
        42|MUNICIPIUL BUCUREŞTI|populaţia la 1 ianuarie 2016
        ||1844312
        Nr. crt.|UNITATE|PATURI ÎN SPI-TALE FĂRĂ ÎNSOŢI-TORI
        |A|1
        |TOTAL JUDEŢ|16989
        |la %0 locuitori|9.211565071419587
        1|SPIT.CLINIC "SF.MARIA" BUCUREŞTI (AL)|290
        """;

    [Fact]
    public void Reads_the_county_total_and_checks_the_spaced_title_against_the_resource_name()
    {
        var context = CountyFixtures.Context();

        var alba = HospitalBedsCountyBuilder.ParseCountyFile(CountyFixtures.Rows(Alba), Name + "Alba", "2016", context);
        var bucharest = HospitalBedsCountyBuilder.ParseCountyFile(CountyFixtures.Rows(Bucharest), Name + "Municipiul Bucuresti", "2016", context);
        var wrong = HospitalBedsCountyBuilder.ParseCountyFile(CountyFixtures.Rows(Alba), Name + "Caras Severin", "2016", context);

        Assert.Equal(2049, CountyFixtures.Value(alba, "hospital_beds", "RO121", "2016"));
        Assert.Equal(16989, CountyFixtures.Value(bucharest, "hospital_beds", "RO321", "2016"));
        Assert.Empty(wrong);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("not Caraș-Severin", StringComparison.Ordinal));
        Assert.Equal(HospitalBedsCountyBuilder.HospitalFile.CountyFile, HospitalBedsCountyBuilder.KindOf(new CkanResource(Name + "Alba", "XLS", "https://data.gov.ro/dataset/x/resource/y/download/alba.xls", null)));
        Assert.Equal("2016", HospitalBedsCountyBuilder.ListPeriodOf(Name + "Alba"));
    }
}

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
}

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
        Assert.Equal(192 + 139 + 642, CountyFixtures.Value(observations, "family_doctors_full_quarter", "RO", "2021-Q1"));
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

    [Theory]
    [InlineData("Veniturile medicilor de familie tr I 2021.xlsx", true)]
    [InlineData("Venituri medici de medicina primara, pe judete in trim II 2022", true)]
    [InlineData("Venituri medici de medicina primara-TRIM IV 2025", true)]
    [InlineData("Venituri medici amb clinic cu program de 7 ore si peste trim II 2026", false)]
    [InlineData("Nr. medici ambulatoriu pe CAS la 30.06.2026.xlsx", false)]
    public void Selects_the_family_doctor_income_tables(string name, bool expected) =>
        Assert.Equal(expected, CnasFamilyDoctorsBuilder.IsIncomeTable(new CkanResource(name, "XLSX", "https://data.gov.ro/x.xlsx", null)));
}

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

public class CountySeriesDerivedTests
{
    [Fact]
    public void Electric_car_share_is_higher_is_better_and_the_hybrid_share_has_no_direction()
    {
        var ratios = DatasetSpecs.Embedded.RatioSpec("ro-registered-vehicles-ratios").Ratios.ToDictionary(r => r.Indicator.Id);

        Assert.Equal(IndicatorDirection.HigherIsBetter, ratios["electric_car_share"].Indicator.Direction);
        Assert.Contains("2023/851", ratios["electric_car_share"].PeriodRule, StringComparison.Ordinal);
        Assert.Null(ratios["hybrid_car_share"].Indicator.Direction);
        Assert.Null(ratios["passenger_cars_per_1000"].Indicator.Direction);
    }

    [Fact]
    public void Each_per_capita_indicator_exists_per_resident_and_per_inhabitant_by_domicile()
    {
        foreach (var (spec, resident) in new[]
                 {
                     (DatasetSpecs.Embedded.RatioSpec("ro-registered-vehicles-ratios"), "passenger_cars_per_1000"),
                     (DatasetSpecs.Embedded.RatioSpec("ro-ms-hospital-beds-per-1000"), "hospital_beds_per_1000"),
                     (DatasetSpecs.Embedded.RatioSpec("ro-cnas-outpatient-doctors-per-10k"), "outpatient_doctors_per_10000"),
                     (DatasetSpecs.Embedded.RatioSpec("ro-cnas-family-doctors-per-10k"), "family_doctors_per_10000"),
                 })
        {
            var byId = spec.Ratios.ToDictionary(r => r.Indicator.Id);
            Assert.Equal("population", byId[resident].Denominator.Terms.Single().Input.IndicatorId);
            Assert.Equal("population_domicile", byId[resident + "_domicile"].Denominator.Terms.Single().Input.IndicatorId);
            Assert.Contains("by domicile", byId[resident + "_domicile"].Indicator.Name, StringComparison.Ordinal);
            Assert.Contains("residents", byId[resident].Indicator.Name, StringComparison.Ordinal);
        }

        // A 2026 quarter gets the domicile population of 2026; a stock on 31 December 2025 that of 1 January 2026.
        Assert.Equal("2026", RatioPeriods.YearOfQuarter("2026-Q2"));
        Assert.Equal("2026", RatioPeriods.NextYear("2025"));
    }
}
