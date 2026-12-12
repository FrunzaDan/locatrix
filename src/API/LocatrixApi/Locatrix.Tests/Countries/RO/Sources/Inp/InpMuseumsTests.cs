using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Inp;
using Locatrix.Domain.Build;
using Locatrix.Domain.Items;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Countries.RO.Sources.Inp;

public class InpMuseumsTests
{
    // Real records of "inp-muzee-edm-2025-10-18.xml" (data.gov.ro, read 2026-12-04), names and descriptions shortened.
    private const string Xml = """
        <?xml version="1.0" encoding="utf-8"?>
        <rdf:RDF xmlns:edm="http://www.europeana.eu/schemas/edm/" xmlns:skos="http://www.w3.org/2004/02/skos/core#"
          xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
          <edm:Agent rdf:about="Muzee#7000200">
            <skos:prefLabel xml:lang="ro">Muzeul de Istorie Aiud</skos:prefLabel>
            <edm:isRelatedTo>url: http://www.muzeulaiud.ro</edm:isRelatedTo>
            <edm:isRelatedTo xml:lang="ro">subordonare: Consiliul Local Aiud</edm:isRelatedTo>
            <skos:note xml:lang="ro">profil general: Istorie</skos:note>
            <skos:note xml:lang="ro">sediu: Piața Consiliul Europei nr. 24, Aiud, jud. Alba, CP 515200</skos:note>
          </edm:Agent>
          <edm:Agent rdf:about="Muzee#7000300">
            <skos:note xml:lang="ro">sediu: Strada Gabor Bethlen nr. 1, et. 1, Aiud, jud. Alba, CP 515200</skos:note>
          </edm:Agent>
          <edm:Agent rdf:about="Muzee#6900500">
            <skos:note xml:lang="ro">sediu: Strada Mihai Viteazu nr. 12 - 14, Alba Iulia, jud. Alba, CP
              510010</skos:note>
          </edm:Agent>
          <edm:Agent rdf:about="Muzee#5110000007">
            <skos:note xml:lang="ro">sediu: Mănăstirea Antim, Strada Antim nr. 29, sector 5, jud. București, CP
              040111</skos:note>
          </edm:Agent>
          <edm:Agent rdf:about="Muzee#5">
            <skos:note xml:lang="ro">sediu: Bulevardul Dr. Gheorghe Marinescu nr. 19, et. 2, ap. 12, sector 5, interfon 5,
              București, jud. București, CP 050482</skos:note>
          </edm:Agent>
          <edm:Agent rdf:about="Muzee#9">
            <skos:note xml:lang="ro">sediu: Strada Principală nr. 1, Nicăieri, jud. Alba, CP 000000</skos:note>
          </edm:Agent>
          <edm:Agent rdf:about="Muzee#10">
            <skos:note xml:lang="ro">profil general: fără sediu</skos:note>
          </edm:Agent>
        </rdf:RDF>
        """;

    [Fact]
    public void Reads_one_record_per_agent_with_its_collapsed_seat_name_profile_and_body()
    {
        var museums = InpMuseumsBuilder.Parse(Encoding.UTF8.GetBytes(Xml));

        Assert.Equal(7, museums.Count);
        Assert.Equal("Muzee#7000200", museums[0].Id);
        Assert.Equal("Piața Consiliul Europei nr. 24, Aiud, jud. Alba, CP 515200", museums[0].Address);
        Assert.Equal("Muzeul de Istorie Aiud", museums[0].Name);
        Assert.Equal("Istorie", museums[0].Profile);
        Assert.Equal("Consiliul Local Aiud", museums[0].ReportsTo);
        Assert.Equal("http://www.muzeulaiud.ro", museums[0].Website);
        Assert.Null(museums[1].Name);
        Assert.Equal("Strada Mihai Viteazu nr. 12 - 14, Alba Iulia, jud. Alba, CP 510010", museums[2].Address);
        Assert.Null(museums[6].Address);
    }

