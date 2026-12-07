using System.Collections.Concurrent;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Prepared;
using NetTopologySuite.Operation.Overlay;
using NetTopologySuite.Operation.OverlayNG;

namespace Locatrix.BusinessLogic.Sources.Gisco;

/// <summary>
/// How the people of each municipality (UAT) are spread over its land, from the 2021 census population grid (1 km²
/// cells): the area of inhabited cells, the population-weighted density, and the share of residents in cells above the
/// EU's density thresholds. Computed by Locatrix in the grid's equal-area projection (EPSG:3035); a cell crossing UAT
/// borders shares its residents by area (ADR-0022).
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-population-grid-uat</c>, ADR-0063).</param>
public sealed class PopulationGridBuilder(string countryCode) : IDatasetBuilder, ICountrySpecific
{
    /// <summary>Density thresholds of the grid-based typology, Implementing Regulation (EU) 2019/1130, Annex 1.</summary>
    public const int UrbanClusterDensity = 300;

    public const int UrbanCentreDensity = 1500;

    private const string Period = "2021";

    private static readonly IReadOnlyList<string> Derived = [GeoLevels.Nuts3, GeoLevels.Country];

    public static readonly IndicatorDefinition InhabitedArea = new(
        "inhabited_area_km2", "Area of inhabited grid cells",
        "Area of the place inside 1 km² census-grid cells with at least one resident (census 2021).",
        "km²", Aggregation.Sum, 2, Derived,
        "area of the place inside 1 km² cells with residents, census grid 2021");

    public static readonly IndicatorDefinition InhabitedShare = new(
        "inhabited_area_share", "Share of the area in inhabited grid cells",
        "Share of the place's area inside 1 km² census-grid cells with at least one resident (census 2021).",
        "% of area", Aggregation.None, 1, Derived,
        "area inside 1 km² cells with residents ÷ total area × 100, census grid 2021");

    public static readonly IndicatorDefinition WeightedDensity = new(
        "population_weighted_density", "Population-weighted density",
        "Density of the 1 km² cell the average resident lives in (census 2021): high where people live close together, even in a large municipality with much empty land.",
        "inhabitants per km²", Aggregation.None, 0, Derived,
        "Σ (residents × residents of their 1 km² cell) ÷ Σ residents, census grid 2021");

    public static readonly IndicatorDefinition ModerateDensityShare = new(
        "residents_in_cells_300_share", "Residents in cells of 300+ inhabitants per km²",
        "Share of residents living in 1 km² cells with at least 300 inhabitants, the density threshold of an EU urban cluster (Regulation (EU) 2019/1130). Only the density is applied, not the cluster's contiguity or its 5,000-resident minimum, so this is not the official degree of urbanisation.",
        "% of residents", Aggregation.None, 1, Derived,
        "residents in 1 km² cells with ≥ 300 inhabitants ÷ residents × 100, census grid 2021");

    public static readonly IndicatorDefinition HighDensityShare = new(
        "residents_in_cells_1500_share", "Residents in cells of 1,500+ inhabitants per km²",
        "Share of residents living in 1 km² cells with at least 1,500 inhabitants, the density threshold of an EU urban centre (Regulation (EU) 2019/1130). Only the density is applied, not the centre's contiguity, gap filling or its 50,000-resident minimum, so this is not the official degree of urbanisation.",
        "% of residents", Aggregation.None, 1, Derived,
        "residents in 1 km² cells with ≥ 1,500 inhabitants ÷ residents × 100, census grid 2021");

    /// <summary>The id without its country's prefix.</summary>
    public const string LocalId = "population-grid-uat";

    public string DatasetId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    /// <summary>The indicators of every build's draft.</summary>
    private static IReadOnlyList<IndicatorDefinition> DraftIndicators => [InhabitedArea, InhabitedShare, WeightedDensity, ModerateDensityShare, HighDensityShare];

