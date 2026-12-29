using System.Collections.Concurrent;
using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

/// <summary>ANAR's flood hazard areas: two real areas of the service (2026-12-29), its errors, and the ground of each likelihood.</summary>
public partial class AnarFloodZonesTests
{
    private static byte[] Sample => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "anar-flood-zones-sample.json"));

    private static readonly byte[] ServerError = Encoding.UTF8.GetBytes("""{"error":{"code":500,"message":"Error performing query operation","details":[]}}""");

    private static Polygon Square(double x, double size) => (Polygon)new GeometryFactory().ToGeometry(new Envelope(x, x + size, 0, size));

    private static double Km2(AnarFloodArea area) => Laea3035.Project(area.Area).Area / 1_000_000;

    [Fact]
    public void Reads_the_kind_the_likelihood_and_the_shape_with_its_holes()
    {
        var page = AnarFloodZones.Read(Sample, 2)!;

        Assert.Equal(
            [(1939, "10-year", "flash flood"), (1910, "10-year", "river flood")],
            page.Areas.Select(a => (a.Id, a.Scenario.Value, a.Cause.Value)));

        // Measured from the raw rings with another formula: the shell minus its two holes over 1,000 m²; four specks (4 to 968 m²) are not read.
        Assert.Equal(0.26574, Km2(page.Areas[0]), 0.0001);
        Assert.Equal(2, ((Polygon)page.Areas[0].Area.GetGeometryN(0)).NumInteriorRings);
        Assert.Equal(0.02916, Km2(page.Areas[1]), 0.0001);
    }

    [Fact]
    public void An_answer_with_an_error_is_no_page_and_a_short_one_fails()
    {
        Assert.Null(AnarFloodZones.Read(ServerError, 2));
        Assert.Throws<InvalidDataException>(() => AnarFloodZones.Read(Sample, 3));
    }

    [Theory]
    [InlineData("\"nzHazardAreaS.loo_qtLikelihood_probOfO\": 10", "\"nzHazardAreaS.loo_qtLikelihood_probOfO\": 2")]
    [InlineData("Viituri rapide", "Altceva")]
    [InlineData("\"flood\"", "\"drought\"")]
    public void An_unknown_likelihood_kind_or_hazard_fails(string from, string to)
    {
        var text = Encoding.UTF8.GetString(Sample);
        Assert.Contains(from, text, StringComparison.Ordinal);

        Assert.Throws<InvalidDataException>(() => AnarFloodZones.Read(Encoding.UTF8.GetBytes(text.Replace(from, to, StringComparison.Ordinal)), 2));
    }

    [Fact]
    public async Task A_shape_the_server_cannot_give_is_named_and_costs_no_other_area()
    {
        using var service = new Service(count: 250, broken: 47);

        var result = await AnarFloodZones.LoadAsync(service, new IssueLog(), TestContext.Current.CancellationToken);

        Assert.Equal(Enumerable.Range(1, 250).Where(i => i != 47), result.Areas.Select(a => a.Id));
        var missing = Assert.Single(result.Missing);
        Assert.Equal((47, "10-year", "rain flood"), (missing.Id, missing.Scenario.Value, missing.Cause.Value));
        Assert.Equal(21.25, missing.Middle.X, 1e-9);
        Assert.Equal("2026-05-15", result.LoadedOn);
        Assert.Equal(2, result.Climate);
    }

    [Fact]
    public async Task Areas_with_a_label_nobody_has_read_fail_the_step()
    {
        using var service = new Service(count: 20, broken: 0, unread: 1);

        await Assert.ThrowsAsync<InvalidDataException>(() => AnarFloodZones.LoadAsync(service, new IssueLog(), TestContext.Current.CancellationToken));
    }

    [Fact]
    public async Task Too_many_missing_shapes_fail_the_step()
    {
        using var service = new Service(count: 60, broken: 47);

        await Assert.ThrowsAsync<InvalidDataException>(() => AnarFloodZones.LoadAsync(service, new IssueLog(), TestContext.Current.CancellationToken));
    }

    [Fact]
    public void Ground_belongs_to_the_first_flood_that_reaches_it_and_counts_once()
    {
        var shared = AnarFloodZonesOverlayBuilder.ShareOut(
        [
            [Square(0, 100)], // about once in 10 years, a river
            [Square(50, 100)], // the same, rain: half of it under the river's flood
            null,
            [Square(0, 200), Square(0, 200)], // about once in 100 years, twice in the source
            [Square(0, 200)], // about once in 1,000 years, no further
        ]);

        Assert.Equal([10_000, 5_000, 0, 25_000, 0], shared.Select(a => a.Sum(p => p.Area)));
    }

    /// <summary>The flood service with areas 1 to <paramref name="count"/>; a page with the area <paramref name="broken"/> gets an error, as the real one gives.</summary>
    private sealed partial class Service(int count, int broken, int unread = 0) : IRawStore, IDisposable
    {
        private readonly string _folder = Directory.CreateTempSubdirectory("locatrix-floods-test-").FullName;
        private readonly ConcurrentDictionary<string, string> _files = new(StringComparer.Ordinal);

        public async Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
        {
            var path = _files.GetOrAdd(url, _ => Path.Combine(_folder, Guid.NewGuid().ToString("N")));
            await File.WriteAllBytesAsync(path, Answer(url), ct);
            return new RawFile(url, path, "sha", DateTimeOffset.UnixEpoch, false);
        }

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

        public void Dispose() => Directory.Delete(_folder, recursive: true);

        private byte[] Answer(string url)
        {
            if (url == AnarFloodZones.IdsUrl)
            {
                return Encoding.UTF8.GetBytes($$"""{"objectIds":[{{string.Join(',', Enumerable.Range(1, count))}}]}""");
            }

            if (url == AnarFloodZones.ClimateIdsUrl)
            {
                return Encoding.UTF8.GetBytes("""{"objectIds":[1001,1002]}""");
            }

            if (url == AnarFloodZones.CountUrl)
            {
                return Encoding.UTF8.GetBytes($$"""{"count":{{count + 2 + unread}}}""");
            }

            if (url.Contains("returnExtentOnly", StringComparison.Ordinal))
            {
                return Encoding.UTF8.GetBytes("""{"extent":{"xmin":21.2,"ymin":45.7,"xmax":21.3,"ymax":45.8}}""");
            }

            var ids = Ids().Match(url).Groups["ids"].Value.Split(',').Select(i => int.Parse(i, CultureInfo.InvariantCulture)).ToList();
            var facts = url.Contains("returnGeometry=false", StringComparison.Ordinal);
            return ids.Contains(broken) && !facts
                ? ServerError
                : Encoding.UTF8.GetBytes($$"""{"features":[{{string.Join(',', ids.Select(i => Feature(i, facts)))}}]}""");
        }

        private static string Feature(int id, bool facts) => $$"""
            {"attributes":{"nzHazardAreaS.OBJECTID":{{id}},"nzHazardAreaS.toh_hazardCategory":"flood","nzHazardAreaS.toh_specificHazardType_code":"Inundații pluviale",
            "nzHazardAreaS.loo_qtLikelihood_probOfO":10,"nzHazardAreaS.beginLifespanVersion":1778811260000}{{(facts ? "" : ""","geometry":{"rings":[[[25,45],[25,45.01],[25.01,45.01],[25,45]]]}""")}}}
            """;

        [GeneratedRegex(@"objectIds=(?<ids>[\d,]+)", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
        private static partial Regex Ids();
    }
}
