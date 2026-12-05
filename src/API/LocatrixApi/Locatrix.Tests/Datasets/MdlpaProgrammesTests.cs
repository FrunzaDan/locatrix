using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;

namespace Locatrix.Tests.Datasets;

public class MdlpaAllocationListTests
{
    // Real rows of MDLPA's full Anghel Saligny list (lista-completa-obiective-investitii-finantate-programul-national-de-
    // investitii-anghel-saligny.xlsx, sheet ALBA, read 2026-12-04): title, header, the county total, a town not in the test
    // geography, Aiud, the county council, Alba Iulia (two names with a leading space). The total is the whole county's.
    private const string SalignyAlba = """
        |||||
        LISTA|||||
        obiectivelor de investiții finanțate prin Programul național de investiții „Anghel Saligny”|||||
        |||||
        Nr. crt.|ID|Tip U.A.T.|U.A.T.|Denumire obiectiv de investiții|Sume alocate de la bugetul de stat 2022-2028 (lei)
        Total județ Alba|||||1173006842.28
        1|993|oraș|Abrud|Modernizare străzi în Oraşul Abrud, judeţul Alba|9667867.48
        2|3152|municipiu |Aiud|Modernizare drumuri de legătură la DJ 107I - Transalpina de Apuseni-Municipiul Aiud – Partea de Sud|9002711.54
        3|12756|municipiu |Aiud|Modernizare drumuri de legătură la DJ 107I - Transalpina de Apuseni- Municipiul Aiud – Partea de Nord|9997288.46
        4|12987|județ|Consiliul Județean Alba|Modernizare şi reabilitare sectoare drumuri judeţene din judeţul Alba |137097206.51
        5|6445|municipiu |Alba Iulia|Extindere rețea apă și canalizare zona Emil Racoviță|13979968.19
        6|7593|municipiu | Alba Iulia|Modernizare străzi zone de dezvoltare municipiul Alba Iulia lot 3|18235446.090000004
        7|10580|municipiu | Alba Iulia| Rețea de canalizare pluvială din localitatea Miceşti, municipiul Alba Iulia|3837322.87
        """;

    // Real rows of the same file's BUCUREȘTI sheet: no type column, sectors as UATs.
    private const string SalignyBucharest = """
        ||||
        LISTA||||
        Nr. crt.|ID|U.A.T.|Denumire obiectiv de investiții|Sume alocate de la bugetul de stat 2022-2028 (lei)
        Total București||||138737592.97000003
        1|6673|București Sector 1|Extindere reţele publice de apă şi canalizare pe străzi ale Sectorului 1 al Municipiului Bucureşti|32984376.19
        2|10216|București Sector 2|Reabilitare sistem rutier Strada Litovoi Voievod, Sector 2, Municipiul București|1148615.84
        """;

    // Real rows of the PNDL I list at 01.10.2018 (lista-obiective-pndl-20152019-4.xls, sheet AB): the county in the title,
    // "TOTAL" in the first column (the whole county's), the county council written as "Județul … prin Consiliul Județean …".
    private const string PndlAlba = """
        |||
        JUDEȚUL ALBA|||lei
        Nr. crt.|Denumirea unității administrativ-teritoriale|Denumirea obiectivului de investiții|Alocații de la bugetul de stat 2015-2019
        TOTAL|||257126198.3029999
        5|Aiud|Canalizare ape pluviale Cartier Gh. Doja în municipiul Aiud|4215053.46
        44|Județul Alba prin Consiliul Judeţean Alba|Reabilitare şi refuncţionalizare Muzeul Naţional al Unirii şi Sala Unirii Alba Iulia-Sala Unirii|9965000
        """;

    [Fact]
    public void Reads_a_county_sheet_of_the_saligny_list_by_its_header()
    {
        var sheet = MdlpaFiles.ReadListSheet("ALBA", CountyFixtures.Rows(SalignyAlba))!;

        Assert.Equal("ALBA", sheet.CountyLabel);
        Assert.Equal(7, sheet.Rows.Count);
        Assert.Equal(1173006842.28, sheet.Total);
        Assert.Equal("județ", sheet.Rows[3].Type);
        Assert.Equal("Alba Iulia", sheet.Rows[5].Name);
    }

