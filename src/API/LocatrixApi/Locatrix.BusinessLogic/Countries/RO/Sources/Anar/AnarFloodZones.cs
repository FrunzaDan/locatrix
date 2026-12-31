using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Algorithm;
using NetTopologySuite.Geometries;
using NetTopologySuite.Geometries.Utilities;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

/// <summary>One flood scenario of the EU Floods Directive (2007/60/EC, Article 6(3)).</summary>
/// <param name="Percent">The chance in any one year, as the source gives it: 10, 1 or 0.1.</param>
/// <param name="Severity">3 for the flood with the high probability, 1 for the one with the low probability, as the directive ranks them.</param>
public sealed record FloodScenario(string Value, string Label, double Percent, int Severity);

/// <summary>What makes the water rise.</summary>
/// <param name="Value">The value on the map (the web app has words for it).</param>
/// <param name="SourceCode">The source's <c>toh_specificHazardType_code</c>.</param>
public sealed record FloodCause(string Value, string SourceCode);

/// <summary>One flood area of the source, in longitude/latitude.</summary>
public sealed record AnarFloodArea(int Id, FloodScenario Scenario, FloodCause Cause, MultiPolygon Area);

/// <summary>An area whose shape the source's server cannot give: what is known of it, and the middle of its box.</summary>
public sealed record MissingFloodArea(int Id, FloodScenario Scenario, FloodCause Cause, Point Middle);

/// <param name="Repaired">How many areas were invalid as given and were repaired.</param>
/// <param name="LoadedOn">The day the source loaded the areas (<c>beginLifespanVersion</c>, latest).</param>
public sealed record AnarFloodAreas(IReadOnlyList<AnarFloodArea> Areas, IReadOnlyList<MissingFloodArea> Missing, int Repaired, string LoadedOn);

/// <summary>The answer that holds the shapes of these areas; for one area whose shape the server cannot give, the two answers that describe it.</summary>
public sealed record AnarFloodFile(IReadOnlyList<int> Ids, RawFile? Shapes, RawFile? Facts = null, RawFile? Extent = null);

/// <summary>The service's answers for every flood area, asked for and not yet read.</summary>
/// <param name="RetrievedAt">When the list of the areas was downloaded.</param>
public sealed record AnarFloodSource(IReadOnlyList<AnarFloodFile> Files, DateTimeOffset RetrievedAt);

/// <summary>
/// ANAR's flood hazard areas (INSPIRE natural risk zones), from the public map service: the floods of the layer "Hazard Area", their
/// shapes simplified by the server to <see cref="ToleranceDegrees"/>. The service answers an error, always, for a few shapes; the page is then asked
/// for in halves until only those are left out, and they are named. The layer has no water depth and no period of validity.
/// </summary>
public static class AnarFloodZones
{
    public const string SourceId = "anar-flood-zones";
    public const string LayerUrl = "https://inspire.rowater.ro/view/rest/services/INSPIRE/NZ_View/MapServer/5";

    /// <summary>
    /// The source's label for its second set of areas for the 1 % flood: the scenario with climate change, "1%CC", which the second round of
    /// maps has for every area at risk (ANAR's brochure on the Floods Directive, 2022, page 6). Not today's flood, so not read.
    /// </summary>
    public const string ClimateCategory = "meteorological / climatological";

    public const string CountUrl = LayerUrl + "/query?where=1%3D1&returnCountOnly=true&f=json";
    public const string IdsUrl = LayerUrl + "/query?where=" + Table + "toh_hazardCategory%3D%27flood%27&returnIdsOnly=true&f=json";
    public const string ClimateIdsUrl = LayerUrl + "/query?where=" + Table + "toh_hazardCategory%3D%27meteorological%20/%20climatological%27%20AND%20"
        + Table + "loo_qtLikelihood_probOfO%3D1&returnIdsOnly=true&f=json";

    /// <summary>About 8 to 11 m on the ground.</summary>
    public const double ToleranceDegrees = 0.0001;

    /// <summary>
    /// Pieces and gaps smaller than this (m²) are not read: the floods are calculated on a grid, and 97 % of the rings are specks of a
    /// few points, with 0.25 % of the area.
    /// </summary>
    public const double SmallestRing = 1000;

