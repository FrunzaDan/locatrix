using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mf;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Mf;

public class AnafIdentificationTests
{
    // Real rows of date_identificare_platitori_2026_a_actualizat_iulie.txt (read 2026-12-09) with the name, street,
    // number, phone, fax, trade-register number, authorisation, postcode and address details replaced by X: a Bucharest
    // firm in sector 5, a firm in Zlatna, one in Eforie Nord (a locality of Eforie), one in Dumbrava (a village of three
    // Alba UATs: ambiguous), a sole trader (PF) in Limba (a village of Ciugud), and a row cut short.
    private const string File = """
        COD_FISCAL^DENUMIRE^COD_FISCAL_PARINTE^TIP_UNITATE^TIP_CONTRIB^LOCALITATE^STRADA^NR^DATA_INREGISTRARE^DATA_PRELUCRARE^FAX^SECTOR^TELEFON^JUDET_COMERT^NR_COMERT^AN_COMERT^ACT_AUTORIZARE^TVA^DATA_RADIERE^COD_POSTAL^DATA_STARE^STARE^JUDET^IMP100^IMP120^IMP130^IMP160^ACCIZE200^CONT410^CONT412^CONT416^CONT420^CONT423^CONT430^CONT432^IMP439^IMP451^IMP461^IMP473^IMP474^CONT480^IMP500^IMP602^IMP611^IMP625^IMP632^IMP633^IMP634^IMP701^IMP710^IMP711^IMP712^IMP713^IMP755^IMP756^IMP940^DETALII_ADRESA^BLOC^SCARA^ETAJ^AP
        41191^X^^Sediu central^PJ^Bucureşti^X^X^22.01.2026 16:53:15^22.01.2026 16:53:15^^5^X^J40^X^1992^^DA^^X^19.11.2007^INREGISTRAT^MUNICIPIUL BUCUREŞTI^DA ^NU ^NU ^NU ^NU ^NU ^DA ^NU ^NU ^NU ^NU ^DA ^NU ^NU ^NU ^NU ^NU ^DA ^NU ^DA ^NU ^NU ^NU ^NU ^NU ^NU ^   ^NU ^NU ^NU ^NU ^NU ^NU ^^X^X^X^X^
        1773152^X^^Sediu central^PJ^Zlatna^X^X^25.09.2025^25.09.2025 11:15:36^X^^X^^^^X^NU^^X^30.11.1992^INREGISTRAT^ALBA^DA ^NU ^NU ^NU ^NU ^NU ^DA ^NU ^NU ^NU ^NU ^DA ^NU ^NU ^NU ^NU ^NU ^DA ^NU ^DA ^NU ^NU ^NU ^NU ^NU ^NU ^   ^NU ^NU ^NU ^NU ^NU ^NU ^^^^^^
        1898547^X^^Sediu central^PJ^Eforie Nord^X^X^27.03.2023 10:13:01^14.08.2025 9:09:45^^^X^J13^X^1992^^NU^^X^09.11.1992^INREGISTRAT^CONSTANŢA^DA ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^   ^NU ^NU ^NU ^NU ^NU ^NU ^X^^^^^
        28603036^X^^Sediu central^PJ^Dumbrava^X^X^29.10.2025^30.10.2025 13:02:52^^^^^^^X^NU^^X^08.06.2011^INREGISTRAT^ALBA^DA ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^   ^NU ^NU ^NU ^NU ^NU ^NU ^^^^^^
        30781124^X^^Sediu central^PF^Limba^X^X^28.03.2023^31.03.2023 11:00:09^^^X^F01^X^2012^^NU^31.12.2024^X^12.10.2012^INREGISTRAT^ALBA^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^NU ^   ^NU ^NU ^NU ^NU ^NU ^NU ^^^^^^
        30781125^X^^Sediu central^PF^Limba
        """;

    [Fact]
    public void Keeps_only_the_seat_dates_and_flags()
    {
        var bad = new List<string>();
        var rows = AnafIdentification.Read(new StringReader(File), bad.Add).ToList();
        Assert.Equal(5, rows.Count);
        Assert.Single(bad);
        Assert.Equal(new AnafTaxpayer(41191, "Sediu central", "PJ", "Bucureşti", "5", "MUNICIPIUL BUCUREŞTI", "22.01.2026 16:53:15", "", "INREGISTRAT", true), rows[0]);
        Assert.Equal("31.12.2024", rows[4].Deregistered);
        Assert.Equal(2024, AnafIdentification.YearOf(rows[4].Deregistered));
        Assert.Equal(2026, AnafIdentification.YearOf("21.01.2026 8:19:39"));
        Assert.Null(AnafIdentification.YearOf(""));
    }

    [Fact]
    public void Places_seats_in_uats_villages_and_sectors_and_counties_only_when_ambiguous()
    {
        var (geography, localities) = MatcherGeography.WithLocalities();
        var seats = new AnafSeats(geography, localities);
        seats.AddAll(AnafIdentification.Read(new StringReader(File)));
        Assert.Equal("RO_179132", seats.SeatOf(41191, out _));
        Assert.Equal("RO_1936", seats.SeatOf(1773152, out _));
        Assert.Equal("RO_60455", seats.SeatOf(1898547, out _));
        Assert.Equal("RO121", seats.SeatOf(28603036, out var listed));
        Assert.True(listed);
        Assert.Equal("RO_1071", seats.SeatOf(30781124, out _));
        Assert.Null(seats.SeatOf(999, out listed));
        Assert.False(listed);
        Assert.Equal((4, 1, 0), seats.Placed);
        Assert.Equal(1, seats.Tally.Count(UatMatchKind.Ambiguous));
        Assert.Equal(1, seats.DeregisteredByYear[2024]);
    }

    [Fact]
    public void Reads_the_2021_layout_by_its_lower_case_names()
    {
        // The header and a real row of informatii_fiscale18-06-2021.csv (read 2026-12-09), name, street, number and postcode replaced.
        const string Csv = """"
            "cod_fiscal","nume","loc","str","nr","di","dp","fax","sect","tel","jud_com","nr_com","an_com","act_aut","tva","sfarsit","cp","data_stare","stare","judet","imp_100","imp_120","imp_200","imp_410","imp_416","imp_420","imp_423","imp_430","imp_439","imp_500","imp_602","imp_701","imp_710","imp_755","imp_756","bilanturi","imp_412","imp_480","imp_432","detalii_adresa","bloc","scara","etaj","ap"
            "23697510","X, ""Y""","Bumbeşti-Jiu","X","X","01 Iulie      2011","01 Iulie      2011","","","","-","-","-","-","NU","null","X","10 Aprilie    2008","INREGISTRAT","GORJ","NU","NU","NU","NU","NU","NU","NU","NU","NU","NU","NU","NU","NU","NU","NU"," ","NU","NU","NU","","","","",""
            """";
        var row = Assert.Single(AnafIdentification.Read(new StringReader(Csv)));
        Assert.Equal(new AnafTaxpayer(23697510, "", "", "Bumbeşti-Jiu", "", "GORJ", "01 Iulie      2011", "", "INREGISTRAT", false), row);
    }
}
