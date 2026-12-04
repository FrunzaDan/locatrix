using System.Text;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Derived;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.BusinessLogic.Specs;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Datasets;

internal static class CountyFixtures
{
    public static BuildContext Context() => new(null!, TestGeography.Create(), new IssueLog());

    public static double? Value(IEnumerable<Observation> observations, string indicator, string geo, string period) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo && o.Period == period)?.Value;

    /// <summary>Rows as the workbook reader returns them, one line per row, cells separated by '|'.</summary>
    public static List<string[]> Rows(string text) =>
        text.Split('\n').Select(l => l.TrimEnd('\r')).Where(l => l.Length > 0).Select(l => l.Split('|')).ToList();
}

public class RegisteredVehiclesTests
{
    // Real rows of DRPCIV's "Parc auto la data de 31.12.2025" (parc-auto-fara-combustibil.csv, read 2026-12-03): ';', a
    // blank-named row-number column, a model with ';' inside quotes. DIMBOVITA is not in the test geography.
    private const string Fleet2025 =
        "   ;JUDET;CATEGORIE_NATIONALA;CATEGORIE_COMUNITARA;MARCA;DESCRIERE_COMERCIALA;TOTAL_VEHICULE\r\n" +
        "967;ALBA;AUTOTURISM;M1     ;DACIA;LOGAN;6651\r\n" +
        "139624;CARAS SEVERIN;REMORCA;;2 RBB 5;;2\r\n" +
        "139625;CARAS SEVERIN;REMORCA;;2RB;;1\r\n" +
        "97241;BUCURESTI;AUTOTURISM;M1     ;HYUNDAI;\"TUCSON;IX35\";1\r\n" +
        "101095;BUCURESTI;AUTOTURISM;M1     ;TESLA;MODEL 3;2698\r\n" +
        "178763;DIMBOVITA;AUTOTURISM;M1     ;DACIA;LOGAN;14943\r\n";

    // Real rows of the fuel file of the same date (parc-auto-combistibil.csv).
    private const string Fuel2025 =
        "   ;JUDET;CATEGORIE_NATIONALA;CATEGORIE_COMUNITARA;MARCA;DESCRIERE_COMERCIALA;VALUE_NAME;TOTAL_VEHICULE\r\n" +
        "1158;ALBA;AUTOTURISM;M1     ;DACIA;LOGAN;BENZINA;3948\r\n" +
        "1161;ALBA;AUTOTURISM;M1     ;DACIA;LOGAN;MOTORINA;2207\r\n" +
        "1170;ALBA;AUTOTURISM;M1     ;DACIA;SPRING;ELECTRIC;376\r\n" +
        "86412;BUCURESTI;AUTOTURISM;M1     ;HYUNDAI;\"TUCSON;IX35\";HIBRID 01;1\r\n" +
        "91031;BUCURESTI;AUTOTURISM;M1     ;TESLA;MODEL 3;ELECTRIC;2698\r\n" +
        "118867;CARAS SEVERIN;AUTOTURISM;M1     ;DACIA;LOGAN;BENZINA;4077\r\n";

    // Real rows of "Parcul auto combustibil la 31.12.2015" (parcauto2015combustibil.csv): UTF-8 BOM, ',' and quotes.
    private const string Fuel2015 =
        "﻿\"JUDET\",\"CATEGORIE_NATIONALA\",\"CATEGORIE_COMUNITARA\",\"MARCA\",\"DESCRIERE_COMERCIALA\",\"VALUE_NAME\",\"TOTAL_VEHICULE\"\r\n" +
        "\"ALBA\",\"AUTOBUZ\",\"M2\",\"IVECO\",\"DAILY\",\"MOTORINA\",\"18\"\r\n" +
        "\"ALBA\",\"AUTOTURISM\",\"M1\",\"HONDA\",\"CIVIC 4DR ( HYBRID )\",\"HIBRID 01\",\"2\"\r\n" +
        "\"ALBA\",\"AUTOTURISM\",\"M1\",\"HONDA\",\"CIVIC 4DR HYBRID\",\"HIBRID 01\",\"1\"\r\n";

    [Fact]
    public void Adds_up_vehicles_and_passenger_cars_per_county_name_with_quoted_delimiters()
    {
        var file = RegisteredVehiclesBuilder.ReadFile(Fleet2025, "2025", new IssueLog());

        Assert.False(file.HasFuel);
        Assert.Equal(6, file.Rows);
        Assert.Equal(3, file.ByCounty["CARAS SEVERIN"].Vehicles);
        Assert.Equal(0, file.ByCounty["CARAS SEVERIN"].PassengerCars);
        Assert.Equal(2699, file.ByCounty["BUCURESTI"].PassengerCars);
    }

