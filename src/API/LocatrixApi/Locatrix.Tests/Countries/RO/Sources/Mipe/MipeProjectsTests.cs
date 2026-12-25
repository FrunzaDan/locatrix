using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Items;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Mipe;

public class MipeProjectsTests
{
    // Real rows of the lists of 31.08.2025 (data.gov.ro "proiecte-contractate", read 2026-12-04), reduced to the columns the
    // reader uses: the title lines, the Romanian header row (the payments column is followed by the national contribution),
    // the English header row and a numbering row, which are no data.
    private const string Por = """
        |LISTA PROIECTELOR CONTRACTATE - PROGRAMUL OPERATIONAL REGIONAL|||||
        |Raportare cut-off date 31.08.2025|||||
        Cod SMIS|Județ|Localitate|Valoarea ELIGIBILĂ a proiectului (LEI)|Plăţi către beneficiari (lei)|
        SMIS Code|County|Locality|Eligible value of the project (LEI)|Beneficiary payments (lei)|
        1|2|3|4|5|6
        104647|ALBA|ALBA IULIA|759750.6|758136.86|133788.85
        110554|DJ|Craiova|507527.27|507432.71|89546.95
        125265|COVASNA & HARGHITA|SFÂNTU GHEORGHE, MIERCUREA CIUC|8494480.4299999997|8036337.2599999998|3214534.83
        118744|Bucuresti|Bucuresti|7133634.4000000004|6041478.4899999984|1510369.68
        104647|ALBA|ALBA IULIA|1|1|1
        """;

    private const string Poc = """
        |LISTA PROIECTELOR CONTRACTATE - PROGRAMUL OPERAŢIONAL COMPETITIVITATE||||
        |Raportare cut-off date 31.08.2025||||
        cod My SMIS/ID IMM Recover|Județ implementare|Localitate implementare|Valoarea ELIGIBILĂ a proiectului (LEI)|Plăţi către beneficiari (lei) la 30.09.2025|
        105070|Alba|Alba Iulia|5478429.0439999998|0|0
        106343|nivel national|nivel national|24196209.649999999|22136816.07|3502119.9600000004
        """;

    // POIM has a county column only.
    private const string Poim = """
        cod SMIS|Județ|Valoarea eligibilă a proiectului (lei)|PLATI (lei)|
        106374|Alba|58588056.880000003|54514346.890000001|8337488.3599999994
        """;

    private static IssueLog Log() => new();

    [Fact]
    public void Reads_data_rows_by_header_text_and_adds_the_two_payment_columns()
    {
        var sheet = MipeProjectsBuilder.ReadRows("POR", CountyFixtures.Rows(Por), Log())!;

        Assert.True(sheet.HasLocality);
        Assert.Equal("2025-08-31", sheet.Header);
        Assert.Equal(5, sheet.Rows.Count);
        Assert.Equal(2, sheet.NonDataRows);
        var first = sheet.Rows[0];
        Assert.Equal("104647", first.Smis);
        Assert.Equal("ALBA", first.County);
        Assert.Equal("ALBA IULIA", first.Locality);
        Assert.Equal(759750.6, first.EuFunds, 6);
        Assert.Equal(758136.86 + 133788.85, first.Paid, 6);
    }

    // The headings of the POR list of 31.08.2025, with the two rows under "Valoarea ELIGIBILĂ" that name its parts. The first
    // project is made for the test after 122136 (amounts rounded, moved to a fixture place): paid far above its contract.
    private const string PorNational = """
        Cod SMIS|Județ|Localitate|Valoarea ELIGIBILĂ a proiectului (LEI)|||Plăţi către beneficiari (lei)|
        |||Finanțare acordată||Contribuția proprie a beneficiarului|Fonduri UE|Contribuția națională
        |||Fonduri UE|Buget național|||
        122136|ALBA|ALBA IULIA|2800000|1100000|0|72300000|11100000
        104647|ALBA|ALBA IULIA|759750.6|134073.64|0|758136.86|133788.85
        122136|ALBA|ALBA IULIA|2800000|1100000|0|72300000|11100000
        120919|ALBA|AIUD|31906|0|5631|31906|5631
        """;

