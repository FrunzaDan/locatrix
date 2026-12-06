using System.Text;
using Locatrix.BusinessLogic.Sources.Wikidata;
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
    public void Asks_for_the_romania_lmi_code_property_in_one_request()
    {
        Assert.Contains("wdt:P1770", WikidataMonumentsOverlayBuilder.Query, StringComparison.Ordinal);
        Assert.StartsWith("https://query.wikidata.org/sparql?format=json&query=", WikidataMonumentsOverlayBuilder.RequestUrl, StringComparison.Ordinal);
    }
}
