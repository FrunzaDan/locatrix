using Locatrix.BusinessLogic.Countries.RO.Sources.Ms;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Ms;

public class HospitalBeds2016CountyFileTests
{
    private const string Name = "Situatia unităţilor sanitare şi paturi in unitati sanitare - 31 decembrie 2016 - ";

    // Real first rows (columns 0–2) of the 2016 files for Alba and Bucharest (MS, package
    // unitati-sanitare-si-paturi-in-unitati-sanitare-31-decembrie-2016, read 2026-12-03).
    private const string Alba = """
        01|judeţul A L B A|populaţia la 1 ianuarie 2016
        ||333450
        Nr. crt.|UNITATE|PATURI ÎN SPITALE FĂRĂ ÎNSOŢI-TORI
        |A|1
        |TOTAL JUDEŢ|2049
        |la %0 locuitori|6.144849302744039
        1|U.SPIT.JUD.DE URGENŢĂ ALBA-IULIA (A.L.)|758
        2|U.SPIT.ORĂŞENESC ABRUD (A.L.)|85
        """;

    private const string Bucharest = """
        42|MUNICIPIUL BUCUREŞTI|populaţia la 1 ianuarie 2016
        ||1844312
        Nr. crt.|UNITATE|PATURI ÎN SPI-TALE FĂRĂ ÎNSOŢI-TORI
        |A|1
        |TOTAL JUDEŢ|16989
        |la %0 locuitori|9.211565071419587
        1|SPIT.CLINIC "SF.MARIA" BUCUREŞTI (AL)|290
        """;

    [Fact]
    public void Reads_the_county_total_and_checks_the_spaced_title_against_the_resource_name()
    {
        var context = CountyFixtures.Context();

        var alba = HospitalBedsCountyBuilder.ParseCountyFile(CountyFixtures.Rows(Alba), Name + "Alba", "2016", context);
        var bucharest = HospitalBedsCountyBuilder.ParseCountyFile(CountyFixtures.Rows(Bucharest), Name + "Municipiul Bucuresti", "2016", context);
        var wrong = HospitalBedsCountyBuilder.ParseCountyFile(CountyFixtures.Rows(Alba), Name + "Caras Severin", "2016", context);

        Assert.Equal(2049, CountyFixtures.Value(alba, "hospital_beds", "RO121", "2016"));
        Assert.Equal(16989, CountyFixtures.Value(bucharest, "hospital_beds", "RO321", "2016"));
        Assert.Empty(wrong);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged && i.Message.Contains("not Caraș-Severin", StringComparison.Ordinal));
        Assert.Equal(HospitalBedsCountyBuilder.HospitalFile.CountyFile, HospitalBedsCountyBuilder.KindOf(new CkanResource(Name + "Alba", "XLS", "https://data.gov.ro/dataset/x/resource/y/download/alba.xls", null)));
        Assert.Equal("2016", HospitalBedsCountyBuilder.ListPeriodOf(Name + "Alba"));
    }
}
