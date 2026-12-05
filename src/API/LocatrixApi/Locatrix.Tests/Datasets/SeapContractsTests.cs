using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Tests.Countries;

namespace Locatrix.Tests.Datasets;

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

public class SeapContractsReaderTests
{
    // The header rows of the layouts (2022 T1 / 2025 / 2026 xlsx and ods; 2022 T2 xls; 2023 T3 csv '|'; 2024 T1 xls; 2023 T4
    // csv; 2022 T4 xls with "conractanta"),
    // read 2026-12-04, cut after the fields Locatrix reads.
    [Theory]
    [InlineData("Autoritate contractanta|CUI autoritate contractanta|Tip anunt|Tip procedura|Numar anunt initiere|Data publicare|Tip legislatie|Tip incheiere contract|Tip contract|Tip criterii de atribuire|Cod CPV|Denumire CPV|Numar lot|Numar anunt atribuire|Data publicare|Data contract|Numar contract|Incheiat prin|Valoare contract (RON)|Ofertant castigator|CUI ofertant castigator", 1, 13, 15, 18, 17)]
    [InlineData("CASTIGATOR|CASTIGATOR_CUI|CASTIGATOR_TARA|CASTIGAOR_LOCALITATE|CASTIGATOR_ADRESA|TIP_ANUNT|TIP_CONTRACT|TIP_PROCEDURA|AUTORITATE_CONTRACTANTA|AUTORITATE_CONTRACTANTA_CUI|TIP_AUTORITATE|TIP__ACTIVITATE_AUTORITATE|NUMAR_ANUNT_ATRIBUIRE|DATA_ANUNT_ATRIBUIRE|TIP_INCHEIERE_CONTRACT|MODALITATE_CONTRACTARE|TIP_CRITERII_ATRIBUIRE|CU_LICITATIE_ELECTRONICA|NUMAR_OFERTE|SUBCONTRACTAT|NUMAR_CONTRACT|DATA_CONTRACT|TITLU_CONTRACT|VALOARE_CONTRACT_RON", 9, 12, 21, 23, 15)]
    [InlineData("DENUMIRE_AC|CUI_AC|TIP_AUTORITATE|TIP__ACTIVITATE_AUTORITATE|TIP_ANUNT|TIP_PROCEDURA|TIP_LESIGLATIE|TIP_INCHEIERE_CONTRACT|TIP_CONTRACT|MODALITATE_DESFASURARE|CU_LICITATIE_ELECTRONICA|TIP_CRITERII_ATRIBUIRE|CPV_CODE|DENUMIRE_CPV|NUMAR_ANUNT_AI|DATA_PUBLICARE_AI|NUMAR_LOT|NUMAR_ANUNT_ATRIBUIRE|DATA_ANUNT_ATRIBUIRE|DATA_CONTRACT|NUMAR_CONTRACT|INCHEIAT_PRIN|VALOARE_CONTRACT_RON|OFERTANT|CUI_OF", 1, 17, 19, 22, 21)]
    [InlineData("Autoritate contractanta|CUI|Tip autoritate|Tip activitate|Tip anunt|Tip procedura|Tip legislatie|Tip incheiere contract|Tip contract|Modalitate de desfasurare|Cu licitatie electronica?|Tip criteriu de atribuire|Cod CPV|Denumire CPV|Numar anunt initiere|Data publicare|Numar lot|Numar anunt atribuire|Data publicare|Data contract|Numar contract|Incheiar prin |Valoare contract (RON)|Ofertant|CUI ofertant|Oras|Tara", 1, 17, 19, 22, 21)]
    [InlineData("Autoritate contractanta|CUI autoritate contractanta|Tip autoritate|Tip activitate|Tip anunt|Tip procedura|Tip legislatie|Tip incheiere contract|Tip contract|Modalitate de desfasurare|Licitatie electronica?|Criterii de atribuire|Cod CPV|Denumire CPV|Numar anunt initiere|Data publicare anunt initiere|Numar lot|Numar anunt atribuire|Data publicare anunt atribuire|Data publicare contract|Numar contract|Incheiat prin|Valoare contract (RON)|Ofertant castigator|CUI ofertant castigator", 1, 17, 19, 22, 21)]
    [InlineData("Catigator|CUI castigator|Tara castigator|Localitate castigator|Adresa castigator|Tip anunt|Tip contract|Tip procedura|Autoritate contractanta|CUI autoritate conractanta|Tip autoritate contractanta|Tip activitate autoritate contractanta|Numar anunt atribuire|Data anunt atribuire|Tip incheiere contract|Modalitate contractare|Tip criteriu de atribuire|Cu licitatie electronica?|Numar oferte|Cu subcontractare?|Numar contract|Data contract|Denumire contract|Valoare contract (RON)", 9, 12, 21, 23, 15)]
    [InlineData("Autoritate contractanta|CUI autoritate contractanta|Tip autoritate contractanta|Tip activitate autoritate contractanta|Tip anunt|Tip procedura|Tip legislatie|Tip inchiere contract|Tip contract|Modalitate de desfasurare|Cu licitatie electronica?|Tip criteriu de atribuire|Cod CPV|Denumire CPV|Numar anunt initiere|Data anunt initiere|Numar lot|Numar anunt atribuire|Data anunt atribuire|Data contract|Numar contract|Incheiat prin |Valoare atribuita (RON)|Ofertant castigator", 1, 17, 19, 22, 21)]
    public void Finds_the_columns_of_every_layout(string header, int cui, int notice, int date, int value, int kind)
    {
        var cols = SeapContractsReader.FindColumns(header.Split('|'))!;

        Assert.Equal((cui, notice, date, value, kind), (cols.Cui, cols.Notice, cols.Date, cols.Value, cols.Kind));
    }

