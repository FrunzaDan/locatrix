using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anpm;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Anpm;

/// <summary>
/// ANPM's Seveso list, E-PRTR register and landfill list: the layouts are those of the files read on 2026-12-29 (a title row, spacer
/// columns), the places are changed to those of the test geography.
/// </summary>
public class LargePollutersTests
{
    private const string Seveso = """
        |||Amplasamente
        |Nume obiectiv||||Activitate|Adresa|Cod Seveso|Raport de securitate|An raportare|Inspecții
        |SC CUPRUMIN SA ABRUD||||Activități miniere|Str. X|RO/AB/001|Da|2024|0
        |SC KRONOCHEM SEBES SRL|||||Str. Y|RO/AB/002||2024|1
        |OIL TERMINAL||||Depozitarea combustibililor|Str. Z|RO/XX/003||2024|0
        """;

    private const string Air = """
        |||Emisii în aer (kg)
        |An raportare||||Nume operator|Adresa|Localitate|Județ|Companie părinte|Sector activitate|Categorie poluant||||Poluant|Cod poluant|Prag aer (kg)|Cantitate totală (kg)|Metoda de bază|Tip metodă|Descriere metodă
        |2023||||FERMA 1|-|ALBA IULIA|Alba|X|7 Productie animala|Alte gaze||||Amoniac|NH3|10000|31500|Calculare||
        |2023||||FERMA 1|-|ALBA IULIA|Alba|X|7 Productie animala|Alte gaze||||Amoniac|NH3|10000|31500|Calculare||
        |2023||||FERMA 2|-|Alba Iulia|Alba|X|7 Productie animala|Alte gaze||||Amoniac|NH3|10000|10500|Calculare||
        |2023||||FERMA 3|-|Nicaieri|Alba|X|7 Productie animala|Alte gaze||||Amoniac|NH3|10000|20000|Calculare||
        |2023||||CET|-|Aiud|Alba|X|1 Energie|Gaze||||Dioxid|CO2|100000000|151000000|Calculare||
        |2022||||CET|-|Aiud|Alba|X|1 Energie|Gaze||||Azot|NOX|100000|190000|Calculare||
        """;

    [Fact]
    public void Counts_seveso_sites_by_the_county_in_their_code_and_gives_the_others_zero()
    {
        var context = CountyFixtures.Context();

        var (year, observations, items) = SevesoSitesBuilder.Read(CountyFixtures.Rows(Seveso), context);

        Assert.Equal("2024", year);
        Assert.Equal(2, CountyFixtures.Value(observations, "seveso_sites", "RO121", "2024"));
        Assert.Equal(3, CountyFixtures.Value(observations, "seveso_sites", "RO", "2024")); // the one of no county counts for the country
        Assert.Contains(observations, o => o.GeoId != "RO121" && o.Value == 0);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("RO/XX/003", StringComparison.Ordinal));
        Assert.Equal(["SC CUPRUMIN SA ABRUD", "SC KRONOCHEM SEBES SRL"], Assert.Single(items).Items.Select(i => i.Name!));
    }

    [Fact]
    public void Adds_amounts_per_place_in_tonnes_and_counts_a_repeated_row_once()
    {
        var context = CountyFixtures.Context();
        var table = PolluterAmountTable.IntoAir;

        var amounts = PolluterRegister.Amounts(CountyFixtures.Rows(Air), "2023", table.WhatColumn, table.AmountColumn, context.Issues, "test");
        var observations = PolluterRegister.PerPlace(amounts, table.IndicatorOf, new SeatPlacer(context.Geography, null), context);

        double? Ammonia(string geo) => CountyFixtures.Value(observations, "air_ammonia_t", geo, "2023");
        Assert.Equal(42, Ammonia("RO_1017"));
        Assert.Equal(62, Ammonia("RO121")); // with the farm whose place no register knows
        Assert.Equal(62, Ammonia("RO"));

        // CO2 is in another dataset, the row of 2022 in the file of 2023 is left out: Aiud has no value, not 0.
        Assert.DoesNotContain(observations, o => o.GeoId == "RO_1213");
        Assert.Single(context.Issues.Issues, i => i.Message.StartsWith("The same row is in the file twice", StringComparison.Ordinal));
        Assert.Single(context.Issues.Issues, i => i.Message.StartsWith("Left out, its year is '2022'", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("Nicaieri (Alba) 1", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.excluded" && i.Message.Contains("CO2 1", StringComparison.Ordinal));
    }

    [Fact]
    public void Never_moves_a_site_to_a_town_of_the_same_name_in_another_county()
    {
        // Seen: "Brad" in Bacău, a village, is not the town of Brad in Hunedoara.
        var context = CountyFixtures.Context();
        var elsewhere = context.Geography.AtLevel("nuts3").First(c => c.Id != "RO121");

        var observations = PolluterRegister.PerPlace([new("2023", elsewhere.Name, "Alba Iulia", "FERMA", "NH3", 1000)], PolluterAmountTable.IntoAir.IndicatorOf, new SeatPlacer(context.Geography, null), context);

        Assert.Equal(1, CountyFixtures.Value(observations, "air_ammonia_t", elsewhere.Id, "2023"));
        Assert.DoesNotContain(observations, o => o.GeoId is "RO121" or "RO_1017");
    }

    [Theory]
    [InlineData("7.(a)", PolluterSitesBuilder.FarmsId)]
    [InlineData("5.(f)", PolluterSitesBuilder.WasteId)]
    [InlineData("3.(g)", PolluterSitesBuilder.IndustryId)]
    [InlineData("", null)]
    public void Reads_the_kind_of_a_site_from_its_activity(string activity, string? kind) => Assert.Equal(kind, PolluterSitesBuilder.KindOf(activity));

    [Fact]
    public void Every_pollutant_belongs_to_one_indicator()
    {
        foreach (var table in new[] { PolluterAmountTable.IntoAir, PolluterAmountTable.IntoWater, PolluterAmountTable.Waste })
        {
            var codes = table.Indicators.SelectMany(i => i.Codes).ToList();
            Assert.Equal(codes.Count, codes.Distinct(StringComparer.Ordinal).Count());
            Assert.Null(table.IndicatorOf("CO2"));
        }
    }

    [Fact]
    public void Knows_the_letters_of_all_42_counties() => Assert.Equal((42, "Gorj", null), (CountyLetters.Count, CountyLetters.NameOf("GJ"), CountyLetters.NameOf("XX")));

    [Fact]
    public void Reads_landfills_and_leaves_out_one_without_a_position()
    {
        var issues = new IssueLog();
        string[][] rows =
        [
            ["SITUAȚIA DEPOZITELOR MUNICIPALE CONFORME"],
            ["Nr. crt. ", "Judet", "Depozit", "Operator depozit", "Autorizatie de mediu", "Latitudine\n(grade zecimale WGS 84)", "Longitudine\n(grade zecimale WGS 84)"],
            ["2", "Arad", "Arad", "FCC ENVIRONMENT ROMANIA SRL", "\nAIM nr. 2", "46.229816", " 21.347173"],
            ["33", "Mureș", "Sighişoara ", "SC  SCHUSTER\nECOSAL SRL", "", "", ""],
        ];

        var arad = Assert.Single(LandfillsOverlayBuilder.Read(rows, issues));

        Assert.Equal(new LandfillsOverlayBuilder.Landfill("landfill-2", "Arad", "Arad", "FCC ENVIRONMENT ROMANIA SRL", 46.229816, 21.347173), arad);
        Assert.Contains("Sighişoara", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }
}