    [Theory]
    [InlineData("Strada Bisericii nr. 329, Sibiel, com. Săliște, jud. Sibiu, CP 557234", "Săliște", "Sibiel", "Sibiu", false)]
    [InlineData("Giroc, com. Giroc, jud. Timiș, CP 307220", "Giroc", "Giroc", "Timiș", false)]
    [InlineData("Strada Clinicilor nr. 5 - 7, Cluj-Napoca, jud. Cluj, CP 400006", null, "Cluj-Napoca", "Cluj", false)]
    [InlineData("Mănăstirea Antim, Strada Antim nr. 29, sector 5, jud. București, CP 040111", null, "sector 5", "București", true)]
    [InlineData("Bulevardul Dr. Gheorghe Marinescu nr. 19, et. 2, ap. 12, sector 5, interfon 5, București, jud. București, CP 050482", null, "București", "București", false)]
    public void Splits_the_seat_into_commune_locality_and_county(string address, string? commune, string? locality, string? county, bool sector)
    {
        var parsed = InpMuseumsBuilder.ParseAddress(address);

        Assert.Equal(commune, parsed.Commune);
        Assert.Equal(locality, parsed.Locality);
        Assert.Equal(county, parsed.County);
        Assert.Equal(sector, parsed.Sector);
    }

