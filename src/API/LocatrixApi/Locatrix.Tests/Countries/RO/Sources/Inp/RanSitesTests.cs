using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Inp;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Items;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Inp;

/// <summary>The archaeological repertory's EDM XML to overlay points: degrees to decimals, no position never invented.</summary>
public class RanSitesTests
{
    // Four real records of "inp-repertoriul-arheologic-national-edm-2025-10-14.xml" (data.gov.ro, read 2026-12-06):
    // descriptions, vocabulary links and every creator or contributor field removed.
    private const string Xml = """
        <?xml version="1.0" encoding="utf-8"?>
        <rdf:RDF xmlns:edm="http://www.europeana.eu/schemas/edm/" xmlns:dc="http://purl.org/dc/elements/1.1/"
          xmlns:ore="http://www.openarchives.org/ore/terms/" xmlns:dcterms="http://purl.org/dc/terms/"
          xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
          <edm:ProvidedCHO rdf:about="Ran#28255.01">
            <dc:identifier>id: 35</dc:identifier>
            <dc:identifier>codul sitului: 28255.01</dc:identifier>
            <dc:identifier>cod LMI 2004: BH-I-s-B-00954</dc:identifier>
            <dc:title xml:lang="ro">Situl arheologic de la Cefa - La Pădure</dc:title>
            <dc:type xml:lang="ro">sit arheologic</dc:type>
            <dc:type>https://vocab.getty.edu/aat/300000810</dc:type>
            <dc:type xml:lang="ro">locuire</dc:type>
            <dc:type xml:lang="ro">necropolă</dc:type>
            <dcterms:created xml:lang="ro">Epoca medievală</dcterms:created>
            <dcterms:created rdf:resource="http://vocab.getty.edu/aat/300020756"/>
            <dcterms:created xml:lang="ro">sec. XI-XIII</dcterms:created>
            <dcterms:spatial xml:lang="ro">județ: Bihor</dcterms:spatial>
            <dcterms:spatial rdf:resource="http://vocab.getty.edu/tgn/1000344"/>
            <dcterms:spatial xml:lang="ro">comună: Cefa</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">localitate: Cefa</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">SIRUTA: 28255</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">longitudine: 21°41'13"</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">latitudine: 45°53'42"</dcterms:spatial>
          </edm:ProvidedCHO>
          <ore:Aggregation rdf:about="#Ran-28255.01">
            <edm:aggregatedCHO rdf:resource="Ran#28255.01"/>
            <edm:isShownAt rdf:resource="https://ran.cimec.ro/?codran=28255.01"/>
            <edm:rights rdf:resource="http://creativecommons.org/licenses/by-sa/4.0/"/>
          </ore:Aggregation>
          <edm:ProvidedCHO rdf:about="Ran#160412.08">
            <dc:identifier>codul sitului: 160412.08</dc:identifier>
            <dc:title xml:lang="ro">Situl arheologic de la Piatra Frecăței - Cotul Celicului</dc:title>
            <dc:type xml:lang="ro">sit arheologic</dc:type>
            <dc:type xml:lang="ro">locuire</dc:type>
            <dcterms:created xml:lang="ro">Epoca romană</dcterms:created>
            <dcterms:spatial xml:lang="ro">județ: Tulcea</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">comună: Frecăței</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">localitate: Poșta</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">longitudine: 45°07'21.7"</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">latitudine: 28°36'54.6"</dcterms:spatial>
          </edm:ProvidedCHO>
          <ore:Aggregation rdf:about="#Ran-160412.08">
            <edm:aggregatedCHO rdf:resource="Ran#160412.08"/>
            <edm:isShownAt rdf:resource="https://ran.cimec.ro/?codran=160412.08"/>
            <edm:rights rdf:resource="http://creativecommons.org/licenses/by-sa/4.0/"/>
          </ore:Aggregation>
          <edm:ProvidedCHO rdf:about="Ran#41097.01">
            <dc:identifier>codul sitului: 41097.01</dc:identifier>
            <dc:title xml:lang="ro">Situl arheologic de la Hărman - Gorganul</dc:title>
            <dc:type xml:lang="ro">sit arheologic</dc:type>
            <dcterms:spatial xml:lang="ro">județ: Brașov</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">longitudine: 25°40'7"</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">latitudine: 45°43200"</dcterms:spatial>
          </edm:ProvidedCHO>
          <ore:Aggregation rdf:about="#Ran-41097.01">
            <edm:aggregatedCHO rdf:resource="Ran#41097.01"/>
            <edm:isShownAt rdf:resource="https://ran.cimec.ro/?codran=41097.01"/>
            <edm:rights rdf:resource="http://creativecommons.org/licenses/by-sa/4.0/"/>
          </ore:Aggregation>
          <edm:ProvidedCHO rdf:about="Ran#52197.01">
            <dc:identifier>codul sitului: 52197.01</dc:identifier>
            <dc:title xml:lang="ro">Așezarea Coțofeni de la Bogăltin - Vârful Gogâltan</dc:title>
            <dcterms:spatial xml:lang="ro">județ: Caraș-Severin</dcterms:spatial>
            <dcterms:spatial xml:lang="ro">localitate: Bogâltin</dcterms:spatial>
          </edm:ProvidedCHO>
          <ore:Aggregation rdf:about="#Ran-52197.01">
            <edm:aggregatedCHO rdf:resource="Ran#52197.01"/>
            <edm:isShownAt rdf:resource="https://ran.cimec.ro/?codran=52197.01"/>
            <edm:rights rdf:resource="http://creativecommons.org/licenses/by-sa/4.0/"/>
          </ore:Aggregation>
        </rdf:RDF>
        """;