    [Fact]
    public void Places_objectives_on_uats_and_county_councils_and_reports_the_rest_with_their_lei()
    {
        var context = CountyFixtures.Context();
        var ledger = new MdlpaLedger(context);
        var sheets = new[] { SalignyAlba, SalignyBucharest }.Select((s, i) => MdlpaFiles.ReadListSheet(i == 0 ? "ALBA" : "BUCUREȘTI", CountyFixtures.Rows(s))!).ToList();

        var tally = MdlpaAllocationLists.Place(context, ledger, sheets, "2022-11", MdlpaSalignyAllocationsBuilder.Indicators, "Anghel Saligny list");
        ledger.ReportUnplaced("Anghel Saligny list");
        var observations = MdlpaAllocationLists.Observations(ledger, MdlpaSalignyAllocationsBuilder.Indicators);

        Assert.Equal(36052737.15, CountyFixtures.Value(observations, "saligny_allocated", "RO_1017", "2022-11"));
        Assert.Equal(3, CountyFixtures.Value(observations, "saligny_objectives", "RO_1017", "2022-11"));
        Assert.Equal(19000000, CountyFixtures.Value(observations, "saligny_allocated", "RO_1213", "2022-11"));
        Assert.Equal(34132992.03, CountyFixtures.Value(observations, "saligny_allocated", "RO_179132", "2022-11"));
        Assert.Equal(55052737.15, CountyFixtures.Value(observations, "saligny_allocated", "RO121", "2022-11"));
        Assert.Equal(137097206.51, CountyFixtures.Value(observations, "saligny_allocated_county_council", "RO121", "2022-11"));
        Assert.Equal(1, CountyFixtures.Value(observations, "saligny_objectives_county_council", "RO", "2022-11"));
        Assert.Equal(89185729.18, CountyFixtures.Value(observations, "saligny_allocated", "RO", "2022-11"));

        // Placed + county councils + reported = the rows' total.
        Assert.Equal(9, tally.Rows);
        Assert.Equal(9667867.48, tally.ReportedLei, 2);
        Assert.Equal(tally.Lei, tally.UatLei + tally.CouncilLei + tally.ReportedLei, 2);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("'Abrud'", StringComparison.Ordinal) && i.Message.Contains("9,667,867.48", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueOutOfRange && i.Message.Contains("ALBA", StringComparison.Ordinal));
    }

    [Fact]
    public void Reads_a_pndl_sheet_with_the_county_in_its_title_and_the_council_as_judetul()
    {
        var context = CountyFixtures.Context();
        var ledger = new MdlpaLedger(context);
        var sheet = MdlpaFiles.ReadListSheet("AB", CountyFixtures.Rows(PndlAlba))!;

        MdlpaAllocationLists.Place(context, ledger, [sheet], "2018-10", MdlpaPndlAllocationsBuilder.Pndl1, "PNDL I list");
        var observations = MdlpaAllocationLists.Observations(ledger, MdlpaPndlAllocationsBuilder.Pndl1);

        Assert.Equal("ALBA", sheet.CountyLabel);
        Assert.Equal(257126198.3029999, sheet.Total);
        Assert.Equal(4215053.46, CountyFixtures.Value(observations, "pndl1_allocated", "RO_1213", "2018-10"));
        Assert.Equal(9965000, CountyFixtures.Value(observations, "pndl1_allocated_county_council", "RO121", "2018-10"));
        Assert.Null(CountyFixtures.Value(observations, "pndl1_allocated", "RO_1017", "2018-10"));
    }

