using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Seap;
using Locatrix.Tests.Countries.RO.Geography;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Seap;

public class MfPublicEntitiesTests
{
    // Real rows of MF's lista_ep_portal_01112026.xls (read 2026-12-04; addresses cut): the header, a town (Zlatna) and a
    // high school it funds, a commune (Ciugud) and its school, the county council of Alba and a county hospital it funds, a
    // county police inspectorate (Ministry of Internal Affairs), a commune whose own name keeps the old spelling (Tirnova
    // seated in "Comuna Tarnova"), Bucharest's general mayoralty and Ilfov's council, which the list files under Bucharest.
    private const string Sheet = """
        Judet|CIF Entitate Publica|CIF in scop TVA|Denumire Entitate Publica|Denumire UAT pe raza careia isi desfasoara activitatea|Adresa de corespondenta|CIF Ordonator  principal  de credite (1)|Denumire ordonator  principal de credite (1)|CIF Ordonator  principal  de credite (2)|Denumire ordonator  principal de credite (2)
        Alba|4331007||LICEUL CORNELIU MEDREA ZLATNA|Orasul Zlatna|Alba, Orasul Zlatna|4331031|ORAS ZLATNA|13729380|MINISTERUL EDUCATIEI NATIONALE
        Alba|4331031|24079711|ORAS ZLATNA|Orasul Zlatna|Alba, Orasul Zlatna||||
        Alba|4331058||INSPECTORATUL JUD.POLITIE ALBA|Municipiul Alba Iulia|Alba, Municipiul Alba Iulia|4267095|MINISTERUL AFACERILOR INTERNE||
        Alba|4331066||SPITALUL DE PNEUMOFTIZIOLOGIE|Municipiul Aiud|Alba, Municipiul Aiud|4562583|JUDETUL ALBA||
        Alba|4562516|28806430|COMUNA CIUGUD|Comuna Ciugud|Alba, Comuna Ciugud||||
        Alba|4562583||JUDETUL ALBA|Municipiul Alba Iulia|Alba, Municipiul Alba Iulia||||
        Alba|12857518||SCOALA GIMNAZIALA CIUGUD|Comuna Ciugud|Alba, Comuna Ciugud|4562516|COMUNA CIUGUD|13729380|MINISTERUL EDUCATIEI
        Arad|3518890||COMUNA TIRNOVA|Comuna Tarnova|Arad, Comuna Tarnova||||
        Bucuresti|4192545||JUDETUL ILFOV|Sectorul 6 al Municipiului Bucuresti|Bucuresti, Sectorul 6||||
        Bucuresti|4267117|10210948|MUNICIPIUL BUCURESTI|Sectorul 5 al Municipiului Bucuresti|Bucuresti, Sectorul 5||||
        """;

    internal static PublicEntityDirectory Directory(IssueLog issues)
    {
        var (geography, localities) = MatcherGeography.WithLocalities();
        return PublicEntityDirectory.Build(MfPublicEntities.Parse(CountyFixtures.Rows(Sheet)), geography, localities, issues, "2026-11-01");
    }

    [Fact]
    public void Places_town_halls_their_institutions_county_councils_and_leaves_national_bodies_on_no_place()
    {
        var issues = new IssueLog();
        var directory = Directory(issues);

        Assert.Equal(10, directory.Count);
        Assert.Equal((PublicEntityRole.TownHall, "RO_1936"), Role(directory, "4331031"));
        Assert.Equal((PublicEntityRole.Local, "RO_1936"), Role(directory, "4331007"));
        Assert.Equal((PublicEntityRole.TownHall, "RO_1071"), Role(directory, "4562516"));
        Assert.Equal((PublicEntityRole.Local, "RO_1071"), Role(directory, "RO 12857518"));
        Assert.Equal((PublicEntityRole.TownHall, "RO_12509"), Role(directory, "3518890"));
        Assert.Equal((PublicEntityRole.TownHall, "RO_179132"), Role(directory, "4267117"));
        Assert.Equal(PublicEntityRole.Other, directory.Find("4331058")!.Role);
        Assert.Equal((PublicEntityRole.CountyCouncil, "RO121"), (directory.Find("4562583")!.Role, directory.Find("4562583")!.County!.Id));
        Assert.Equal((PublicEntityRole.County, "RO121"), (directory.Find("4331066")!.Role, directory.Find("4331066")!.County!.Id));
        Assert.Equal("RO322", directory.Find("4192545")!.County!.Id);
        Assert.Contains(issues.Issues, i => i.Code == "geo.match_tally" && i.Message.Contains("1 sector", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("https://data.gov.ro/dataset/x/resource/y/download/lista_ep_portal_01112026.xls", "2026-11-01")]
    [InlineData("https://data.gov.ro/x/Lista_EP_portal_01062026.xls", "2026-06-01")]
    [InlineData("https://data.gov.ro/x/other.xls", null)]
    public void Reads_the_snapshot_date_from_the_file_name(string url, string? date)
    {
        Assert.Equal(date, MfPublicEntities.SnapshotDate(url));
    }

    [Theory]
    [InlineData("RO 8721959", "8721959")]
    [InlineData("4331031", "4331031")]
    [InlineData("4331031.0", "4331031")]
    [InlineData(" 04331031 ", "4331031")]
    [InlineData("", "")]
    [InlineData("Infinity", "")]
    [InlineData("NaN", "")]
    public void Normalises_cuis(string cui, string expected)
    {
        Assert.Equal(expected, MfPublicEntities.NormaliseCui(cui));
    }

    private static (PublicEntityRole, string?) Role(PublicEntityDirectory directory, string cui)
    {
        var entity = directory.Find(cui)!;
        return (entity.Role, entity.Uat?.Id);
    }
}
