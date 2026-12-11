using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Situr;
using Locatrix.Domain.Items;
using Locatrix.Tests.Countries.RO.Geography;

namespace Locatrix.Tests.Countries.RO.Sources.Situr;

/// <summary>
/// The records behind SITUR's counts (ADR-0083, owner rule 2026-12-11: legal entities only). Rows are in the shape of
/// the 2026-12-08 exports (listaCazari, listaAgentii, listaPartii, listaStatiuni); the company rows keep the register's
/// kind of cells, the sole-trader row is a real "P.F.A." row of listaCazari.
/// </summary>
public class SiturItemsTests
{
    private static readonly (Locatrix.BusinessLogic.Core.Geography.GeographyReference Geography, Locatrix.BusinessLogic.Countries.RO.Geography.UatLocalities Localities) Fixture = MatcherGeography.WithLocalities();

    private static SiturRow Row(params string[] cells)
    {
        var pairs = new List<KeyValuePair<string, string>>();
        for (var i = 0; i < cells.Length; i += 2)
        {
            pairs.Add(new(cells[i], cells[i + 1]));
        }

        return SiturRow.Of(pairs);
    }

    private static SiturRow SoleTraderUnit() => Row(
        "Tip unitate", "CAMERE DE ÎNCHIRIAT", "Nume unitate", "CASA 57", "Tip categorie", "1 - STELE", "Număr spații", "3", "Număr locuri", "12",
        "Alte detalii adresă", "STR. Strada Armand Călinescu , NR. 2C", "Localitate componentă", "Eforie", "Localitate", "Oraş Eforie, Loc. Eforie Nord",
        "Județ", "CONSTANŢA", "Tip Operator Economic", "PFA, Întreprinedre Individuala sau Familiala", "Operator Economic", "NEACȘU LUIZA-MARIA P.F.A.",
        "Număr autorizație", "43100");

    private static SiturRow CompanyUnit() => Row(
        "Tip unitate", "PENSIUNE TURISTICĂ", "Nume unitate", "OLIMP PLAJA", "Tip categorie", "3 - STELE", "Număr spații", "5", "Număr locuri", "10",
        "Alte detalii adresă", "STR. Strada Plopilor , NR. 4", "Localitate componentă", "Eforie", "Localitate", "Oraş Eforie, Loc. Eforie Nord",
        "Județ", "CONSTANŢA", "Tip Operator Economic", "Societate Comerciala – S.R.L., S.A. etc", "Operator Economic", "VILA LARA & MAYA SRL",
        "Număr autorizație", "38748");

    private static SiturRow PersonOperatorUnit() => Row(
        "Tip unitate", "PENSIUNE TURISTICĂ", "Nume unitate", "CASA MARIA", "Tip categorie", "4 - FLORI", "Număr spații", "5", "Număr locuri", "14",
        "Alte detalii adresă", "STR. Strada Iancu Gonţea , NR. 362", "Localitate componentă", "Eforie", "Localitate", "Oraş Eforie, Loc. Eforie Nord",
        "Județ", "CONSTANŢA", "Tip Operator Economic", "Societate Comerciala – S.R.L., S.A. etc", "Operator Economic", "ARIŞANU GH. MARIA ANGELA",
        "Număr autorizație", "17109");

    private static SiturSheet Sheet(SiturList list, params SiturRow[] rows) =>
        new("LISTA … - ACTUALIZATĂ LA 08.12.2026", new DateOnly(2026, 12, 8), [.. list.Columns.Select(c => c[0])], rows);