    [Theory]
    [InlineData("A.D.I. \"Zona Metropolitana Sibiu\" prin lider comuna Șelimbăr", "A.D.I.", MdlpaBeneficiaryKind.Other)]
    [InlineData("Parteneriat Județul Bihor/Oradea  prin lider Consiliul Județean Bihor", "Parteneriat", MdlpaBeneficiaryKind.Other)]
    [InlineData("Tortoman lider ADI Valea Dropiei", "", MdlpaBeneficiaryKind.Other)]
    [InlineData("Asociaţia de Dezvoltare Intercomunitară DKSZ", "", MdlpaBeneficiaryKind.Other)]
    [InlineData("Consiliul Județean Alba", "județ", MdlpaBeneficiaryKind.CountyCouncil)]
    [InlineData("Județul Satu Mare", "", MdlpaBeneficiaryKind.CountyCouncil)]
    [InlineData("CJ SUCEAVA", "", MdlpaBeneficiaryKind.CountyCouncil)]
    [InlineData("JUDETUL BIHOR", "", MdlpaBeneficiaryKind.CountyCouncil)]
    [InlineData("CL ROSIA MONTANA", "", MdlpaBeneficiaryKind.Uat)]
    [InlineData("MUN ALBA IULIA", "", MdlpaBeneficiaryKind.Uat)]
    [InlineData("Valu lui Traian", "com.", MdlpaBeneficiaryKind.Uat)]
    public void Tells_uats_from_county_councils_and_associations(string name, string type, MdlpaBeneficiaryKind kind) =>
        Assert.Equal(kind, MdlpaFiles.Classify(name, type));

    [Theory]
    [InlineData("CL PETREU( FOST CL ABRAMUT)", "PETREU", "ABRAMUT")]
    [InlineData("UAT FALTICENI", "FALTICENI", null)]
    [InlineData("CL Mihai Bravu", "MIHAI BRAVU", null)]
    public void Strips_cl_and_uat_and_keeps_a_former_name(string beneficiary, string first, string? second)
    {
        var names = MdlpaFiles.NameCandidates(beneficiary);

        Assert.Equal(first, names[0]);
        if (second is not null)
        {
            Assert.Equal(second, names[1]);
        }
    }

    [Theory]
    [InlineData("Tîrgu Mureş", "Târgu Mureş")]
    [InlineData("SÎNTĂMĂRIA-ORLEA", "SÂNTĂMĂRIA-ORLEA")]
    [InlineData("Întorsura Buzăului", "Întorsura Buzăului")]
    public void Reads_the_old_spelling_with_i_inside_words(string name, string reformed) => Assert.Equal(reformed, MdlpaFiles.OldSpelling(name));

    [Fact]
    public void Tries_the_reformed_spelling_after_the_name_as_written() =>
        Assert.Equal(["ORAS HIRSOVA", "ORAS HARSOVA"], MdlpaFiles.NameCandidates("Oraş Hîrşova").Take(2));

    // Real beneficiaries of the PNDL and PNRR payment lists that the plain name does not match.
    [Theory]
    [InlineData("CL VINATORI", "VANATORI")]
    [InlineData("CL SINMIHAIU DE CIMPIE", "SANMIHAIU DE CAMPIE")]
    [InlineData("CL RIU SADULUI", "RAU SADULUI")]
    [InlineData("MUN.RM.VALCEA", "RAMNICU VALCEA")]
    [InlineData("ORAS TG.NEAMT", "TARGU NEAMT")]
    [InlineData("2020-08-23", "23 AUGUST")]
    [InlineData("2019-12-01", "1 DECEMBRIE")]
    [InlineData("Bâra", "BIRA")]
    [InlineData("Primaria Municipiului Bucuresti", "BUCURESTI")]
    [InlineData("CONS.LOCAL BRASOV", "BRASOV")]
    [InlineData("MUNICIPIU DEJ", "DEJ")]
    public void Tries_abbreviations_dates_and_spellings_without_diacritics(string beneficiary, string candidate) =>
        Assert.Contains(candidate, MdlpaFiles.NameCandidates(beneficiary));

    [Theory]
    [InlineData("București Sector 1", 1)]
    [InlineData("Sector 3, București", 3)]
    [InlineData("SECTOR 3", 3)]
    [InlineData("SECTORUL 5", 5)]
    [InlineData("Alba Iulia", null)]
    public void Reads_bucharest_sectors(string name, int? sector) => Assert.Equal(sector, MdlpaFiles.Sector(name));
}