    [Fact]
    public void Projects_paid_more_than_was_contracted_are_reported_with_their_sums_and_published_as_given()
    {
        var file = File("POR", PorNational, "2025-08-31");
        Assert.Equal([1100000d, 134073.64, 1100000d, 0d], file.Sheet.Rows.Select(r => r.National));
        Assert.Equal([0d, 0d, 0d, 5631d], file.Sheet.Rows.Select(r => r.Own));
        var issues = Log();

        MipeProjectsBuilder.ReportPaidAboveContract(file, issues);

        var issue = Assert.Single(issues.Issues);
        Assert.Equal((IssueSeverity.Warning, "eu_projects.paid_above_contract"), (issue.Severity, issue.Code));
        Assert.StartsWith("POR: 2 projects have payments", issue.Message, StringComparison.Ordinal);
        Assert.Contains("1 of them over 10 times: 83,437,537 lei paid, 3,931,906 contracted. With the beneficiary's own contribution added to the contract, 1 of them are within it.", issue.Message, StringComparison.Ordinal);
        Assert.Contains("Largest: 122136 (83,400,000 lei paid, 3,900,000 contracted); 120919 (37,537 lei paid, 31,906 contracted).", issue.Message, StringComparison.Ordinal);

        // Without the national part nothing is compared, and the report says so.
        var none = Log();
        MipeProjectsBuilder.ReportPaidAboveContract(File("POR", Por, "2025-08-31"), none);
        Assert.Equal("eu_projects.national_part_missing", Assert.Single(none.Issues).Code);
    }

    [Fact]
    public void Contracted_eu_and_national_money_adds_the_two_parts_and_has_no_value_where_a_part_is_unknown()
    {
        const string Id = "eu_projects_contracted";
        var observations = MipeProjectsBuilder.Place([File("POR", PorNational, "2025-08-31")], "2025-08", CountyFixtures.Context());
        Assert.Equal(2800000 + 1100000 + 759750.6 + 134073.64, CountyFixtures.Value(observations, Id, "RO_1017", "2025-08")!.Value, 4);
        Assert.Equal(31906, CountyFixtures.Value(observations, Id, "RO_1213", "2025-08"));
        Assert.Equal(4825730.24, CountyFixtures.Value(observations, Id, "RO121", "2025-08")!.Value, 4);
        Assert.Equal(4825730.24, CountyFixtures.Value(observations, Id, "RO", "2025-08")!.Value, 4);

        // POC's fixture has no national column: Alba Iulia has a POC project, so neither it nor its county gets a total.
        var partial = MipeProjectsBuilder.Place([File("POR", PorNational, "2025-08-31"), File("POC", Poc, "2025-08-31")], "2025-08", CountyFixtures.Context());
        Assert.Equal(["RO_1213"], partial.Where(o => o.IndicatorId == Id).Select(o => o.GeoId));
        Assert.Contains(partial, o => o.IndicatorId == "eu_projects_funds" && o.GeoId == "RO_1017");
    }

    [Fact]
    public void A_list_without_locality_column_is_read_with_county_only()
    {
        var sheet = MipeProjectsBuilder.ReadRows("POIM", CountyFixtures.Rows(Poim), Log())!;

        Assert.False(sheet.HasLocality);
        var row = Assert.Single(sheet.Rows);
        Assert.Equal("", row.Locality);
        Assert.Equal(54514346.890000001 + 8337488.3599999994, row.Paid, 4);
    }

