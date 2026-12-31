using System.IO.Compression;
using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Items;
using Locatrix.Tests.Common;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Anpm;

public class EtsEmissionsTests
{
    // The layout of a year's sheet of "Emisii verificate ETS 2007-2025.xlsx" (read 2026-12-26); sites and tonnes made up.
    private static List<string[]> Sheet(string rows, string total) =>
        CountyFixtures.Rows("Installation code/ Identifiant|Operator Name|Sector|Verified emissions\n" + rows + "\n|||" + total);

    private const string Registry =
        "\uFEFFINSTALLATION_IDENTIFIER,REGISTRY_CODE,CITY,POSTAL_CODE,ACCOUNT_HOLDER_NAME\n" +
        "1001,RO,ALBA IULIA,510185,SECRET\n1002,RO,Aiud,10567,SECRET\n1003,RO,Nicaieri,515200,SECRET\n1001,DE,Berlin,10115,SECRET\n";

    [Fact]
    public void Joins_a_sites_emissions_to_its_town_and_gives_zero_after_its_last_year()
    {
        var context = CountyFixtures.Context();
        var years = new Dictionary<string, List<EtsSiteYear>>
        {
            ["2007"] = EtsEmissionsBuilder.ReadYear("2007", Sheet("1001|SC UNU SA|Combustion activities|100\n1003|SC TREI SA|Production of lime|5", "105"), context.Issues),
            ["2008"] = EtsEmissionsBuilder.ReadYear("2008", Sheet("1002|SC DOI SA|S.C. DOI S.A.|40", "40"), context.Issues),
            ["2009"] = EtsEmissionsBuilder.ReadYear("2009", Sheet("1002|SC DOI SA|Production of cement|30", "30"), context.Issues),
        };
        var places = EtsEmissionsBuilder.Places(EtsEmissionsBuilder.ReadRegistry(Encoding.UTF8.GetBytes(Registry)), new SeatPlacer(context.Geography, null), context.Geography);
        var items = new List<ItemEntry>();

        var observations = EtsEmissionsBuilder.Observations(years, places, context, items);

        double? Value(string indicator, string geo, string year) => CountyFixtures.Value(observations, indicator, geo, year);
        Assert.Equal((100d, 0d, 0d), (Value("co2_ets", "RO_1017", "2007"), Value("co2_ets", "RO_1017", "2008"), Value("co2_ets_sites", "RO_1017", "2009")));
        // Before its first site a place has no value: the system may not have covered it.
        Assert.Null(Value("co2_ets", "RO_1213", "2007"));
        // An activity cell that repeats the operator's name takes the site's activity of the other years.
        Assert.Equal((40d, 0d), (Value("co2_minerals", "RO_1213", "2008"), Value("co2_burning_fuel", "RO_1213", "2008")));
        // A site that cannot be placed is in the country's value only, and is reported.
        Assert.Equal((100d, 105d), (Value("co2_ets", "RO121", "2007"), Value("co2_ets", "RO", "2007")));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("1003", StringComparison.Ordinal));
        Assert.Equal(100, items.Single(i => i.Indicator == "co2_ets" && i.Place == "RO_1017").Items.Sum(i => i.Weight));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Message.Contains("SECRET", StringComparison.Ordinal));
    }

    [Fact]
    public void A_group_the_file_does_not_name_yet_has_no_value_and_the_groups_it_leaves_break()
    {
        // Azomureș (site 50): "Combustion activities" until 2012, "Production of ammonia and nitric acid" from 2013; site and tonnes shortened.
        var context = CountyFixtures.Context();
        var years = new Dictionary<string, List<EtsSiteYear>>
        {
            ["2012"] = EtsEmissionsBuilder.ReadYear("2012", Sheet("1001|SC UNU SA|Combustion activities|1232\n1002|SC DOI SA|Production of pig iron or steel|7", "1239"), context.Issues),
            ["2013"] = EtsEmissionsBuilder.ReadYear("2013", Sheet("1001|SC UNU SA|Production of ammonia and nitric acid|1854\n1002|SC DOI SA|Production of pig iron or steel|8", "1862"), context.Issues),
        };
        var places = EtsEmissionsBuilder.Places(EtsEmissionsBuilder.ReadRegistry(Encoding.UTF8.GetBytes(Registry)), new SeatPlacer(context.Geography, null), context.Geography);

        var observations = EtsEmissionsBuilder.Observations(years, places, context);

        Assert.DoesNotContain(observations, o => o.IndicatorId == "co2_chemicals" && o.Period == "2012");
        Assert.Equal((1854d, 0d), (CountyFixtures.Value(observations, "co2_chemicals", "RO", "2013"), CountyFixtures.Value(observations, "co2_burning_fuel", "RO", "2013")));
        Assert.Equal(1239, CountyFixtures.Value(observations, "co2_ets", "RO", "2012"));
        Assert.Contains(context.Issues.Issues, i => i.Message.StartsWith("co2_chemicals: no site of the country is in this group before 2013", StringComparison.Ordinal));
        Assert.Equal(["co2_burning_fuel", "co2_metals"], observations.Where(o => o.Flag == EtsEmissionsBuilder.Regrouped).Select(o => o.IndicatorId).Distinct().Order(StringComparer.Ordinal));
        Assert.All(observations.Where(o => o.Flag is not null), o => Assert.Equal("2013", o.Period));
    }

    [Fact]
    public void Says_when_a_sheets_own_total_differs()
    {
        var issues = new IssueLog();
        EtsEmissionsBuilder.ReadYear("2007", Sheet("1001|SC UNU SA|Combustion activities|100", "250"), issues);
        Assert.Equal(IssueSeverity.Warning, Assert.Single(issues.Issues).Severity);
    }

    [Fact]
    public void Reads_the_registry_compressed_too_and_only_its_romanian_sites()
    {
        using var packed = new MemoryStream();
        using (var gzip = new GZipStream(packed, CompressionMode.Compress, leaveOpen: true))
        {
            gzip.Write(Encoding.UTF8.GetBytes(Registry));
        }

        var sites = EtsEmissionsBuilder.ReadRegistry(packed.ToArray());

        Assert.Equal(["1001", "1002", "1003"], sites.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(("ALBA IULIA", "510185"), sites["1001"]);
    }

    [Theory]
    [InlineData("Combustion activities", "co2_burning_fuel")]
    [InlineData("Refining of mineral oil", "co2_refineries")]
    [InlineData("Production or processing of non-ferrous metals", "co2_metals")]
    [InlineData("Production or processing of gypsum or plasterboard", "co2_minerals")]
    [InlineData("Production of soda ash and sodium bicarbonate", "co2_chemicals")]
    [InlineData("Production of pulp and paper", "co2_other")]
    public void Groups_the_activities(string activity, string group) => Assert.Equal(group, EtsEmissionsBuilder.GroupOf(activity));

    [Theory]
    [InlineData("515200", "Alba")]
    [InlineData("80016", "Giurgiu")]
    [InlineData("990000", null)]
    [InlineData("Alba", null)]
    public void Reads_the_county_of_a_postal_code_with_its_lost_zero(string code, string? county) => Assert.Equal(county, PostalCounties.Of(code));
}