public class MdlpaPaymentListTests
{
    // Real rows of "Plati PNDL decembrie 20.12.2019" (platipndl20122019.xlsx, read 2026-12-04): the 2019 layout (sum before
    // beneficiary), the county only on the first row of each block, a county council as "CJ CARAS", a Bucharest sector,
    // "MUN ALBA IULIA" and two communes the test geography does not have.
    private const string Pndl2019 = """
        MINISTERUL DEZVOLTARII REGIONALE SI ADMINISTRATIEI PUBLICE||||
        plăților PNDL efectuate în 20.12.2019||||
        TRANSFERURI||||
        Nr. crt|SUMA PLĂTITĂ|BENEFICIAR|OBIECTIV|DATA PLATII
        14|558594.54|MEHADICA|TRANSFERURI CF. O.U.G. 28/2013 CARAS SEVERIN|2019-12-20
        91|2260684.26|CJ CARAS||2019-12-20
        217|824710.4|SECTOR 3|TRANSFERURI CF. O.U.G. 28/2013 BUCURESTI|2019-12-20
        334|179146.44|CAMPENI|TRANSFERURI CF. O.U.G. 28/2013 ALBA|2019-12-20
        339|267869.05|MUN ALBA IULIA||2019-12-20
        """;

    // Real rows of "PNDL 17.11.2026" (17-noiembrie-2026.xlsx): the 2026 layout, a misspelt county, and the file's subtotals
    // of PNDL I and II (no row number).
    private const string Pndl2026 = """
        SITUAȚIA||||
        plăților PNDL efectuate în 17.11.2026||||
        Nr. crt.|Beneficiar|Suma|Explicaţii|Data
        1|CL ROSIA MONTANA|1345874.86|Transferuri cf. O.U.G. 28/2013 Alba|2026-11-17
        2|CL VADU MOTILOR|286762.75||2026-11-17
        52|CL VARTOAPE|1637066.86|Transferuri cf. O.U.G. 28/2013 Teeorman|2026-11-17
        |14 obiective PNDL I|10567860.37||
        |46 obiective PNDL II |33556580.23||
        """;

    // Real rows of "Plati PNRR 06.11.2023" (06.11.2023.xls, visible sheet): the component column.
    private const string Pnrr2023 = """
        |plăților PNRR efectuate în 06.11.2023||||
        Nr. crt.|Beneficiar|Suma|Explicaţii|Componenta|Data
        1|CL BUCERDEA GRANOASA|95000|TRANSFERURI PNRR CF. OUG 124/2021 Alba|C 10|2023-11-06
        2|CL ZLATNA|21792.47||C 10|2023-11-06
        """;

    // Real rows of "Plati Anghel Saligny 7 decembrie 2022" (7-decembrie-2022.xlsx), cut before the designer and builder
    // columns (never read): the transfer request and the sum transferred; the file's total row has no UAT.
    private const string Saligny2022 = """
        Nr. Crt.|Judet|UAT|Numar Anexa 4 Beneficiar|Data Anexa 4 Beneficiar|Nr. ANexa 4 MDLPA|Denumirea obiectivului de investiții cf Ordin|Nr MDLPA cerere finanțare|ID Proiect|Nr contract MDLPA|Data contract MDLPA|Valoarea totala a investitiei din DG|Valoarea de la bugetul de stat din DG|Valoarea solicitata ptr decontare
        2|BUZĂU|MURGEȘTI|1|2022-11-24|ASA4-38 / 24.11.2022 ora 15:39|Modernizare drumuri locale în comuna Murgești, județul Buzău|125275 / 18.10.2021 ora 9:28|1353|52|2022-10-26|11342363.71|8000000|2143937.84
        4|DÂMBOVIȚA|Județul DÂMBOVIȚA prin Consiliul Județean DÂMBOVIȚA|27784|2022-11-21|ASA4-28 / 21.11.2022 ora 08:35|Modernizare DJ 714 sector Bolboci - Contur lac Bolboci - Cheile Tătarului, km 24+366 - 29+900|128949 / 22.10.2021 ora 12:49|2034|5|2022-08-23|10980143.88|9832975.67|1099365.3
        |||||||||||||14728175.85
        """;

    private static readonly MdlpaPndlPaymentsBuilder Pndl = new();

    private static MdlpaPaymentFile File(int year, int month) => new(
        new CkanPackage("plati-pndl-decembrie-2019", "Plati PNDL decembrie 2019", "uk-ogl", null, []),
        new CkanResource("x", "XLSX", "https://data.gov.ro/x/platipndl20122019.xlsx", "2020-01-30"), SourceRegistry.MdlpaProgrammesOgl, year, month);

