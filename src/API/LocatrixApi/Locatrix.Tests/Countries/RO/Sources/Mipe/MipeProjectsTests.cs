using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Mipe;
using Locatrix.BusinessLogic.Sources.Ckan;
using Locatrix.Domain.Build;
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

    private static MipeProjectsBuilder.ProgrammeFile File(string programme, string sheet, string cutOff) =>
        new(programme, new MipeProjectsBuilder.CutOff(cutOff, cutOff[..7]), "https://x/" + programme,
            MipeProjectsBuilder.ReadRows(programme, CountyFixtures.Rows(sheet), Log())!);
}