    /// <summary>Areas per request: a page with a shape that fails costs the server half a minute, so pages stay small.</summary>
    public const int PageSize = 20;

    /// <summary>Requests at a time: the service is slow and not ours. Also answers read at a time: the largest have 26 MB.</summary>
    private const int Parallelism = 3;

    /// <summary>The service's errors have about 80 bytes; a file above this size holds shapes, and is not opened to look for one.</summary>
    private const long LargestError = 64 * 1024;

    /// <summary>More areas without a shape than this share fail the step: the map would no longer be the source's.</summary>
    private const double MostMissing = 0.005;

    private const double SquareMetresPerSquareDegree = 111_320.0 * 111_130.0;

    private const string Table = "nzHazardAreaS.";
    private const string Fields = Table + "OBJECTID," + Table + "toh_hazardCategory," + Table + "toh_specificHazardType_code,"
        + Table + "loo_qtLikelihood_probOfO," + Table + "beginLifespanVersion";

    /// <summary>The most likely flood first.</summary>
    public static readonly IReadOnlyList<FloodScenario> Scenarios =
    [
        new("10-year", "About once in 10 years", 10, 3),
        new("100-year", "About once in 100 years", 1, 2),
        new("1000-year", "About once in 1,000 years", 0.1, 1),
    ];

    /// <summary>In the order in which one of them is named where several cause the same flood.</summary>
    public static readonly IReadOnlyList<FloodCause> Causes =
    [
        new("river flood", "Inundații fluviale"),
        new("flash flood", "Viituri rapide"),
        new("rain flood", "Inundații pluviale"),
        new("sea flood", "Inundații marine"),
        new("flood between rivers", "Interfluvial"),
    ];