    [Theory]
    [InlineData("ALEXCRYS LUX TRAVEL SRL", true)]
    [InlineData("SC Elod Sport SRL", true)]
    [InlineData("DAN SCHI SPORT ARIEȘENI S.R.L.", true)]
    [InlineData("SC OYL COMPANY HOLDING AG SRL", true)]
    [InlineData("Primăria comunei Moneasa", true)]
    [InlineData("NEACȘU LUIZA-MARIA P.F.A.", false)]
    [InlineData("CIULACU EUGENIA Î.I.", false)]
    [InlineData("BERTEANU ANDREI-BOGDAN", false)]
    [InlineData("TURCU IULIA - ANDREEA", false)]
    [InlineData("DRĂCEA CRISTINEL PFA", false)]
    [InlineData("", false)]
    [InlineData("-", false)]
    public void Only_a_company_or_public_body_is_a_legal_entity(string operatorName, bool expected) =>
        Assert.Equal(expected, SiturItems.IsLegalEntity(operatorName));

    [Theory]
    [InlineData("CASA MARIA", true)]
    [InlineData("Vila Lara & Maya", true)]
    [InlineData("MIHAELA", true)]
    [InlineData("ALPIN 2003", false)]
    [InlineData("OLIMP PLAJA", false)]
    [InlineData("Pârtia Curmătura 1-C1", false)]
    public void A_name_that_is_only_given_names_is_a_persons(string name, bool expected) => Assert.Equal(expected, SiturItems.IsPersonLike(name));

    [Fact]
    public void A_sole_trader_unit_has_no_name_and_no_operator_but_its_type_and_address()
    {
        var item = SiturItems.Accommodation(SoleTraderUnit());

        Assert.Null(item.Name);
        Assert.Equal("43100", item.Ref);
        Assert.NotNull(item.Fields);
        Assert.Equal("CAMERE DE ÎNCHIRIAT", item.Fields["kind"]);
        Assert.Equal("STR. Strada Armand Călinescu , NR. 2C", item.Fields["address"]);
        Assert.Equal("12 locuri, 3 spații", item.Fields["capacity"]);
        Assert.DoesNotContain("operator", item.Fields.Keys);
        Assert.DoesNotContain(item.Fields.Values, v => v.Contains("NEAC", StringComparison.Ordinal));
    }

    [Fact]
    public void A_unit_of_a_company_has_its_name_and_operator()
    {
        var item = SiturItems.Accommodation(CompanyUnit());

        Assert.Equal("OLIMP PLAJA", item.Name);
        Assert.Equal("VILA LARA & MAYA SRL", item.Fields!["operator"]);
        Assert.Equal("3 - STELE", item.Fields["category"]);
    }

    [Fact]
    public void A_unit_whose_operator_is_a_person_has_no_name_even_when_the_register_calls_it_a_company()
    {
        var item = SiturItems.Accommodation(PersonOperatorUnit());

        Assert.Null(item.Name);
        Assert.DoesNotContain("operator", item.Fields!.Keys);
    }

