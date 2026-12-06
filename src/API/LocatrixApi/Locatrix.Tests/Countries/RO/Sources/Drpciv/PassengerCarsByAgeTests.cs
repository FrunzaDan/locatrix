using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Drpciv;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Drpciv;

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