    private static List<Observation> Run(params string[] sheets)
    {
        var context = CountyFixtures.Context();
        var ledger = new MdlpaLedger(context);
        var keys = MdlpaSources.CountyKeys(context.Geography);
        var seen = new Dictionary<string, int>(StringComparer.Ordinal);
        var months = new HashSet<(int, int)>();
        foreach (var sheet in sheets)
        {
            var read = MdlpaFiles.ReadPaymentSheet("s", CountyFixtures.Rows(sheet), [.. keys.Keys])!;
            Pndl.Place(context, ledger, keys, read, File(2019, 12), "f.xlsx", new MdlpaTally(), seen, months);
        }

        return [.. ledger.Observations(Pndl.Paid.Id, Pndl.PaidCouncil.Id)];
    }

    [Fact]
    public void Carries_the_county_down_its_block_and_places_uats_councils_and_sectors()
    {
        var observations = Run(Pndl2019);

        Assert.Equal(267869.05, CountyFixtures.Value(observations, "pndl_paid", "RO_1017", "2019"));
        Assert.Equal(824710.4, CountyFixtures.Value(observations, "pndl_paid", "RO_179132", "2019"));
        Assert.Equal(2260684.26, CountyFixtures.Value(observations, "pndl_paid_county_council", "RO422", "2019"));
        Assert.Equal(1092579.45, CountyFixtures.Value(observations, "pndl_paid", "RO", "2019"));
    }

    [Fact]
    public void Counts_a_payment_repeated_in_an_overlapping_file_once()
    {
        var once = Run(Pndl2019);
        var twice = Run(Pndl2019, Pndl2019);

        Assert.Equal(CountyFixtures.Value(once, "pndl_paid", "RO", "2019"), CountyFixtures.Value(twice, "pndl_paid", "RO", "2019"));
    }

    [Fact]
    public void Keeps_subtotals_apart_and_marks_rows_under_an_unknown_county()
    {
        var sheet = MdlpaFiles.ReadPaymentSheet("17.11.2026", CountyFixtures.Rows(Pndl2026), ["ALBA", "BUCURESTI"])!;

        Assert.Equal(3, sheet.Rows.Count);
        Assert.Equal(["ALBA", "ALBA", ""], sheet.Rows.Select(r => r.CountyLabel));
        Assert.Equal(new DateOnly(2026, 11, 17), sheet.Rows[1].Date);
        Assert.Equal(2, sheet.Unnumbered);
        Assert.Equal(44124440.6, sheet.UnnumberedLei, 2);
        Assert.Equal(1, sheet.NoCounty);
        Assert.Equal("Transferuri cf. O.U.G. 28/2013 Teeorman", Assert.Single(sheet.UnknownExplanations));
    }

    // Real rows of "Plati PNRR 20.01.2023" (20_01.xlsx): the early layout, whose explanation names no county.
    private const string Pnrr2023NoCounty = """
        plăților PNRR efectuate în 20.01.2023||||
        Nr. crt.|Beneficiar|Suma|Explicaţii|Data
        1|SIBIU|1489502.77|Transferuri PNRR cf.  OUG 124/2021|2023-01-20
        4|CARANSEBES|10710|Transferuri PNRR cf.  OUG 124/2021|2023-01-20
        6|CJ BACAU|50240|Transferuri PNRR cf.  OUG 124/2021|2023-01-20
        """;