    [Fact]
    public void Records_add_up_to_the_counts_with_spaces_and_places_weighted()
    {
        var list = SiturLists.Accommodation;
        var sheet = Sheet(list, SoleTraderUnit(), CompanyUnit(), PersonOperatorUnit());
        var records = new Dictionary<(string Indicator, string UatId), List<CountedItem>>();

        var sums = SiturDatasetBuilder.Count(SiturDatasets.Accommodation, [new SiturListFile(list, sheet, DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, new IssueLog(), records);

        const string Eforie = "RO_60455";
        Assert.Equal(3, sums[("accommodation_units", Eforie)]);
        Assert.Equal(36, sums[("bed_places", Eforie)]);
        foreach (var ((indicator, uat), items) in records)
        {
            Assert.Equal(sums[(indicator, uat)], items.Sum(i => i.Weight ?? 1));
        }

        Assert.Equal([12d, 10d, 14d], records[("bed_places", Eforie)].Select(i => i.Weight!.Value));
        Assert.False(records.ContainsKey(("accommodation_spaces", Eforie)));
        Assert.Equal(3, records[("accommodation_units_5_places", Eforie)].Count);
        Assert.Equal(1, sums[("accommodation_units_class_3", Eforie)]);
        Assert.Equal("OLIMP PLAJA", records[("accommodation_units_class_3", Eforie)].Single().Name);
        var entries = SiturDatasetBuilder.Items(records, "2026");
        Assert.Contains("accommodation_units_class_1", entries.Select(e => e.Indicator));
    }

    [Fact]
    public void A_unit_without_a_number_of_places_is_not_in_the_places_records()
    {
        var list = SiturLists.Accommodation;
        var noPlaces = Row("Tip unitate", "APARTAMENTE DE ÎNCHIRIAT", "Nume unitate", "AMAZONIS", "Tip categorie", "3 - STELE", "Număr spații", "-", "Număr locuri", "-",
            "Localitate", "Oraş Eforie, Loc. Eforie Nord", "Județ", "CONSTANŢA", "Operator Economic", "X SRL", "Număr autorizație", "25226");
        var records = new Dictionary<(string Indicator, string UatId), List<CountedItem>>();

        var sums = SiturDatasetBuilder.Count(SiturDatasets.Accommodation, [new SiturListFile(list, Sheet(list, noPlaces), DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, new IssueLog(), records);

        Assert.Equal(1, sums[("accommodation_units", "RO_60455")]);
        Assert.False(records.ContainsKey(("bed_places", "RO_60455")));
        Assert.False(sums.ContainsKey(("bed_places", "RO_60455")));
        Assert.Single(records[("accommodation_units", "RO_60455")]);
    }

    [Fact]
    public void Agency_records_carry_the_licence_as_their_reference()
    {
        var agency = Row("Număr LICENȚĂ", "1", "Operator economic", "ALEXCRYS LUX TRAVEL SRL", "Denumirea agenției", "LUX TRAVEL", "Adresă", "STR. Ion Pillat  , BL. V2C",
            "Localitate", "Oraş Mioveni", "Județ", "ARGEŞ", "Tip agenție", "Intermediara");
        var sole = Row("Număr LICENȚĂ", "7", "Operator economic", "POPESCU ION II", "Denumirea agenției", "DRUM BUN", "Adresă", "NR. 5", "Tip agenție", "Organizatoare");

        var item = SiturItems.Agency(agency);
        var soleItem = SiturItems.Agency(sole);

        Assert.Equal("LUX TRAVEL", item.Name);
        Assert.Equal("1", item.Ref);
        Assert.Equal("Intermediara", item.Fields!["kind"]);
        Assert.Null(soleItem.Name);
        Assert.DoesNotContain("operator", soleItem.Fields!.Keys);
    }

    [Fact]
    public void A_slope_is_weighted_by_its_length_and_a_struck_off_unit_has_its_reason()
    {
        var slope = Row("Nr. certificat", "92", "Denumire pârtie schi", "VÂRTOP II", "Administrator", "DAN SCHI SPORT ARIEȘENI S.R.L.", "Amplasare", "Oraş Câmpeni",
            "Județ", "ALBA", "Lungime (metri)", "430", "Grad de dificultate", "Medie");
        var struck = Row("Tip structură", "RESTAURANT CLASIC", "Denumirea unității", "PERLA", "Operator Economic", "X SRL", "Detalii adresă", "NR. 32", "Localitate", "Com. Albac",
            "Nr. certificat", "5577/3405A", "Motivație", "CERERE RADIERE-343790/14.10.2024");

        var slopeItem = SiturItems.Slope(slope);
        var foodItem = SiturItems.FoodUnit(struck);

        Assert.Equal("VÂRTOP II", slopeItem.Name);
        Assert.Equal("430 m", slopeItem.Fields!["length"]);
        Assert.Equal("92", slopeItem.Ref);
        Assert.Equal("CERERE RADIERE-343790/14.10.2024", foodItem.Fields!["status"]);
        Assert.Equal("5577/3405A", foodItem.Ref);

        var list = SiturLists.SkiSlopes;
        var records = new Dictionary<(string Indicator, string UatId), List<CountedItem>>();
        var sums = SiturDatasetBuilder.Count(SiturDatasets.SkiSlopes, [new SiturListFile(list, Sheet(list, slope), DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, new IssueLog(), records);
        var uat = sums.Keys.First(k => k.Indicator == "ski_slopes").UatId;
        Assert.Equal(430, records[("ski_slope_length", uat)].Single().Weight);
        Assert.Null(records[("ski_slopes", uat)].Single().Weight);
        Assert.Equal(430, sums[("ski_slope_length", uat)]);
    }

    [Fact]
    public void Resorts_and_food_service_lists_follow_the_itemised_measures()
    {
        Assert.All(SiturDatasets.Resorts.Measures, m => Assert.True(m.Itemised));
        Assert.All(SiturDatasets.Agencies.Measures, m => Assert.True(m.Itemised));
        Assert.All(SiturDatasets.Delisted.Measures, m => Assert.True(m.Itemised));
        Assert.All(SiturDatasets.SkiSlopes.Measures, m => Assert.True(m.Itemised));
        Assert.All(SiturDatasets.FoodService.Measures, m => Assert.True(m.Itemised));
        Assert.All(SiturDatasets.InformationCentres.Measures, m => Assert.True(m.Itemised));
        Assert.All(SiturDatasets.Accommodation.Measures, m => Assert.Equal(m.Indicator.Id != "accommodation_spaces", m.Itemised));
        Assert.Equal("Salonta", SiturItems.Resort(Row("Denumire", "Salonta", "Tip", "Local")).Name);
    }

    [Fact]
    public void A_food_unit_and_an_information_centre_are_records_with_their_reference()
    {
        var food = Row("Tip structură", "RESTAURANT CLASIC", "Denumirea unității", "PERLA", "Categoria", "3 - STELE", "Nr. locuri", "40", "Detalii adresă", "NR. 32",
            "Localitate/Sector", "Oraş Eforie", "Județ", "CONSTANŢA", "Operator Economic", "ALPIN 2003 S.R.L.", "Număr certificat", "5577/3405A");
        var centre = Row("Denumire centru", "Centrul Național de Informare și Promovare Turistică Alba Iulia", "Certificat de acreditare/reacreditare nr.", "9 din 30.07.2021",
            "Administrator centru", " Consiliul Local Alba", "Adresă", "ALBA, Mun. Alba Iulia, Strada Aleea Sf. Capistrano , nr. 28", "Telefon", "0371337148", "Email", "turism@apulum.ro");

        var foodItem = SiturItems.FoodUnit(food);
        var centreItem = SiturItems.Centre(centre);

        Assert.Equal("PERLA", foodItem.Name);
        Assert.Equal("40", foodItem.Fields!["capacity"]);
        Assert.Equal("5577/3405A", foodItem.Ref);
        Assert.Equal("Centrul Național de Informare și Promovare Turistică Alba Iulia", centreItem.Name);
        Assert.Equal("9 din 30.07.2021", centreItem.Ref);
        Assert.Equal("Consiliul Local Alba", centreItem.Fields!["operator"]);
        Assert.DoesNotContain(centreItem.Fields.Values, v => v.Contains('@', StringComparison.Ordinal) || v.Contains("0371", StringComparison.Ordinal));

        var list = SiturLists.InformationCentres;
        var records = new Dictionary<(string Indicator, string UatId), List<CountedItem>>();
        var sums = SiturDatasetBuilder.Count(SiturDatasets.InformationCentres, [new SiturListFile(list, Sheet(list, centre), DateTimeOffset.UnixEpoch)], Fixture.Geography, Fixture.Localities, new IssueLog(), records);
        foreach (var ((indicator, uat), items) in records)
        {
            Assert.Equal(sums[(indicator, uat)], items.Sum(i => i.Weight ?? 1));
        }
    }
}
