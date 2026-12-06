using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Census;
using Locatrix.Domain.Build;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Ins.Census;

public class CensusDwellingsTests
{
    // Real rows of INS's RPL2021 table 7.12 (RPL2021_Tabel-7.12.xlsx, revised file uploaded 2026-02, read 2026-12-02), as
    // the .xlsx reader returns them; cells separated by '|'.
    private const string Header = """
        |||||||||||
        7.12.  CLADIRI, LOCUINTE, CAMERE DE LOCUIT SI SUPRAFATA CAMERELOR DE LOCUIT, PE JUDETE, MUNICIPII, ORASE, COMUNE, LA 1 DECEMBRIE 2021||||||||||
        |||||||||||
        JUDET MUNICIPIU, ORAS, COMUNA|CLADIRI          ||LOCUINTE CONVENTIONALE||N U M A R UL C A M E R E L O R|||S U P R A F A T A   C A M E R E L O R  (mp)||
        | TOTAL|Din care:                                     Cladiri cu locuinte conventionale| TOTAL|Din care: Locuinte conventionale ocupate|TOTAL|Camere de locuit|Camere utilizate numai in scopuri profesionale, comerciale etc.|TOTAL|Suprafata camerelor de locuit  |Suprafata camerelor utilizate numai in scopuri profesionale, comerciale etc.
        A|1|2|3|4|5|6|7|8|9|10
        """;

    private const string Blank = "|||||||||||";
    private const string Romania = "ROMÂNIA|5496582|5489632|9929935|7396059|30074763|29857928|216835|503321851|499689388|3632463";
    private const string Alba = "ALBA|108774|108652|172575|124796|511368|507503|3865|8849174|8782999|66175";
    private const string AlbaIulia = "MUNICIPIUL ALBA IULIA|11438|11406|35793|25811|109820|108507|1313|2002124|1979921|22203";
    private const string Aiud = "MUNICIPIUL AIUD|5028|5018|11079|8044|30370|30044|326|548814|543789|5025";
    private const string Bucharest = """
        MUNICIPIUL BUCUREȘTI|108423|108113|1035803|817524|2809963|2779212|30751|47200092|46721389|478703
        BUCUREȘTI SECTORUL 1|25679|25601|136496|104097|426013|420273|5740|7122757|7027106|95651
        BUCUREȘTI SECTORUL 2|20474|20420|173012|142302|467302|461937|5365|7803008|7719284|83724
        BUCUREȘTI SECTORUL 3|15062|14969|219492|173508|571246|565094|6152|9438472|9342930|95542
        BUCUREȘTI SECTORUL 4|11753|11731|158929|128852|413131|408576|4555|6772893|6705060|67833
        BUCUREȘTI SECTORUL 5|23901|23883|134302|107017|376950|373730|3220|6192803|6142660|50143
        BUCUREȘTI SECTORUL 6|11554|11509|213572|161748|555321|549602|5719|9870159|9784349|85810
        """;

    private const string Footer = "        Sursa: INS, Recensământul populației și locuințelor din anul 2021, date definitive||||||||||";

    private static List<string[]> Rows(params string[] lines) =>
        lines.SelectMany(l => l.Split('\n')).Where(l => l.Length > 0).Select(l => l.Split('|')).ToList();

    private static double? Value(List<Observation> observations, string indicator, string geo) =>
        observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;

    [Fact]
    public void Splits_counties_at_the_row_before_an_empty_row_and_keeps_Bucharest_sectors_in_its_block()
    {
        // The last Alba locality runs straight into the Bucharest row, as Vrancea's last commune does in the source.
        var table = CensusDwellingsBuilder.Read(Rows(Header, Romania, Blank, Alba, Blank, AlbaIulia, Aiud, Bucharest, Footer));

        Assert.Equal("ROMÂNIA", table.National.Label);
        Assert.Equal(2, table.Blocks.Count);
        Assert.Equal("ALBA", table.Blocks[0].County.Label);
        Assert.Equal(["MUNICIPIUL ALBA IULIA", "MUNICIPIUL AIUD"], table.Blocks[0].Localities.Select(l => l.Label));
        Assert.Equal("MUNICIPIUL BUCUREȘTI", table.Blocks[1].County.Label);
        Assert.Equal(6, table.Blocks[1].Localities.Count);
        Assert.Equal(10, table.National.Values.Count);
    }

    [Fact]
    public void Reads_dashes_as_zero()
    {
        // DOȘTAT (Alba): no rooms or area used only for professional purposes.
        var table = CensusDwellingsBuilder.Read(Rows(Header, Romania, Blank, Alba, Blank, "DOȘTAT|460|460|500|366|1356|1356|-|21562|21562|-", Footer));

        Assert.Equal(0, table.Blocks[0].Localities[0].Values[6]);
        Assert.Equal(21562, table.Blocks[0].Localities[0].Values[8]);
    }

    [Fact]
    public void Rejects_a_table_whose_columns_changed()
    {
        var changed = Header.Replace("Camere de locuit", "Camere", StringComparison.Ordinal);
        Assert.Throws<InvalidDataException>(() => CensusDwellingsBuilder.Read(Rows(changed, Romania, Blank, Alba, Blank, AlbaIulia, Footer)));
    }

    [Fact]
    public void Publishes_INS_rows_for_places_counties_and_country_and_checks_the_sums()
    {
        var issues = new IssueLog();
        var observations = CensusDwellingsBuilder.Match(
            CensusDwellingsBuilder.Read(Rows(Header, Romania, Blank, Alba, Blank, AlbaIulia, Aiud, Bucharest, Footer)), TestGeography.Create(), issues);

        Assert.Equal(11406, Value(observations, "buildings_with_dwellings", "RO_1017"));
        Assert.Equal(35793, Value(observations, "conventional_dwellings", "RO_1017"));
        Assert.Equal(25811, Value(observations, "occupied_dwellings", "RO_1017"));
        Assert.Equal(108507, Value(observations, "living_rooms", "RO_1017"));
        Assert.Equal(1979921, Value(observations, "living_floor_area", "RO_1017"));
        Assert.Equal(172575, Value(observations, "conventional_dwellings", "RO121"));
        Assert.Equal(9929935, Value(observations, "conventional_dwellings", "RO"));
        Assert.Equal(1035803, Value(observations, "conventional_dwellings", "RO321"));
        Assert.Equal(1035803, Value(observations, "conventional_dwellings", "RO_179132"));
        Assert.All(observations, o => Assert.Equal("2021", o.Period));

        // Bucharest's six sectors add up to the city row; Alba's two localities here do not add up to Alba (78 UATs).
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("București", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("Alba column", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "geo.single_uat_county" && i.Message.Contains("6 sector rows", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("SECTORUL", StringComparison.Ordinal));
    }

    [Fact]
    public void Reports_a_row_whose_parts_exceed_or_do_not_add_up_to_its_totals()
    {
        var issues = new IssueLog();
        // Alba Iulia with 5 rooms more in column 5 than columns 6 + 7 give: made up to test the check.
        CensusDwellingsBuilder.Match(
            CensusDwellingsBuilder.Read(Rows(Header, Romania, Blank, Alba, Blank, "MUNICIPIUL ALBA IULIA|11438|11406|35793|25811|109825|108507|1313|2002124|1979921|22203", Footer)),
            TestGeography.Create(), issues);

        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("columns 6 + 7", StringComparison.Ordinal));
    }
}