    public IReadOnlyCollection<string> IndicatorIds => [.. DraftIndicators.Select(i => i.Id)];

    public async Task<DatasetBuildOutput> BuildAsync(BuildContext context, CancellationToken ct)
    {
        var grid = await CensusGridSource.LoadAsync(context.Raw, context.Country.Code, context.Issues, ct);
        context.RowsRead = grid.RowsRead;

        var uatIssues = new IssueLog();
        var lowestLevel = CountryPacks.LowestLevelPolygonsOf(context.Country);
        var polygons = await lowestLevel.LoadAsync(context.Geography, uatIssues, ct);
        if (uatIssues.HasErrors)
        {
            throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", uatIssues.Issues.Select(i => i.Message)));
        }

        context.Issues.Info("geo.boundaries", $"{polygons.Count} UAT polygons at full resolution, projected to EPSG:3035 (their own problems are reported under boundaries-lau).", lowestLevel.SourceUrl);

        var projected = polygons.ToDictionary(p => p.Key, p => Laea3035.Project(p.Value), StringComparer.Ordinal);
        var result = Attribute(projected, grid.Cells);
        var total = grid.Cells.Sum(c => (long)c.Population);
        context.Issues.Info("value.total",
            $"{grid.Cells.Count:N0} cells, {grid.Cells.Count(c => c.Population > 0):N0} inhabited, {total:N0} residents; {result.SplitCells:N0} inhabited cells cross a UAT border and share their residents by area.");
        if (result.OutsideCells > 0)
        {
            context.Issues.Warning(IssueCodes.GeoUnmatched,
                $"{result.OutsideCells} inhabited cells ({result.OutsideResidents:N0} residents) touch no UAT polygon and are not counted: {string.Join(", ", result.OutsideExamples)}.");
        }

        var observations = Observations(result.Uats, context.Geography, context.Issues);
        var draft = new DatasetDraft(
            DatasetId,
            "Population grid: where people live in each municipality",
            $"How the residents of every municipality (UAT), county and the country are spread over the land, from the 2021 census population grid (1 km² cells): the area of inhabited cells, the population-weighted density and the share of residents in dense cells. Computed by Locatrix from {context.Country.StatisticsOffice}'s grid published by Eurostat and {context.Country.LowestLevelPolygonsName}.",
            Categories.Demographics,
            ["population", "census", "density", "settlement", "grid", "uat"],
            [SourceRegistry.GiscoCensusGrid.Id, .. lowestLevel.SourceIds],
            TemporalResolution.Snapshot,
            "Every 10 years (census)",
            DraftIndicators,
            [CensusGridSource.Url(context.Country.Code), CensusGridSource.ReleaseUrl, lowestLevel.SourceUrl],
            grid.File.RetrievedAt,
            "2024-07-18",
            [
                $"Census 2021 (reference date 1 December 2021): {context.Country.StatisticsOffice}'s population per 1 km² cell, published by Eurostat (GISCO), with {context.Country.Name}'s own figures in cells shared with {CountryTexts.Neighbours(context.Country, "and")}; the cells sum to the census total.",
                $"The population values of GISCO's per-country file are identical to Eurostat's latest release (V3, {CensusGridSource.ReleaseUrl}); V3 changed only the land surface of 127 edge cells, which is not used here.",
                "UAT polygons are projected to the grid's equal-area projection (ETRS89-LAEA, EPSG:3035) and cut by the 1 km squares, so areas are true km².",
                $"A cell crossing UAT borders shares its residents between the UATs in proportion to its area in each (residents spread evenly in the cell): an assumption, since the grid says nothing finer. A cell on the national border gives all its residents to the {context.Country.Adjective} UATs it touches.",
                "Density is the cell's residents per km² of cell (not of land), as the census grid reports residents per 1 km² cell.",
                "County and national values use the same cell pieces summed over their UATs (ratios of sums).",
                "Neither better nor worse: the measures describe settlement patterns, with no cited reference.",
            ]);

        return new DatasetBuildOutput(draft, observations);
    }