    [Fact]
    public void Counts_electric_and_hybrid_passenger_cars_from_the_fuel_file()
    {
        var issues = new IssueLog();
        var file = RegisteredVehiclesBuilder.ReadFile(Fuel2015, "2015", issues);

        Assert.True(file.HasFuel);
        Assert.Equal(21, file.ByCounty["ALBA"].Vehicles);
        Assert.Equal(3, file.ByCounty["ALBA"].PassengerCars);
        Assert.Equal(3, file.ByCounty["ALBA"].HybridCars);
        Assert.Equal(0, file.ByCounty["ALBA"].ElectricCars);
        Assert.Equal(["HIBRID 01"], file.HybridCodes);
        Assert.Empty(issues.Issues);
    }

    [Fact]
    public void Publishes_county_values_and_their_national_sum_and_reports_unmatched_counties()
    {
        var context = CountyFixtures.Context();
        var fleet = RegisteredVehiclesBuilder.ReadFile(Fleet2025, "2025", context.Issues);
        var fuel = RegisteredVehiclesBuilder.ReadFile(Fuel2025, "2025", context.Issues);

        var observations = RegisteredVehiclesBuilder.Observations(fleet, fuel, "2025", context);

        Assert.Equal(6651, CountyFixtures.Value(observations, "passenger_cars", "RO121", "2025"));
        Assert.Equal(376, CountyFixtures.Value(observations, "electric_cars", "RO121", "2025"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hybrid_cars", "RO321", "2025"));
        Assert.Equal(2698, CountyFixtures.Value(observations, "electric_cars", "RO321", "2025"));
        // National = Alba + Caraș-Severin + București; DIMBOVITA's 14,943 cars are reported, not counted.
        Assert.Equal(6651 + 3 + 2699, CountyFixtures.Value(observations, "vehicles_total", "RO", "2025"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("DIMBOVITA", StringComparison.Ordinal));
        // Alba: 6,651 cars in the fleet file but 6,531 in this fuel-file excerpt: reported, fleet value kept.
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("RO121: 6", StringComparison.Ordinal));
    }

    [Fact]
    public void Decodes_latin1_bytes_in_model_names()
    {
        // Real row 372 of the 2025 fleet file: "COUPÉ" written as the single Latin-1 byte 0xC9.
        var bytes = Encoding.Latin1.GetBytes("372;ALBA;AUTOTURISM;M1     ;AUDI;A5 COUPÉ;1\r\n");

        Assert.Equal("372;ALBA;AUTOTURISM;M1     ;AUDI;A5 COUPÉ;1\r\n", RegisteredVehiclesBuilder.Decode(bytes));
        Assert.Equal("ALBA", RegisteredVehiclesBuilder.Decode(Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes("ALBA")).ToArray()));
    }

    [Fact]
    public void Pairs_each_years_fleet_and_fuel_files_and_skips_undated_and_excel_resources()
    {
        // Real resource names of package parc-auto-romania (2026-12-03).
        CkanResource[] resources =
        [
            new("parc_auto_2013.csv", "CSV", "http://data.gov.ro/storage/f/2014-06-20T12%3A53%3A27.088Z/parc-auto-2013.csv", null),
            new("Parc auto la data  31.12.2022", "CSV", "https://data.gov.ro/x/parc_auto_2022.csv", null),
            new("Parc auto combustibil la data 31.12.2022", ".csv", "https://data.gov.ro/x/parc_auto_2022_combustibil.csv", null),
            new("Parc auto la 31.12.2022", "XLSX", "https://data.gov.ro/x/2022_parc_auto.xlsx", null),
            new("Parc auto COMBUSTIBIL la data de 31.12.2025", "CSV", "https://data.gov.ro/x/parc-auto-combistibil.csv", null),
        ];
        var issues = new IssueLog();

        var files = RegisteredVehiclesBuilder.SelectFiles(resources, issues);

        Assert.Equal(["2022", "2025"], files.Keys);
        Assert.EndsWith("parc_auto_2022.csv", files["2022"].Total!.Url, StringComparison.Ordinal);
        Assert.EndsWith("parc_auto_2022_combustibil.csv", files["2022"].Fuel!.Url, StringComparison.Ordinal);
        Assert.Null(files["2025"].Total);
        Assert.Contains(issues.Issues, i => i.Message.Contains("2 resources", StringComparison.Ordinal));
    }
}

public class HospitalBedsCountyTests
{
    // Real rows of "SPITALE (UNITĂŢI- PATURI) la 31.XII.2024.xls" (Ministry of Health, read 2026-12-03) as the workbook
    // reader returns them: the header, the national row and three counties (trailing helper columns cut).
    private const string Table = """
        5. SPITALE (UNITĂŢI- PATURI) la 31.XII.2024| | | | | | | | | | | | | |
        Nr. Crt. |  JUDEŢUL|SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | |
         | |UNITĂŢI| | |PATURI| | | |Ministerul Sănătății| |Administraţia Locală| |Academia Română|
         | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | |
         | | |urban|rural| |loc.|urban|rural|unităţi|paturi|unit|paturi|unit|paturi
        Total Ţară| |329|298|31|116828|6.13|108225|8603|53|26484|275|89431|1|913
        1|Alba|9|9|0|2049|6.29112334470382|2049|0|0|0|9|2049|0|0
        11|Caraş-S.|5|5|0|1743|7.152676611198884|1743|0|0|0|5|1743|0|0
        42|M.Bucureşti|42|42|0|16931|9.833405351658513|16931|0|22|10205|19|5813|1|913
        """;

