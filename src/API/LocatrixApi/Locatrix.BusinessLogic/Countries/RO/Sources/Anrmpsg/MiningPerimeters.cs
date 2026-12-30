using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anrmpsg;

/// <summary>One perimeter licensed for extraction.</summary>
/// <param name="Substances">The source's codes, the main one first ("sandstone", "brown coal").</param>
/// <param name="Group">One of <see cref="MiningPerimeters.Groups"/>, by the main substance.</param>
public sealed record MiningPerimeter(string Id, string Name, IReadOnlyList<string> Substances, string Group, string? From, string? Until, Geometry Area);

public sealed record MiningPerimeterList(IReadOnlyList<MiningPerimeter> Perimeters, DateTimeOffset RetrievedAt, string AsOf);

/// <summary>
/// The extraction perimeters of the mining regulator (ANRMPSG): a public ArcGIS layer, CC BY 4.0. It has no holder and no licence
/// number. The regulator leaves out radioactive, gold-silver and rare-metal ores. Its second layer repeats the perimeters with the
/// one state "operating", its coal and peat set holds 20 of the same perimeters: neither is read.
/// </summary>
public static class MiningPerimeters
{
    public const string SourceId = "anrmpsg-mining-perimeters";
    public const string LayerUrl = "https://services-eu1.arcgis.com/uX65j1ITx4VTS3tf/arcgis/rest/services/mr_exploatare/FeatureServer/0";
    public const string CountUrl = LayerUrl + "/query?where=1%3D1&returnCountOnly=true&f=json";
    public const string FeaturesUrl = LayerUrl + "/query?where=1%3D1&outFields=name,inspireId_localId,beginLifespanVersion,commodity1,commodity2,commodity3,commodity4,expHis_actDur_beginPosition,expHis_actDur_endPosition&outSR=4326&f=geojson";

    public const string Other = "other";

    private static readonly string[] SubstanceFields = ["commodity1", "commodity2", "commodity3", "commodity4"];

    public static readonly IReadOnlyList<OverlayCategory> Groups =
    [
        // The map colours them in this order. The first colour is blue: on the many quarries it would read as small lakes.
        new("salt", "Salt"),
        new("stone", "Stone and gravel"),
        new("clay-gypsum", "Clay and gypsum"),
        new("coal-peat", "Coal and peat"),
        new("metals", "Metals"),
        new(Other, "Other"),
    ];

    private static readonly Dictionary<string, string> GroupOf = new(StringComparer.OrdinalIgnoreCase)
    {
        ["sandstone"] = "stone",
        ["basalt"] = "stone",
        ["limestone"] = "stone",
        ["granite"] = "stone",
        ["marble"] = "stone",
        ["slate"] = "stone",
        ["naturalSecondaryAggregate"] = "stone",
        ["miscellaneousDimensionStones"] = "stone",
        ["industrialRock"] = "stone",
        ["lime"] = "stone",
        ["clay"] = "clay-gypsum",
        ["kaolin"] = "clay-gypsum",
        ["gypsum"] = "clay-gypsum",
        ["anhydrite"] = "clay-gypsum",
        ["coal"] = "coal-peat",
        ["brown coal"] = "coal-peat",
        ["peat"] = "coal-peat",
        ["salt"] = "salt",
        ["copper"] = "metals",
        ["bismuth"] = "metals",
        ["feldspar"] = Other,
        ["quartz"] = Other,
        ["diatomite"] = Other,
        ["talc"] = Other,
        ["calcite"] = Other,
        ["industrialMaterial"] = Other,
        ["gaseousHydrocarbons"] = Other,
    };

