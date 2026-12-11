using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Sources.Osm;

/// <summary>The records behind the <c>osm-count</c> values (ADR-0083): which counts list them, the fields, names left out.</summary>
public class OsmCountItemsTests
{
    private static readonly GeometryFactory Factory = new(new PrecisionModel(), 4326);

    private static Dictionary<string, string> Tags(params string[] pairs) =>
        pairs.Select(p => p.Split('=', 2)).ToDictionary(p => p[0], p => p[1], StringComparer.Ordinal);

    private static OsmPoi Poi(OsmElementType type, long id, Dictionary<string, string> tags) =>
        new(type, id, Factory.CreatePoint(new Coordinate(24.15, 45.79)), OsmShape.Point, tags);

    private static OsmCountIndicator Indicator(string spec, string id) => DatasetSpecs.Embedded.Spec<OsmCountSpec>(spec).Indicator(id);

    [Fact]
    public void The_plain_counts_of_schools_health_facilities_pharmacies_supermarkets_and_fuel_list_their_elements_and_the_others_do_not()
    {
        var listed = DatasetSpecs.Embedded.Of<OsmCountSpec>().SelectMany(s => s.Indicators.Where(i => i.Items).Select(i => $"{s.DatasetId}/{i.Definition.Id}"));
        Assert.Equal(
            [
                "ro-osm-fuel-charging/ev_charging_stations", "ro-osm-fuel-charging/fuel_stations", "ro-osm-health-facilities/clinics",
                "ro-osm-health-facilities/doctors", "ro-osm-health-facilities/hospitals", "ro-osm-pharmacies/pharmacies",
                "ro-osm-schools/kindergartens", "ro-osm-schools/schools", "ro-osm-supermarkets/supermarkets",
            ],
            listed.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void An_element_is_listed_with_its_name_tag_operator_address_website_and_osm_link()
    {
        // way/98467239 of Geofabrik's Romania extract of 2026-12-10 (Sălaj), with the tags its record shows, and a phone.
        // An institution named after a poet keeps its name.
        var school = Poi(OsmElementType.Way, 98467239, Tags(
            "amenity=school", "name=Şcoala Gimnazială \"Ady Endre\" Lompirt", "operator=Liceul Tehnologic Numărul 1",
            "addr:street=Strada Ady Endre", "addr:housenumber=12", "addr:city=Lompirt", "addr:postcode=457331",
            "website=https://www.litesa.ro/index.php/contact", "phone=+40 000 000 000"));

        var item = OsmCountItems.Item(school, Indicator("ro-osm-schools", "schools").Filter, new HashSet<string>(), out var leftOut);

        Assert.False(leftOut);
        Assert.Equal("Şcoala Gimnazială \"Ady Endre\" Lompirt", item.Name);
        Assert.Equal(("way/98467239", "https://www.openstreetmap.org/way/98467239"), (item.Ref, item.Url));
        Assert.Equal(
            new Dictionary<string, string>
            {
                [ItemFields.Kind] = "amenity=school",
                [ItemFields.Operator] = "Liceul Tehnologic Numărul 1",
                [ItemFields.Address] = "Strada Ady Endre 12, Lompirt, 457331",
                [ItemFields.Website] = "https://www.litesa.ro/index.php/contact",
            },
            item.Fields);
        Assert.Null(item.Weight); // contact details such as the phone are never published
    }

    [Fact]
    public void A_chains_name_is_kept_though_it_reads_dr()
    {
        // node/10961019577 in Cisnădie (extract of 2026-12-10): "Dr. Max", untagged with its brand; about a hundred other
        // pharmacies of the count carry brand=Dr. Max, so the name is the chain's.
        var pharmacy = Poi(OsmElementType.Node, 10961019577, Tags("amenity=pharmacy", "name=Dr. Max", "addr:street=Piața Revoluției", "addr:city=Cisnădie"));
        var branded = Poi(OsmElementType.Node, 1, Tags("amenity=pharmacy", "name=Dr. Max", "brand=Dr. Max"));
        var filter = Indicator("ro-osm-pharmacies", "pharmacies").Filter;

        var item = OsmCountItems.Item(pharmacy, filter, OsmCountItems.Brands([pharmacy, branded]), out var leftOut);

        Assert.False(leftOut);
        Assert.Equal("Dr. Max", item.Name);
        Assert.Equal("Piața Revoluției, Cisnădie", item.Fields![ItemFields.Address]);
        // Without a brand among the elements, the same name reads as a doctor's: left out, tag and address kept.
        var alone = OsmCountItems.Item(pharmacy, filter, OsmCountItems.Brands([pharmacy]), out var dropped);
        Assert.True(dropped);
        Assert.Null(alone.Name);
        Assert.Equal([ItemFields.Address, ItemFields.Kind], alone.Fields!.Keys.Order(StringComparer.Ordinal));
        Assert.Equal(["DR MAX"], OsmCountItems.Brands([branded, Poi(OsmElementType.Node, 2, Tags("amenity=pharmacy", "brand=Dr."))]));
    }

    [Fact]
    public void The_kind_is_the_condition_the_element_met_as_it_has_it()
    {
        var hospitals = Indicator("ro-osm-health-facilities", "hospitals").Filter;
        Assert.Equal("healthcare=hospital", hospitals.MatchedBy(Tags("healthcare=hospital", "building=yes")));
        Assert.Equal("amenity=hospital", hospitals.MatchedBy(Tags("amenity=hospital", "healthcare=hospital")));
        Assert.Null(hospitals.MatchedBy(Tags("amenity=clinic")));
    }

    [Theory]
    [InlineData("Cabinet Medical Individual Dr. Ionescu Maria", true)]
    [InlineData("Dr. Popescu", true)]
    [InlineData("CMI Dr Pop", true)]
    [InlineData("Farmacia Dr. Vasilescu", true)]
    [InlineData("Ionescu Andrei PFA", true)]
    [InlineData("Popa Elena P.F.A.", true)]
    [InlineData("Marin Ion I.I.", true)]
    [InlineData("Pavilionul II", false)]
    [InlineData("Dr. Mester György Általános Iskola", false)]
    [InlineData("Întreprindere individuală Georgescu", true)]
    [InlineData("Spitalul Clinic de Urgență pentru Copii „Dr. Victor Gomoiu”", false)]
    [InlineData("Școala Gimnazială „Ion Creangă”", false)]
    [InlineData("Liceul Teoretic Nr. II", false)]
    [InlineData("Farmacia Catena", false)]
    [InlineData("Petrom", false)]
    [InlineData("Grădinița cu Program Prelungit Nr. 5", false)]
    [InlineData("C.P.I. Madalina Ghizu", true)]
    [InlineData("C.M.I Oftalmologic Dr. Paris Cristina", true)]
    [InlineData("Psihoterapeut Gianina Georgeta Lupu", true)]
    [InlineData("Centrul Medical Brâncoveanu", false)]
    public void A_name_that_reads_as_a_persons_is_told_from_an_institutions(string name, bool personLike)
    {
        Assert.Equal(personLike, OsmCountItems.PersonLike(name));
    }

    [Theory]
    [InlineData("Spitalul Județean de Urgență Slatina - Secția Psihiatrie", true)]
    [InlineData("Centrul Medical Brâncoveanu", true)]
    [InlineData("Dispensarul Medical Ilovița", true)]
    [InlineData("DERMAMED S.R.L.", true)]
    [InlineData("SC BioMed Center SRL", true)]
    [InlineData("Consiliul Local Bărbătești", true)]
    [InlineData("Dr. Antohi", false)]
    [InlineData("Cabinet Medical Cadar Sorin", false)]
    [InlineData("Cabinet Medical Dr. Ionescu SRL", false)]
    [InlineData("Ghita Minodora Crisanda", false)]
    [InlineData("Vlad", false)]
    [InlineData("Cabinet medical", false)]
    public void A_doctors_practice_keeps_a_name_only_when_it_is_clearly_an_institutions(string name, bool institution)
    {
        Assert.Equal(institution, OsmCountItems.InstitutionLike(name));
        Assert.True(OsmCountItems.InstitutionLike("Dr. Max Pharma", new HashSet<string> { "DR MAX" }));
    }

    [Fact]
    public void A_doctors_practice_with_a_company_name_keeps_it_and_one_with_a_persons_name_is_listed_by_its_tag_and_address_only()
    {
        var filter = Indicator("ro-osm-health-facilities", "doctors").Filter;
        var company = Poi(OsmElementType.Node, 1, Tags("amenity=doctors", "name=Centrul Medical Cardiomed", "operator=Entmed Clinique S.R.L.", "addr:street=Strada Mare"));
        var person = Poi(OsmElementType.Node, 2, Tags("amenity=doctors", "name=Ionescu Maria", "operator=Ionescu Maria", "addr:street=Strada Mică"));

        var kept = OsmCountItems.Item(company, filter, new HashSet<string>(), out var keptLeftOut);
        var dropped = OsmCountItems.Item(person, filter, new HashSet<string>(), out var droppedLeftOut);

        Assert.False(keptLeftOut);
        Assert.Equal("Centrul Medical Cardiomed", kept.Name);
        Assert.Equal("Entmed Clinique S.R.L.", kept.Fields![ItemFields.Operator]);
        Assert.True(droppedLeftOut);
        Assert.Null(dropped.Name);
        Assert.Equal([ItemFields.Address, ItemFields.Kind], dropped.Fields!.Keys.Order(StringComparer.Ordinal));
    }

    [Fact]
    public void A_supermarket_keeps_a_name_only_when_it_is_a_chains_or_a_companys()
    {
        var filter = Indicator("ro-osm-supermarkets", "supermarkets").Filter;
        OsmPoi Shop(long id, string name, string? brand = null) =>
            Poi(OsmElementType.Node, id, Tags(brand is null ? ["shop=supermarket", $"name={name}"] : ["shop=supermarket", $"name={name}", $"brand={brand}"]));
        var chain = Enumerable.Range(1, 5).Select(i => Shop(i, "Darina")).ToList();
        var counted = chain.Concat([Shop(10, "Lidl", "Lidl"), Shop(11, "Elena Carol"), Shop(12, "Alfa SRL")]).ToList();
        var brands = OsmCountItems.Brands(counted);

        Assert.Equal("Darina", OsmCountItems.Item(chain[0], filter, brands, out var chainLeftOut).Name);
        Assert.Equal("Lidl", OsmCountItems.Item(counted[5], filter, brands, out _).Name);
        Assert.Equal("Alfa SRL", OsmCountItems.Item(counted[7], filter, brands, out _).Name);
        var owner = OsmCountItems.Item(counted[6], filter, brands, out var ownerLeftOut);
        Assert.False(chainLeftOut);
        Assert.True(ownerLeftOut);
        Assert.Null(owner.Name);
    }

    [Fact]
    public void A_practice_named_after_its_doctor_is_listed_by_its_tag_and_address_only()
    {
        var poi = Poi(OsmElementType.Way, 42, Tags(
            "amenity=pharmacy", "name=Farmacia Dr. Vasilescu", "operator=Vasilescu Ana PFA", "addr:street=Strada Mare", "addr:housenumber=1",
            "website=www.example.ro"));

        var item = OsmCountItems.Item(poi, Indicator("ro-osm-pharmacies", "pharmacies").Filter, OsmCountItems.Brands([poi]), out var leftOut);

        Assert.True(leftOut);
        Assert.Null(item.Name);
        // The operator is a sole trader's name: left out too. A website that is not an http(s) address is not given.
        Assert.Equal([ItemFields.Address, ItemFields.Kind], item.Fields!.Keys.Order(StringComparer.Ordinal));
        Assert.Equal("Strada Mare 1", item.Fields[ItemFields.Address]);
        Assert.Equal(("way/42", "https://www.openstreetmap.org/way/42"), (item.Ref, item.Url));
    }

    [Fact]
    public void The_records_add_up_to_each_uats_value_and_are_given_only_for_uats()
    {
        var geography = TestGeography.Create();
        var albaIulia = geography.Matcher.ById("RO_1017")!;
        var aiud = geography.Matcher.ById("RO_1213")!;
        var indicator = Indicator("ro-osm-schools", "schools");
        LocatedPoi School(long id, GeoEntity? uat) => new(Poi(OsmElementType.Node, id, Tags("amenity=school", $"name=Școala Gimnazială Nr. {id}")), uat);
        List<LocatedPoi> counted = [School(1, albaIulia), School(2, aiud), School(3, albaIulia)];
        var issues = new IssueLog();

        var entries = OsmCountBuilder.Items(indicator, counted, "2026", issues, "https://example.org/romania-latest.osm.pbf");

        Assert.Equal(["RO_1017", "RO_1213"], entries.Select(e => e.Place));
        Assert.Equal(["node/1", "node/3"], entries[0].Items.Select(i => i.Ref));
        Assert.Contains(issues.Issues, i => i.Code == "osm.items" && i.Message.StartsWith("3 schools listed behind the counts of 2 UATs; 0 of them", StringComparison.Ordinal));

        // The writer's check: every UAT value equals its records, a UAT with 0 has none; the county sum is not checked.
        List<Observation> values =
        [
            new("schools", "RO_1017", "2026", 2), new("schools", "RO_1213", "2026", 1), new("schools", "RO_179132", "2026", 0, "unmapped"),
            new("schools", "RO121", "2026", 3),
        ];
        var draft = new DatasetDraft("ro-osm-schools", "Schools", "", Categories.Education, [], [], TemporalResolution.Snapshot, "Daily",
            [indicator.Definition], [], DateTimeOffset.UnixEpoch, null, []);
        var check = new IssueLog();
        var published = ItemsWriter.Check(draft, values, entries, geography, check);
        Assert.NotNull(published);
        Assert.Equal(3, published.Count);
        Assert.Empty(check.Issues);
    }
}
