using Locatrix.BusinessLogic.Datasets;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Publishing;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Datasets;

/// <summary>The census population grid per UAT (ADR-0022): projection, reader, area sharing and the measures.</summary>
public sealed class PopulationGridTests
{
    [Fact]
    public void Projects_to_EPSG_3035_as_in_the_IOGP_worked_example_and_back()
    {
        // IOGP Guidance Note 7-2, Lambert Azimuthal Equal Area (EPSG method 9820): 50°N 5°E.
        var (e, n) = Laea3035.Forward(5, 50);
        Assert.Equal(3_962_799.45, e, 0.01);
        Assert.Equal(2_999_718.85, n, 0.01);

        // Alba Iulia, there and back: the inverse latitude is a series, exact to well under a centimetre (1e-7° ≈ 1 cm).
        var (x, y) = Laea3035.Forward(23.57, 46.07);
        var (lon, lat) = Laea3035.Inverse(x, y);
        Assert.Equal(23.57, lon, 1e-9);
        Assert.Equal(46.07, lat, 1e-7);
    }

    [Fact]
    public void Reads_the_total_population_per_cell_and_reports_withheld_cells()
    {
        const string Header = "﻿DATAFLOW,FREQ,STAT,SPATIAL,TIME_PERIOD,OBS_VALUE,STATUS,SPECIAL_VALUE,POPULATED";
        var csv = string.Join('\n',
            Header,
            "D,A,T,RO_CRS3035RES1000mN2609000E5112000,2021,0,final,,0",
            "D,A,M,RO_CRS3035RES1000mN2609000E5112000,2021,0,final,,0",
            "D,A,T,RO_CRS3035RES1000mN2610000E5112000,2021,1234,final,,1",
            "D,A,T,RO_CRS3035RES1000mN2611000E5112000,2021,,final,-8888,1");
        var issues = new IssueLog();

        var (cells, rows) = CensusGridSource.Read(new StringReader(csv), issues);

        Assert.Equal(4, rows);
        Assert.Equal([new GridCell(5_112_000, 2_609_000, 0), new GridCell(5_112_000, 2_610_000, 1234)], cells);
        Assert.Equal(IssueCodes.ValueInvalid, Assert.Single(issues.Issues).Code);
    }

    [Fact]
    public void Shares_a_cell_crossing_a_border_by_area_and_measures_density()
    {
        // Alba Iulia and Aiud as two 1.5 km × 1 km rectangles side by side (EPSG:3035 metres).
        var factory = new GeometryFactory();
        var uats = new Dictionary<string, Geometry>
        {
            ["RO_1017"] = factory.ToGeometry(new Envelope(0, 1500, 0, 1000)),
            ["RO_1213"] = factory.ToGeometry(new Envelope(1500, 3000, 0, 1000)),
        };
        GridCell[] cells =
        [
            new(0, 0, 2000), // inside Alba Iulia, dense
            new(1000, 0, 400), // half in each
            new(2000, 0, 0), // uninhabited
            new(5000, 5000, 7), // outside every UAT
        ];

        var result = PopulationGridBuilder.Attribute(uats, cells);
        Assert.Equal(1, result.SplitCells);
        Assert.Equal(1, result.OutsideCells);
        Assert.Equal(7, result.OutsideResidents);

        var issues = new IssueLog();
        var values = PopulationGridBuilder.Observations(result.Uats, TestGeography.Create(), issues)
            .ToDictionary(o => (o.IndicatorId, o.GeoId), o => o.Value);

        Assert.Equal(1.5, values[("inhabited_area_km2", "RO_1017")]);
        Assert.Equal(100, values[("inhabited_area_share", "RO_1017")]);
        // (2000 × 2000 + 200 × 400) ÷ 2200 residents.
        Assert.Equal(1854.5455, values[("population_weighted_density", "RO_1017")]);
        Assert.Equal(100, values[("residents_in_cells_300_share", "RO_1017")]);
        Assert.Equal(90.9091, values[("residents_in_cells_1500_share", "RO_1017")]);

        Assert.Equal(0.5, values[("inhabited_area_km2", "RO_1213")]);
        Assert.Equal(33.3333, values[("inhabited_area_share", "RO_1213")]);
        Assert.Equal(400, values[("population_weighted_density", "RO_1213")]);
        Assert.Equal(0, values[("residents_in_cells_1500_share", "RO_1213")]);

        // Alba sums its two UATs: 2 of 3 km² inhabited, (4,000,000 + 80,000 + 80,000) ÷ 2400 residents.
        Assert.Equal(66.6667, values[("inhabited_area_share", "RO121")]);
        Assert.Equal(1733.3333, values[("population_weighted_density", "RO121")]);
        Assert.Equal(83.3333, values[("residents_in_cells_1500_share", "RO121")]);

        // Bucharest has no polygon here, so neither it, its county nor the country gets a value; both gaps are reported.
        Assert.DoesNotContain(values.Keys, k => k.GeoId is "RO321" or "RO");
        Assert.Contains(issues.Issues, i => i.Message.Contains("RO321", StringComparison.Ordinal));
    }

    [Fact]
    public void Classes_cells_by_density_and_merges_each_class_for_the_overview()
    {
        Assert.Equal("1-49", PopulationGridOverlayBuilder.ClassOf(1));
        Assert.Equal("50-299", PopulationGridOverlayBuilder.ClassOf(299));
        Assert.Equal("300-1499", PopulationGridOverlayBuilder.ClassOf(300));
        Assert.Equal("1500-4999", PopulationGridOverlayBuilder.ClassOf(1500));
        Assert.Equal("5000+", PopulationGridOverlayBuilder.ClassOf(12_000));
        Assert.Equal("N2610E5112", PopulationGridOverlayBuilder.CellId(new GridCell(5_112_000, 2_610_000, 3)));

        // Two neighbouring sparse cells merge into one 2 km² outline; the dense cell keeps its own.
        GridCell[] cells = [new(5_112_000, 2_610_000, 10), new(5_113_000, 2_610_000, 20), new(5_120_000, 2_620_000, 2000)];
        var overview = PopulationGridOverlayBuilder.Overview(cells, new GeometryFactory());

        Assert.Equal(["1-49", "1500-4999"], overview.Select(f => f.Id));
        Assert.Equal(30L, overview[0].Properties["population"]);
        // One polygon, back in EPSG:3035 exactly 2 km² (to the projection's centimetre).
        var outline = Assert.IsType<Polygon>(overview[0].Geometry);
        Assert.Equal(2_000_000, Laea3035.Project(outline).Area, tolerance: 50.0);
    }

    [Fact]
    public void An_ordered_style_needs_categories_without_severities()
    {
        OverlayDraft Draft(OverlayStyle style) => new(
            "x", "X", "", Categories.Demographics, OverlayGeometry.Polygon, [], "2021",
            [new OverlayProperty("density", "Density class", OverlayPropertyKind.Text)], style, [], DateTimeOffset.UnixEpoch, null, [], 5);

        ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(ColorBy: "density", Categories: [new("a", "A"), new("b", "B")], Ordered: true)));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(Ordered: true))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(
            ColorBy: "density", Categories: [new("a", "A", 1), new("b", "B", 2)], Ordered: true))));

        // A hue suits neutral categories only, and must be a known one.
        ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(ColorBy: "density", Categories: [new("a", "A")], Hue: OverlayHue.Green)));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(Hue: "purple"))));
        Assert.Throws<InvalidDataException>(() => ArtifactPublisher.ValidateStyle(Draft(new OverlayStyle(
            ColorBy: "density", Categories: [new("a", "A")], Ordered: true, Hue: OverlayHue.Green))));
    }
}
