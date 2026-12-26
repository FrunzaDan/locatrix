using Locatrix.BusinessLogic.Countries.RO.Sources.Anl;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Anl;

public class YoungRentersHomesTests
{
    // The layout of "Listaobiectivereceptionatetineri_02.12.2026.xls" (read 2026-12-26) with three of its years; the homes are changed and the
    // address holds a word that must appear nowhere.
    private const string Sheet = """
        |AMPLASAMENTE RECEPŢIONATE  2001 – 2003
        Nr. crt.|Judeţ|Localitate|Amplasament|Nr. u.l. |2001|2002|2003
        1|ALBA|Alba Iulia|SECRET 1|45|45||
        2|||SECRET 2|22||22|
        3||Aiud|SECRET 3|8|||8
        4|||SECRET 4|9|||8
        ||Total u.l. -  ALBA||75|45|22|8
        1|BUCUREŞTI|Sector 3|SECRET 5|20|C.T.|20|
        2||Sector 6|SECRET 6|10||10|
        ||Total u.l. - BUCUREŞTI||31|0|31|0
        |TOTAL GENERAL / AN|||105|45|52|8
        |TOTAL CUMULAT / ANI||||45|97|105
        """;

    [Fact]
    public void Adds_the_sites_of_a_place_and_compares_them_with_the_lists_own_totals()
    {
        var context = CountyFixtures.Context();

        var sites = YoungRentersHomesBuilder.Sites(CountyFixtures.Rows(Sheet), context);
        var observations = YoungRentersHomesBuilder.Count(sites, new DateOnly(2003, 12, 2), null, context);

        double? Total(string geo, string year) => CountyFixtures.Value(observations, "young_renters_homes_total", geo, year);
        double? InYear(string geo, string year) => CountyFixtures.Value(observations, "young_renters_homes_per_year", geo, year);
        Assert.Equal((45d, 67d, 67d), (Total("RO_1017", "2001"), Total("RO_1017", "2002"), Total("RO_1017", "2003")));
        // Before a place's first building there is no total; the list's own year is not over, so it has no yearly value.
        Assert.Equal((null, 8d), (Total("RO_1213", "2002"), Total("RO_1213", "2003")));
        Assert.Equal((45d, 22d, null), (InYear("RO_1017", "2001"), InYear("RO_1017", "2002"), InYear("RO_1017", "2003")));
        Assert.Equal((0d, 30d), (InYear("RO_179132", "2001"), InYear("RO_179132", "2002")));
        Assert.Equal((75d, 105d), (Total("RO121", "2003"), Total("RO", "2003")));
        // Site 4 contradicts its own total; Bucharest's total is not the sum of its rows.
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("9 homes and 8", StringComparison.Ordinal));
        Assert.Single(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("31 homes", StringComparison.Ordinal) && i.Message.Contains("2002", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Message.Contains("SECRET", StringComparison.Ordinal));
    }

    [Fact]
    public void Takes_the_newest_dated_list()
    {
        CkanResource File(string name) => new(name, "XLS", $"https://data.gov.ro/{name}", null);
        var package = new CkanPackage("anl", "t", null, null, [File("Listaobiectivereceptionatetineri_02.12.2026.xls"),
            File("Listaobiectiverecepionatelocuintetineri_11.03.2025.xls"), File("Amplasamente receptionate locuinte tineri 2022.xls")]);

        Assert.Equal(new DateOnly(2026, 12, 2), YoungRentersHomesBuilder.Newest(package).Date);
        Assert.Throws<InvalidDataException>(() => YoungRentersHomesBuilder.Newest(package with { Resources = [] }));
    }
}
