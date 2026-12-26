using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mj;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Common;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mj;

public class AssociationsTests
{
    // The header of "06_07_2026asociatii.xlsx" (read 2026-07-06's file on 2026-12-26), the columns after the address cut; the
    // columns that are never read hold a word that must appear nowhere.
    private const string Sheet = """
        Denumire|Numar inreg Reg National|Starea actuala|sediu schimbat|organizatia trece in circumscriptia altei instante|Judet|Localitate|Adresa|Scopul initial
        SECRET|1/A/2005||||ALBA|ALBA IULIA|SECRET|SECRET
        SECRET|1 /A/2005||||ALBA|MUN. ALBA IULIA, STR. X NR. 3|SECRET|SECRET
        SECRET|2/A/2005|radiata|||ALBA|AIUD|SECRET|SECRET
        SECRET|3/A/2020||DA||ALBA|SAT CIUMBRUD, ORAŞ AIUD|SECRET|SECRET
        SECRET|4/A/2020||||ALBA||SECRET|SECRET
        SECRET|5/A/2021||||ALBA|BUCUREŞTI, SECTOR 3|SECRET|SECRET
        SECRET|6/A/2026||||BUCURESTI|STR. Y NR. 4|SECRET|SECRET
        SECRET|7/A/1995|||||NICAIERI|SECRET|SECRET
        SECRET|8/A/2044||||ALBA|AIUD|SECRET|SECRET
        """;

    [Fact]
    public void Counts_open_organisations_once_per_number_and_places_only_what_it_can_read()
    {
        var context = CountyFixtures.Context();

        var observations = AssociationsBuilder.Count(AssociationsBuilder.Rows(CountyFixtures.Rows(Sheet)), "associations", "new_associations",
            new DateOnly(2026, 7, 6), new SeatPlacer(context.Geography, null), context);

        double? Value(string indicator, string geo, string period = "2026") => CountyFixtures.Value(observations, indicator, geo, period);
        Assert.Equal((1d, 2d), (Value("associations", "RO_1017"), Value("associations", "RO_1213")));
        // The county also has the one without a locality; the country the one without a county.
        Assert.Equal((4d, 2d, 7d), (Value("associations", "RO121"), Value("associations", "RO_179132"), Value("associations", "RO")));
        // New ones count those closed since; no year before the law, none of the unfinished year, none of a year to come.
        Assert.Equal((2d, 2d, 1d), (Value("new_associations", "RO", "2005"), Value("new_associations", "RO121", "2020"), Value("new_associations", "RO321", "2021")));
        Assert.Equal(["2005", "2020", "2021"], observations.Where(o => o.IndicatorId == "new_associations").Select(o => o.Period).Distinct().Order(StringComparer.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("1 names no place of its county", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => (i.Message + i.Context).Contains("SECRET", StringComparison.Ordinal) || i.Message.Contains("STR.", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("SAT DANCU, COM. HOLBOCA", "COM HOLBOCA")]
    [InlineData("TG JIU, STR. 22 DECEMBRIE 1989, NR. 30, JUDETUL GORJ", "TG JIU")]
    [InlineData("Mun. Buzău, B-dul Nicolae Bălcescu, nr. 32, jud. Buzău.", "Mun Buzău")]
    [InlineData("COMUNA GOGOŞU SAT GOGOŞU, STR. X", "COMUNA GOGOŞU")]
    [InlineData("ORADEA STR ŞTEFAN SIMION NR 28", "ORADEA")]
    [InlineData("SAT VALEA BRADULUI (MUNICIPIUL BRAD)", "MUNICIPIUL BRAD")]
    public void Tries_the_uat_a_free_text_names_first(string text, string first) => Assert.Equal(first, SeatPlacer.Candidates(text)[0]);

    [Fact]
    public void Reads_the_letters_an_old_encoding_changed() => Assert.Equal("COM. DESEșTI", SeatPlacer.Clean("COM._x000D_\n DESEºTI"));

    [Theory]
    [InlineData("ALBA", "", "RO121", null)]
    [InlineData("", "BUCURESTI", "RO321", "RO_179132")]
    [InlineData("", "AIUD, JUD. ALBA", "RO121", "RO_1213")]
    [InlineData("ALBA", "SECTOR 2", "RO321", "RO_179132")]
    [InlineData("", "NICAIERI", null, null)]
    public void Places_a_seat_in_its_county_unless_the_text_says_otherwise(string county, string locality, string? inCounty, string? uat)
    {
        var seat = new SeatPlacer(TestGeography.Create(), null).Place(county, locality);

        Assert.Equal((inCounty, uat), (seat.CountyId, seat.UatId));
    }

    [Fact]
    public void Takes_the_newest_file_of_a_kind_and_the_same_day_for_the_other()
    {
        CkanResource File(string name) => new(name, "xlsx", $"https://data.gov.ro/{name}", null);
        var package = new CkanPackage("registrul", "t", null, null, [File("Asociatii 16.06.2026"), File("Asociatii 06.07.2026"), File("Fundatii 06.07.2026"), File("Uniuni 01.12.2026")]);

        var (url, date) = AssociationsBuilder.Newest(package, "Asociatii");

        Assert.Equal((new DateOnly(2026, 7, 6), "https://data.gov.ro/Asociatii 06.07.2026"), (date, url));
        Assert.EndsWith("Fundatii 06.07.2026", AssociationsBuilder.Newest(package, "Fundatii", date).Url, StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => AssociationsBuilder.Newest(package, "Uniuni", date));
    }
}
