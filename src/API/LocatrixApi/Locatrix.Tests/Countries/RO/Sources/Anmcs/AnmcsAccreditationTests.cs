using Locatrix.BusinessLogic.Countries.RO.Sources.Anmcs;
using Locatrix.Domain.Build;
using Locatrix.Tests.Sources.Ckan;

namespace Locatrix.Tests.Countries.RO.Sources.Anmcs;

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

    // Real rows of "Acreditarea unitatilor sanitare cu paturi decembrie 2020" (read 2026-12-11; e-mail cells cut): every
    // column the list behind a count reads, a private company with "privat" as its authority.
    private const string List2020 = """
        Nr. Crt.|Nume|Cod A.N.M.C.S.|Judet|Clasificare|TIP USP (în funcție de specificul patologiei tratate)|TIP USP (în funcție de regimul proprietății)|Adresa completa a sediului principal|Site oficial|Autoritatea tutelara|Acreditare ciclul I|Acreditare ciclul II
        3|SPITALUL CLINIC NICOLAE MALAXA|A003|București|III|general|public|Sos. Vergului, Nr.12, Sector 2,BUCURESTI|www.spitalmalaxa.ro|ASSMB|Acreditat|În proces de evaluare
        19|S.C. CENTRUL MEDICAL UNIREA SRL|A019|București|Neclasificat|specialitate|privat|STR. CONSTANTIN DOBROGEANU GHEREA NR. 85, SECTOR 1|https://www.reginamaria.ro/spitale/spitalul-baneasa|privat|Acreditat|Categoria II Acreditat cu recomandări
        24|SPITAL MUNICIPAL BLAJ|A024|Alba|IV|general|public|STR. POET ANDREI MUREŞANU, NR. 16, BLAJ, JUD. ALBA, 515400|www.spitalblaj.ro|UAT Municipiul Blaj|Acreditat|În proces de evaluare
        48|SC CMC PRAXIS SRL|A054|Alba|V|general|privat|STR. TULNICULUI, NR. 24, LOC. ALBA IULIA, JUD. ALBA|www.doctorcibu.ro|privat|Acreditat|Categoria V Decizie de prelungire a procesului de acreditare
        """;

    [Fact]
    public void Lists_the_hospitals_behind_every_count_and_they_add_up_to_it()
    {
        var context = CountyFixtures.Context();
        var items = new List<Locatrix.Domain.Items.ItemEntry>();

        var observations = AnmcsAccreditationBuilder.ReadList(CountyFixtures.Rows(List2020), "2020", context, items);

        foreach (var entry in items)
        {
            Assert.Equal(CountyFixtures.Value(observations, entry.Indicator, entry.Place, entry.Period), entry.Items.Count);
        }

        Assert.Equal(observations.Count(o => o.GeoId != "RO" && o.Value > 0), items.Count);
        var blaj = Assert.Single(items.Single(e => e.Indicator == "hospitals_in_accreditation" && e.Place == "RO121").Items);
        Assert.Equal("SPITAL MUNICIPAL BLAJ", blaj.Name);
        Assert.Equal("A024", blaj.Ref);
        Assert.Equal("În proces de evaluare", blaj.Fields!["status"]);
        Assert.Equal("general", blaj.Fields["kind"]);
        Assert.Equal("UAT Municipiul Blaj", blaj.Fields["operator"]);
        Assert.Equal("www.spitalblaj.ro", blaj.Fields["website"]);
        Assert.Equal("STR. POET ANDREI MUREŞANU, NR. 16, BLAJ, JUD. ALBA, 515400", blaj.Fields["address"]);
        var unirea = Assert.Single(items.Single(e => e.Indicator == "hospitals_category_ii" && e.Place == "RO321").Items);
        Assert.Equal("Categoria II Acreditat cu recomandări", unirea.Fields!["category"]);
        Assert.False(unirea.Fields.ContainsKey("operator")); // "privat": no owner is shown
        Assert.Same(unirea, Assert.Single(items.Single(e => e.Indicator == "hospitals_with_category" && e.Place == "RO321").Items));
        Assert.Null(items.Single(e => e.Indicator == "hospitals_in_accreditation" && e.Place == "RO321").Items[0].Fields!.GetValueOrDefault("operator")); // "ASSMB" is not spelt out
    }

    [Fact]
    public void Lists_the_2023_2025_layout_with_the_period_of_the_category()
    {
        var context = CountyFixtures.Context();
        var items = new List<Locatrix.Domain.Items.ItemEntry>();
        const string rows = """
            Nr.crt.|Denumirea unității sanitare cu paturi|Județul|Hotărârea Colegiului director|Ordinul de încadrare|Categoria de acreditare|Situția criteriilor||||Perioada de încadrare în categoria de acreditare (reîncadrarea se face în funcție de nivelul de îndeplinire a graficului de remediere a neconformităților)
            93|SPITALUL JUDEȚEAN DE URGENȚĂ ALBA IULIA|ALBA |12/31.07.2024|250/06.08.2024|III - ACREDITAT CU REZERVE|88.41%|13.99%|Există,  24 luni|0|06.08.2024-05.08.2029
            """;

        AnmcsAccreditationBuilder.ReadList(CountyFixtures.Rows(rows), "2025", context, items);

        var hospital = Assert.Single(items.Single(e => e.Indicator == "hospitals_category_iii").Items);
        Assert.Equal("SPITALUL JUDEȚEAN DE URGENȚĂ ALBA IULIA", hospital.Name);
        Assert.Equal("III - ACREDITAT CU REZERVE", hospital.Fields!["category"]);
        Assert.Equal("06.08.2024-05.08.2029", hospital.Fields["period"]);
        Assert.Null(hospital.Ref);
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