    private static readonly GeographyReference Geography = new("AA", "test", "test://AA",
    [
        new GeoEntity("AA", "AA", GeoLevels.Country, "AA", null, RomanianCodes.Of()),
        new GeoEntity("AA1", "AA", GeoLevels.Nuts3, "Province", "AA", RomanianCodes.Of()),
        new GeoEntity("AA_1", "AA", GeoLevels.Lau, "Town", "AA1", RomanianCodes.Of()),
    ]);

    private static readonly LowestLevelLocator Locator = new(
        new Dictionary<string, Geometry> { ["AA_1"] = new GeometryFactory().ToGeometry(new Envelope(20, 30, 40, 50)) }, Geography);

    private static IReadOnlyList<RanSite> Sites() => RanSitesOverlayBuilder.Parse(new MemoryStream(Encoding.UTF8.GetBytes(Xml)));

    [Fact]
    public void Dms_texts_read_as_decimal_degrees_and_odd_ones_are_refused()
    {
        Assert.Equal(21 + (41 / 60.0) + (13 / 3600.0), RanSitesOverlayBuilder.Dms("21°41'13\""));
        Assert.Equal(45 + (7 / 60.0) + (21.7 / 3600.0), RanSitesOverlayBuilder.Dms("45°07'21.7\""));
        Assert.Equal(26 + (5 / 60.0) + (9 / 3600.0), RanSitesOverlayBuilder.Dms("26º 05' 09"));
        Assert.Equal(26.5, RanSitesOverlayBuilder.Dms("26°30'"));
        Assert.Null(RanSitesOverlayBuilder.Dms("45°43200\""));
        Assert.Null(RanSitesOverlayBuilder.Dms("9\""));
        Assert.Null(RanSitesOverlayBuilder.Dms("-45°10'10\""));
    }

