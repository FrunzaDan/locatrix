using Locatrix.BusinessLogic.Datasets;
using Locatrix.Domain.Build;

namespace Locatrix.Tests.Datasets;

public class AnmcsAccreditationTests
{
    // Real rows of "ANMCS-Acreditare-Unitati-Sanitare-dec2022.xlsx" (read 2026-12-04; e-mail, site and address cells cut,
    // the counties of the test geography only): numbered rows, the county in "Judet", the cycle II status last.
    private const string List2022 = """
        Nr. Crt.|Nume|Cod A.N.M.C.S.|Judet|Clasificare|Acreditare ciclul I|Acreditare ciclul II
        3|SPITALUL CLINIC NICOLAE MALAXA|A003|București|III|Acreditat|Categoria IV Acreditat cu încredere redusă
        17|SPITALUL CLINIC DE PSIHIATRIE „PROF. DR. ALEXANDRU OBREGIA”|A017|București|I M|Acreditat|În proces de evaluare
        24|SPITAL MUNICIPAL BLAJ|A024|Alba|IV|Acreditat|În proces de evaluare
        48|SC CMC PRAXIS SRL|A054|Alba|V|Acreditat|Categoria II Acreditat cu recomandări
        86|SPITALUL ORĂŞENESC OŢELU-ROŞU|A097|Caraș-Severin|IV|Acreditat|Categoria III Acreditat cu rezerve
        502|KIO ENERGY SRL|B099|Alba|Neclasificat|-|Categoria VI Neacreditat
        582|VICTORIA MEDICAL CENTER SRL|B209|București|V|-|Categoria V Decizie de prelungire a procesului de acreditare
        """;

    // Real rows of "ANMCS-Acreditare-Unitati-Sanitare-dec2025.xlsx": a two-row header, competence-class headings, the
    // category in several spellings, a county in capitals with a trailing space and "Caraş - Severin".
    private const string List2025 = """
        Nr.crt.|Denumirea unității sanitare cu paturi|Județul|Hotărârea Colegiului director|Ordinul de încadrare|Categoria de acreditare|Situția criteriilor
         | | | | | |Punctaj total (%)
        USP clasificate* în categoria de competență I conform Ordinului ministrului sănătăţii nr. 1408/2010| | | | | |
        1|SPITALUL CLINIC DE URGENŢĂ BUCUREŞTI|BUCUREȘTI|1/27.02.2025|53/10.03.2025|IV - ACREDITAT CU ÎNCREDERE REDUSĂ|96.40%
        5|SPITALUL UNIVERSITAR DE URGENTA MILITAR CENTRAL "DR. CAROL DAVILA"|București|19/15.11.2018|280/21.11.2018|a II-a acreditat cu recomandări|81.98
        93|SPITALUL JUDEȚEAN DE URGENȚĂ ALBA IULIA|ALBA |12/31.07.2024|250/06.08.2024|III - ACREDITAT CU REZERVE|88.41%
        129|SPITALUL JUDEȚEAN DE URGENȚĂ REȘIȚA|Caraş - Severin|41/29.10.2020|400/04.11.2020|a IV-a acreditat cu încredere redusă|70.02
        245|SPITALUL MUNICIPAL BLAJ|ALBA|4/29.02.2024|61/07.03.2024|II - ACREDITAT CU RECOMANDĂRI|73.35%
         |LEGENDĂ:| | | | |
        """;