    public static async Task<MiningPerimeterList> LoadAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        using var count = JsonDocument.Parse((await raw.GetAsync(SourceId, CountUrl, ct)).ReadAllBytes());
        var file = await raw.GetAsync(SourceId, FeaturesUrl, ct);
        return Read(file.ReadAllBytes(), count.RootElement.GetProperty("count").GetInt32(), file.RetrievedAt, issues);
    }

    /// <summary>
    /// The perimeters of the GeoJSON answer. The layer answers up to 1,000 at a time and was once seen cut short with HTTP 200: another
    /// number than its own count fails the step. Public for tests.
    /// </summary>
    public static MiningPerimeterList Read(byte[] geoJson, int expected, DateTimeOffset retrievedAt, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(issues);
        using var document = JsonDocument.Parse(geoJson);
        var features = document.RootElement.GetProperty("features");
        if (features.GetArrayLength() != expected)
        {
            throw new InvalidDataException($"The mining layer answered {features.GetArrayLength()} perimeters, its count is {expected}.");
        }

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var perimeters = new List<MiningPerimeter>(expected);
        var unknown = new SortedDictionary<string, int>(StringComparer.Ordinal);
        var (repaired, asOf) = (0, (string?)null);
        foreach (var feature in features.EnumerateArray())
        {
            var p = feature.GetProperty("properties");
            string? Text(string name) => p.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String && v.GetString()!.Trim() is { Length: > 0 } s ? s : null;
            string? Day(string name) => p.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number
                ? DateTimeOffset.FromUnixTimeMilliseconds(v.GetInt64()).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) : null;

            var id = Text("inspireId_localId") ?? throw new InvalidDataException("A mining perimeter has no id.");
            var substances = SubstanceFields.Select(Text).OfType<string>().ToList();
            var group = substances.Count > 0 ? GroupOf.GetValueOrDefault(substances[0]) : null;
            if (group is null)
            {
                var key = substances.FirstOrDefault() ?? "(none)";
                unknown[key] = unknown.GetValueOrDefault(key) + 1;
            }

            var area = Shape(feature.GetProperty("geometry"), factory);
            if (!area.IsValid)
            {
                area = GeometryFixer.Fix(area);
                repaired++;
            }

            var version = Day("beginLifespanVersion");
            asOf = string.CompareOrdinal(version, asOf) > 0 ? version : asOf;
            perimeters.Add(new MiningPerimeter(id, Text("name") ?? id, substances, group ?? Other,
                Day("expHis_actDur_beginPosition"), Day("expHis_actDur_endPosition"), area));
        }

        if (perimeters.GroupBy(p => p.Id, StringComparer.Ordinal).FirstOrDefault(g => g.Count() > 1) is { } twice)
        {
            throw new InvalidDataException($"The mining perimeter {twice.Key} is in the layer twice.");
        }

        if (unknown.Count > 0)
        {
            issues.Warning("source.unknown-category", $"Substances without a group, shown as other: {string.Join(", ", unknown.Select(u => $"{u.Key} ({u.Value})"))}.", LayerUrl);
        }

        if (repaired > 0)
        {
            issues.Info("geo.invalid", $"{repaired} mining perimeters were invalid and repaired.", LayerUrl);
        }

        return new MiningPerimeterList(perimeters, retrievedAt, asOf ?? throw new InvalidDataException("The mining layer has no date."));
    }

    private static Geometry Shape(JsonElement geometry, GeometryFactory factory)
    {
        LinearRing Ring(JsonElement ring) => factory.CreateLinearRing([.. ring.EnumerateArray().Select(c => new Coordinate(c[0].GetDouble(), c[1].GetDouble()))]);
        Polygon Polygon(JsonElement rings) => factory.CreatePolygon(Ring(rings[0]), [.. rings.EnumerateArray().Skip(1).Select(Ring)]);
        var coordinates = geometry.GetProperty("coordinates");
        return geometry.GetProperty("type").GetString() switch
        {
            "Polygon" => Polygon(coordinates),
            "MultiPolygon" => factory.CreateMultiPolygon([.. coordinates.EnumerateArray().Select(Polygon)]),
            var type => throw new InvalidDataException($"A mining perimeter is a {type}, not a polygon."),
        };
    }
}