    /// <summary>Sums for one UAT: areas in km², residents shared from cells, and density-weighted residents.</summary>
    public sealed class UatGrid
    {
        public double AreaKm2 { get; init; }

        public double InhabitedKm2 { get; set; }

        public double Residents { get; set; }

        public double DensityWeighted { get; set; }

        public double At300 { get; set; }

        public double At1500 { get; set; }

        public void Add(UatGrid other)
        {
            InhabitedKm2 += other.InhabitedKm2;
            Residents += other.Residents;
            DensityWeighted += other.DensityWeighted;
            At300 += other.At300;
            At1500 += other.At1500;
        }
    }

    public sealed record GridAttribution(
        IReadOnlyDictionary<string, UatGrid> Uats, int SplitCells, int OutsideCells, long OutsideResidents, IReadOnlyList<string> OutsideExamples);

    /// <summary>
    /// Cuts every inhabited cell by the UAT polygons (EPSG:3035 metres) and shares its residents by area among the UATs
    /// it touches. A cell touching none is counted as outside. Work is split by UAT, so each prepared polygon (whose
    /// indexes are built lazily, not thread-safe) is used by one thread.
    /// </summary>
    public static GridAttribution Attribute(IReadOnlyDictionary<string, Geometry> uatsProjected, IReadOnlyList<GridCell> cells)
    {
        var inhabited = cells.Where(c => c.Population > 0).ToDictionary(c => (c.Easting, c.Northing));
        var pieces = Pieces(uatsProjected, inhabited);
        var byCell = pieces.GroupBy(p => p.Cell).ToDictionary(g => g.Key, g => g.Sum(p => p.Area));
        var result = uatsProjected.ToDictionary(p => p.Key, p => new UatGrid { AreaKm2 = p.Value.Area / 1e6 }, StringComparer.Ordinal);
        foreach (var (uat, cell, area) in pieces.OrderBy(p => p.Uat, StringComparer.Ordinal).ThenBy(p => p.Cell.Northing).ThenBy(p => p.Cell.Easting))
        {
            var sums = result[uat];
            var residents = cell.Population * area / byCell[cell];
            sums.InhabitedKm2 += area / 1e6;
            sums.Residents += residents;
            sums.DensityWeighted += residents * cell.Population;
            sums.At300 += cell.Population >= UrbanClusterDensity ? residents : 0;
            sums.At1500 += cell.Population >= UrbanCentreDensity ? residents : 0;
        }

        var split = pieces.GroupBy(p => p.Cell).Count(g => g.Count() > 1);
        var outside = inhabited.Values.Where(c => !byCell.ContainsKey(c)).OrderBy(c => c.Northing).ThenBy(c => c.Easting).ToList();
        return new GridAttribution(
            result, split, outside.Count, outside.Sum(c => (long)c.Population),
            [.. outside.Take(10).Select(c => $"N{c.Northing}E{c.Easting} ({c.Population})")]);
    }