    [Fact]
    public void Real_records_keep_the_published_site_fields_and_nothing_personal()
    {
        var sites = Sites();
        Assert.Equal(4, sites.Count);
        var cefa = sites[0];
        Assert.Equal("28255.01", cefa.Code);
        Assert.Equal("Situl arheologic de la Cefa - La Pădure", cefa.Name);
        Assert.Equal("BH-I-s-B-00954", cefa.LmiCode);
        Assert.Equal("locuire; necropolă", cefa.Types);
        Assert.Equal("Epoca medievală; sec. XI-XIII", cefa.Periods);
        Assert.Equal(("Bihor", "Cefa", "Cefa"), (cefa.County, cefa.Commune, cefa.Locality));
        Assert.Equal("https://ran.cimec.ro/?codran=28255.01", cefa.Link);
        Assert.Equal(RanSitesOverlayBuilder.RightsUrl, cefa.Rights);
        Assert.Equal(21.6869, cefa.Longitude!.Value, 4);
        Assert.Equal(45.895, cefa.Latitude!.Value, 4);
        Assert.False(sites[3].HasCoordinates);
        Assert.Null(sites[3].CoordinateProblem);
        Assert.Null(sites[2].Longitude);
        Assert.Contains("45°43200", sites[2].CoordinateProblem, StringComparison.Ordinal);
    }

    [Fact]
    public void Only_sites_with_a_position_inside_the_country_are_placed_and_the_rest_reported()
    {
        var issues = new IssueLog();
        double[] bbox = [20, 43, 30, 49];
        var features = RanSitesOverlayBuilder.Features(Sites(), Locator, Geography, issues, bbox);

        var cefa = Assert.Single(features);
        Assert.Equal("28255.01", cefa.Id);
        Assert.Equal("AA_1", cefa.Properties["uat"]);
        Assert.Equal("https://ran.cimec.ro/?codran=28255.01", cefa.Properties["ran"]);
        Assert.Contains(issues.Issues, i => i.Message.StartsWith("4 sites in the file, 1 with a position (25.0 %); 2 sites have no position", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.Contains("1 sites have a position outside the country's bounding box", StringComparison.Ordinal)
            && i.Message.Contains("1 of them would fall inside it", StringComparison.Ordinal) && i.Message.Contains("160412.08", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.ValueInvalid && i.Message.StartsWith("1 sites have a position that does not read", StringComparison.Ordinal));
    }

    [Fact]
    public void Sites_are_counted_per_uat_by_the_siruta_of_their_record_and_unknown_codes_are_reported()
    {
        var issues = new IssueLog();
        var context = new BuildContext(null!, TestGeography.Create(), issues);
        var sites = new[]
        {
            Site("1.01", "179132"), Site("1.02", "179132"), Site("2.01", "1213"), Site("3.01", "999999"), Site("4.01", null),
        };

        var counts = RanSitesPerUatBuilder.Place(sites, context);

        Assert.Equal(2, counts["RO_179132"].Count);
        Assert.Single(counts["RO_1213"]);
        Assert.Equal(2, counts.Count);
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.StartsWith("1 of 5 records have no SIRUTA code", StringComparison.Ordinal));
        Assert.Contains(issues.Issues, i => i.Code == IssueCodes.GeoUnmatched && i.Message.Contains("999999 (1)", StringComparison.Ordinal));
        Assert.Equal("28255", Sites()[0].Siruta);
    }

    private static RanSite Site(string code, string? siruta) =>
        new(code, null, null, null, null, null, null, null, null, null, null, null, null, siruta);

    [Fact]
    public void A_site_becomes_a_record_with_its_name_type_period_locality_and_ran_link()
    {
        var cefa = Sites()[0] with { Siruta = "179132" };

        var item = RanSitesPerUatBuilder.Item(cefa);

        Assert.Equal("Situl arheologic de la Cefa - La Pădure", item.Name);
        Assert.Equal("28255.01", item.Ref);
        Assert.Equal("https://ran.cimec.ro/?codran=28255.01", item.Url);
        Assert.Equal("locuire; necropolă", item.Fields![ItemFields.Kind]);
        Assert.Equal("Epoca medievală; sec. XI-XIII", item.Fields[ItemFields.Period]);
        Assert.Equal("Cefa", item.Fields[ItemFields.Locality]);

        var bare = RanSitesPerUatBuilder.Item(Site("9.01", "1213"));
        Assert.Null(bare.Name);
        Assert.Null(bare.Fields);
        Assert.Equal("https://ran.cimec.ro/?codran=9.01", bare.Url);
    }
}
