using System.Text.Json;

namespace Locatrix.Tests.Products.Peers;

/// <summary>
/// The fixture the web app's nearest-places test has a copy of (ADR-0147), worked out again here: a log trait's position,
/// percentile ranks with averaged ties, Euclidean distance, ties by id.
/// </summary>
public class PeersFixtureTests
{
    /// <summary>The spread of a percentile: the standard deviation of a uniform 0–100.</summary>
    private const double Spread = 28.87;

    [Fact]
    public void The_nearest_places_and_their_distances_are_those_of_the_fixture()
    {
        using var file = JsonDocument.Parse(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "analytics", "peers-fixture.json")));
        var root = file.RootElement;
        var places = root.GetProperty("places").EnumerateArray().Select(p => p.GetString()!).ToList();
        var traits = root.GetProperty("traits").EnumerateArray().ToList();
        Assert.Equal((12, 3, 1), (places.Count, traits.Count, traits.Count(t => t.GetProperty("log").GetBoolean())));

        var positions = traits.Select(t => t.GetProperty("log").GetBoolean() ? Logs(Numbers(t.GetProperty("values"))) : Ranks(Numbers(t.GetProperty("values")))).ToList();

        var expected = root.GetProperty("expected");
        foreach (var (mine, theirs) in positions.Zip(expected.GetProperty("positions").EnumerateArray()))
        {
            Assert.All(mine.Zip(Numbers(theirs.GetProperty("values"))), p => Assert.Equal(p.Second, p.First, 1e-6));
        }

        var count = root.GetProperty("count").GetInt32();
        foreach (var place in expected.GetProperty("places").EnumerateArray())
        {
            var at = places.IndexOf(place.GetProperty("id").GetString()!);
            var nearest = Enumerable.Range(0, places.Count).Where(i => i != at)
                .Select(i => (Id: places[i], Distance: Math.Sqrt(positions.Sum(p => (p[i] - p[at]) * (p[i] - p[at])))))
                .OrderBy(p => Math.Round(p.Distance, 9)).ThenBy(p => p.Id, StringComparer.Ordinal).Take(count).ToList();
            var wanted = place.GetProperty("nearest").EnumerateArray().ToList();
            Assert.Equal(wanted.Select(n => n.GetProperty("id").GetString()), nearest.Select(n => n.Id));
            Assert.All(wanted.Zip(nearest), n => Assert.Equal(n.First.GetProperty("distance").GetDouble(), n.Second.Distance, 1e-6));
        }
    }

    private static double[] Numbers(JsonElement values) => [.. values.EnumerateArray().Select(v => v.GetDouble())];

    private static double[] Logs(double[] values)
    {
        var logs = values.Select(v => Math.Log(v)).ToList();
        var mean = logs.Average();
        var deviation = Math.Sqrt(logs.Average(l => (l - mean) * (l - mean)));
        return [.. logs.Select(l => 50 + (Spread * (l - mean) / deviation))];
    }

    private static double[] Ranks(double[] values) =>
        [.. values.Select(v => (values.Count(o => o < v) + (values.Count(o => o.Equals(v)) / 2.0)) / values.Length * 100)];
}
