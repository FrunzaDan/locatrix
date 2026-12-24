using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.BusinessLogic.Core.Specs;
using Locatrix.BusinessLogic.Countries.RO.Geography;
using Locatrix.BusinessLogic.Sources.Tabular;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.Tests.Countries.RO.Sources.Cestrin;

/// <summary>
/// CESTRIN's roadside layers as <c>points</c> overlays: real features of the ArcGIS FeatureServers' GeoJSON answer (query
/// of 2026-12-08, copied unchanged) read through the spec files, and what the specs must never publish.
/// </summary>
public class CestrinRoadsideTests
{
    private static readonly string[] Ids = ["ro-cestrin-parking", "ro-cestrin-service-areas", "ro-cestrin-cnair-fuel-parking", "ro-cestrin-fuel"];

    private static readonly GeographyReference Geography = new("AA", "test", "test://AA",
    [
        new GeoEntity("AA", "AA", GeoLevels.Country, "AA", null, RomanianCodes.Of()),
        new GeoEntity("AA1", "AA", GeoLevels.Nuts3, "Province", "AA", RomanianCodes.Of()),
        new GeoEntity("AA_1", "AA", GeoLevels.Lau, "Town", "AA1", RomanianCodes.Of()),
    ]);

    /// <summary>The town covers 20–30 °E, 40–50 °N, so every sample point is placed.</summary>
    private static readonly LowestLevelLocator Locator = new(
        new Dictionary<string, Geometry> { ["AA_1"] = new GeometryFactory().ToGeometry(new Envelope(20, 30, 40, 50)) }, Geography);

    private static PointsSpec Spec(string id) => DatasetSpecs.Embedded.Of<PointsSpec>().Single(s => s.Id == id);

    private static List<OverlayFeature> Read(string id, string fixture, IssueLog issues)
    {
        var spec = Spec(id);
        var bytes = File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "Fixtures", fixture));
        var rows = PointsReader.Read(bytes, spec.Format, [.. spec.Columns.Select(c => c.Column), spec.IdColumn, spec.NameColumn]);
        return PointsOverlayBuilder.Features(spec, rows, Locator, Geography, issues);
    }

    [Fact]
    public void Real_parking_features_keep_the_published_values()
    {
        var issues = new IssueLog();
        var features = Read("ro-cestrin-parking", "cestrin-parcari-sample.geojson", issues);

        Assert.Equal(["4365", "4827"], features.Select(f => f.Id));
        // Hand-checked on the service (ParcariPublic, objectid 4365) on 2026-12-08.
        var shelter = features[0];
        Assert.Equal("PLOSCA", shelter.Name);
        Assert.Equal((25.12099, 44.03059), (Math.Round(shelter.Geometry.Coordinate.X, 5), Math.Round(shelter.Geometry.Coordinate.Y, 5)));
        Assert.Equal("DN6", shelter.Properties["road"]);
        Assert.Equal("E70", shelter.Properties["euroRoad"]);
        Assert.Equal(106.504, shelter.Properties["km"]);
        Assert.Equal("106+504", shelter.Properties["position"]);
        Assert.Equal(400.0, shelter.Properties["area"]);
        Assert.Equal("REFUGIU", shelter.Properties["type"]);
        Assert.Equal("STATIE AUTOBUZ CU COPERTINA", features[1].Properties["facilities"]);
        Assert.Equal("AA_1", shelter.Properties["uat"]);
        Assert.DoesNotContain(issues.Issues, i => i.Severity == IssueSeverity.Warning);
    }

    [Fact]
    public void Real_fuel_features_keep_the_published_values_and_leave_out_names_of_operators()
    {
        var issues = new IssueLog();
        var features = Read("ro-cestrin-fuel", "cestrin-benzinarii-sample.geojson", issues);

        Assert.Equal(["28964", "28979"], features.Select(f => f.Id));
        // Hand-checked on the service (BezinariiPublic, objectid 28964) on 2026-12-08.
        var station = features[0];
        Assert.Equal("DN2", station.Name);
        Assert.Equal("383+490", station.Properties["kmText"]);
        Assert.Equal(383.49, station.Properties["km"]);
        Assert.Equal("ALTE CATEGORII", station.Properties["brand"]);
        // The layer's codes ("0", "DA") in words.
        Assert.Equal("no", station.Properties["lpg"]);
        Assert.Equal("yes", station.Properties["vignettePoint"]);
        Assert.DoesNotContain(issues.Issues, i => i.Code == "source.unknown_code");
        Assert.Equal("SUCEAVA", station.Properties["county"]);
        Assert.Null(station.Properties["remark"]);
        // A decommissioned station keeps the published remark: it is not hidden.
        Assert.Equal("DEZAFECTATA", features[1].Properties["remark"]);
        Assert.Equal("VÂLCEA", features[1].Properties["county"]);
        var published = features.SelectMany(f => f.Properties.Values).OfType<string>().ToList();
        Assert.DoesNotContain(published, v => v.Contains("ROM AUTO", StringComparison.Ordinal) || v.Contains("SOCAR PETROLEUM", StringComparison.Ordinal));
    }

    [Fact]
    public void Kinds_named_in_Romanian_bring_their_own_icons()
    {
        Assert.Equal(["local_gas_station", "local_parking"], Spec("ro-cestrin-cnair-fuel-parking").Style.Categories!.Select(c => c.Icon));
        Assert.Equal([null, "local_cafe"], Spec("ro-cestrin-parking").Style.Categories!.Select(c => c.Icon));
    }

    [Fact]
    public void The_four_specs_read_the_cestrin_source_say_when_the_layer_was_edited_and_publish_no_operator_columns()
    {
        string[] never = ["descriere", "beneficiar", "avizate_neavizate"];
        foreach (var id in Ids)
        {
            var spec = Spec(id);
            Assert.Equal("cestrin-roadside", spec.Source);
            Assert.Equal("geojson", spec.Format.Type);
            Assert.StartsWith("https://services9.arcgis.com/HV2pGmqrtzvagcSy/arcgis/rest/services/", spec.Input.Url, StringComparison.Ordinal);
            Assert.Contains(spec.Notes, n => n.StartsWith("Snapshot: layer '", StringComparison.Ordinal) && n.Contains("last edited on ", StringComparison.Ordinal) && n.Contains(" 2020", StringComparison.Ordinal));
            Assert.Empty(spec.Columns.Select(c => c.Column).Intersect(never, StringComparer.Ordinal));
        }

        Assert.Equal("BezinariiPublic", Spec("ro-cestrin-fuel").Input.Url!.Split('/')[^4]);
    }
}