    [Fact]
    public void A_data_row_is_not_a_header_and_a_repeated_header_row_is_skipped()
    {
        var header = "Autoritate contractanta|CUI autoritate contractanta|Tip anunt|Numar anunt atribuire|Data contract|Numar contract|Incheiat prin|Valoare contract (RON)".Split('|');
        var cols = SeapContractsReader.FindColumns(header)!;

        Assert.Null(SeapContractsReader.FindColumns("SOCIETATEA X|30859649|Anunt de atribuire|SCNA1122206|45831|APF 495|Fara acord cadru|143472".Split('|')));
        Assert.Null(SeapContractsReader.ReadRow(cols, header));
    }

    [Fact]
    public void Reads_a_real_row_without_the_winner()
    {
        // 2025 T3 (datagov-contracte-tiii-2025.xlsx): a subsequent contract of Sector 4's framework agreement CAN1102927.
        var cols = SeapContractsReader.FindColumns("Autoritate contractanta|CUI autoritate contractanta|Tip anunt|Tip procedura|Numar anunt initiere|Data publicare|Tip legislatie|Tip incheiere contract|Tip contract|Tip criterii de atribuire|Cod CPV|Denumire CPV|Numar lot|Numar anunt atribuire|Data publicare|Data contract|Numar contract|Incheiat prin|Valoare contract (RON)|Ofertant castigator|CUI ofertant castigator".Split('|'))!;
        var row = SeapContractsReader.ReadRow(cols, "SECTOR 4 (PRIMARIA SECTORULUI 4 BUCURESTI)|4283392|Anunt de atribuire|Licitatie deschisa|CN1048295|44849.62|Legea nr. 98/23.05.2016|Incheierea unui acord-cadru|Lucrari|Pretul cel mai scazut|45233142-6|Lucrari de reparare a drumurilor (Rev.2)|1|CAN1102927|45898.70|45190|609|Cu acord cadru subsecvent|3445451|CONSTRUCTII ERBASU|RO 1234567".Split('|'))!;

        Assert.Equal(("4283392", "CAN1102927", "609", "45190", 3445451.0, SeapContractKind.Subsequent, false),
            (row.Cui, row.Notice, row.Number, row.DateText, row.Value, row.Kind, row.Concession));
        Assert.Equal(new DateOnly(2023, 9, 21), SeapContractsReader.ParseDate(row.DateText, SeapContractsReader.SlashOrder.MonthFirst));
    }

    [Theory]
    [InlineData("143472", 143472.0)]
    [InlineData("242358973.61", 242358973.61)]
    [InlineData("417,185", 417185.0)]
    [InlineData("1,311,589", 1311589.0)]
    [InlineData("1.234,5", 1234.5)]
    [InlineData("12,5", 12.5)]
    [InlineData("", null)]
    [InlineData("n/a", null)]
    public void Parses_values(string text, double? value)
    {
        Assert.Equal(value, SeapContractsReader.ParseValue(text));
    }

