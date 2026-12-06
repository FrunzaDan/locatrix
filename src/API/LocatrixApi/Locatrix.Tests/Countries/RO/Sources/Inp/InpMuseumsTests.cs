using System.Text;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Inp;
using Locatrix.Domain.Build;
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
    public void Reads_one_record_per_agent_with_its_collapsed_seat_and_no_name()
    {
        var museums = InpMuseumsBuilder.Parse(Encoding.UTF8.GetBytes(Xml));

        Assert.Equal(7, museums.Count);
        Assert.Equal("Muzee#7000200", museums[0].Id);
        Assert.Equal("Piața Consiliul Europei nr. 24, Aiud, jud. Alba, CP 515200", museums[0].Address);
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

        var counts = InpMuseumsBuilder.Place(InpMuseumsBuilder.Parse(Encoding.UTF8.GetBytes(Xml)), context, "2025");

        Assert.Equal(2, counts["RO_1213"]);
        Assert.Equal(1, counts["RO_1017"]);
        Assert.Equal(2, counts["RO_179132"]);
        Assert.Equal(3, counts.Count);
        var warning = Assert.Single(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched);
        Assert.Contains("Muzee#9", warning.Message, StringComparison.Ordinal);
        Assert.Contains("Muzee#10", warning.Message, StringComparison.Ordinal);
        Assert.Contains("2 museum records match no UAT", warning.Message, StringComparison.Ordinal);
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
