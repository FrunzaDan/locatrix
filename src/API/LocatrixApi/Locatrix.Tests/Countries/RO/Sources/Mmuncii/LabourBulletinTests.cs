using Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mmuncii;

public class LabourBulletinTests
{
    // Titles and headings of the bulletin of 2018 (read 2026-12-26), shortened; numbers made up.
    private const string Children = """
        12. Alocaţia lunară pentru copii aflaţi în plasament1, în anul 2018 Maintenance allowance
        Regiuni/Judeţe|Total|Copii fără handicap|Copii cu handicap
        TOTAL|100|80|20
        Centru|60|50|10
        Alba|60|50|10
        Caraş-Severin|40|20|10
        Bucureşti-Ilfov|0|0|0
        1Conform Legii nr.272/2004
        """;

    private const string Services = """
        36. Numărul serviciilor sociale licențiate1, care funcționau la 31 decembrie 2018 și evoluția față de 31 decembrie 2017
        Regiuni/Judeţe|Total 2017|Total 2018|Modificare
        TOTAL|9|12|3
        Alba|5|7|2
        Mun. Bucureşti|4|5|1
        """;

    private const string Groups = """
        35B. Numărul de servicii sociale licențiate1 care funcționau la 31 decembrie 2018, în funcție de categoriile de beneficiari Number of licensed social services1
        Regiuni/Judeţe|Total|Copii (Children and families with children)|Persone vârstnice (Elderly)|(Persons with disabilities)|(Homeless)|Alte (Other)
        TOTAL|12|4|3|2|2|1
        Alba|7|3|2|1|-|1
        Mun. Bucureşti|5|1|1|1|1|0
        """;

    private static BulletinYear Edition(params string[] tables) =>
        new(2018, "https://data.gov.ro/x.xml", DateTimeOffset.UnixEpoch, [.. tables.Select(t => (IReadOnlyList<string[]>)CountyFixtures.Rows(t))]);

    [Fact]
    public void Withholds_a_total_that_is_not_the_sum_of_its_parts()
    {
        var context = CountyFixtures.Context();

        var observations = ChildrenInPlacementBuilder.Read(Edition(Services, Children), context);

        Assert.Equal([("RO", 100d), ("RO121", 60d)], observations.Select(o => (o.GeoId, o.Value)));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.EndsWith("withheld: Caraș-Severin.", StringComparison.Ordinal));
    }

    [Fact]
    public void Says_when_an_edition_has_no_such_table()
    {
        var context = CountyFixtures.Context();

        Assert.Empty(ChildrenInPlacementBuilder.Read(Edition(Services), context));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceMissingPeriod);
    }

    [Fact]
    public void Reads_the_services_of_two_years_and_their_groups()
    {
        var context = CountyFixtures.Context();

        var observations = SocialServicesCountyBuilder.Read(Edition(Children, Groups, Services), true, context);

        double? Value(string indicator, string geo, string period = "2018") => CountyFixtures.Value(observations, indicator, geo, period);
        Assert.Equal((9d, 12d, 7d, 4d), (Value("licensed_social_services", "RO", "2017"), Value("licensed_social_services", "RO"), Value("licensed_social_services", "RO121"), Value("licensed_social_services", "RO321", "2017")));
        Assert.Equal((3d, 2d, 1d, 1d), (Value("licensed_social_services_children", "RO121"), Value("licensed_social_services_older", "RO121"), Value("licensed_social_services_disability", "RO121"), Value("licensed_social_services_other", "RO121")));
        // Bucharest's groups add up to 4, not 5.
        Assert.Null(Value("licensed_social_services_children", "RO321"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("București", StringComparison.Ordinal));
    }

    [Fact]
    public void Takes_only_whole_years_that_are_on_the_open_portal()
    {
        CkanResource File(string name, string url) => new(name, "XML", url, null);

        var editions = LabourBulletin.Editions(new CkanPackage("p", "t", null, null,
        [
            File("1 ianuarie - 31 decembrie 2020", "https://data.gov.ro/2020.xml"), File("Anul 2014", "https://data.gov.ro/2014.xml"),
            File("1 ianuarie - 30 iunie 2020", "https://data.gov.ro/h.xml"), File("Anul 2013", "http://www.mmuncii.ro/2013.xml"),
        ]));

        Assert.Equal([2014, 2020], editions.Select(e => e.Year));
    }
}