    [Fact]
    public void Places_single_county_projects_on_uats_dedupes_smis_and_reports_the_rest_with_sums()
    {
        var context = CountyFixtures.Context();
        var files = new[]
        {
            File("POR", Por, "2025-08-31"),
            File("POC", Poc, "2025-08-31"),
            File("POIM", Poim, "2025-08-31"),
        };

        var observations = MipeProjectsBuilder.Place(files, "2025-08", context);

        // Alba Iulia: the POR project 104647 once (its repeat is left out) and the POC project 105070.
        Assert.Equal(2, CountyFixtures.Value(observations, "eu_projects", "RO_1017", "2025-08"));
        Assert.Equal(759750.6 + 5478429.0439999998, CountyFixtures.Value(observations, "eu_projects_funds", "RO_1017", "2025-08")!.Value, 4);
        Assert.Equal(758136.86 + 133788.85 + 0, CountyFixtures.Value(observations, "eu_projects_paid", "RO_1017", "2025-08")!.Value, 4);
        // Bucharest ("Bucuresti" county and locality) is a UAT of the fixture.
        Assert.Equal(1, CountyFixtures.Value(observations, "eu_projects", "RO_179132", "2025-08"));
        Assert.Equal(2, CountyFixtures.Value(observations, "eu_projects", "RO121", "2025-08"));
        Assert.Equal(3, CountyFixtures.Value(observations, "eu_projects", "RO", "2025-08"));

        var porLine = Assert.Single(context.Issues.Issues, i => i.Code == "eu_projects.programme" && i.Message.StartsWith("POR", StringComparison.Ordinal)).Message;
        Assert.Contains("4 projects", porLine, StringComparison.Ordinal);
        Assert.Contains("1 repeated SMIS codes left out", porLine, StringComparison.Ordinal);
        // DJ is no county of the fixture (reported as unmatched, with its sum); the two-county project is reported apart.
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("POR: 1 projects whose county matches none", StringComparison.Ordinal) && i.Message.Contains("507,527", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("POR: 1 projects in several counties", StringComparison.Ordinal) && i.Message.Contains("8,494,480", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("POC: 1 projects at national level", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("POIM: 1 projects in one county, the list has no locality column", StringComparison.Ordinal) && i.Message.Contains("58,588,057", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Severity == IssueSeverity.Error);
    }

    [Theory]
    [InlineData("POR - Lista proiectelor contractate la 31 august 2025", "", "2025-08-31", "2025-08")]
    [InlineData("POIM - Lista proiectelor contractate la 31 dececembrie 2021", "", "2021-12-31", "2021-12")]
    [InlineData("POAD - Lista proiectelor contractate - februarie 2023", "", "2023-02", "2023-02")]
    [InlineData("POC - Lista proiectelor contractate", "poc-31-dec-2021.xlsx", null, null)]
    [InlineData("POIM – Lista proiectelor contractate la 30 iunie 2023", "poim-30.06.2023.xlsx", "2023-06-30", "2023-06")]
    [InlineData("", "poc-lista-proiectelor-contractate-31.03.2022.xlsx", "2022-03-31", "2022-03")]
    public void Reads_the_cut_off_of_a_resource(string name, string file, string? text, string? period)
    {
        var cutOff = MipeProjectsBuilder.ParseCutOff(name.Length > 0 ? name : file);

        Assert.Equal(text, cutOff?.Text);
        Assert.Equal(period, cutOff?.Period);
    }

    [Fact]
    public void Picks_the_latest_cut_off_of_each_programme_and_reports_what_it_cannot_read()
    {
        CkanResource[] resources =
        [
            new("POR - Lista proiectelor contractate la 31 martie 2023", "XLSX", "https://x/por-31-martie-2023.xlsx", null),
            new("POR -Lista proiectelor contractate la 31 august 2025", "XLSX", "https://x/por-31-august-2025.xlsx", null),
            new("POR – Lista proiectelor contractate la 30 iunie 2023", "XLSX", "https://x/por-30.06.2023.xlsx", null),
            new("POAD - Lista proiectelor contractate la 31 decembrie 2024", "XLSX", "https://x/poad-31-decembrie-2024.xlsx", null),
            new("", "XLSX", "", null),
        ];
        var issues = Log();

        var chosen = MipeProjectsBuilder.ChooseFiles(resources, issues);

        Assert.Equal("https://x/por-31-august-2025.xlsx", chosen["POR"].Url);
        Assert.Equal("2024-12", chosen["POAD"].CutOff.Period);
        Assert.Equal(2, chosen.Count);
        Assert.Contains(issues.Issues, i => i.Code == "source.resources_skipped");
    }

    [Theory]
    [InlineData("Tg Jiu", "Targu Jiu")]
    [InlineData("TG. NEAMT", "Targu NEAMT")]
    [InlineData("Rm. Valcea", "Ramnicu Valcea")]
    [InlineData("Drobeta-Turnu Severin, str. Mareşal Averescu, nr.2", "Drobeta-Turnu Severin")]
    public void Spells_out_abbreviated_localities_and_cuts_street_addresses(string written, string expected) =>
        Assert.Contains(expected, MipeProjectsBuilder.LocalityCandidates(written));

    [Fact]
    public void Never_reads_a_list_of_localities_as_its_first()
    {
        Assert.DoesNotContain("Aiud", MipeProjectsBuilder.LocalityCandidates("Aiud, Brașov, Sibiu, Târgu Mureș"));
        Assert.Equal(["Alba Iulia, Aiud"], MipeProjectsBuilder.LocalityCandidates("Alba Iulia, Aiud"));
    }

    // Real rows of the POIM list of 31.08.2025 (read 2026-12-05): two Alba projects, a national one ("RO"), a two-county
    // motorway and a Bucharest–Ilfov project; the first Alba row repeated.
    private const string PoimCounties = """
        |LISTA PROIECTELOR CONTRACTATE - PROGRAMUL OPERAȚIONAL INFRASTRUCTURĂ MARE|||
        |Raportare cut-off date 31.08.2025|||
        cod SMIS|Județ|Valoarea eligibilă a proiectului (lei)|PLATI (lei)|
        SMIS code|County|Eligible value of the project (LEI)|Beneficiary payments (lei)|
        106374|Alba|58588056.880000003|54514346.890000001|8337488.3599999994
        106678|Alba|5192905|5192905|855302
        125179|RO|15235530.960000001|15235530.960000001|2688623.08
        111298|Alba, Hunedoara|976789708.26999998|719224051.14999998|204531459.42999998
        118545|București, Ilfov|121004518.26000001|92666136.159999996|30195275.239999998
        106374|Alba|58588056.880000003|54514346.890000001|8337488.3599999994
        """;

    [Fact]
    public void Poim_projects_go_to_the_county_they_are_carried_out_in_and_the_rest_is_reported_so_the_total_reconciles()
    {
        var context = CountyFixtures.Context();

        var observations = MipePoimCountyBuilder.Place(File("POIM", PoimCounties, "2025-08-31"), context);

        Assert.Equal(2, CountyFixtures.Value(observations, "eu_poim_projects", "RO121", "2025-08"));
        Assert.Equal(58588056.880000003 + 5192905, CountyFixtures.Value(observations, "eu_poim_funds", "RO121", "2025-08")!.Value, 4);
        Assert.Equal(54514346.890000001 + 8337488.3599999994 + 5192905 + 855302, CountyFixtures.Value(observations, "eu_poim_paid", "RO121", "2025-08")!.Value, 4);
        // The country is the counties' sum; no UAT gets a value (the list names no locality).
        Assert.Equal(2, CountyFixtures.Value(observations, "eu_poim_projects", "RO", "2025-08"));
        Assert.DoesNotContain(observations, o => o.GeoId.StartsWith("RO_", StringComparison.Ordinal));
        Assert.Equal(["RO", "RO121"], observations.Select(o => o.GeoId).Distinct().Order(StringComparer.Ordinal));

        var line = Assert.Single(context.Issues.Issues, i => i.Code == "eu_projects.poim_county").Message;
        Assert.Contains("5 projects, 1,176,810,719 lei EU funds", line, StringComparison.Ordinal);
        Assert.Contains("in one county 2 projects, 63,780,962 lei EU funds", line, StringComparison.Ordinal);
        Assert.Contains("on no county 3 projects, 1,113,029,757 lei EU funds", line, StringComparison.Ordinal);
        Assert.Contains("1 repeated SMIS codes left out", line, StringComparison.Ordinal);
        Assert.Contains(context.Issues.Issues, i => i.Message.StartsWith("POIM: 1 projects, 15,235,531 lei EU funds", StringComparison.Ordinal) && i.Message.Contains("at national level", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("in several counties", StringComparison.Ordinal) && i.Message.Contains("976,789,708", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Message.Contains("in a development region", StringComparison.Ordinal) && i.Message.Contains("București, Ilfov x1", StringComparison.Ordinal));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Severity == IssueSeverity.Error);
    }

    [Fact]
    public void Poim_gives_a_record_per_county_project_that_adds_up_to_the_county_count()
    {
        var context = CountyFixtures.Context();
        var items = new List<ItemEntry>();

        var observations = MipePoimCountyBuilder.Place(File("POIM", PoimCounties, "2025-08-31"), context, items);

        var alba = Assert.Single(items);
        Assert.Equal(("eu_poim_projects", "RO121", "2025-08"), (alba.Indicator, alba.Place, alba.Period));
        Assert.Equal(["106374", "106678"], alba.Items.Select(i => i.Ref));
        Assert.All(alba.Items, i => Assert.Equal("POIM", i.Fields![ItemFields.Programme]));
        Assert.Equal("58588056.88", alba.Items[0].Fields![ItemFields.AmountLei]);
        var draft = new DatasetDraft("ro-eu-projects-poim-county", "Test", "", Categories.PublicMoney, [], [], TemporalResolution.Snapshot, "",
            [MipePoimCountyBuilder.Projects, MipePoimCountyBuilder.Funds, MipePoimCountyBuilder.Paid], [], DateTimeOffset.UnixEpoch, null, []);
        Assert.NotNull(ItemsWriter.Check(draft, observations, items, context.Geography, context.Issues));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == IssueCodes.ItemsMismatch);
    }

    [Theory]
    [InlineData("Alba", "Placed", "RO121")]
    [InlineData("RO", "National", null)]
    [InlineData("Alba, Hunedoara", "MultiCounty", null)]
    [InlineData("Sud - Muntenia", "Regional", null)]
    public void Classifies_a_county_cell(string cell, string fate, string? county)
    {
        var (got, entity, _) = MipeProjectsBuilder.ClassifyCounty(CountyFixtures.Context().Geography, cell);

        Assert.Equal(fate, got.ToString());
        Assert.Equal(county, entity?.Id);
    }

    // Real rows of the POR list of 31.08.2025 (read 2026-12-11) with the columns the records use: three SMEs' projects (one
    // title names another company, one names none, one its own firm), the municipality's own project (its name in the title
    // is the place's) and a parish's project. Dates as the reader gives them: date cells month first with a time, text day
    // first.
    private const string PorTitles = """
        |LISTA PROIECTELOR CONTRACTATE - PROGRAMUL OPERATIONAL REGIONAL||||||||||
        Cod SMIS|Titlu proiect|Denumire beneficiar|Data de începere a proiectului|Data de finalizare a proiectului|Județ|Localitate|Tip beneficiar|Valoarea ELIGIBILĂ a proiectului (LEI)|Stadiu proiect (în implementare/ reziliat/ finalizat)|Plăţi către beneficiari (lei)|
        108848|„Diversificarea activităţii Mercur Event SRL”|SC Venus Impact SRL|03/06/2018 00:00:00|12/31/2019 00:00:00|ALBA|ALBA IULIA|IMM|740808.25|FINALIZAT|704711.3899999999|124360.84
        108357|„Construire service auto şi împrejmuire”|SC Spedtrans Marina SRL|03/05/2018 00:00:00|11/30/2019 00:00:00|ALBA|ALBA IULIA|IMM|754837.62|REZILIAT|26748.54|4720.34
        131260|Diversificarea activitatii societatii FIRMAMENTUM SRL prin achizitionarea de utilaje de ultima generatie|SC FIRMAMENTUM SRL|01.06.2019|05/31/2021 00:00:00|ALBA|ALBA IULIA|IMM|807383.88|finalizat|807383.079606|142479.368754
        121926|Transport public ecologic in municipiul Aiud|UAT MUNICIPIUL AIUD|01.10.2016|12/31/2023 00:00:00|ALBA|AIUD|UAT|35112454.32|etapizat|31316048.62|4789513.320
        117819|Reabilitarea și introducerea în circuitul turistic a Bisericii Reformate Aiud|Parohia  Reformată  Aiud|06/15/2017 00:00:00|12/31/2023 00:00:00|ALBA|AIUD|unitate de cult|13774335|finalizat|14415939.660000002|2543989.329999999
        """;

    [Fact]
    public void Gives_a_record_per_placed_project_with_its_title_unless_it_is_a_companys_or_names_a_beneficiary()
    {
        var context = CountyFixtures.Context();
        var items = new List<ItemEntry>();

        var observations = MipeProjectsBuilder.Place([File("POR", PorTitles, "2025-08-31")], "2025-08", context, null, items);

        var albaIulia = Assert.Single(items, e => e.Place == "RO_1017");
        Assert.Equal("eu_projects", albaIulia.Indicator);
        // SMEs' projects never show their title, even one that names no firm ("Construire service auto şi împrejmuire").
        Assert.Equal([null, null, null], albaIulia.Items.Select(i => i.Name));
        var service = albaIulia.Items[1];
        Assert.Equal("108357", service.Ref);
        Assert.Null(service.Weight);
        Assert.Equal(new Dictionary<string, string>
        {
            [ItemFields.Programme] = "POR",
            [ItemFields.AmountLei] = "754837.62",
            [ItemFields.Status] = "REZILIAT",
            [ItemFields.Period] = "2018-03-05 – 2019-11-30",
        }, service.Fields);
        Assert.Equal("2019-06-01 – 2021-05-31", albaIulia.Items[2].Fields![ItemFields.Period]);
        var aiud = Assert.Single(items, e => e.Place == "RO_1213");
        Assert.Equal(["Transport public ecologic in municipiul Aiud", "Reabilitarea și introducerea în circuitul turistic a Bisericii Reformate Aiud"], aiud.Items.Select(i => i.Name));
        // No record anywhere holds a beneficiary.
        Assert.DoesNotContain(items.SelectMany(e => e.Items), i => (i.Name ?? "").Contains("Venus", StringComparison.Ordinal) || (i.Fields ?? new Dictionary<string, string>()).Values.Any(v => v.Contains("SC ", StringComparison.Ordinal)));
        Assert.Contains(context.Issues.Issues, i => i.Code == "items.not_given" && i.Message.Contains("5 project records; 3 have no title", StringComparison.Ordinal));

        var draft = new DatasetDraft("ro-eu-projects", "Test", "", Categories.PublicMoney, [], [], TemporalResolution.Snapshot, "",
            [MipeProjectsBuilder.Projects, MipeProjectsBuilder.Funds, MipeProjectsBuilder.Paid], [], DateTimeOffset.UnixEpoch, null, []);
        Assert.NotNull(ItemsWriter.Check(draft, observations, items, context.Geography, context.Issues));
        Assert.DoesNotContain(context.Issues.Issues, i => i.Code == IssueCodes.ItemsMismatch);
    }

    // Real beneficiary types of the POR, POC, POCU and POCA lists.
    [Theory]
    [InlineData("BP", true)]
    [InlineData("IMM", true)]
    [InlineData("Microîntreprindere", true)]
    [InlineData("PRIVAT", true)]
    [InlineData("Privat + Public", true)]
    [InlineData("întreprindere mijlocie", true)]
    [InlineData("SRL", true)]
    [InlineData("L: organism neguvernamental nonprofit (persoana juridica de drept privat", false)]
    [InlineData("APL", false)]
    [InlineData("unitate de cult", false)]
    [InlineData("", false)]
    public void Tells_a_companys_project_by_its_beneficiary_type(string type, bool company) =>
        Assert.Equal(company, MipeProjectsBuilder.IsCompany(type));

    // Real titles and beneficiaries (with partners where the list has them) of the POR, POCA and POCU lists.
    [Theory]
    [InlineData("Dezvoltarea firmei SC DAVID MODE SRL", "David Mode SRL Focsani Vrancea", "Focșani", false)]
    [InlineData("CRESTEREA COMPETITIVITATII SOCIETATII EDIFIQ GROUP RESIDENCE SRL CISNADIE,JUD SIBIU", "EDIFIQ GROUP RESIDENCE SRL", "Cisnădie", false)]
    [InlineData("RESTAURAREA, CONSERVAREA PATRIMONIULUI CULTURAL LA MANASTIREA BOGDANA", "MANASTIREA BOGDANA", "Rădăuți", false)]
    [InlineData("ACHIZITIA LINIEI DE CALCAT IN CADRUL SPALATORIEI DE ARTICOLE TEXTILE DETINUTA DE SC BUDU COM MIXTSRL", "", null, false)]
    [InlineData("Investitii in activitati productive la SC OLTINA SA", "", null, false)]
    [InlineData("Dezvoltarea activității de producție oțet alimentar în cadrul Vinalcool Argeș SA", "", null, false)]
    [InlineData("VREAU SA INVAT DE MIC! – Cresterea participarii la invatamantul anteprescolar in Comuna Semlac Judetul Arad", "", null, true)]
    [InlineData("Îmbunătăţirea eficienţei energetice în sectorul rezidenţial prin reabilitarea termică a blocurilor de locuinţe situate pe străzile: str.Maslinului nr.11 sc.A,B,", "", null, true)]
    [InlineData("Centrul de servicii Ocna Sibiului", "Parteneriatul dintre UAT ORAȘUL OCNA SIBIULUI și ASOCIAȚIA A.S. 2001 Alba Iulia", "Ocna Sibiului", true)]
    [InlineData("Lucrari de reparatii, conservare și introducere în circuit turistic la ansamblul Bisericii Evanghelice Fortificate din Cisnădie", "Parohia Evanghelică C.A.Cisnădie", "Cisnădie", true)]
    [InlineData("Reabilitare si dotare cu aparatura medicala a ambulatoriului integrat de specialitate din cadrul Spitalului Orasenesc Cisnadie", "UAT ORAȘUL CISNĂDIE", "Cisnădie", true)]
    [InlineData("CONSTRUIRE SI DOTARE GRADINITA IN LOCALITATEA GOLAIESTI COMUNA, GOLAIESTI,JUDETUL IASI", "COMUNA GOLAIESTI", "Golăiești", true)]
    [InlineData("Ecoturism și dezvoltare locală în comuna Tazlău", "ASOCIAȚIA ”ECO TRAVEL”; ASOCIAȚIA \"CENTRUL DE RESURSE RE-START”", "Tazlău", true)]
    [InlineData("Asistență tehnică acordată OIR POSDRU Regiunea Bucureşti-Ilfov realizarea functiei de help-desk", "L: ORGANISMUL INTERMEDIAR REGIONAL PENTRU PROGRAMUL OPERATIONAL SECTORIAL PENTRU DEZVOLTAREA RESURSELOR UMANE - REGIUNEA BUCURESTI - ILFOV CUI 20806019 ; PARTENERI:- ", "București", true)]
    public void Shows_a_title_only_when_it_names_no_beneficiary_partner_or_company(string title, string beneficiaries, string? place, bool shown) =>
        Assert.Equal(shown ? title : null, MipeProjectsBuilder.ShownTitle(title, beneficiaries, place));

    [Theory]
    [InlineData("03/06/2018 00:00:00", "2018-03-06")]
    [InlineData("01.06.2019", "2019-06-01")]
    [InlineData("30/06/2019", "2019-06-30")]
    [InlineData("31.02.2019", "31.02.2019")]
    [InlineData("reziliat", "reziliat")]
    public void Writes_list_dates_as_iso(string text, string expected) => Assert.Equal(expected, MipeProjectsBuilder.DateText(text));

    private static MipeProjectsBuilder.ProgrammeFile File(string programme, string sheet, string cutOff) =>
        new(programme, new MipeProjectsBuilder.CutOff(cutOff, cutOff[..7]), "https://x/" + programme,
            MipeProjectsBuilder.ReadRows(programme, CountyFixtures.Rows(sheet), Log())!);
}