public class CombustionPlantsTests
{
    // The headings of "Instalatii si emisii LCP _ 2025.xls" (read 2026-12-26) and rows in its layout.
    private const string Sheet = """
        INVENTARUL INSTALATIILOR DE ARDERE ANUL 2025
        Nr crt|Denumirea instalației de ardere|Adresa instalație de ardere|Putere termica nominală (MWth )|Energia primara intrata (TJ)||||||||Emisii||
        ||||Biomasa (TJ)|Alți combustibili solizi (TJ)|||Păcura   (TJ)|Gaz natural  (TJ)|Alte gaze (TJ)||SO2 (t)|NOx (t)|pulberi (t)
        |||||Huila (TJ)|Lignit (TJ)|Cocs de petrol (TJ)|||Gaz de furnal (TJ )|Gaz de rafinarie (TJ)|||
        1|CET UNU nr.1|Alba Iulia, str. X nr.6, jud. Alba|343|0|0|0|0|0|0|0|0|0|0|0
        2|CET UNU nr.2|Alba Iulia, str. X nr.6, jud. Alba|100|10|0|500|0|5|85|0|0|300.5|60|4
        3|CET DOI|Aiud. Y nr. 7. Alba|60|0|0|0|0|0|1802|0|0|3|159926|22655
        """;

    [Fact]
    public void Adds_units_fuel_and_emissions_up_and_withholds_what_no_fuel_gives_with_its_sums()
    {
        var context = CountyFixtures.Context();

        var units = CombustionPlantsBuilder.Read(CountyFixtures.Rows(Sheet), "2025", context.Issues);
        var observations = CombustionPlantsBuilder.Observations(units, "2025", new SeatPlacer(context.Geography, null), context);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2025");
        Assert.Equal((2d, 1d, 443d), (Value("combustion_units", "RO_1017"), Value("combustion_units_running", "RO_1017"), Value("combustion_capacity", "RO_1017")));
        Assert.Equal((600d, 500d, 85d, 10d, 5d),
            (Value("combustion_fuel", "RO_1017"), Value("combustion_coal", "RO_1017"), Value("combustion_gas", "RO_1017"), Value("combustion_biomass", "RO_1017"), Value("combustion_oil_other", "RO_1017")));
        Assert.Equal((60d, 4d), (Value("combustion_nox", "RO_1017"), Value("combustion_dust", "RO_1017")));
        // Aiud's NOx and dust lost their decimal points: no value there, in the county or in the country; its SO2 stands.
        Assert.Equal((null, null, null, 303.5), (Value("combustion_nox", "RO_1213"), Value("combustion_dust", "RO121"), Value("combustion_nox", "RO"), Value("combustion_so2", "RO")));
        Assert.Equal(2, context.Issues.Issues.Count(i => i.Code == IssueCodes.ValueOutOfRange));
    }

    [Fact]
    public void Another_order_of_columns_stops_the_build() =>
        Assert.Throws<InvalidDataException>(() => CombustionPlantsBuilder.Read(CountyFixtures.Rows(Sheet.Replace("SO2 (t)|NOx (t)", "NOx (t)|SO2 (t)", StringComparison.Ordinal)), "2025", new IssueLog()));

    [Theory]
    [InlineData("BUCURESTI. Bd. Timisoara nr. 106. Bucuresti", "RO_179132")]
    [InlineData("Municipiul Aiud, str. X nr. 2, jud. Alba", "RO_1213")]
    [InlineData("Nicaieri, str. X nr. 2, jud. Alba", null)]
    public void Reads_the_place_of_an_address(string address, string? uat) =>
        Assert.Equal(uat, CombustionPlantsBuilder.PlaceOf(address, new SeatPlacer(TestGeography.Create(), null)).UatId);
}
