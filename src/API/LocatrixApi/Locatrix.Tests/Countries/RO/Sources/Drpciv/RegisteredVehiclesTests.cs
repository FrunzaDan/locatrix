using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Drpciv;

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
