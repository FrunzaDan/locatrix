using System.Globalization;
using System.IO.Compression;
using System.Text.Json;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using Locatrix.Ingestion.Pipeline;
using Locatrix.Ingestion.Raw;
using Locatrix.Ingestion.Sources.Ckan;
using NetTopologySuite.Coverage;
using NetTopologySuite.Features;
using NetTopologySuite.Geometries;
using NetTopologySuite.IO.Converters;

namespace Locatrix.Ingestion.Geography;

public sealed record BoundaryArtifact(string Level, byte[] GeoJson, double[] Bbox, int FeatureCount, string SourceUrl);

/// <summary>
/// Builds county (NUTS 3) polygons from the ANCPI-derived HDX COD-AB dataset (ADR-0004): matches every polygon to a
/// canonical county by name, simplifies the whole coverage at once (no gaps/overlaps between neighbours), and writes
/// compact RFC 7946 GeoJSON (EPSG:4326, 5 decimals ≈ 1 m).
/// </summary>
public sealed class BoundaryBuilder(RawStore raw)
{
    private const string HdxPackage = "cod-ab-rou";
    private const string CountyLayerFile = "rou_admin2.geojson";
    private static readonly JsonSerializerOptions GeoJsonOptions = new() { Converters = { new GeoJsonConverterFactory() } };

    /// <summary>Simplification tolerance in degrees (~300 m), adequate for national/regional choropleths.</summary>
    public double ToleranceDegrees { get; init; } = 0.003;

    public async Task<BoundaryArtifact> BuildCountiesAsync(GeographyReference geography, IssueLog issues, CancellationToken ct)
    {
        var ckan = new CkanClient(raw, "hdx", "https://data.humdata.org");
        var package = await ckan.PackageShowAsync(HdxPackage, ct);
        var resource = package.Resources.FirstOrDefault(r => r.Url.EndsWith(".geojson.zip", StringComparison.OrdinalIgnoreCase))
                       ?? throw new InvalidDataException($"HDX package {HdxPackage} has no GeoJSON zip resource.");

        var file = await raw.GetAsync("hdx", resource.Url, ct);
        using var zip = new ZipArchive(new MemoryStream(file.ReadAllBytes()), ZipArchiveMode.Read);
        var entry = zip.GetEntry(CountyLayerFile) ?? throw new InvalidDataException($"{CountyLayerFile} missing in {resource.Url}");

        FeatureCollection source;
        await using (var stream = entry.Open())
        {
            source = await JsonSerializer.DeserializeAsync<FeatureCollection>(stream, GeoJsonOptions, ct)
                     ?? throw new InvalidDataException("Empty boundary file.");
        }

        var matched = new List<(GeoEntity Entity, Geometry Geometry)>();
        foreach (var feature in source)
        {
            var name = feature.Attributes["adm2_name"]?.ToString() ?? "";
            var match = geography.Matcher.MatchName(GeoLevels.Nuts3, name);
            if (!match.IsMatch)
            {
                issues.Error(IssueCodes.GeoUnmatched, $"Boundary '{name}' does not match a county.", HdxPackage);
                continue;
            }

            matched.Add((match.Entity!, feature.Geometry));
        }

        var expected = geography.AtLevel(GeoLevels.Nuts3).Select(e => e.Id).ToHashSet();
        var missing = expected.Except(matched.Select(m => m.Entity.Id)).ToList();
        if (missing.Count > 0)
        {
            issues.Error(IssueCodes.GeoUnmatched, $"Counties without boundaries: {string.Join(", ", missing)}");
        }

        if (matched.GroupBy(m => m.Entity.Id).Any(g => g.Count() > 1))
        {
            issues.Error(IssueCodes.DuplicateObservation, "More than one boundary matched the same county.");
        }

        var simplified = CoverageSimplifier.Simplify(matched.Select(m => m.Geometry).ToArray(), ToleranceDegrees);
        var envelope = new Envelope();
        foreach (var g in simplified)
        {
            envelope.ExpandToInclude(g.EnvelopeInternal);
        }

        var bytes = WriteGeoJson(matched.Select((m, i) => (m.Entity, simplified[i])));
        issues.Info("geo.boundaries", $"{matched.Count} county polygons, {bytes.Length / 1024} KB after simplification.", resource.Url);

        return new BoundaryArtifact(GeoLevels.Nuts3, bytes,
            [Round(envelope.MinX), Round(envelope.MinY), Round(envelope.MaxX), Round(envelope.MaxY)],
            matched.Count, resource.Url);
    }

    private static byte[] WriteGeoJson(IEnumerable<(GeoEntity Entity, Geometry Geometry)> features)
    {
        using var buffer = new MemoryStream();
        using (var w = new Utf8JsonWriter(buffer))
        {
            w.WriteStartObject();
            w.WriteString("type", "FeatureCollection");
            w.WriteStartArray("features");
            foreach (var (entity, geometry) in features)
            {
                w.WriteStartObject();
                w.WriteString("type", "Feature");
                w.WriteString("id", entity.Id);
                w.WriteStartObject("properties");
                w.WriteString("id", entity.Id);
                w.WriteString("name", entity.Name);
                w.WriteEndObject();
                WriteGeometry(w, geometry);
                w.WriteEndObject();
            }

            w.WriteEndArray();
            w.WriteEndObject();
        }

        return buffer.ToArray();
    }

    private static void WriteGeometry(Utf8JsonWriter w, Geometry geometry)
    {
        w.WriteStartObject("geometry");
        switch (geometry)
        {
            case Polygon polygon:
                w.WriteString("type", "Polygon");
                w.WritePropertyName("coordinates");
                WritePolygon(w, polygon);
                break;
            case MultiPolygon multi:
                w.WriteString("type", "MultiPolygon");
                w.WritePropertyName("coordinates");
                w.WriteStartArray();
                foreach (var p in multi.Geometries.Cast<Polygon>())
                {
                    WritePolygon(w, p);
                }

                w.WriteEndArray();
                break;
            default:
                throw new InvalidDataException($"Unsupported boundary geometry type {geometry.GeometryType}.");
        }

        w.WriteEndObject();
    }

    private static void WritePolygon(Utf8JsonWriter w, Polygon polygon)
    {
        // RFC 7946: exterior rings counter-clockwise, holes clockwise.
        var normalized = (Polygon)polygon.Copy();
        var shell = normalized.Shell.IsCCW ? normalized.Shell : (LinearRing)normalized.Shell.Reverse();
        w.WriteStartArray();
        WriteRing(w, shell);
        foreach (var hole in normalized.Holes)
        {
            WriteRing(w, hole.IsCCW ? (LinearRing)hole.Reverse() : hole);
        }

        w.WriteEndArray();
    }

    private static void WriteRing(Utf8JsonWriter w, LinearRing ring)
    {
        w.WriteStartArray();
        foreach (var c in ring.Coordinates)
        {
            w.WriteStartArray();
            w.WriteRawValue(Round(c.X).ToString("0.#####", CultureInfo.InvariantCulture));
            w.WriteRawValue(Round(c.Y).ToString("0.#####", CultureInfo.InvariantCulture));
            w.WriteEndArray();
        }

        w.WriteEndArray();
    }

    private static double Round(double v) => Math.Round(v, 5, MidpointRounding.AwayFromZero);
}
