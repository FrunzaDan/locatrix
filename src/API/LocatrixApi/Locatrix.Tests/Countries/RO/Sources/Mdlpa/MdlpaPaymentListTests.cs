using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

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

    // Real rows of "Plati Anghel Saligny 6 noiembrie 2026" (6-noiembrie-2026.xlsx), without the columns between the request
    // and the sums: "Plăți parțiale" is what was paid of the sum requested.
    private const string Saligny2026Partial = """
        Nr. Crt.|Județ|UAT|Număr Anexa 4 Beneficiar|Nr. Anexa 4 MDLPA|Valoarea solicitată ptr decontare|Plăți parțiale
        16|ALBA|AIUD|29429|ASA4-30313 / 05.08.2026 ora 07:55|650831.41|257073.37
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
    public void Counts_only_the_part_paid_of_a_request_and_reports_the_rest()
    {
        var context = CountyFixtures.Context();
        var ledger = new MdlpaLedger(context);
        var keys = MdlpaSources.CountyKeys(context.Geography);
        var saligny = new MdlpaSalignyPaymentsBuilder();
        var seen = new Dictionary<string, int>(StringComparer.Ordinal);
        var sheet = MdlpaFiles.ReadPaymentSheet("1", CountyFixtures.Rows(Saligny2026Partial), [.. keys.Keys])!;

        saligny.Place(context, ledger, keys, sheet, File(2026, 11), "6-noiembrie-2026.xlsx", new MdlpaTally(), seen, []);

        var row = Assert.Single(sheet.Rows);
        Assert.Equal(257073.37, row.Lei);
        Assert.Equal(650831.41, row.Requested);
        Assert.Equal(257073.37, CountyFixtures.Value([.. ledger.Observations("saligny_paid", "saligny_paid_county_council")], "saligny_paid", "RO_1213", "2026"));
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.part_paid" && i.Message.Contains("393,758.04 lei are not counted", StringComparison.Ordinal));

        // The same request in a later list: warned about, whatever its sum.
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == "source.part_paid_again");
        saligny.Place(context, ledger, keys, sheet, File(2026, 12), "later.xlsx", new MdlpaTally(), seen, []);
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.part_paid_again" && i.Message.Contains("ASA4-30313", StringComparison.Ordinal));
    }

    [Fact]
    public void A_request_without_a_readable_part_paid_is_not_a_payment()
    {
        var sheet = MdlpaFiles.ReadPaymentSheet("1", CountyFixtures.Rows(Saligny2026Partial.Replace("|257073.37", "|", StringComparison.Ordinal)), ["ALBA"])!;

        Assert.Empty(sheet.Rows);
        Assert.Equal(1, sheet.NoPartialSum);
        Assert.Equal(650831.41, sheet.NoPartialSumLei);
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
            new("RO_51010", "RO", GeoLevels.Lau, "Municipiul Caransebeș", "RO422", RomanianCodes.Of(siruta: "51010", lau: "RO_51010")),
            new("RO126", "RO", GeoLevels.Nuts3, "Sibiu", "RO", RomanianCodes.Of(siruta: "323", nuts: "RO126", countyCode: "32")),
            new("RO_143450", "RO", GeoLevels.Lau, "Municipiul Sibiu", "RO126", RomanianCodes.Of(siruta: "143450", lau: "RO_143450")),
            new("RO211", "RO", GeoLevels.Nuts3, "Bacău", "RO", RomanianCodes.Of(siruta: "47", nuts: "RO211", countyCode: "4")),
        ];
        var geography = new GeographyReference("RO", "TEST", "test://siruta", [.. test.Entities, .. extra], new Dictionary<string, string>(), RomanianGeoAliases.Create(), codeSchemes: RomanianCodes.Schemes, localCodeScheme: RomanianCodes.Siruta);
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
