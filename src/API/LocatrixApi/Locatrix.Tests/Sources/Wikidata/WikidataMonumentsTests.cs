using System.Text;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Sources.Wikidata;
using Locatrix.Tests.Common;
using Locatrix.Tests.Core.Countries;

namespace Locatrix.Tests.Sources.Wikidata;

public class WikidataMonumentsTests
{
    // Real bindings of the SPARQL answer (query.wikidata.org, read 2026-12-04): Q384444 has two LMI codes and one point;
    // Q1000005 (shortened) has no coordinates and no Romanian label.
    private const string Answer = """
        {"head":{"vars":["item","code","coord","labelRo","labelEn"]},"results":{"bindings":[
        {"item":{"type":"uri","value":"http://www.wikidata.org/entity/Q384444"},"labelEn":{"xml:lang":"en","type":"literal","value":"Konopi Castle"},"labelRo":{"xml:lang":"ro","type":"literal","value":"Castelul Konopi din Odvoș"},"code":{"type":"literal","value":"AR-II-a-B-00637"},"coord":{"datatype":"http://www.opengis.net/ont/geosparql#wktLiteral","type":"literal","value":"Point(21.814335 46.109258)"}},
        {"item":{"type":"uri","value":"http://www.wikidata.org/entity/Q384444"},"labelEn":{"xml:lang":"en","type":"literal","value":"Konopi Castle"},"labelRo":{"xml:lang":"ro","type":"literal","value":"Castelul Konopi din Odvoș"},"code":{"type":"literal","value":"AR-II-m-B-00637.01"},"coord":{"datatype":"http://www.opengis.net/ont/geosparql#wktLiteral","type":"literal","value":"Point(21.814335 46.109258)"}},
        {"item":{"type":"uri","value":"http://www.wikidata.org/entity/Q1000005"},"labelEn":{"xml:lang":"en","type":"literal","value":"Example church"},"code":{"type":"literal","value":"AB-II-m-A-00129"}},
        {"item":{"type":"uri","value":"http://www.wikidata.org/entity/Q2000"},"code":{"type":"literal","value":"B-II-m-A-18156"},"coord":{"type":"literal","value":"Point(26.1 44.4)"}},
        {"item":{"type":"uri","value":"http://www.wikidata.org/entity/Q2000"},"code":{"type":"literal","value":"B-II-m-A-18156"},"coord":{"type":"literal","value":"Point(26.2 44.5)"}},
        {"item":{"type":"uri","value":"http://www.wikidata.org/entity/Q3000"},"code":{"type":"literal","value":"CJ-I-s-A-07001"},"coord":{"type":"literal","value":"not a point"}}
        ]}}
        """;

    [Fact]
    public void Merges_the_rows_of_an_item_and_keeps_its_first_coordinate()
    {
        var list = WikidataMonumentsOverlayBuilder.Parse(Encoding.UTF8.GetBytes(Answer));

        Assert.Equal(4, list.Items.Count);
        Assert.Equal(["Q2000", "Q3000", "Q384444", "Q1000005"], list.Items.Select(i => i.Qid));
        var castle = list.Items.Single(i => i.Qid == "Q384444");
        Assert.Equal(["AR-II-a-B-00637", "AR-II-m-B-00637.01"], castle.Codes);
        Assert.Equal(21.814335, castle.Longitude);
        Assert.Equal(46.109258, castle.Latitude);
        Assert.Equal("Castelul Konopi din Odvoș", castle.LabelRo);
        Assert.Equal("Konopi Castle", castle.LabelEn);
        var two = list.Items.Single(i => i.Qid == "Q2000");
        Assert.Equal(26.1, two.Longitude);
        Assert.Equal(1, list.WithSeveralCoordinates);
        Assert.Equal(1, list.Unreadable);
        Assert.Null(list.Items.Single(i => i.Qid == "Q1000005").Longitude);
        Assert.Null(list.Items.Single(i => i.Qid == "Q3000").Longitude);
    }

    [Theory]
    [InlineData("Point(21.814335 46.109258)", true, 21.814335, 46.109258)]
    [InlineData("Point(-0.5 51.4E0)", true, -0.5, 51.4)]
    [InlineData("Point(200 46)", false, 0, 0)]
    [InlineData("POINT Z (1 2 3)", false, 0, 0)]
    public void Reads_a_wkt_point_longitude_first(string wkt, bool ok, double longitude, double latitude)
    {
        Assert.Equal(ok, WikidataMonumentsOverlayBuilder.TryPoint(wkt, out var x, out var y));
        if (ok)
        {
            Assert.Equal((longitude, latitude), (x, y));
        }
    }

    [Fact]
    public void Asks_for_the_register_the_pack_names_in_one_request_as_before()
    {
        var register = new RomaniaPack(null!, null!, null!).HeritageRegister;

        // The query of wave 14, byte for byte, so the raw cache of the request is kept (plan 2026-12-06 Q3).
        Assert.Equal(
            "SELECT ?item ?code ?coord ?labelRo ?labelEn WHERE { ?item wdt:P1770 ?code . OPTIONAL { ?item wdt:P625 ?coord . } " +
            "OPTIONAL { ?item rdfs:label ?labelRo . FILTER(LANG(?labelRo) = \"ro\") } " +
            "OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = \"en\") } }",
            WikidataMonumentsOverlayBuilder.Query(register.WikidataProperty, register.LabelLanguage));
        Assert.StartsWith("https://query.wikidata.org/sparql?format=json&query=",
            WikidataMonumentsOverlayBuilder.RequestUrl(register.WikidataProperty, register.LabelLanguage), StringComparison.Ordinal);
    }

    [Fact]
    public void The_layer_declares_the_registers_code_property_and_has_no_code_without_a_register()
    {
        var register = new RomaniaPack(null!, null!, null!).HeritageRegister;

        Assert.Equal(("lmi", "LMI code"), (WikidataMonumentsOverlayBuilder.PropertiesOf(register)[0].Id, WikidataMonumentsOverlayBuilder.PropertiesOf(register)[0].Name));
        Assert.DoesNotContain(WikidataMonumentsOverlayBuilder.PropertiesOf(null), p => p.Id == "lmi");
        Assert.Throws<InvalidDataException>(() => CountryTexts.HeritageRegisterOf(new BarePack()));
    }

    [Fact]
    public async Task A_pack_without_a_register_skips_the_layer_with_an_info_issue()
    {
        var pack = new BarePack();
        using var placing = new LowestLevelPlacing([pack]);
        var builder = new WikidataMonumentsOverlayBuilder(placing, pack.Code, ((ICountryPack)pack).HeritageRegister);
        var context = new OverlayContext(null!, TestGeography.Create(), new IssueLog(), null, DateTimeOffset.UnixEpoch, pack);

        var skipped = await Assert.ThrowsAsync<OverlaySkippedException>(() => builder.BuildAsync(context, CancellationToken.None));

        Assert.Equal("wikidata.no-register", skipped.Code);
        Assert.Contains("Nowhere has no register", skipped.Message, StringComparison.Ordinal);
    }
}
