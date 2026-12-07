using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>
/// The inhabited 1 km² cells of the 2021 census population grid as a polygon overlay, coloured by density class
/// (ADR-0022). The map reads the cells from vector tiles; the GeoJSON file holds one merged outline per class, an
/// overview only, since the 71,000 cells would make it about 15 MB.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-population-grid</c>, ADR-0063).</param>
public sealed class PopulationGridOverlayBuilder(string countryCode) : IOverlayBuilder, ICountrySpecific
{
    /// <summary>The id without its country's prefix.</summary>
    public const string LocalId = "population-grid";

    public string OverlayId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    /// <summary>
    /// Zoom 6 is the first at which a cell covers more than a tile unit per side (about 9 of 4,096); zoom 10 draws its
    /// four corners exactly enough (tile units under 10 m) and the map over-zooms beyond it.
    /// </summary>
    public const int MinTileZoom = 6;

    public const int MaxTileZoom = 10;

    /// <summary>Density classes, light to dark; the 300 and 1,500 bounds are the EU's (Implementing Regulation (EU) 2019/1130).</summary>
    public static readonly IReadOnlyList<(int From, OverlayCategory Category)> Classes =
    [
        (1, new OverlayCategory("1-49", "1–49 inhabitants per km²")),
        (50, new OverlayCategory("50-299", "50–299 inhabitants per km²")),
        (PopulationGridBuilder.UrbanClusterDensity, new OverlayCategory("300-1499", "300–1,499 per km² (EU urban-cluster density)")),
        (PopulationGridBuilder.UrbanCentreDensity, new OverlayCategory("1500-4999", "1,500–4,999 per km² (EU urban-centre density)")),
        (5000, new OverlayCategory("5000+", "5,000 or more inhabitants per km²")),
    ];

    public static string ClassOf(int population) => Classes.Last(c => population >= c.From).Category.Value;

    /// <summary>A cell's short id: its south-west corner in kilometres (EPSG:3035), as in Eurostat's <c>GRD_ID</c>.</summary>
    public static string CellId(GridCell cell) => $"N{cell.Northing / 1000}E{cell.Easting / 1000}";

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var grid = await CensusGridSource.LoadAsync(context.Raw, context.Country.Code, context.Issues, ct);
        context.RowsRead = grid.RowsRead;

        var inhabited = grid.Cells.Where(c => c.Population > 0).OrderBy(c => c.Northing).ThenBy(c => c.Easting).ToList();
        var factory = new GeometryFactory();
        var cells = inhabited
            .Select(c => new OverlayFeature(CellId(c), "1 km² grid cell", Square(factory, c), new Dictionary<string, object?>
            {
                ["population"] = c.Population,
                ["density"] = ClassOf(c.Population),
            }))
            .ToList();

        var counts = inhabited.GroupBy(c => ClassOf(c.Population)).ToDictionary(g => g.Key, g => (Cells: g.Count(), People: g.Sum(c => (long)c.Population)));
        context.Issues.Info("overlay.groups", string.Join(", ", Classes.Select(c =>
            $"{c.Category.Value}: {counts.GetValueOrDefault(c.Category.Value).Cells:N0} cells, {counts.GetValueOrDefault(c.Category.Value).People:N0} residents")));

        var draft = new OverlayDraft(
            OverlayId,
            "Population grid (1 km², census 2021)",
            "Residents of every inhabited 1 km² cell at the 2021 census, coloured by density class. The 300 and 1,500 classes start at the densities the EU uses for urban clusters and urban centres.",
            Categories.Demographics,
            OverlayGeometry.Polygon,
            [SourceRegistry.GiscoCensusGrid.Id],
            "census 2021 (1 December 2021)",
            [
                new OverlayProperty("population", "Residents", OverlayPropertyKind.Number),
                new OverlayProperty("density", "Density class", OverlayPropertyKind.Text),
            ],
            new OverlayStyle(ColorBy: "density", Categories: [.. Classes.Select(c => c.Category)], Ordered: true),
            [CensusGridSource.Url(context.Country.Code), CensusGridSource.ReleaseUrl],
            grid.File.RetrievedAt,
            "2024-07-18",
            [
                $"{context.Country.StatisticsOffice}'s census residents per 1 km² cell (ETRS89-LAEA, EPSG:3035), published by Eurostat (GISCO); only inhabited cells are drawn. Cells shared with {CountryTexts.Neighbours(context.Country, "or")} count {context.Country.Name}'s residents only.",
                "Cells are drawn as their exact squares, projected by Locatrix to longitude/latitude (corners exact to under a centimetre).",
                "Density is residents per km² of cell. The classes apply the EU's density thresholds to single cells only (Implementing Regulation (EU) 2019/1130), not its contiguity and minimum-population rules: a dark cell is not by itself an official urban centre.",
                "The downloadable GeoJSON holds one merged outline per density class (with the class's residents, coordinates to about 10 m), an overview only; use Eurostat's file for the values of each cell.",
            ],
            Decimals: 4,
            Tiles: new OverlayTileSpec(MinTileZoom, MaxTileZoom));

        var archive = OverlayTiling.Archive(new OverlayBuildOutput(draft, cells));
        var overview = Overview(inhabited, factory);
        return new OverlayBuildOutput(draft, overview, archive, cells.Count);
    }

    /// <summary>A cell's square in longitude/latitude (its corners projected back from EPSG:3035).</summary>
    public static Polygon Square(GeometryFactory factory, GridCell cell)
    {
        Coordinate Corner(long e, long n)
        {
            var (lon, lat) = Laea3035.Inverse(e, n);
            return new Coordinate(lon, lat);
        }

        long e0 = cell.Easting, n0 = cell.Northing, e1 = e0 + GridCell.Size, n1 = n0 + GridCell.Size;
        return factory.CreatePolygon([Corner(e0, n0), Corner(e1, n0), Corner(e1, n1), Corner(e0, n1), Corner(e0, n0)]);
    }

    /// <summary>One merged outline per density class, made in EPSG:3035 metres (exact squares) and then projected.</summary>
    public static List<OverlayFeature> Overview(IReadOnlyList<GridCell> inhabited, GeometryFactory factory)
    {
        var metres = new GeometryFactory(new PrecisionModel(1));
        var features = new List<OverlayFeature>();
        foreach (var (_, category) in Classes)
        {
            var members = inhabited.Where(c => ClassOf(c.Population) == category.Value).ToList();
            if (members.Count == 0)
            {
                continue;
            }

            var squares = metres.BuildGeometry(members.Select(c => (Geometry)metres.ToGeometry(
                new Envelope(c.Easting, c.Easting + GridCell.Size, c.Northing, c.Northing + GridCell.Size))).ToList());
            var merged = UnaryUnionNG.Union(squares, metres.PrecisionModel);
            var projected = factory.CreateGeometry(merged);
            projected.Apply(new InverseFilter());
            projected.GeometryChanged();
            features.Add(new OverlayFeature(category.Value, category.Label, projected, new Dictionary<string, object?>
            {
                ["population"] = members.Sum(c => (long)c.Population),
                ["density"] = category.Value,
            }));
        }

        return features;
    }

    private sealed class InverseFilter : IEntireCoordinateSequenceFilter
    {
        public bool Done => false;

        public bool GeometryChanged => true;

        public void Filter(CoordinateSequence seq)
        {
            for (var i = 0; i < seq.Count; i++)
            {
                var (lon, lat) = Laea3035.Inverse(seq.GetX(i), seq.GetY(i));
                seq.SetX(i, lon);
                seq.SetY(i, lat);
            }
        }
    }
}