    [Fact]
    public void Counts_museums_per_uat_through_names_and_reports_what_matches_none()
    {
        var issues = new IssueLog();
        var context = new BuildContext(null!, TestGeography.Create(), issues);

        var placed = InpMuseumsBuilder.Place(InpMuseumsBuilder.Parse(Encoding.UTF8.GetBytes(Xml)), context, "2025");

        Assert.Equal(2, placed["RO_1213"].Count);
        Assert.Single(placed["RO_1017"]);
        Assert.Equal(2, placed["RO_179132"].Count);
        Assert.Equal(3, placed.Count);
        Assert.Equal(["Muzee#7000200", "Muzee#7000300"], placed["RO_1213"].Select(m => m.Id));
        var warning = Assert.Single(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched);
        Assert.Contains("Muzee#9", warning.Message, StringComparison.Ordinal);
        Assert.Contains("Muzee#10", warning.Message, StringComparison.Ordinal);
        Assert.Contains("2 museum records match no UAT", warning.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Places_a_seat_in_a_village_or_an_old_spelling_through_the_shared_matcher_and_reports_it()
    {
        // As the guide writes "Răscruci, com. Răscruci, jud. Cluj" (a village of Bonțida) and "Roșiorii de Vede" (SIRUTA:
        // Roșiori de Vede): here a village of Aiud (a SIRUTA row made for the test) and Aiud with an article.
        const string Seats = """
            <?xml version="1.0" encoding="utf-8"?>
            <rdf:RDF xmlns:edm="http://www.europeana.eu/schemas/edm/" xmlns:skos="http://www.w3.org/2004/02/skos/core#"
              xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
              <edm:Agent rdf:about="Muzee#1">
                <skos:note xml:lang="ro">sediu: Strada Principală nr. 1, Ciumbrud, com. Ciumbrud, jud. Alba, CP 515201</skos:note>
              </edm:Agent>
              <edm:Agent rdf:about="Muzee#2">
                <skos:note xml:lang="ro">sediu: Strada Morii nr. 2, Aiudul, jud. Alba, CP 515200</skos:note>
              </edm:Agent>
              <edm:Agent rdf:about="Muzee#3">
                <skos:note xml:lang="ro">sediu: Strada Principală nr. 1, Nicăieri, jud. Alba, CP 000000</skos:note>
              </edm:Agent>
            </rdf:RDF>
            """;
        var geography = TestGeography.Create();
        var localities = UatLocalities.FromSiruta([new SirutaRecord("1240", "CIUMBRUD", "1", "1213", 23, 3, 2, "RO121", "")], geography);
        var museums = InpMuseumsBuilder.Parse(Encoding.UTF8.GetBytes(Seats));
        var issues = new IssueLog();
        var withoutLocalities = new IssueLog();

        var placed = InpMuseumsBuilder.Place(museums, new BuildContext(null!, geography, issues), "2025", localities);
        var plain = InpMuseumsBuilder.Place(museums, new BuildContext(null!, geography, withoutLocalities), "2025");

        Assert.Equal(["Muzee#1", "Muzee#2"], placed["RO_1213"].Select(m => m.Id));
        Assert.Single(placed);
        var fuzzy = Assert.Single(issues.Issues, i => i.Code == IssueCodes.GeoFuzzyMatch);
        Assert.Contains("Muzee#1: 'Ciumbrud' (Alba) is RO_1213", fuzzy.Message, StringComparison.Ordinal);
        Assert.Contains("Muzee#2: 'Aiudul' (Alba) is RO_1213", fuzzy.Message, StringComparison.Ordinal);
        var unmatched = Assert.Single(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched);
        Assert.Contains("1 museum records match no UAT", unmatched.Message, StringComparison.Ordinal);
        Assert.Contains("Muzee#3", unmatched.Message, StringComparison.Ordinal);
        Assert.Contains(issues.Issues, i => i.Code == "geo.match_tally" && i.Message.Contains("1 village", StringComparison.Ordinal));
        // Without SIRUTA's localities the village is not tried: still reported, never dropped silently.
        Assert.Equal(["Muzee#2"], plain["RO_1213"].Select(m => m.Id));
        Assert.Contains(withoutLocalities.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("Muzee#1", StringComparison.Ordinal));
    }

    [Fact]
    public void A_museum_is_listed_with_its_name_profile_body_address_website_and_guide_id()
    {
        var museums = InpMuseumsBuilder.Parse(Encoding.UTF8.GetBytes(Xml));

        var item = InpMuseumsBuilder.Item(museums[0]);
        var bare = InpMuseumsBuilder.Item(museums[1]);

        Assert.Equal("Muzeul de Istorie Aiud", item.Name);
        Assert.Equal("7000200", item.Ref);
        Assert.Equal("Istorie", item.Fields![ItemFields.Kind]);
        Assert.Equal("Consiliul Local Aiud", item.Fields[ItemFields.Operator]);
        Assert.Equal("http://www.muzeulaiud.ro", item.Fields[ItemFields.Website]);
        Assert.StartsWith("Piața Consiliul Europei", item.Fields[ItemFields.Address], StringComparison.Ordinal);
        Assert.Null(item.Weight);
        Assert.Null(bare.Name);
        Assert.Equal(ItemFields.Address, Assert.Single(bare.Fields!.Keys));
    }

    [Fact]
    public void Gives_every_uat_a_value_flags_zeros_and_sums_counties_and_the_country()
    {
        var geography = TestGeography.Create();
        var counts = new Dictionary<string, int> { ["RO_1213"] = 2, ["RO_179132"] = 2 };

        var observations = InpCounts.Observations(InpMuseumsBuilder.Museums.Id, "2025", counts, geography, new IssueLog());

        var albaIulia = Assert.Single(observations, o => o.GeoId == "RO_1017");
        Assert.Equal(0, albaIulia.Value);
        Assert.Equal(InpCounts.NoneListedFlag, albaIulia.Flag);
        Assert.Equal(2, Assert.Single(observations, o => o.GeoId == "RO121").Value);
        Assert.Equal(2, Assert.Single(observations, o => o.GeoId == "RO321").Value);
        // The fixture's county RO422 has no UAT, so there is no complete national sum here.
        Assert.DoesNotContain(observations, o => o.GeoId == "RO");
        Assert.Null(Assert.Single(observations, o => o.GeoId == "RO_1213").Flag);
    }

    [Theory]
    [InlineData("inp-muzee-edm-2025-10-18.xml", "2025-10-18", "2025")]
    [InlineData("INP-Lacase-2014-02-20.csv", "2014-02-20", "2014")]
    [InlineData("Ghidul Muzeelor, la 18.05.2017", null, null)]
    public void Reads_the_date_of_a_resource_name(string name, string? date, string? year)
    {
        Assert.Equal(date, InpCounts.DateOf(name));
        Assert.Equal(year, InpCounts.YearOf(name));
    }
}
