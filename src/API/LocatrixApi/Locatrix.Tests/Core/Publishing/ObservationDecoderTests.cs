using System.Text;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Observations;
using Locatrix.Tests.Common;

namespace Locatrix.Tests.Core.Publishing;

/// <summary>
/// The layout of an observations file (one series per indicator and period, ADR-0009, 2026-12-21 amendment) and its one
/// decoder: nothing lost, a missing value apart from zero, the same bytes for the same values, and a file that breaks the
/// layout refused.
/// </summary>
public class ObservationDecoderTests
{
    /// <summary>Six places. "all" has every place, "few" two of them (named by distance), flags none, one for all, and mixed.</summary>
    private static readonly Observation[] Sample =
    [
        new("all", "P1", "2024", 1), new("all", "P2", "2024", 0), new("all", "P3", "2024", -2.5), new("all", "P4", "2024", 1e-7),
        new("all", "P5", "2024", 123456789012.25), new("all", "P6", "2024", 0.1),
        new("few", "P2", "2024", 7, "p"), new("few", "P5", "2024", 8, "p"),
        new("half", "P1", "2024-06", 1, "e"), new("half", "P3", "2024-06", 0), new("half", "P6", "2024-06", 3, "p"),
        new("half", "P6", "2025-Q1", 4),
    ];

    private const string Lists = "\"indicators\":[\"a\",\"b\"],\"places\":[\"P1\",\"P2\",\"P3\"],\"periods\":[\"2023\",\"2024\"],\"flags\":[\"p\"],";

    [Fact]
    public void Series_name_their_places_by_distance_only_when_under_half_have_a_value()
    {
        var text = Encoding.UTF8.GetString(ObservationFiles.Whole("x", "v", Sample));

        Assert.EndsWith(
            "\"indicators\":[\"all\",\"few\",\"half\"],\"places\":[\"P1\",\"P2\",\"P3\",\"P4\",\"P5\",\"P6\"],\"periods\":[\"2024\",\"2024-06\",\"2025-Q1\"],\"flags\":[\"e\",\"p\"],\"series\":["
            + "{\"indicator\":0,\"period\":0,\"values\":[1,0,-2.5,1E-07,123456789012.25,0.1]},"
            + "{\"indicator\":1,\"period\":0,\"places\":[1,3],\"values\":[7,8],\"flags\":1},"
            + "{\"indicator\":2,\"period\":1,\"values\":[1,null,0,null,null,3],\"flags\":[0,null,null,null,null,1]},"
            + "{\"indicator\":2,\"period\":2,\"places\":[5],\"values\":[4]}]}",
            text, StringComparison.Ordinal);
    }

    [Fact]
    public void Every_value_and_flag_reads_back_in_order_from_both_contracts()
    {
        foreach (var bytes in new[] { ObservationFiles.Whole("x", "v", Sample), ObservationFiles.PreviousContract("x", Sample) })
        {
            var read = new List<Observation>();
            Assert.Null(ObservationDecoder.ReadObservations(bytes, "x.json", read).Parts);
            Assert.Equal(Sample, read);
        }
    }

    [Fact]
    public void The_same_observations_in_another_order_give_the_same_bytes()
    {
        Assert.Equal(ObservationFiles.Whole("x", "v", Sample), ObservationFiles.Whole("x", "v", Sample.Reverse()));
        Assert.Throws<InvalidDataException>(() => ObservationLayout.Members([Sample[0], Sample[0]]));
    }

    [Fact]
    public void Only_the_wanted_series_are_handed_over()
    {
        foreach (var bytes in new[] { ObservationFiles.Whole("x", "v", Sample), ObservationFiles.PreviousContract("x", Sample) })
        {
            var seen = new List<string>();
            ObservationDecoder.Read(bytes, "x.json", (indicator, period) => indicator == "half" && period == "2024-06", block =>
                seen.AddRange(Enumerable.Range(0, block.Count).Select(i => $"{block.Indicator} {block.Place(i)} {block.Period} {block.Value(i)} {block.Flag(i)}")));
            Assert.Equal(["half P1 2024-06 1 e", "half P3 2024-06 0 ", "half P6 2024-06 3 p"], seen);
        }
    }

    [Theory]
    [InlineData("""{"indicator":2,"period":0,"values":[1,2,3]}""", "indicator outside its list")]
    [InlineData("""{"indicator":0,"period":-1,"values":[1,2,3]}""", "period outside its list")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,2]}""", "not as many values as places")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,2,3,4]}""", "more values than places")]
    [InlineData("""{"indicator":0,"period":0,"places":[0,1],"values":[1]}""", "not as many values as places")]
    [InlineData("""{"indicator":0,"period":0,"places":[1,2],"values":[1,2]}""", "a place outside the list")]
    [InlineData("""{"indicator":0,"period":0,"places":[1,0],"values":[1,2]}""", "a place twice")]
    [InlineData("""{"indicator":0,"period":0,"places":[1],"values":[null]}""", "without a value")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,2,3],"flags":1}""", "flag outside its list")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,2,3],"flags":[0,1,0]}""", "flags outside its list")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,2,3],"flags":[0]}""", "not as many flags as values")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,null,3],"flags":[0,0,0]}""", "without a value")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,"2",3]}""", "not a number")]
    [InlineData("""{"indicator":0,"values":[1,2,3]}""", "without its indicator or period")]
    [InlineData("""{"indicator":0,"period":0,"values":[1,2,3]},{"indicator":0,"period":0,"values":[1,2,3]}""", "two series")]
    public void A_series_that_breaks_the_layout_is_refused(string series, string problem)
    {
        var error = Refused($$"""{"schemaVersion":5,{{Lists}}"series":[{{series}}]}""");
        Assert.Contains(problem, error.Message, StringComparison.Ordinal);
        Assert.Contains("x.json", error.Message, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("""{"schemaVersion":5}""", "neither values nor yearly files")]
    [InlineData("""{"schemaVersion":5,"series":[]}""", "series before")]
    [InlineData("""{"schemaVersion":5,"indicators":[],"places":["b","a"],"periods":[],"series":[]}""", "out of order")]
    [InlineData("""{"schemaVersion":4,"columns":["indicator","geo","period","value"],"rows":[["a","b","2024",null]]}""", "without a number")]
    [InlineData("""{"schemaVersion":4,"columns":["indicator","geo","period","value"],"rows":[["a","b","2024"]]}""", "shorter")]
    [InlineData("""{"schemaVersion":4,"columns":["indicator","geo","period","value"],"rows":[["a","b","2024",1,"p"]]}""", "longer")]
    [InlineData("""{"schemaVersion":6,"indicators":[],"places":[],"periods":[],"series":[]}""", "schema version 6")]
    [InlineData("""{"indicators":[],"places":[],"periods":[],"series":[]}""", "no schema version")]
    public void A_file_that_breaks_the_layout_or_is_of_another_contract_is_refused(string file, string problem) =>
        Assert.Contains(problem, Refused(file).Message, StringComparison.Ordinal);

    [Fact]
    public void A_file_cut_short_is_refused()
    {
        var bytes = ObservationFiles.Whole("x", "v", Sample);
        Assert.ThrowsAny<JsonException>(() => ObservationDecoder.Read(bytes[..^1], "x.json", null, _ => { }));
    }

    private static InvalidDataException Refused(string file) =>
        Assert.Throws<InvalidDataException>(() => ObservationDecoder.Read(Encoding.UTF8.GetBytes(file), "x.json", null, _ => { }));
}