    [Fact]
    public void Counts_the_2018_2022_layout_by_category_and_in_process_with_zeros_and_national_sums()
    {
        var context = CountyFixtures.Context();

        var observations = AnmcsAccreditationBuilder.ReadList(CountyFixtures.Rows(List2022), "2022", context);

        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_ii", "RO121", "2022"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_vi", "RO121", "2022"));
        Assert.Equal(0, CountyFixtures.Value(observations, "hospitals_category_iii", "RO121", "2022"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_in_accreditation", "RO121", "2022"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_iii", "RO422", "2022"));
        Assert.Equal(2, CountyFixtures.Value(observations, "hospitals_with_category", "RO321", "2022"));
        Assert.Equal(5, CountyFixtures.Value(observations, "hospitals_with_category", "RO", "2022"));
        Assert.Equal(2, CountyFixtures.Value(observations, "hospitals_in_accreditation", "RO", "2022"));
        // 7 indicators × (3 counties + the country); numbers 1–582 with gaps are reported, not guessed.
        Assert.Equal(28, observations.Count);
        Assert.Equal(7, context.RowsRead);
        Assert.Contains(context.Issues.Issues, i => i.Code == "source.numbering");
    }

    [Fact]
    public void Counts_the_2023_2025_layout_without_an_in_process_indicator()
    {
        var context = CountyFixtures.Context();

        var observations = AnmcsAccreditationBuilder.ReadList(CountyFixtures.Rows(List2025), "2025", context);

        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_iv", "RO321", "2025"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_ii", "RO321", "2025"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_iii", "RO121", "2025"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_ii", "RO121", "2025"));
        Assert.Equal(1, CountyFixtures.Value(observations, "hospitals_category_iv", "RO422", "2025"));
        Assert.Equal(5, CountyFixtures.Value(observations, "hospitals_with_category", "RO", "2025"));
        Assert.DoesNotContain(observations, o => o.IndicatorId == "hospitals_in_accreditation");
        Assert.Equal(5, context.RowsRead);
        Assert.DoesNotContain(context.Issues.Issues, i => i.Severity == IssueSeverity.Warning);
    }

    [Fact]
    public void Reports_a_hospital_listed_twice_and_a_status_it_cannot_read()
    {
        var context = CountyFixtures.Context();
        const string rows = """
            Nr.crt.|Denumirea unității sanitare cu paturi|Județul|Categoria de acreditare
            1|SOCIETATEA CARDIO MED S.R.L.|Alba|III - ACREDITAT CU REZERVE
            2|SOCIETATEA CARDIO MED S.R.L.|Alba|a V-a Decizie de prelungire a procesului de acreditare
            3|SPITALUL X|Alba|II - ACREDITAT CU REZERVE
            """;

        var observations = AnmcsAccreditationBuilder.ReadList(CountyFixtures.Rows(rows), "2023", context);

        Assert.Equal(2, CountyFixtures.Value(observations, "hospitals_with_category", "RO121", "2023"));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.DuplicateObservation);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("3:", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("Categoria II Acreditat cu recomandări", AnmcsAccreditationBuilder.StatusKind.Category, 2, false)]
    [InlineData("Categoria VI Neacreditat", AnmcsAccreditationBuilder.StatusKind.Category, 6, false)]
    [InlineData("a IV-a \nacreditat cu încredere redusă", AnmcsAccreditationBuilder.StatusKind.Category, 4, false)]
    [InlineData("II-ACREDITAT CU RECOMANDĂRI", AnmcsAccreditationBuilder.StatusKind.Category, 2, false)]
    [InlineData("VI- NEACREDITAT", AnmcsAccreditationBuilder.StatusKind.Category, 6, false)]
    [InlineData("V -  DECIZIE DE PRELUNGIRE A PROCESULUI DE ACREDITARE", AnmcsAccreditationBuilder.StatusKind.Category, 5, false)]
    [InlineData("A V-A", AnmcsAccreditationBuilder.StatusKind.Category, 5, true)]
    [InlineData("V", AnmcsAccreditationBuilder.StatusKind.Category, 5, true)]
    [InlineData("În proces de evaluare", AnmcsAccreditationBuilder.StatusKind.InProcess, 0, false)]
    [InlineData("Evaluat și în curs de acreditare", AnmcsAccreditationBuilder.StatusKind.InProcess, 0, false)]
    [InlineData("Unitate aflata in proces de acreditare", AnmcsAccreditationBuilder.StatusKind.InProcess, 0, false)]
    [InlineData("Retras", AnmcsAccreditationBuilder.StatusKind.Withdrawn, 0, false)]
    [InlineData("Desființat - Absorbit de către Spitalul Universitar de Urgență Militar", AnmcsAccreditationBuilder.StatusKind.Withdrawn, 0, false)]
    [InlineData("III - ACREDITAT CU RECOMANDĂRI", AnmcsAccreditationBuilder.StatusKind.Unknown, 0, false)]
    [InlineData("I - ACREDITAT", AnmcsAccreditationBuilder.StatusKind.Unknown, 0, false)]
    public void Reads_the_status_cell(string text, AnmcsAccreditationBuilder.StatusKind kind, int category, bool bare)
    {
        var status = AnmcsAccreditationBuilder.ParseStatus(text);

        Assert.Equal(kind, status.Kind);
        Assert.Equal(category, status.Category);
        Assert.Equal(bare, status.BareNumeral);
    }

    [Theory]
    [InlineData("ANMCS-Acreditare-Unitati-Sanitare-dec2025.xlsx", "2025")]
    [InlineData("Acreditarea unitatilor sanitare cu paturi decembrie 2020", "2020")]
    [InlineData("anmcs-acreditare-unitati-sanitare-dec2024-1.xlsx", "2024")]
    [InlineData("Acreditarea unitatilor sanitare", null)]
    public void Reads_the_year_of_a_list(string name, string? expected) =>
        Assert.Equal(expected, AnmcsAccreditationBuilder.YearOf(name));
}

