using Locatrix.BusinessLogic.Countries.RO.Sources.Seap;
using Locatrix.BusinessLogic.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Seap;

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
