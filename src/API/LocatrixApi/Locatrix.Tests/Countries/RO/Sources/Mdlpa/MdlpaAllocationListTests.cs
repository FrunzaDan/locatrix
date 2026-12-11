using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mdlpa;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mdlpa;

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

    [Fact]
    public void Reads_each_objectives_title_the_lists_id_and_the_years_of_its_lei_column()
    {
        var saligny = MdlpaFiles.ReadListSheet("ALBA", CountyFixtures.Rows(SalignyAlba))!;
        var pndl = MdlpaFiles.ReadListSheet("AB", CountyFixtures.Rows(PndlAlba))!;

        Assert.Equal("Modernizare străzi în Oraşul Abrud, judeţul Alba", saligny.Rows[0].Title);
        Assert.Equal("993", saligny.Rows[0].Id);
        Assert.Equal("2022-2028", saligny.Years);
        Assert.Equal("Canalizare ape pluviale Cartier Gh. Doja în municipiul Aiud", pndl.Rows[0].Title);
        Assert.Null(pndl.Rows[0].Id);
        Assert.Equal("2015-2019", pndl.Years);
    }

    [Fact]
    public void Gives_a_record_per_objective_on_a_uat_that_adds_up_to_its_count_and_its_lei__and_a_county_council_s_at_its_county()
    {
        var context = CountyFixtures.Context();
        var ledger = new MdlpaLedger(context);
        var items = new MdlpaAllocationItems();
        var sheets = new[] { SalignyAlba, SalignyBucharest }.Select((s, i) => MdlpaFiles.ReadListSheet(i == 0 ? "ALBA" : "BUCUREȘTI", CountyFixtures.Rows(s))!).ToList();
        var indicators = MdlpaSalignyAllocationsBuilder.Indicators;

        MdlpaAllocationLists.Place(context, ledger, sheets, "2022-11", indicators, "Anghel Saligny list", items);
        var observations = MdlpaAllocationLists.Observations(ledger, indicators);
        var entries = items.Entries(observations, context);

        var aiud = Assert.Single(entries, e => e.Indicator == "saligny_objectives" && e.Place == "RO_1213");
        Assert.Equal(2, aiud.Items.Count);
        var first = aiud.Items[0];
        Assert.Equal("Modernizare drumuri de legătură la DJ 107I - Transalpina de Apuseni-Municipiul Aiud – Partea de Sud", first.Name);
        Assert.Equal("3152", first.Ref);
        Assert.Null(first.Weight);
        Assert.Equal("9002711.54", first.Fields![ItemFields.AmountLei]);
        Assert.Equal("Anghel Saligny", first.Fields[ItemFields.Programme]);
        Assert.Equal("2022-2028", first.Fields[ItemFields.Period]);
        // The lei list weighs each objective by its lei, two decimals as the list shows them (18235446.090000004 in the file).
        var albaIulia = Assert.Single(entries, e => e.Indicator == "saligny_allocated" && e.Place == "RO_1017");
        Assert.Equal([13979968.19, 18235446.09, 3837322.87], albaIulia.Items.Select(i => i.Weight!.Value));
        // Bucharest's sectors are added up into Bucharest; each record says which sector the list names.
        var bucharest = Assert.Single(entries, e => e.Indicator == "saligny_objectives" && e.Place == "RO_179132");
        Assert.Equal("București Sector 1", bucharest.Items[0].Fields![ItemFields.Locality]);
        // Abrud is on no place. The county council's objectives are records at its county, weighted by their lei.
        var council = Assert.Single(entries, e => e.Indicator == "saligny_objectives_county_council");
        Assert.Equal("RO121", council.Place);
        Assert.Single(council.Items);
        var councilLei = Assert.Single(entries, e => e.Indicator == "saligny_allocated_county_council");
        Assert.Equal(137097206.51, councilLei.Items.Sum(i => i.Weight ?? 1), 2);
        Assert.Equal(16, entries.Sum(e => e.Items.Count));

        var draft = new DatasetDraft("ro-saligny-allocations", "Test", "", Categories.PublicMoney, [], [], TemporalResolution.Snapshot, "", indicators.All, [], DateTimeOffset.UnixEpoch, null, []);
        var checkedItems = ItemsWriter.Check(draft, observations, entries, context.Geography, context.Issues);
        Assert.NotNull(checkedItems);
        Assert.Equal(["saligny_allocated", "saligny_objectives", "saligny_allocated_county_council", "saligny_objectives_county_council"], checkedItems.Indicators);
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == IssueCodes.ItemsMismatch);
    }

    [Fact]
    public void An_objective_with_negative_lei_leaves_the_lei_indicator_without_records_and_keeps_the_count()
    {
        var context = CountyFixtures.Context();
        var ledger = new MdlpaLedger(context);
        var items = new MdlpaAllocationItems();
        var sheet = new MdlpaListSheet("ALBA", "ALBA", [new MdlpaListRow("Aiud", "municipiu", 100.5, "A"), new MdlpaListRow("Aiud", "municipiu", -20, "B")], null, 0);
        var indicators = MdlpaSalignyAllocationsBuilder.Indicators;

        MdlpaAllocationLists.Place(context, ledger, [sheet], "2022-11", indicators, "test", items);
        var entries = items.Entries(MdlpaAllocationLists.Observations(ledger, indicators), context);

        var entry = Assert.Single(entries);
        Assert.Equal("saligny_objectives", entry.Indicator);
        Assert.Equal(2, entry.Items.Count);
        Assert.Contains(context.Issues.Issues, i => i.Code == "items.not_given" && i.Message.StartsWith("saligny_allocated: an objective has negative lei", StringComparison.Ordinal));
    }
}