    [Theory]
    [InlineData("45831", "2025-06-23")]
    [InlineData("45799.255972222221", "2025-05-22")]
    [InlineData("03/22/2022", "2022-03-22")]
    [InlineData("12/11/2023 00:00:00", "2023-12-11")]
    [InlineData("3/29/2023", "2023-03-29")]
    [InlineData("7/1/2023 11:00:37 AM", "2023-07-01")]
    [InlineData("2023-12-11", "2023-12-11")]
    [InlineData("20.03.2026", "2026-03-20")]
    [InlineData("", null)]
    public void Parses_month_first_dates(string text, string? date)
    {
        Assert.Equal(date, SeapContractsReader.ParseDate(text, SeapContractsReader.SlashOrder.MonthFirst)?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));
    }

    [Fact]
    public void Finds_the_day_first_file_by_its_dates()
    {
        // 2026 T2 (datagov-raport-contracte_tii.ods) writes "20/03/2026"; the other files "03/22/2022".
        Assert.Equal(SeapContractsReader.SlashOrder.DayFirst, SeapContractsReader.OrderOf(["01/04/2026", "20/03/2026"]));
        Assert.Equal(SeapContractsReader.SlashOrder.MonthFirst, SeapContractsReader.OrderOf(["03/22/2022", "04/01/2022", "45831"]));
        Assert.Null(SeapContractsReader.OrderOf(["20/03/2026", "03/22/2022"]));
        Assert.Equal(new DateOnly(2026, 3, 20), SeapContractsReader.ParseDate("20/03/2026", SeapContractsReader.SlashOrder.DayFirst));
    }

    [Theory]
    [InlineData("Contracte 2022 - T1", 1)]
    [InlineData(" Contracte 2022 T2 ", 2)]
    [InlineData("Contracte publicate T III 2023", 3)]
    [InlineData("Contracte publicate TII 2023", 2)]
    [InlineData("Contracte T IV", 4)]
    [InlineData("contracte-t_iv_2025.xlsx", 4)]
    [InlineData("raport-contracte-tiii.xlsx", null)]
    [InlineData("Contracte TIII 2026", 3)]
    public void Reads_the_quarter_from_a_resource_name(string name, int? quarter)
    {
        Assert.Equal(quarter, SeapContractsReader.Quarter(name));
    }

    [Fact]
    public void Picks_one_contracts_file_per_quarter_preferring_csv_and_skips_amendments()
    {
        // The resources of achizitii-publice-2023 (package_show, 2026-12-04), names and file names as listed.
        CkanResource R(string name, string file) => new(name, null, $"https://data.gov.ro/dataset/p/resource/r/download/{file}", null);
        var package = new CkanPackage("achizitii-publice-2023", "Achiziții publice 2023", "CC-BY-4.0", null,
        [
            R("Contracte publicate T 1 - 2023", "raport-contracte-publicate-t1-2023.xls"),
            R("Date din modificare contract T 1 - 2023", "raport-date-din-modificare-contract-t1-2023.xlsx"),
            R("Contracte publicate T III 2023", "datagov-raport-contracte-publicate-t-iii-2023.csv"),
            R("Contracte publicate T III 2023", "datagov-raport-contracte-publicate-t-iii-2023.xls"),
            R("Achizitii directe T III 2023", "achizitii-directe-t-iii-2023.xls"),
        ]);

        var files = SeapContractsReader.ContractFiles(package);

        Assert.Equal([1, 3], files.Select(f => f.Quarter));
        Assert.EndsWith(".csv", files[1].Resource.Url, StringComparison.Ordinal);
    }
}

public class SeapContractTotalsTests
{
    private static SeapContractRow Row(string cui, string notice, string number, string date, double? value, SeapContractKind kind) =>
        new(cui, "authority", notice, number, date, value, kind, Concession: false);

