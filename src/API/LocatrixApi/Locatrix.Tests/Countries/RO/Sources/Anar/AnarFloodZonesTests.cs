using System.Text;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

/// <summary>ANAR's flood hazard areas: two real areas of the service (2026-12-29), its errors, and the ground of each likelihood.</summary>
public class AnarFloodZonesTests
{
    private static byte[] Sample => File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", "anar-flood-zones-sample.json"));

    private static Polygon Square(double x, double size) => (Polygon)new GeometryFactory().ToGeometry(new Envelope(x, x + size, 0, size));

    private static double Km2(AnarFloodArea area) => Laea3035.Project(area.Area).Area / 1_000_000;

    private static async Task<AnarFloodAreas> Load(AnarFloodService service, IssueLog issues) =>
        await AnarFloodZones.LoadAsync(await AnarFloodZones.RequestAsync(service, issues, TestContext.Current.CancellationToken), TestContext.Current.CancellationToken);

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
        Assert.Null(AnarFloodZones.Read(AnarFloodService.ServerError, 2));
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
        using var service = new AnarFloodService(count: 250, broken: 47);

        var issues = new IssueLog();
        var result = await Load(service, issues);

        Assert.Equal(Enumerable.Range(1, 250).Where(i => i != 47), result.Areas.Select(a => a.Id));
        var missing = Assert.Single(result.Missing);
        Assert.Equal((47, "10-year", "rain flood"), (missing.Id, missing.Scenario.Value, missing.Cause.Value));
        Assert.Equal(21.25, missing.Middle.X, 1e-9);
        Assert.Equal("2026-05-15", result.LoadedOn);
        Assert.Contains("2 areas of the once in 100 years flood with climate change", Assert.Single(issues.Issues).Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Areas_with_a_label_nobody_has_read_fail_the_step()
    {
        using var service = new AnarFloodService(count: 20, broken: 0, unread: 1);

        await Assert.ThrowsAsync<InvalidDataException>(() => Load(service, new IssueLog()));
    }

    [Fact]
    public async Task Too_many_missing_shapes_fail_the_step()
    {
        using var service = new AnarFloodService(count: 60, broken: 47);

        await Assert.ThrowsAsync<InvalidDataException>(() => Load(service, new IssueLog()));
    }

    [Fact]
    public void Ground_belongs_to_the_first_flood_that_reaches_it_and_counts_once()
    {
        var shared = AnarFloodCut.ShareOut(
        [
            [Square(0, 100)], // about once in 10 years, a river
            [Square(50, 100)], // the same, rain: half of it under the river's flood
            null,
            [Square(0, 200), Square(0, 200)], // about once in 100 years, twice in the source
            [Square(0, 200)], // about once in 1,000 years, no further
        ]);

        Assert.Equal([10_000, 5_000, 0, 25_000, 0], shared.Select(a => a.Sum(p => p.Area)));
    }

    [Fact]
    public void Pieces_with_the_same_corner_area_and_points_still_have_one_order()
    {
        var factory = new GeometryFactory();
        Polygon Ring(params (double X, double Y)[] points) => factory.CreatePolygon([.. points.Select(p => new Coordinate(p.X, p.Y))]);
        Polygon[] pieces =
        [
            Ring((0, 0), (0, 2), (2, 0), (0, 0)),
            Ring((0, 0), (2, 2), (2, 0), (0, 0)),
            Ring((0, 2), (2, 0), (0, 0), (0, 2)), // the first one, from another point
        ];

        var order = AnarFloodCut.InOrder(pieces).Select(p => p.AsText()).ToList();

        Assert.Equal(order, AnarFloodCut.InOrder(pieces.Reverse()).Select(p => p.AsText()));
        Assert.Equal(order, AnarFloodCut.InOrder([pieces[1], pieces[2], pieces[0]]).Select(p => p.AsText()));
    }
}
