using System.Security.Cryptography;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anm;
using Locatrix.Tests.Common;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Anm;

/// <summary>
/// ADR-0071: the climate reduction's cache keys hold <see cref="ClimateGridReader.AnalysisVersion"/>, its own files and
/// its packages. This golden test pins what is cached from the real sample (<c>anm-tmax-2025-sample.nc</c>, a 6 × 5 cell
/// window of ANM's 2025 maximum temperature file, see <see cref="ClimateGridTests"/>): the cell → UAT table built with the
/// pipeline's locator over two test UATs and the reduced year, as the cache stores them (JSON). A change that alters
/// either fails here until the version is bumped and the new hash pinned under it, in the same change.
/// </summary>
public sealed class ClimateGoldenTests
{
    private static readonly string Sample = Path.Combine(AppContext.BaseDirectory, "Fixtures", "anm-tmax-2025-sample.nc");

    /// <summary>The cached values' hash for each reduction version. Never edit a line: add one for the new version.</summary>
    private static readonly Dictionary<int, string> Pinned = new()
    {
        [1] = "760c724ea16bae9c9bad3850bb42bf642499627fd1eb92de9d055403b15f990e",
    };

    [Fact]
    public void The_reduction_of_the_sample_is_the_one_pinned_for_its_version()
    {
        var grid = ClimateGridReader.ReadGrid(Sample);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var polygons = new Dictionary<string, Geometry>(StringComparer.Ordinal)
        {
            ["RO_1017"] = Box(factory, 24.8928, 43.7039, 24.9228, 43.7139),
            ["RO_1213"] = Box(factory, 24.9060, 43.6950, 24.9090, 43.6980),
        };
        var locator = new LowestLevelLocator(polygons, TestGeography.Create());
        var table = ClimateCellTable.Build(grid, polygons, p => locator.Find(p)?.Id);
        var year = ClimateGridReader.ReadYear(Sample, 2025, ClimateVariable.MaximumTemperature, TestContext.Current.CancellationToken);
        var result = ClimateYearReduction.Reduce(year, table);

        var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
        var hash = Convert.ToHexStringLower(SHA256.HashData([.. JsonSerializer.SerializeToUtf8Bytes(table, json), (byte)'\n', .. JsonSerializer.SerializeToUtf8Bytes(result, json)]));

        Assert.Equal(["RO_1017", "RO_1213"], table.Places);
        Assert.True(Pinned.TryGetValue(ClimateGridReader.AnalysisVersion, out var pinned),
            $"No hash pinned for AnalysisVersion {ClimateGridReader.AnalysisVersion}: add [{ClimateGridReader.AnalysisVersion}] = \"{hash}\".");
        Assert.True(pinned == hash,
            $"The climate reduction of the sample changed ({hash}) while AnalysisVersion is still {ClimateGridReader.AnalysisVersion}: " +
            "bump it and pin the new hash under the new version, in the same change (ADR-0071).");
    }

    private static Polygon Box(GeometryFactory factory, double x0, double y0, double x1, double y1) =>
        factory.CreatePolygon([new(x0, y0), new(x1, y0), new(x1, y1), new(x0, y1), new(x0, y0)]);
}
