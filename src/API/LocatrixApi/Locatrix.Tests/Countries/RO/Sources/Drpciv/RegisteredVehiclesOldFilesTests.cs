using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Countries.RO.Sources.Drpciv;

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
