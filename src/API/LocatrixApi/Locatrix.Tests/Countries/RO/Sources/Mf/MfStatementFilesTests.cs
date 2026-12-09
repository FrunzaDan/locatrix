using Locatrix.BusinessLogic.Countries.RO.Sources.Mf;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mf;

public class MfStatementFilesTests
{
    [Theory]
    [InlineData("https://data.gov.ro/x/download/web_uu_an2019.txt", 2019, MfFilerType.Abbreviated, "txt")]
    [InlineData("https://data.gov.ro/x/download/webuu2011.csv", 2011, MfFilerType.Abbreviated, "csv")]
    [InlineData("https://data.gov.ro/x/download/webblbsslan2009.txt", 2009, MfFilerType.Full, "txt")]
    [InlineData("https://data.gov.ro/x/download/web_bl_bs_sl_an2025.txt", 2025, MfFilerType.Full, "txt")]
    [InlineData("https://data.gov.ro/x/download/web2008.txt", 2008, MfFilerType.Full, "txt")]
    [InlineData("https://data.gov.ro/x/download/weban2012.txt", 2012, MfFilerType.Full, "txt")]
    [InlineData("https://data.gov.ro/x/download/webiran2013.txt", 2013, MfFilerType.Ifrs, "txt")]
    [InlineData("https://data.gov.ro/x/download/web_ir_2019.csv", 2019, MfFilerType.Ifrs, "csv")]
    public void Classifies_the_economic_operators_files(string url, int year, MfFilerType type, string ext)
    {
        Assert.Equal((year, type, ext), MfStatementFiles.Classify(url));
    }

    [Theory]
    [InlineData("https://data.gov.ro/x/download/web_ong_an2019.txt")]
    [InlineData("https://data.gov.ro/x/download/webasig2019.txt")]
    [InlineData("https://data.gov.ro/x/download/web_ifn2012.txt")]
    [InlineData("https://data.gov.ro/x/download/web_ip_ieme2024.txt")]
    [InlineData("https://data.gov.ro/x/download/webvm2017.txt")]
    [InlineData("https://data.gov.ro/x/download/descriere-fisiere-web.txt")]
    public void Leaves_other_filer_types_out(string url)
    {
        Assert.Null(MfStatementFiles.Classify(url));
    }

    [Fact]
    public void Takes_the_file_modified_last_per_year_and_type_and_maps_each_licence()
    {
        var y2019 = new CkanPackage("situatii_financiare_2019", "2019", "CC-BY-4.0", "2020-09-04",
        [
            new CkanResource("a", "txt", "https://d/web_uu_an2019.txt", "2020-09-04"),
            new CkanResource("b", "csv", "https://d/web_uu_an2019.csv", "2020-09-04"),
        ]);
        var y2021 = new CkanPackage("situatii_financiare_2021", "2021", "CC-BY-4.0", "2022-07-07",
        [
            new CkanResource("c", "txt", "https://d2/web_uu_an2019.txt", "2022-06-22"),
            new CkanResource("d", "txt", "https://d2/web_uu_2012.txt", "2022-06-22"),
        ]);
        var y2012 = new CkanPackage("situatii_financiare_2012", "2012", "uk-ogl", "2018-08-09",
        [
            new CkanResource("e", "csv", "https://d3/webuu2012.csv", "2018-08-09"),
            new CkanResource("f", "txt", "https://d3/webuu2012.txt", "2019-07-08"),
        ]);
        var other = new CkanPackage("listaentitatipublice", "x", "uk-ogl", null, [new CkanResource("g", "txt", "https://d/web_uu_an2019.txt", "2030-01-01")]);
        var skipped = new List<string>();
        var files = MfStatementFiles.Select([y2019, y2021, y2012, other], skipped.Add);
        Assert.Equal(2, files.Count);
        Assert.Equal(("https://d2/web_uu_2012.txt", "https://d3/webuu2012.csv", MfModule.StatementsSourceId), (files[0].Url, files[0].SpecUrl, files[0].SourceId));
        Assert.Equal(("https://d2/web_uu_an2019.txt", "https://d/web_uu_an2019.csv"), (files[1].Url, files[1].SpecUrl));
        Assert.Empty(skipped);
        Assert.Equal(MfModule.StatementsOglSourceId, MfStatementFiles.SourceIdOf(y2012));
        Assert.Throws<InvalidDataException>(() => MfStatementFiles.SourceIdOf(y2012 with { LicenseId = "other" }));
    }

    [Theory]
    [InlineData("4941", 'H')]
    [InlineData("111", 'A')]
    [InlineData("0111", 'A')]
    [InlineData("6201", 'J')]
    [InlineData("8422", 'O')]
    [InlineData("9900", 'U')]
    [InlineData("3511", 'D')]
    [InlineData("3600", 'E')]
    public void Maps_a_caen_rev2_class_to_its_section(string caen, char section)
    {
        Assert.Equal(section, CaenSections.SectionOf(caen));
    }

    [Theory]
    [InlineData("")]
    [InlineData("0")]
    [InlineData("4000")]
    [InlineData("12345")]
    [InlineData("A12")]
    public void Gives_no_section_to_codes_outside_caen_rev2(string caen)
    {
        Assert.Null(CaenSections.SectionOf(caen));
    }
}
