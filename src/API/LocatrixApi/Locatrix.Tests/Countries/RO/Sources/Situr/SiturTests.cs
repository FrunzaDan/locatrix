using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Situr;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Situr;

/// <summary>
/// SITUR lists (wave 23, ADR-0076). The sample <c>Fixtures/situr-cazari-sample.xlsx</c> holds eight real rows of
/// <c>listaCazari</c> as exported on 2026-12-08 (types, classifications, spaces, places, locality and county cells as
/// published), with every name, address, e-mail, web address, operator, registration, tax and authorisation number
/// replaced by "[removed]". The geography is <see cref="MatcherGeography"/> (real SIRUTA 2026-S1 rows).
/// </summary>
public class SiturTests
{
    private static readonly (GeographyReference Geography, UatLocalities Localities) Fixture = MatcherGeography.WithLocalities();

    private static SiturSheet Sample() =>
        SiturSheet.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "situr-cazari-sample.xlsx")));

    [Fact]
    public void Reads_the_title_date_header_and_rows_of_an_export()
    {
        var sheet = Sample();

        Assert.Equal(new DateOnly(2026, 12, 8), sheet.UpdatedOn);
        Assert.Equal(18, sheet.Columns.Count);
        Assert.Equal(8, sheet.Rows.Count);
        Assert.Equal("Com. Ciugud, Sat Limba", sheet.Rows[0]["Localitate"]);
        // Columns are found whatever the cedilla or comma: the export writes "Județ" with ț.
        Assert.Equal("ALBA", sheet.Rows[0]["Judeţ"]);
        Assert.Equal("40", sheet.Rows[1]["Număr locuri"]);
        Assert.Empty(SiturLists.Accommodation.MissingColumns(sheet));
    }

    [Theory]
    [InlineData("LISTA GHIZILOR DE TURISM ATESTAȚI - ACTUALIZATĂ LA 08.12.2026", 2026, 12, 8)]
    [InlineData("Lista structurilor … - actualizată la 1.3.2025", 2025, 3, 1)]
    public void Reads_the_date_of_a_title(string title, int year, int month, int day) =>
        Assert.Equal(new DateOnly(year, month, day), SiturSheet.DateIn(title));

    [Fact]
    public void A_title_without_a_date_has_none() => Assert.Null(SiturSheet.DateIn("LISTA PÂRTIILOR DE SCHI OMOLOGATE"));

    [Theory]
    [InlineData("Com. Albac, Sat Albac", "", new[] { "Com. Albac", "Com. Albac, Sat Albac", "Albac" })]
    [InlineData("Mun. Bucureşti, Sector 1", "Bucureşti", new[] { "Mun. Bucureşti", "Mun. Bucureşti, Sector 1", "Sector 1", "Bucureşti" })]
    [InlineData("Mun. Alba Iulia, Loc. Miceşti", "Alba Iulia", new[] { "Mun. Alba Iulia", "Mun. Alba Iulia, Loc. Miceşti", "Miceşti", "Alba Iulia" })]
    [InlineData("Oraş Abrud", "", new[] { "Oraş Abrud" })]
    [InlineData("", "Bucuresti", new[] { "Bucuresti" })]
    [InlineData("BRAN - POARTA", "", new[] { "BRAN - POARTA", "BRAN", "POARTA" })]
    [InlineData("Câmpulung-Muscel", "", new[] { "Câmpulung-Muscel" })]
    public void Locality_candidates_put_the_uat_first(string locality, string component, string[] expected) =>
        Assert.Equal(expected, SiturPlacer.LocalityCandidates(locality, component));

    [Fact]
    public void A_centre_address_gives_its_county_then_town_then_locality()
    {
        var (county, candidates) = SiturPlacer.CentreAddress("CONSTANŢA, Mun. Mangalia, Loc. Neptun, Aleea Steagurilor , nr. 1");
        Assert.Equal("CONSTANŢA", county);
        Assert.Equal(["Mun. Mangalia", "Neptun"], candidates);

        (county, candidates) = SiturPlacer.CentreAddress("ALBA, Mun. Alba Iulia, Strada Aleea Sf. Capistrano , nr. 28");
        Assert.Equal("ALBA", county);
        Assert.Equal(["Mun. Alba Iulia"], candidates);
    }

    // Real names of listaStatiuni (2026-12-08).
    [Theory]
    [InlineData("Zona turistică a comunei Borș", "Borș")]
    [InlineData("Zona Peștera-Padina, comuna Moroeni", "Moroeni")]
    [InlineData("Zona Băile Banffy (municipiul Toplița)", "Toplița")]
    [InlineData("Zona de agrement Băile Figa - orașul Beclean", "Beclean")]
    [InlineData("Zona turistică Cugir-Șureanu a orașului Cugir", "Cugir")]
    [InlineData("Eforie Nord", "Eforie Nord")]
    [InlineData("Neptun-Olimp", "Neptun-Olimp")]
    public void Resort_candidates_start_with_the_uat_the_name_gives(string name, string first) =>
        Assert.Equal(first, SiturPlacer.ResortCandidates(name)[0]);

    [Fact]
    public void A_hyphenated_resort_tries_each_part() =>
        Assert.Equal(["Neptun-Olimp", "Neptun", "Olimp"], SiturPlacer.ResortCandidates("Neptun-Olimp"));

    [Theory]
    [InlineData("3 - STELE", 3)]
    [InlineData("3  - MARGARETE", 3)]
    [InlineData("4 - Flori", 4)]
    [InlineData("1 STEA", 1)]
    [InlineData("3 - ", 3)]
    [InlineData("2", 2)]
    [InlineData("undefined - MARGARETE", null)]
    [InlineData("NaN - MARGARETE", null)]
    [InlineData(" - ", null)]
    [InlineData("", null)]
    public void Reads_the_classification_level(string category, int? level) => Assert.Equal(level, SiturDatasets.ClassLevel(category));

    [Theory]
    [InlineData("PENSIUNE TURISTICĂ", "guesthouses")]
    [InlineData("HOTEL APARTAMENT", "hotels")]
    [InlineData("CĂSUȚE TIP CAMPING", "camping")]
    [InlineData("NAVĂ FLUVIALĂ", "floating")]
    [InlineData("CAMERE DE ÎNCHIRIAT", "rooms_to_rent")]
    [InlineData("TABĂRĂ DE ELEVI", null)]
    public void Groups_accommodation_types(string type, string? group) => Assert.Equal(group, SiturDatasets.AccommodationGroup(type));

    [Theory]
    [InlineData("RESTAURANT CLASIC", "restaurants")]
    [InlineData("RESTAURANT-AUTOSERVIRE", "restaurants")]
    [InlineData("BAR DE ZI", "bars")]
    [InlineData("SNACK-BAR", "bars")]
    [InlineData("CAFE-BAR SAU CAFENEA", "bars")]
    [InlineData("CLUB SAU DISCO-BAR", "bars")]
    [InlineData("FAST-FOOD", "other")]
    [InlineData("TERASĂ", "other")]
    public void Groups_food_service_types(string type, string group) => Assert.Equal(group, SiturDatasets.FoodGroup(type));

    [Theory]
    [InlineData("16", 16.0)]
    [InlineData("-", null)]
    [InlineData("", null)]
    public void Reads_whole_counts(string cell, double? value) => Assert.Equal(value, SiturDatasets.WholeNumber(cell));

    [Fact]
    public void Counties_are_matched_as_the_lists_write_them()
    {
        Assert.Equal("RO321", SiturPlacer.MatchCounty(Fixture.Geography, "MUNICIPIUL BUCUREŞTI")?.Id);
        Assert.Equal("RO223", SiturPlacer.MatchCounty(Fixture.Geography, "CONSTANŢA")?.Id);
        Assert.Null(SiturPlacer.MatchCounty(Fixture.Geography, ""));
    }

    [Fact]
    public void Places_the_sample_rows_and_reports_the_others()
    {
        var issues = new IssueLog();
        var files = new[] { new SiturListFile(SiturLists.Accommodation, Sample(), DateTimeOffset.UnixEpoch) };

        var sums = SiturDatasetBuilder.Count(SiturDatasets.Accommodation, files, Fixture.Geography, Fixture.Localities, issues);

        double Value(string indicator, string uat) => sums.GetValueOrDefault((indicator, uat));
        Assert.Equal(1, Value("accommodation_units", "RO_1071")); // Com. Ciugud, Sat Limba
        Assert.Equal(1, Value("accommodation_units", "RO_1213")); // Mun. Aiud
        Assert.Equal(1, Value("accommodation_units", "RO_1017")); // Mun. Alba Iulia, Loc. Oarda
        Assert.Equal(1, Value("accommodation_units", "RO_1455")); // Oraş Câmpeni
        Assert.Equal(1, Value("accommodation_units", "RO_60455")); // Oraş Eforie, Loc. Eforie Nord
        Assert.Equal(1, Value("accommodation_units", "RO_179132")); // Mun. Bucureşti, Sector 1
        Assert.Equal(6, sums.Where(s => s.Key.Indicator == "accommodation_units").Sum(s => s.Value));
        Assert.Equal(40, Value("bed_places", "RO_1213"));
        Assert.Equal(20, Value("accommodation_spaces", "RO_1213"));
        Assert.Equal(40, Value("bed_places_rooms_to_rent", "RO_1213"));
        Assert.Equal(1, Value("accommodation_units_class_3", "RO_1071")); // 3 - MARGARETE
        Assert.Equal(1, Value("accommodation_units_class_2", "RO_1017"));
        Assert.Equal(1, Value("accommodation_units_5_places", "RO_1071")); // 6 places
        Assert.Equal(1, Value("accommodation_units_5_places", "RO_179132"));

        // "Beliş" is in Cluj, not Alba: the row is reported, never moved to another county; the blank row has no county.
        var unmatched = issues.Issues.Where(i => i.Code == IssueCodes.GeoUnmatched).Select(i => i.Message).ToList();
        Assert.Contains(unmatched, m => m.Contains("1 rows whose locality names no UAT", StringComparison.Ordinal) && m.Contains("'Beliş'", StringComparison.Ordinal));
        Assert.Contains(unmatched, m => m.Contains("1 rows with a blank county", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "situr.placement" && i.Message.Contains("8 rows, 6 placed on a UAT, 2 on no place", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "situr.cell" && i.Message.Contains("1 of 8 rows have no number of spaces", StringComparison.Ordinal));
    }

    [Fact]
    public void A_uat_whose_entries_all_give_no_number_has_no_value_and_is_reported()
    {
        // Rows shaped as listaCazari of 2026-12-08: Cârna's camping (5 spaces, "-" bed places) and Eforie Nord's hotel
        // "Vraja Mării" (30 spaces, "-" bed places), here placed in Alba's towns; "-" is no number, never a 0.
        var columns = Sample().Columns;
        SiturRow Row(int line, string type, string spaces, string places, string locality) =>
            SiturRow.Of(columns.Select(c => new KeyValuePair<string, string>(c, c switch
            {
                "Tip unitate" => type,
                "Tip categorie" => "2 - STELE",
                "Număr spații" => spaces,
                "Număr locuri" => places,
                "Localitate" => locality,
                "Judeţ" or "Județ" => "ALBA",
                _ => "",
            })), line);
        var sheet = new SiturSheet("LISTA … - ACTUALIZATĂ LA 08.12.2026", new DateOnly(2026, 12, 8), columns,
        [
            Row(3, "CAMPING", "5", "-", "Com. Ciugud, Sat Limba"),
            Row(4, "HOTEL", "30", "-", "Mun. Aiud"),
            Row(5, "HOTEL", "20", "40", "Mun. Aiud"),
            Row(6, "VILĂ TURISTICĂ", "-", "-", "Mun. Alba Iulia"),
        ]);
        var issues = new IssueLog();
        var noNumber = new Dictionary<(string, string), int>();
        var dataset = SiturDatasets.Accommodation;

        var perUat = SiturDatasetBuilder.Count(dataset, [new SiturListFile(SiturLists.Accommodation, sheet, DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, issues, null, noNumber);
        var observations = SiturDatasetBuilder.Observations(dataset, "2026", perUat, Fixture.Geography, issues, noNumber);
        SiturDatasetBuilder.ReportZeros(dataset, perUat, Fixture.Geography, issues, noNumber);

        double? Value(string indicator, string geo) => observations.SingleOrDefault(o => o.IndicatorId == indicator && o.GeoId == geo)?.Value;
        // Ciugud: its one unit gives no bed places: no value, in total and for campsites; its units and spaces are counted.
        Assert.Null(Value("bed_places", "RO_1071"));
        Assert.Null(Value("bed_places_camping", "RO_1071"));
        Assert.Equal(1, Value("accommodation_units", "RO_1071"));
        Assert.Equal(5, Value("accommodation_spaces", "RO_1071"));
        // Alba Iulia: neither spaces nor bed places. Aiud: the numbers given are summed. A UAT with no unit keeps its 0.
        Assert.Null(Value("accommodation_spaces", "RO_1017"));
        Assert.Null(Value("bed_places", "RO_1017"));
        Assert.Equal(40, Value("bed_places", "RO_1213"));
        Assert.Equal(0, Value("bed_places", "RO_1455"));
        // The county and the country sum the numbers given (published, as the sums check compares complete counties only).
        Assert.Equal(40, Value("bed_places", "RO121"));
        Assert.Equal(55, Value("accommodation_spaces", "RO121"));

        var withheld = Assert.Single(issues.Issues, i => i.Code == "situr.no_number" && i.Severity == IssueSeverity.Warning && i.Message.Contains(" of bed_places:", StringComparison.Ordinal));
        Assert.StartsWith("2 UATs have no value of bed_places", withheld.Message, StringComparison.Ordinal);
        Assert.Contains("Ciugud (RO_1071, 1)", withheld.Message, StringComparison.Ordinal);
        Assert.Contains(issues.Issues, i => i.Code == "situr.no_number" && i.Severity == IssueSeverity.Info
            && i.Message.StartsWith("1 UATs have a value of bed_places that sums only the entries giving a number", StringComparison.Ordinal) && i.Message.Contains("Aiud (RO_1213, 1)", StringComparison.Ordinal));
        Assert.DoesNotContain(issues.Issues, i => i.Code == "situr.zero_with_entries");
    }

    [Fact]
    public void Every_uat_gets_a_value_and_counties_are_their_sums()
    {
        var issues = new IssueLog();
        var perUat = new Dictionary<(string, string), double> { [("information_centres", "RO_1017")] = 1, [("information_centres", "RO_1213")] = 2 };

        var observations = SiturDatasetBuilder.Observations(SiturDatasets.InformationCentres, "2026", perUat, Fixture.Geography, issues);

        Assert.Equal(Fixture.Geography.AtLevel(GeoLevels.Lau).Count(), observations.Count(o => o.GeoId.StartsWith("RO_", StringComparison.Ordinal)));
        Assert.Equal(0, observations.Single(o => o.GeoId == "RO_1071").Value);
        Assert.Equal(3, observations.Single(o => o.GeoId == "RO121").Value);
        Assert.Equal(3, observations.Single(o => o.GeoId == "RO").Value);
    }

    [Fact]
    public void A_repeated_resort_row_is_counted_once_and_reported()
    {
        // listaStatiuni lines 34 and 35 (2026-12-08): "Salonta | Local | BIHOR" twice.
        static SiturRow Row(int line) => SiturRow.Of([new("Denumire", "Salonta"), new("Tip", "Local"), new("Județ", "BIHOR")], line);
        var sheet = new SiturSheet("LISTA … - ACTUALIZATĂ LA 08.12.2026", new DateOnly(2026, 12, 8), ["Denumire", "Tip", "Județ"], [Row(34), Row(35)]);
        var issues = new IssueLog();

        SiturDatasetBuilder.Count(SiturDatasets.Resorts, [new SiturListFile(SiturLists.Resorts, sheet, DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, issues);

        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.DuplicateObservation && i.Message.Contains("line 35: BIHOR SALONTA LOCAL", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == "situr.placement" && i.Message.Contains("SITUR listaStatiuni: 1 rows", StringComparison.Ordinal));
    }

    [Fact]
    public void A_list_without_a_required_column_fails()
    {
        var sheet = new SiturSheet("LISTA - ACTUALIZATĂ LA 08.12.2026", new DateOnly(2026, 12, 8), ["Denumire", "Județ"], []);
        Assert.Throws<InvalidDataException>(() => SiturDatasetBuilder.Count(
            SiturDatasets.Resorts, [new SiturListFile(SiturLists.Resorts, sheet, DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, new IssueLog()));
    }

    [Fact]
    public void Datasets_stay_under_the_indicator_cap_with_unique_ids()
    {
        foreach (var dataset in SiturDatasets.All)
        {
            Assert.InRange(dataset.Measures.Count, 1, SiturDatasets.MaxIndicators);
            Assert.Equal(dataset.Measures.Count, dataset.Measures.Select(m => m.Indicator.Id).Distinct(StringComparer.Ordinal).Count());
            Assert.StartsWith("ro-situr-", dataset.Id, StringComparison.Ordinal);
        }

        Assert.Equal(31, SiturDatasets.Accommodation.Measures.Count);
    }

    [Fact]
    public void A_dataset_whose_lists_have_different_years_uses_the_latest_and_warns()
    {
        static SiturListFile File(SiturList list, DateOnly date) => new(list, new SiturSheet("t", date, ["a", "b"], []), DateTimeOffset.UnixEpoch);
        var issues = new IssueLog();

        var (period, latest) = SiturDatasetBuilder.Period(
            [File(SiturLists.AccommodationStruckOff, new DateOnly(2026, 12, 8)), File(SiturLists.AgenciesWithdrawn, new DateOnly(2027, 1, 2))], issues);

        Assert.Equal("2027", period);
        Assert.Equal(new DateOnly(2027, 1, 2), latest);
        Assert.Contains(issues.Issues, i => i.Code == "situr.dates");
    }
}