    [Fact]
    public void A_later_file_replaces_a_contract_it_gives_again_with_its_revised_value_and_lots_of_one_file_add_up()
    {
        // Real case (Județul Alba, SCNA1121879, contract 25600 of 2025-08-20): 4,351,747 lei in 2025 T4, 4,298,770 in 2026 T2.
        var totals = new SeapContractTotals(MfPublicEntitiesTests.Directory(new IssueLog()));
        totals.AddFile(0,
        [
            Row("4562583", "SCNA1121879", "25600", "45889", 4_351_747, SeapContractKind.Subsequent),
            Row("4562583", "CAN9", "1", "45889", 100, SeapContractKind.Contract),
            Row("4562583", "CAN9", "1", "45889", 200, SeapContractKind.Contract),
        ], SeapContractsReader.SlashOrder.MonthFirst);
        totals.AddFile(1, [Row("4562583", "SCNA1121879", "25600", "20/08/2025", 4_298_770, SeapContractKind.Subsequent)], SeapContractsReader.SlashOrder.DayFirst);

        var observations = totals.Observations([2025], MatcherGeography.Create());

        Assert.Equal((1, 1), (totals.DuplicatesAcrossFiles, totals.Revised));
        Assert.Equal(4_298_770 + 300, CountyFixtures.Value(observations, "seap_contract_value_county_council", "RO121", "2025"));
        Assert.Equal(3, CountyFixtures.Value(observations, "seap_contracts_county_council", "RO121", "2025"));
    }

    [Fact]
    public void Counts_each_contract_once_leaves_framework_agreements_out_and_places_by_role()
    {
        var issues = new IssueLog();
        var totals = new SeapContractTotals(MfPublicEntitiesTests.Directory(new IssueLog()));
        // File 1: a framework agreement with two winners (one contract), a subsequent contract with two winners, a contract
        // of Ciugud's school and one of the county police (a national body). File 2 republishes the subsequent contract.
        totals.AddFile(0,
        [
            Row("4562516", "CAN1", "273", "05/02/2023", 4_468_746_393, SeapContractKind.FrameworkAgreement),
            Row("4562516", "CAN1", "273", "05/02/2023", 4_468_746_393, SeapContractKind.FrameworkAgreement),
            Row("4562516", "CAN1", "609", "09/21/2023", 3_445_451, SeapContractKind.Subsequent),
            Row("4562516", "CAN1", "609", "09/21/2023", 3_445_451, SeapContractKind.Subsequent),
            Row("12857518", "CAN2", "17", "45200", 1000, SeapContractKind.Contract),
            Row("4331058", "CAN3", "5", "03/01/2023", 500, SeapContractKind.Contract),
            Row("4562583", "CAN4", "8", "03/01/2023", 700, SeapContractKind.Contract),
            Row("99999999", "CAN5", "9", "03/01/2023", 300, SeapContractKind.Contract),
        ], SeapContractsReader.SlashOrder.MonthFirst);
        totals.AddFile(1, [Row("4562516", "CAN1", "609", "09/21/2023", 3_445_451, SeapContractKind.Subsequent)], SeapContractsReader.SlashOrder.MonthFirst);

        Assert.Equal((9, 2, 1), (totals.Rows, totals.DuplicatesInFile, totals.DuplicatesAcrossFiles));
        Assert.Equal(1, totals.LeftOut["framework agreement (a ceiling, not a contract)"].Count);
        Assert.Equal((3_445_451 + 1000 + 500 + 700 + 300.0, 5), totals.ByYear[2023]);

        var geography = MatcherGeography.Create();
        var observations = totals.Observations([2023], geography);
        Assert.Equal(3_446_451, CountyFixtures.Value(observations, "seap_contract_value_local", "RO_1071", "2023"));
        Assert.Equal(3_445_451, CountyFixtures.Value(observations, "seap_contract_value_town_hall", "RO_1071", "2023"));
        Assert.Equal(1000, CountyFixtures.Value(observations, "seap_contract_value_institutions", "RO_1071", "2023"));
        Assert.Equal(2, CountyFixtures.Value(observations, "seap_contracts_local", "RO_1071", "2023"));
        Assert.Equal(0, CountyFixtures.Value(observations, "seap_contract_value_local", "RO_1936", "2023"));
        Assert.Equal(3_446_451, CountyFixtures.Value(observations, "seap_contract_value_local", "RO121", "2023"));
        Assert.Equal(700, CountyFixtures.Value(observations, "seap_contract_value_county_council", "RO121", "2023"));
        Assert.Equal(0, CountyFixtures.Value(observations, "seap_contract_value_county_council", "RO322", "2023"));
        Assert.Equal(3_446_451, CountyFixtures.Value(observations, "seap_contract_value_local", "RO", "2023"));

        totals.Report(issues, [2023], "test");
        var year = Assert.Single(issues.Issues, i => i.Code == "seap.year");
        Assert.Contains("national or other body 1 (500 lei)", year.Message, StringComparison.Ordinal);
        Assert.Contains("CUI not in the MF list 1 (300 lei)", year.Message, StringComparison.Ordinal);
    }
}