public class CnasContractedProvidersTests
{
    // Real rows of "Contracte farmacii 31.03.2024" (CNAS, read 2026-12-04): one row per contract kind (FPS, FRM), so a
    // pharmacy company appears twice per house; the house's code and name.
    private const string Pharmacies2024 = """
        Numar contract|Cod fiscal furnizor|Cod furnizor|Nume furnizor|Prefix tip contract|Nume tip contract|Cod CAS|Nume CAS
        FP0229/2022|10077788|10077788|HELP FARM|FPS|Contract Farmacii - PNS|CAS-B|CAS M Bucuresti
        F0229/2023|10077788|10077788|HELP FARM|FRM|Contract Farmacii|CAS-B|CAS M Bucuresti
        CF 946|10110477|10110477|VILEUS MED COM|FPS|Contract Farmacii - PNS|CAS-AB|CAS Alba
        767|10110477|10110477|VILEUS MED COM|FRM|Contract Farmacii|CAS-AB|CAS Alba
        FP0274/2022|10115962|10115962|FARMACIA IANCULUI 57 SRL|FPS|Contract Farmacii - PNS|CAS-B|CAS M Bucuresti
        F0274/2023|10115962|10115962|FARMACIA IANCULUI 57 SRL|FRM|Contract Farmacii|CAS-B|CAS M Bucuresti
        022P|10442867|10442867|SC ROGEOFARM PLUS SRL|FPS|Contract Farmacii - PNS|CAS-CS|CAS  Caras Severin
        022F|10442867|10442867|SC ROGEOFARM PLUS SRL|FRM|Contract Farmacii|CAS-CS|CAS  Caras Severin
        """;

    [Fact]
    public void Counts_each_provider_once_per_house_by_fiscal_code()
    {
        var context = CountyFixtures.Context();

        var list = CnasContractedProvidersBuilder.ReadList(CountyFixtures.Rows(Pharmacies2024), "2024 providers_pharmacies", context);

        Assert.Equal(2, list.ByCounty["RO321"].Count);
        Assert.Single(list.ByCounty["RO121"]);
        Assert.Single(list.ByCounty["RO422"]);
        Assert.Equal(8, context.RowsRead);
        Assert.DoesNotContain(context.Issues.Issues, i => i.Severity == IssueSeverity.Warning);
    }

    [Fact]
    public void Reports_an_unknown_house_and_a_house_named_after_another_county()
    {
        var context = CountyFixtures.Context();
        const string rows = """

            Numar contract|Cod fiscal furnizor|Tip furnizor|Nume furnizor|Cod CAS|Nume CAS
            CS 407|43769319|Spital|AMETHYST RADIOTERAPIA ALBA IULIA S.R.L|CAS-AB|CAS Caras Severin
            1|1|Spital|X|CAS-AOPSNAJ|CAS AOPSNAJ
            """;

        var list = CnasContractedProvidersBuilder.ReadList(CountyFixtures.Rows(rows), "2026 providers_hospitals", context);

        Assert.Single(list.ByCounty["RO121"]);
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("CAS-AOPSNAJ", StringComparison.Ordinal));
        Assert.Contains(context.Issues.Issues, i => i.Code == IssueCodes.SourceSchemaChanged);
    }

    [Theory]
    [InlineData("Contracte SPITAL 31.03.2026.xls", "providers_hospitals")]
    [InlineData("Contracte CLIN  la 31.03.2025.xls", "providers_clinical_outpatient")]
    [InlineData("Contracte ambulatoriu clinic 31.03.2024", "providers_clinical_outpatient")]
    [InlineData("Contracte ambulante 31.03.2024", "providers_ambulance")]
    [InlineData("Contracte ingrijiri la domiciliu 31.03.2024", "providers_home_care")]
    [InlineData("Contracte INGRIJIRI  la 31.03.2025.xls", "providers_home_care")]
    [InlineData("Contracte MF 31.03.2026.xls", "providers_primary_care")]
    [InlineData("Contracte Recuperare sanatorii 31.03.2024", "providers_rehabilitation")]
    [InlineData("Contracte Sanatorii Preventorii 31.03.2024", "providers_sanatoria")]
    [InlineData("Contracte PNS 31.03.2026.xls", "providers_national_programmes")]
    [InlineData("Contract Farmacii.xls", null)]
    [InlineData("Contracte FURNIZORI DIALIZA 31.03.2026.xls", null)]
    public void Reads_the_type_of_a_list(string name, string? expected) =>
        Assert.Equal(expected, CnasContractedProvidersBuilder.TypeOf(name)?.Id);

    [Theory]
    [InlineData("Contracte SPITAL 31.03.2026.xls", "2026-03-31")]
    [InlineData("contracte-farm-la-31.03.2025.xls", "2025-03-31")]
    [InlineData("Medicina Primara.xls", null)]
    public void Reads_the_date_of_a_list(string name, string? expected) =>
        Assert.Equal(expected, CnasContractedProvidersBuilder.DateOf(name)?.ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture));

    [Fact]
    public void Knows_a_house_for_every_county()
    {
        Assert.Equal(42, CnasContractedProvidersBuilder.Houses.Count);
        Assert.Equal(42, CnasContractedProvidersBuilder.Houses.Values.Distinct(StringComparer.Ordinal).Count());
    }
}