    /// <summary>
    /// Asks for every area (from the raw cache, or from the service) without reading the shapes, so that a result kept from an earlier
    /// build still names every file it was made from (<see cref="AnarFloodCut"/>).
    /// </summary>
    public static async Task<AnarFloodSource> RequestAsync(IRawStore raw, IssueLog issues, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(issues);
        var idFile = await raw.GetAsync(SourceId, IdsUrl, ct);
        var ids = Ids(idFile.ReadAllBytes());
        var climate = Ids((await raw.GetAsync(SourceId, ClimateIdsUrl, ct)).ReadAllBytes()).Length;
        using var count = JsonDocument.Parse((await raw.GetAsync(SourceId, CountUrl, ct)).ReadAllBytes());
        if (count.RootElement.GetProperty("count").GetInt32() is var total && total != ids.Length + climate)
        {
            throw new InvalidDataException($"The flood service has {total} areas: {ids.Length} floods, {climate} with climate change, and others that nobody has read.");
        }

        issues.Info("source.excluded", $"Not published: {climate} areas of the once in 100 years flood with climate change ({ClimateCategory}), a scenario for the future.", LayerUrl);
        var pages = ids.Chunk(PageSize).ToList();
        var results = new List<AnarFloodFile>[pages.Count];
        await Parallel.ForAsync(0, pages.Count, new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Parallelism },
            async (i, token) => results[i] = await PageAsync(raw, pages[i], token));
        return new AnarFloodSource([.. results.SelectMany(r => r)], idFile.RetrievedAt);
    }

    /// <summary>Reads the areas out of the service's answers.</summary>
    public static async Task<AnarFloodAreas> LoadAsync(AnarFloodSource source, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(source);
        var all = new AnarFloodPage[source.Files.Count];
        await Parallel.ForAsync(0, all.Length, new ParallelOptions { CancellationToken = ct, MaxDegreeOfParallelism = Parallelism }, (i, _) =>
        {
            all[i] = Read(source.Files[i]);
            return ValueTask.CompletedTask;
        });

        var expected = source.Files.Sum(f => f.Ids.Count);
        var areas = all.SelectMany(p => p.Areas).OrderBy(a => a.Id).ToList();
        var missing = all.SelectMany(p => p.Missing).OrderBy(a => a.Id).ToList();
        if (missing.Count > expected * MostMissing)
        {
            throw new InvalidDataException($"The flood service could not give {missing.Count} of its {expected} shapes.");
        }

        if (areas.Count + missing.Count != expected)
        {
            throw new InvalidDataException($"The flood service lists {expected} areas and gave {areas.Count + missing.Count}.");
        }

        var loaded = DateTimeOffset.FromUnixTimeMilliseconds(all.Max(p => p.LoadedOn));
        return new AnarFloodAreas(areas, missing, all.Sum(p => p.Repaired), loaded.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture));
    }

    /// <summary>The answers for a page; when the server cannot answer for it, for its halves, down to the areas that cannot be given.</summary>
    private static async Task<List<AnarFloodFile>> PageAsync(IRawStore raw, int[] ids, CancellationToken ct)
    {
        var file = await raw.GetAsync(SourceId, ShapesUrl(ids), ct);
        if (!IsError(file))
        {
            return [new AnarFloodFile(ids, file)];
        }

        if (ids.Length > 1)
        {
            return [.. await PageAsync(raw, ids[..(ids.Length / 2)], ct), .. await PageAsync(raw, ids[(ids.Length / 2)..], ct)];
        }

        var facts = await raw.GetAsync(SourceId, FactsUrl(ids[0]), ct);
        return [new AnarFloodFile(ids, null, facts, await raw.GetAsync(SourceId, ExtentUrl(ids[0]), ct))];
    }

    private static bool IsError(RawFile file)
    {
        if (new FileInfo(file.Path).Length > LargestError)
        {
            return false;
        }

        using var document = JsonDocument.Parse(file.ReadAllBytes());
        return document.RootElement.TryGetProperty("error", out _);
    }

    private static AnarFloodPage Read(AnarFloodFile file) => file switch
    {
        { Shapes: { } shapes } => Read(shapes.ReadAllBytes(), file.Ids.Count) ?? throw new InvalidDataException($"The flood service gave an error of more than {LargestError} bytes: {shapes.Url}"),
        { Facts: { } facts, Extent: { } extent } => ReadMissing(facts.ReadAllBytes(), extent.ReadAllBytes()),
        _ => throw new InvalidDataException($"No answer of the flood service for the areas {string.Join(", ", file.Ids)}."),
    };

    private static int[] Ids(byte[] json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.TryGetProperty("objectIds", out var list) && list.ValueKind == JsonValueKind.Array
            ? [.. list.EnumerateArray().Select(i => i.GetInt32()).Order()]
            : throw new InvalidDataException("The flood service gave no list of its areas.");
    }

    public static string ShapesUrl(IReadOnlyList<int> ids) => string.Create(CultureInfo.InvariantCulture,
        $"{LayerUrl}/query?objectIds={string.Join(',', ids)}&outFields={Fields}&maxAllowableOffset={ToleranceDegrees}&geometryPrecision=5&outSR=4326&f=json");

    public static string FactsUrl(int id) => string.Create(CultureInfo.InvariantCulture, $"{LayerUrl}/query?objectIds={id}&outFields={Fields}&returnGeometry=false&f=json");

    public static string ExtentUrl(int id) => string.Create(CultureInfo.InvariantCulture, $"{LayerUrl}/query?objectIds={id}&returnExtentOnly=true&outSR=4326&f=json");

    /// <summary>The areas of an answer; null when the server answered an error (with HTTP 200). Public for tests.</summary>
    public static AnarFloodPage? Read(byte[] json, int expected)
    {
        using var document = JsonDocument.Parse(json);
        if (document.RootElement.TryGetProperty("error", out _))
        {
            return null;
        }

        var features = document.RootElement.GetProperty("features");
        if (features.GetArrayLength() != expected)
        {
            throw new InvalidDataException($"The flood service gave {features.GetArrayLength()} areas where {expected} were asked for.");
        }

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var areas = new List<AnarFloodArea>(expected);
        var (repaired, loaded) = (0, 0L);
        foreach (var feature in features.EnumerateArray())
        {
            var facts = Facts(feature);
            loaded = Math.Max(loaded, facts.Loaded);
            var shape = Shape(feature.TryGetProperty("geometry", out var g) && g.TryGetProperty("rings", out var rings)
                ? rings
                : throw new InvalidDataException($"The flood area {facts.Id} has no shape."), factory);

            if (!shape.IsValid)
            {
                shape = factory.CreateMultiPolygon([.. PlacePolygons.Areas(GeometryFixer.Fix(shape))]);
                repaired++;
            }

            areas.Add(new AnarFloodArea(facts.Id, facts.Scenario, facts.Cause, (MultiPolygon)PackedGeometry.Pack(shape)));
        }

        return new AnarFloodPage(areas, [], repaired, loaded);
    }

    /// <summary>What the service says of an area whose shape it cannot give. Public for tests.</summary>
    public static AnarFloodPage ReadMissing(byte[] facts, byte[] extent)
    {
        using var document = JsonDocument.Parse(facts);
        using var box = JsonDocument.Parse(extent);
        var (id, scenario, cause, loaded) = Facts(document.RootElement.GetProperty("features")[0]);
        double Side(string name) => box.RootElement.GetProperty("extent").GetProperty(name).GetDouble();
        var middle = new Point((Side("xmin") + Side("xmax")) / 2, (Side("ymin") + Side("ymax")) / 2) { SRID = 4326 };
        return new AnarFloodPage([], [new MissingFloodArea(id, scenario, cause, middle)], 0, loaded);
    }

    private static (int Id, FloodScenario Scenario, FloodCause Cause, long Loaded) Facts(JsonElement feature)
    {
        var a = feature.GetProperty("attributes");
        var id = a.GetProperty(Table + "OBJECTID").GetInt32();
        var category = a.GetProperty(Table + "toh_hazardCategory").GetString();
        if (category != "flood")
        {
            throw new InvalidDataException($"The area {id} of the flood service is a '{category}', not a flood.");
        }

        var percent = a.GetProperty(Table + "loo_qtLikelihood_probOfO").GetDouble();
        var code = a.GetProperty(Table + "toh_specificHazardType_code").GetString();
        return (id,
            Scenarios.FirstOrDefault(s => Math.Abs(s.Percent - percent) < 1e-9) ?? throw new InvalidDataException($"The flood area {id} has the unknown probability {percent}."),
            Causes.FirstOrDefault(c => c.SourceCode == code) ?? throw new InvalidDataException($"The flood area {id} has the unknown kind '{code}'."),
            a.GetProperty(Table + "beginLifespanVersion").GetInt64());
    }

    /// <summary>
    /// Esri rings as polygons: shells run clockwise, each hole goes to the smallest shell around its first point. Rings the server
    /// simplified to fewer than four points and those under <see cref="SmallestRing"/> are left out, and so is a hole without a shell.
    /// </summary>
    private static MultiPolygon Shape(JsonElement rings, GeometryFactory factory)
    {
        var shells = new List<(LinearRing Ring, double Area, List<LinearRing> Holes)>();
        var holes = new List<LinearRing>();
        foreach (var ring in rings.EnumerateArray())
        {
            var points = ring.EnumerateArray().Select(c => new Coordinate(c[0].GetDouble(), c[1].GetDouble())).ToArray();
            if (points.Length < 4 || !points[0].Equals2D(points[^1]))
            {
                continue;
            }

            var area = Area.OfRingSigned(points); // positive when clockwise
            if (Math.Abs(area) * SquareMetresPerSquareDegree * Math.Cos(points[0].Y * Math.PI / 180) < SmallestRing)
            {
                continue;
            }

            if (area > 0)
            {
                shells.Add((factory.CreateLinearRing(points), area, []));
            }
            else
            {
                holes.Add(factory.CreateLinearRing(points));
            }
        }

        foreach (var hole in holes)
        {
            var first = hole.GetCoordinateN(0);
            shells.Where(s => s.Ring.EnvelopeInternal.Contains(hole.EnvelopeInternal))
                .OrderBy(s => s.Area)
                .FirstOrDefault(s => PointLocation.IsInRing(first, s.Ring.Coordinates)).Holes?.Add(hole);
        }

        return factory.CreateMultiPolygon([.. shells.Select(s => factory.CreatePolygon(s.Ring, [.. s.Holes]))]);
    }
}

/// <summary>One answer of the service.</summary>
public sealed record AnarFloodPage(IReadOnlyList<AnarFloodArea> Areas, IReadOnlyList<MissingFloodArea> Missing, int Repaired, long LoadedOn);
