using System.Text;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mmuncii;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mmuncii;

public class SocialServicesTests
{
    // The headings of the list of 11 December 2023 (read 2026-12-26), the columns that are used; services made up.
    private const string List = """
        SERVICII SOCIALE LICENȚIATE ÎN BAZA LEGII 197/2012
        Public/ Privat|CUI furnizor|Denumire Furnizor|Denumire serviciu social|Cod serviciu social|Adresa serviciu social|Cod Siruta|Localitate /sector|JUDEȚ SERVICIU|Capacitate/ nr. benef.
        Privat|1|SECRET|SECRET|8730 CR-V-I|SECRET 1|1026|Alba Iulia|Alba|40
        Privat|1|SECRET|SECRET|8730 CR-V-I|SECRET 1|1026|Alba Iulia|Alba|40
        Public|2|SECRET|SECRET|8730 CR-V-III|SECRET 2|0|Aiud|ALBA|12 (16 excepţie)
        Public|2|SECRET|SECRET|8730 CR-V-III|SECRET 3|1213|Aiud|Alba|10/12
        Public|3|SECRET|SECRET|8790CR-VD-III||1213|Aiud|Alba|12
        Public|3|SECRET|SECRET|8790 CR-D-VII|SECRET 4|1213|Aiud|Alba|8
        Public|3|SECRET|SECRET|8790 SF-C|SECRET 5|1213|Aiud|Alba|900
        Public|3|SECRET|SECRET|8810 ID - V|SECRET 6|1213|Aiud|Alba|8/zi
        Public|3|SECRET|SECRET|#REF!|SECRET 7|0|Nicaieri|Alba|8
        MMSS - Ministerul Muncii||||||||
        """;

    [Fact]
    public void Counts_services_by_kind_and_keeps_shelters_off_the_map()
    {
        var context = CountyFixtures.Context();

        var observations = SocialServicesBuilder.Count(SocialServicesBuilder.Read(CountyFixtures.Rows(List), "2023-12", context), "2023-12", null, context);

        double? Value(string indicator, string geo) => CountyFixtures.Value(observations, indicator, geo, "2023-12");
        Assert.Equal((1d, 5d, 8d, 8d), (Value("social_services", "RO_1017"), Value("social_services", "RO_1213"), Value("social_services", "RO121"), Value("social_services", "RO")));
        Assert.Equal((0d, 2d), (Value("social_services_other", "RO_1213"), Value("social_services_other", "RO121")));
        Assert.Equal((2d, 1d, 1d, 1d), (Value("social_services_older_homes", "RO_1213"), Value("social_services_disability", "RO_1213"), Value("social_services_children", "RO_1213"), Value("social_services_home_care", "RO_1213")));
        Assert.Equal((40d, 12d, 8d), (Value("older_home_places", "RO_1017"), Value("older_home_places", "RO_1213"), Value("disability_home_places", "RO121")));
        Assert.Equal(["RO", "RO121", "RO_1213"], observations.Where(o => o.Flag == SocialServicesBuilder.AtLeastFlag).Select(o => o.GeoId).Order(StringComparer.Ordinal));
        Assert.Equal((1d, 0d), (Value("social_services_private", "RO"), Value("social_services", "RO_179132")));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("Nicaieri (Alba) 1", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => (i.Message + i.Context).Contains("SECRET", StringComparison.Ordinal));
    }

    [Fact]
    public void Adds_every_kind_up_to_the_total()
    {
        var context = CountyFixtures.Context();
        var observations = SocialServicesBuilder.Count(SocialServicesBuilder.Read(CountyFixtures.Rows(List), "2023-12", context), "2023-12", null, context);
        var kinds = SocialServicesBuilder.Indicators.Where(i => i.PartOf == "social_services").Select(i => i.Id).ToHashSet(StringComparer.Ordinal);

        Assert.Equal(8, observations.Where(o => o.GeoId == "RO" && kinds.Contains(o.IndicatorId)).Sum(o => o.Value));
    }

    [Theory]
    [InlineData("48", 48)]
    [InlineData("12 (16 excepţie)", 12)]
    [InlineData("12 (excepție 16)", 12)]
    [InlineData("10/12", null)]
    [InlineData("8/ zi", null)]
    [InlineData("", null)]
    public void Reads_only_a_clear_number_of_places(string text, int? places) => Assert.Equal(places, SocialServicesBuilder.PlacesOf(text));

    [Fact]
    public void Takes_the_day_from_the_name_of_a_list()
    {
        CkanResource File(string name) => new(name, "XML", $"https://data.gov.ro/{name.Length}.xml", null);

        var lists = SocialServicesBuilder.Lists(new CkanPackage("p", "t", null, null, [File("Servicii sociale licentiate 11 decembrie 2023"), File("Servicii sociale acreditate 11 ianuarie 2023"), File("Alt fisier")]));

        Assert.Equal([new DateOnly(2023, 1, 11), new DateOnly(2023, 12, 11)], lists.Select(l => l.Date));
        Assert.Equal("2023-12", SocialServicesBuilder.PeriodOf(lists[1].Date));
    }

    [Fact]
    public void Reads_the_cells_of_an_xml_workbook_by_their_column()
    {
        const string xml = """
            <?xml version="1.0"?>
            <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:h="http://www.w3.org/TR/REC-html40">
             <Worksheet ss:Name="Altele"><Table><Row><Cell><Data ss:Type="String">nu</Data></Cell></Row></Table></Worksheet>
             <Worksheet ss:Name="Servicii licentiate"><Table>
              <Row><Cell ss:MergeAcross="1"><Data ss:Type="String">Titlu</Data></Cell><Cell><Data ss:Type="Number">3</Data></Cell></Row>
              <Row><Cell ss:Index="2"><ss:Data ss:Type="String"><h:B>Alba</h:B> <h:Font>Iulia</h:Font></ss:Data></Cell><Cell/><Cell><Data ss:Type="Number">40</Data><Comment ss:Author="x"><ss:Data><h:B>nota</h:B></ss:Data></Comment></Cell></Row>
             </Table></Worksheet>
            </Workbook>
            """;
        using var stream = new MemoryStream(Encoding.UTF8.GetBytes(xml));

        var rows = ExcelXmlReader.StreamRows(stream, "servicii licentiate").ToList();

        Assert.Equal(["Titlu", "", "3"], rows[0]);
        Assert.Equal(["", "Alba Iulia", "", "40"], rows[1]);
    }
}