public class InspHospitalTableTests
{
    // Real rows of INSP's "Spitale (unitati-paturi) 2020-2022" (spitale-unitati-paturi2020-2022.xlsx, read 2026-12-04): the
    // Ministry of Health's table for three years side by side, 13 columns per year; rows of the test geography's counties.
    private const string Table = """
         | |AN 2020| | | | | | | | | | | | |AN 2021| | | | | | | | | | | | |AN 2022| | | | | | | | | | | | |
         | |SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | | |SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | | |SPITALE| | | | | | |SPITALE PE FORURI TUTELARE| | | | |
         |  JUDETUL|UNITATI| | |PATURI| | | |Ministerul Sanatatii| |Administratia Locala| |Academia Romana| |UNITATI| | |PATURI| | | |Ministerul Sanatatii| |Administratia Locala| |Academia Romana| |UNITATI| | |PATURI| | | |Ministerul Sanatatii| |Administratia Locala| |Academia Romana|
         | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | | |TOTAL|din care:| |TOTAL|la %o|din care:| | | | | | |
         | | |urban|rural| |loc.|urban|rural|unitati|paturi|unit|paturi|unit|paturi| |urban|rural| |loc.|urban|rural|unitati|paturi|unit|paturi|unit|paturi| |urban|rural| |loc.|urban|rural|unitati|paturi|unit|paturi|unit|paturi
         |Total tara|331|300|31|116671|6.04|108034|8637|53|26364|277|89394|1|913|330|299|31|116598|6.07|107898|8700|53|26447|276|89238|1|913|329|298|31|117005|6.14|108418|8587|53|26407|275|89685|1|913
        1|Alba|9|9|0|2038|6.29|2038|0|0|0|9|2038|0|0|9|9|0|2049|6.38|2049|0|0|0|9|2049|0|0|9|9|0|2049|6.29|2049|0|0|0|9|2049|0|0
        11|Caras-S.|5|5|0|1743|6.47|1743|0|0|0|5|1743|0|0|5|5|0|1743|6.55|1743|0|0|0|5|1743|0|0|5|5|0|1743|7.08|1743|0|0|0|5|1743|0|0
        42|M.Bucuresti|42|42|0|16998|9.26|16998|0|22|10192|19|5893|1|913|42|42|0|16913|9.27|16913|0|22|10207|19|5793|1|913|42|42|0|16877|9.80|16877|0|22|10171|19|5793|1|913
        """;

    [Fact]
    public void Reads_each_year_block_as_a_ministry_table()
    {
        var context = CountyFixtures.Context();

        var blocks = HospitalBedsCountyBuilder.YearBlocks(CountyFixtures.Rows(Table));
        var observations = blocks.SelectMany(b => HospitalBedsCountyBuilder.ParseTable(b.Rows, b.Year, context)).ToList();

        Assert.Equal(["2020", "2021", "2022"], blocks.Select(b => b.Year));
        Assert.Equal(2038, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2020"));
        Assert.Equal(2049, CountyFixtures.Value(observations, "hospital_beds", "RO121", "2021"));
        Assert.Equal(5, CountyFixtures.Value(observations, "hospitals", "RO422", "2022"));
        Assert.Equal(16877, CountyFixtures.Value(observations, "hospital_beds", "RO321", "2022"));
        Assert.Equal(330, CountyFixtures.Value(observations, "hospitals", "RO", "2021"));
        Assert.Equal(117005, CountyFixtures.Value(observations, "hospital_beds", "RO", "2022"));
        Assert.Equal(24, observations.Count);
    }
}