    [Fact]
    public void Reads_hospitals_and_beds_per_county_and_the_national_row()
    {
        var context = CountyFixtures.Context();

        var observations = HospitalBedsCountyBuilder.ParseTable(CountyFixtures.Rows(Table), "2024", context);

        Assert.Equal(9, CountyFixtures.Value(observations, "hospitals", "RO121", "2024"));
        Assert.Equal(2049, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2024"));
        Assert.Equal(1743, CountyFixtures.Value(observations, "hospital_beds", "RO422", "2024"));
        Assert.Equal(16931, CountyFixtures.Value(observations, "hospital_beds", "RO321", "2024"));
        Assert.Equal(116828, CountyFixtures.Value(observations, "hospital_beds", "RO", "2024"));
        Assert.Equal(8, observations.Count);
        Assert.Equal(2, context.Issues.Issues.Count(i => i.Code == IssueCodes.GeoFuzzyMatch));
        // Only three counties here, so the national row is not their sum: reported.
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.StartsWith("hospital_beds", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("SPITALE (UNITĂŢI- PATURI) la 31.XII.2024.xls", "2024")]
    [InlineData("https://data.gov.ro/dataset/x/download/spitale-uniti-paturi-la-31.xii.2024.xls", "2024")]
    [InlineData("INDICATORI SINTETICI (UNITĂŢI- PATURI,PERSONAL) PE ANII 1950, 1960", null)]
    public void Reads_the_year_from_the_resource_name(string name, string? expected) =>
        Assert.Equal(expected, HospitalBedsCountyBuilder.PeriodOf(name));
}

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

public class CountyAliasTests
{
    [Theory]
    [InlineData("DIMBOVITA", "RO313")] // DRPCIV
    [InlineData("VILCEA", "RO415")] // DRPCIV
    [InlineData("BISTRITA", "RO112")] // CNAS
    [InlineData("CARAS", "RO422")] // CNAS
    [InlineData("Bistriţa-N.", "RO112")] // Ministry of Health
    [InlineData("Caraş-S.", "RO422")] // Ministry of Health
    [InlineData("M.Bucureşti", "RO321")] // Ministry of Health
    [InlineData("Satu-Mare", "RO115")] // Ministry of Health, no alias needed
    public void Resolves_the_county_spellings_of_the_three_sources(string name, string expected)
    {
        GeoEntity[] counties =
        [
            new("RO313", "RO", GeoLevels.Nuts3, "Dâmbovița", "RO", new GeoCodes(Nuts: "RO313")),
            new("RO415", "RO", GeoLevels.Nuts3, "Vâlcea", "RO", new GeoCodes(Nuts: "RO415")),
            new("RO112", "RO", GeoLevels.Nuts3, "Bistrița-Năsăud", "RO", new GeoCodes(Nuts: "RO112")),
            new("RO422", "RO", GeoLevels.Nuts3, "Caraș-Severin", "RO", new GeoCodes(Nuts: "RO422")),
            new("RO321", "RO", GeoLevels.Nuts3, "București", "RO", new GeoCodes(Nuts: "RO321")),
            new("RO115", "RO", GeoLevels.Nuts3, "Satu Mare", "RO", new GeoCodes(Nuts: "RO115")),
        ];

        var match = new GeoMatcher(counties, RomanianGeoAliases.Create()).MatchName(GeoLevels.Nuts3, name);

        Assert.Equal(expected, match.Entity?.Id);
    }
}