    [Fact]
    public void Places_a_payment_without_county_only_on_the_one_uat_or_council_of_its_name()
    {
        // The test geography plus the real SIRUTA 2026-S1 Caransebeș, Bacău and Sibiu (the county and its seat share the name).
        var test = CountyFixtures.Context().Geography;
        GeoEntity[] extra =
        [
            new("RO_51010", "RO", GeoLevels.Lau, "Municipiul Caransebeș", "RO422", new GeoCodes(Siruta: "51010", Lau: "RO_51010")),
            new("RO126", "RO", GeoLevels.Nuts3, "Sibiu", "RO", new GeoCodes(Siruta: "323", Nuts: "RO126", CountyCode: "32")),
            new("RO_143450", "RO", GeoLevels.Lau, "Municipiul Sibiu", "RO126", new GeoCodes(Siruta: "143450", Lau: "RO_143450")),
            new("RO211", "RO", GeoLevels.Nuts3, "Bacău", "RO", new GeoCodes(Siruta: "47", Nuts: "RO211", CountyCode: "4")),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", [.. test.Entities, .. extra], new Dictionary<string, string>(), RomanianGeoAliases.Create());
        var context = new BuildContext(null!, geography, new IssueLog());
        var ledger = new MdlpaLedger(context);
        var keys = MdlpaSources.CountyKeys(geography);
        var sheet = MdlpaFiles.ReadPaymentSheet("20.01.2023", CountyFixtures.Rows(Pnrr2023NoCounty), [.. keys.Keys])!;
        var tally = new MdlpaTally();

        Pndl.Place(context, ledger, keys, sheet, File(2023, 1), "20_01.xlsx", tally, [], []);
        var observations = ledger.Observations(Pndl.Paid.Id, Pndl.PaidCouncil.Id).ToList();

        Assert.Equal(3, sheet.NoCounty);
        Assert.Equal(10710, CountyFixtures.Value(observations, "pndl_paid", "RO_51010", "2023"));
        Assert.Null(CountyFixtures.Value(observations, "pndl_paid", "RO_143450", "2023"));
        Assert.Equal(50240, CountyFixtures.Value(observations, "pndl_paid_county_council", "RO211", "2023"));
        Assert.Equal(1, tally.UatRows);
        Assert.Equal(1, tally.CouncilRows);
        Assert.Equal(1, tally.ReportedRows);
        Assert.Equal(1489502.77, tally.ReportedLei, 2);
    }

    [Fact]
    public void Reads_the_misspelt_county_through_the_alias_list()
    {
        Assert.Equal("TEEORMAN", MdlpaFiles.CountyInText("Transferuri cf. O.U.G. 28/2013 Teeorman", ["TELEORMAN", "TEEORMAN"]));
        Assert.Equal("CARAS SEVERIN", MdlpaFiles.CountyInText("Transferuri cf. O.U.G. 28/2013 Caras-Severin", ["CARAS SEVERIN", "ALBA"]));
        Assert.Equal("DOLJ", MdlpaFiles.CountyInText("PNDL DOLJ(ob. Noi)", ["DOLJ"]));
    }

    [Fact]
    public void Reads_pnrr_rows_with_their_component_column()
    {
        var sheet = MdlpaFiles.ReadPaymentSheet("06.11.2023", CountyFixtures.Rows(Pnrr2023), ["ALBA"])!;

        Assert.Equal(2, sheet.Rows.Count);
        Assert.Equal(21792.47, sheet.Rows[1].Lei);
        Assert.Equal("ALBA", sheet.Rows[1].CountyLabel);
        Assert.Equal(2023, sheet.Rows[0].Date!.Value.Year);
    }

    [Fact]
    public void Reads_saligny_transfers_with_their_request_and_skips_the_total_row()
    {
        var sheet = MdlpaFiles.ReadPaymentSheet("Sheet1", CountyFixtures.Rows(Saligny2022), ["BUZAU"])!;

        Assert.Equal(2, sheet.Rows.Count);
        Assert.Equal("ASA4-38", sheet.Rows[0].RequestId);
        Assert.Equal(2143937.84, sheet.Rows[0].Lei);
        Assert.Equal("BUZĂU", sheet.Rows[0].CountyLabel);
        Assert.Equal("Județul DÂMBOVIȚA prin Consiliul Județean DÂMBOVIȚA", sheet.Rows[1].Beneficiary);
        Assert.Equal(1, sheet.Unnumbered);
        Assert.Equal(14728175.85, sheet.UnnumberedLei);
    }

    [Theory]
    [InlineData("20-martie-2025.xlsx", "Plati PNI Anghel Saligny, martie 2024", "2024-04-01", 2024, 3)]
    [InlineData("23-decembrie.xlsx", "Plati Anghel Saligny decembrie 2022", "2023-01-03", 2022, 12)]
    [InlineData("25_01.xlsx", "Plăți Anghel Saligny - ianuarie 2023", "2023-02-01", 2023, 1)]
    [InlineData("plati-anghel-saligny-5-februarie.xlsx", "Plati Anghel Saligny 5 februarie", "2024-02-15", 2024, 2)]
    [InlineData("06.11.2023.xls", "Plati PNRR nov 2023", "2023-12-06", 2023, 11)]
    [InlineData("17-noiembrie-2026.xlsx", "Plati Programul National de Dezvoltare Locala (PNDL)  (2026-prezent)", "2026-12-02", 2026, 11)]
    [InlineData("platipndl1318122019.xls", "Plati PNDL decembrie 2019", "2020-01-30", 2019, 12)]
    public void Dates_a_payment_file_by_its_name_title_and_upload(string file, string title, string uploaded, int year, int month)
    {
        var result = MdlpaFiles.FileMonth(file, title, DateOnly.Parse(uploaded, System.Globalization.CultureInfo.InvariantCulture))!.Value;

        Assert.Equal((year, month), (result.Year, result.Month));
        Assert.Equal(file.StartsWith("20-martie", StringComparison.Ordinal), result.Note is not null);
    }

    [Theory]
    [InlineData("PNDL decembrie 2025", true)]
    [InlineData("Plati PNDL_ martie 2026", true)]
    [InlineData("PNDL – stadiu implementare – 31 decembrie 2025", false)]
    [InlineData("Lista obiective de investitii si sume alocate prin PNDL I (2015-2019), la 01.10.2018", false)]
    [InlineData("PROGRAMUL NATIONAL DE DEZVOLTARE LOCALA", false)]
    public void Finds_payment_packages_by_title(string title, bool payments) => Assert.Equal(payments, Pndl.IsPaymentPackage(title));

    [Theory]
    [InlineData("Programul National de Investitii \"Anghel Saligny\" iulie 2023", true)]
    [InlineData("Programul National de Investitii Anghel Saligny", false)]
    [InlineData("Lista obiective investitii PNI Anghel Saligny gaze naturale la 2 iulie 2024", false)]
    public void Finds_saligny_payment_packages_by_title(string title, bool payments) =>
        Assert.Equal(payments, new MdlpaSalignyPaymentsBuilder().IsPaymentPackage(title));

    [Fact]
    public void Folds_the_files_money_lines_into_one_line_per_year_with_the_same_sums()
    {
        static MdlpaTally Tally(int uatRows, double uatLei, int councilRows, double councilLei, int reportedRows, double reportedLei, int duplicateRows = 0, double duplicateLei = 0) => new()
        {
            Rows = uatRows + councilRows + reportedRows,
            Lei = uatLei + councilLei + reportedLei,
            UatRows = uatRows,
            UatLei = uatLei,
            CouncilRows = councilRows,
            CouncilLei = councilLei,
            ReportedRows = reportedRows,
            ReportedLei = reportedLei,
            DuplicateRows = duplicateRows,
            DuplicateLei = duplicateLei,
        };

        // Real per-file figures of the PNDL payment lists (build report of 2026-12-04): 17-noiembrie-2026.xlsx, and two
        // 2025 files reduced to round sums.
        MdlpaFileTally[] files =
        [
            new(2026, 11, "17-noiembrie-2026.xlsx", Tally(58, 40877393.41, 1, 3096981.84, 1, 150065.35)),
            new(2025, 3, "a.xlsx", Tally(10, 1000, 0, 0, 2, 50, 1, 7)),
            new(2025, 12, "b.xlsx", Tally(5, 500.25, 1, 100, 0, 0)),
        ];

        var lines = MdlpaPaymentsBuilder.SplitLines("PNDL", files);

        Assert.Equal(["2025", "2026"], lines.Select(l => l.Period));
        Assert.Equal("PNDL payments, 2 files dated 2025-03 to 2025-12: 18 rows, 1,650.25 lei: 1,500.25 lei on UATs (15 rows), 100.00 lei to county councils (1 rows), 50.00 lei on no place (2 rows), 7.00 lei in 1 rows repeated from an earlier file (counted once).", lines[0].Message);
        Assert.Equal("PNDL payments, 1 file dated 2026-11: 60 rows, 44,124,440.60 lei: 40,877,393.41 lei on UATs (58 rows), 3,096,981.84 lei to county councils (1 rows), 150,065.35 lei on no place (1 rows).", lines[1].Message);
    }
}