    /// <summary>
    /// The pieces of the inhabited cells (keyed by south-west corner) inside each UAT polygon (EPSG:3035 metres), with
    /// their area in m²; a cell inside one UAT is one piece. Also read by the distance builder (ADR-0036).
    /// </summary>
    public static ConcurrentBag<(string Uat, GridCell Cell, double Area)> Pieces(
        IReadOnlyDictionary<string, Geometry> uatsProjected, IReadOnlyDictionary<(long Easting, long Northing), GridCell> inhabited)
    {
        var pieces = new ConcurrentBag<(string Uat, GridCell Cell, double Area)>();
        Parallel.ForEach(uatsProjected, pair =>
        {
            var (id, geometry) = pair;
            var factory = geometry.Factory;
            var prepared = PreparedGeometryFactory.Prepare(geometry);
            var env = geometry.EnvelopeInternal;
            var e0 = (long)Math.Floor(env.MinX / GridCell.Size) * GridCell.Size;
            var n0 = (long)Math.Floor(env.MinY / GridCell.Size) * GridCell.Size;
            for (var e = e0; e < env.MaxX; e += GridCell.Size)
            {
                for (var n = n0; n < env.MaxY; n += GridCell.Size)
                {
                    if (!inhabited.TryGetValue((e, n), out var cell))
                    {
                        continue;
                    }

                    var square = factory.ToGeometry(new Envelope(e, e + GridCell.Size, n, n + GridCell.Size));
                    if (prepared.Contains(square))
                    {
                        pieces.Add((id, cell, square.Area));
                    }
                    else if (prepared.Intersects(square))
                    {
                        var area = OverlayNGRobust.Overlay(geometry, square, SpatialFunction.Intersection).Area;
                        if (area > 0)
                        {
                            pieces.Add((id, cell, area));
                        }
                    }
                }
            }
        });
        return pieces;
    }

    /// <summary>
    /// Values per UAT, then per county and for the country from summed UATs. A county gets values only when every one
    /// of its UATs has a polygon, the country only when every county has; gaps are reported.
    /// </summary>
    public static List<Observation> Observations(IReadOnlyDictionary<string, UatGrid> uats, GeographyReference geography, IssueLog issues)
    {
        var observations = new List<Observation>();
        void Add(string geoId, UatGrid g)
        {
            if (g.AreaKm2 <= 0)
            {
                return;
            }

            observations.Add(new Observation(InhabitedArea.Id, geoId, Period, Math.Round(g.InhabitedKm2, 4, MidpointRounding.AwayFromZero)));
            observations.Add(new Observation(InhabitedShare.Id, geoId, Period, Round(g.InhabitedKm2 / g.AreaKm2 * 100)));
            if (g.Residents <= 0)
            {
                issues.Info(IssueCodes.SourceMissingPeriod, $"{geoId} has no residents in the census grid: no density values.");
                return;
            }

            observations.Add(new Observation(WeightedDensity.Id, geoId, Period, Round(g.DensityWeighted / g.Residents)));
            observations.Add(new Observation(ModerateDensityShare.Id, geoId, Period, Round(g.At300 / g.Residents * 100)));
            observations.Add(new Observation(HighDensityShare.Id, geoId, Period, Round(g.At1500 / g.Residents * 100)));
        }

        foreach (var (id, g) in uats.OrderBy(p => p.Key, StringComparer.Ordinal))
        {
            Add(id, g);
        }

        var counties = new List<UatGrid>();
        foreach (var county in geography.AtLevel(GeoLevels.Nuts3).OrderBy(c => c.Id, StringComparer.Ordinal))
        {
            var members = geography.AtLevel(GeoLevels.Lau).Where(u => u.ParentId == county.Id).ToList();
            var measured = members.Where(u => uats.ContainsKey(u.Id)).Select(u => uats[u.Id]).ToList();
            if (members.Count == 0 || measured.Count != members.Count)
            {
                issues.Warning(IssueCodes.SourceMissingPeriod, $"County {county.Id} has {measured.Count} of {members.Count} UAT polygons; no county values.");
                continue;
            }

            var sum = new UatGrid { AreaKm2 = measured.Sum(m => m.AreaKm2) };
            measured.ForEach(sum.Add);
            counties.Add(sum);
            Add(county.Id, sum);
        }

        if (counties.Count == geography.AtLevel(GeoLevels.Nuts3).Count())
        {
            var country = new UatGrid { AreaKm2 = counties.Sum(c => c.AreaKm2) };
            counties.ForEach(country.Add);
            Add(geography.CountryCode, country);
        }

        return observations;
    }

    private static double Round(double value) => Math.Round(value, 4, MidpointRounding.AwayFromZero);
}
