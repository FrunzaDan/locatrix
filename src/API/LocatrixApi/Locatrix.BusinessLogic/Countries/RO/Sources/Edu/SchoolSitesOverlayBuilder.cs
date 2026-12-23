using System.Globalization;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Sources.Gisco;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Edu;

/// <summary>Which units a school layer shows: those that offer one of its ISCED levels.</summary>
public sealed record SchoolLayer(string OverlayId, string Title, string Description, IReadOnlyList<int> Levels);

/// <summary>
/// The ministry's schools and kindergartens on the map (ADR-0107): the units of the school network at the positions of
/// <see cref="SchoolPositions"/>, one layer per kind, a unit in each layer whose level it offers. Units at the same
/// position are one point that names them all. The colour is the highest level at the point, the same list in every layer, so a
/// colour means one thing with all three on. No exam result is shown per school (ADR-0020), nor a telephone or e-mail.
/// </summary>
public sealed class SchoolSitesOverlayBuilder(SchoolLayer layer, LowestLevelPlacing placing) : IOverlayBuilder, IRomaniaSpecific
{
    /// <summary>The category of points whose units state no level.</summary>
    public const string NotStated = "not-stated";

    /// <summary>The highest level at a point. Always published whole and in this order: the web app gives colours by position.</summary>
    public static readonly IReadOnlyList<OverlayCategory> Highest =
    [
        new("kindergarten", "Kindergarten or nursery"),
        new("primary", "Primary (to grade 4)"),
        new("lower-secondary", "Lower secondary (to grade 8)"),
        new("high-school", "High school or vocational school"),
        new("post-secondary", "Post-secondary school"),
        new(NotStated, "Level not stated"),
    ];

    /// <summary>The classes of an ISCED level as the country writes them: P is the preparatory class.</summary>
    private static readonly IReadOnlyDictionary<int, string> Classes = new Dictionary<int, string> { [1] = "P–IV", [2] = "V–VIII", [3] = "IX+" };

    public static readonly IReadOnlyList<SchoolLayer> Layers =
    [
        new("ro-edu-kindergartens", "Kindergartens and nurseries (Ministry of Education)",
            "Kindergartens, nurseries and the kindergarten groups of schools in the Ministry of Education's school network, public and private, at approximate positions.",
            [0]),
        new("ro-edu-schools", "Schools up to grade 8 (Ministry of Education)",
            "Schools with primary or lower secondary classes (preparatory class to grade 8) in the Ministry of Education's school network, public and private, at approximate positions.",
            [1, 2]),
        new("ro-edu-schools-high", "High schools and post-secondary schools (Ministry of Education)",
            "High schools, vocational schools and post-secondary schools in the Ministry of Education's school network, public and private, at approximate positions.",
            [3, 4]),
    ];

    /// <summary>First words of the names of high schools, for a unit whose levels are not stated.</summary>
    private static readonly string[] HighSchoolNames = ["LICEUL", "COLEGIUL", "SEMINARUL"];

    public string OverlayId => layer.OverlayId;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(context);
        var geography = context.Geography;
        var (package, year, resource, file) = await SchoolNetworkBuilder.LatestAsync(context.Raw, context.Issues, ct);
        var units = SchoolNetworkBuilder.ParseUnits(XlsxReader.ReadFirstSheet(file.ReadAllBytes()), context.Issues)
            .Where(SchoolNetworkBuilder.IsEducationUnit).ToList();
        context.RowsRead = units.Count;
        var eurostat = await EducationServicesSource.LoadAsync(context.Raw, geography.CountryCode, context.Issues, ct);
        var (ministry, ministryFile) = await SchoolPositions.LoadMinistryAsync(context.Raw, ct);
        var locator = await placing.LocatorAsync(geography, ct);
        var factory = new GeometryFactory(new PrecisionModel(), 4326);

        var placed = SchoolPositions.Choose(
            units,
            eurostat.Units.ToDictionary(u => SchoolPositions.Code(u.Code), u => new SchoolPosition(u.Longitude, u.Latitude, eurostat.Date.Year), StringComparer.Ordinal),
            ministry,
            p => locator.Find(factory.CreatePoint(new Coordinate(p.Longitude, p.Latitude)))?.Id,
            u => geography.MunicipalityOf(u.Siruta)?.Id);
        var levels = eurostat.Units.ToDictionary(u => SchoolPositions.Code(u.Code), u => u.Levels, StringComparer.Ordinal);

        var shown = units.Where(u => InLayer(layer, u, levels.GetValueOrDefault(SchoolPositions.Code(u.UnitId)) ?? [])).ToList();
        var features = Features(layer, units, placed.Positions, levels, geography, factory);
        var off = shown.Select(u => placed.OffMap.TryGetValue(SchoolPositions.Code(u.UnitId), out var why) ? why : (SchoolOffMap?)null).OfType<SchoolOffMap>().ToList();
        var fromMinistry = shown.Count(u => placed.Positions.GetValueOrDefault(SchoolPositions.Code(u.UnitId))?.Year == SchoolPositions.MinistryYear);
        if (off.Count > 0)
        {
            context.Issues.Warning("schools.off-map",
                $"{off.Count} of {shown.Count} units have no usable position and are not on the map: {off.Count(o => o == SchoolOffMap.Outside)} placed outside their own UAT, " +
                $"{off.Count(o => o == SchoolOffMap.Shared)} on a point shared by several villages or streets, {off.Count(o => o == SchoolOffMap.None)} in neither source.",
                eurostat.File.Url);
        }

        context.Issues.Info("schools.positions",
            $"{shown.Count - off.Count} units at {features.Count} points; {fromMinistry} at the ministry's position of {SchoolPositions.MinistryYear}, because Eurostat's is not usable.", ministryFile.Url);

        var draft = new OverlayDraft(
            OverlayId, layer.Title, layer.Description, Categories.Education, OverlayGeometry.Point,
            [SourceRegistry.SchoolNetwork.Id, SourceRegistry.GiscoEducation.Id, SourceRegistry.SchoolPositions.Id],
            year.Replace('-', '–'),
            [
                new OverlayProperty("highest", "Highest level here", OverlayPropertyKind.Text),
                new OverlayProperty("classes", "Classes here (P = preparatory class, IX+ = high school)", OverlayPropertyKind.Text, Group: "classes"),
                new OverlayProperty("units", "Schools and kindergartens at this point", OverlayPropertyKind.Number, Decimals: 0),
                new OverlayProperty("others", "Also at this point", OverlayPropertyKind.Text, Group: "others"),
                new OverlayProperty("private", "Private ones at this point", OverlayPropertyKind.Number, Decimals: 0),
                new OverlayProperty("locality", "Village or town", OverlayPropertyKind.Text),
                new OverlayProperty("address", "Address", OverlayPropertyKind.Text),
                new OverlayProperty("positionYear", "Approximate position, from the data of", OverlayPropertyKind.Text),
                new OverlayProperty("code", "School code (SIIIR)", OverlayPropertyKind.Text),
                OsmLayers.MunicipalityProperty,
                OsmLayers.UatProperty,
            ],
            new OverlayStyle(ColorBy: "highest", Categories: Highest),
            [resource.Url, eurostat.File.Url, ministryFile.Url],
            file.RetrievedAt,
            package.MetadataModified,
            Notes(year, eurostat.Date, placed.MedianDisagreementKm, shown.Count, off.Count, fromMinistry),
            Decimals: 5);
        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>Whether a layer shows a unit: by its levels, or by its name when none is stated.</summary>
    public static bool InLayer(SchoolLayer layer, SchoolUnit unit, IReadOnlyList<int> levels)
    {
        ArgumentNullException.ThrowIfNull(layer);
        ArgumentNullException.ThrowIfNull(unit);
        ArgumentNullException.ThrowIfNull(levels);
        if (levels.Count > 0)
        {
            return levels.Any(layer.Levels.Contains);
        }

        return layer.Levels.Contains(NamedLevel(unit));
    }

    /// <summary>The level a unit's name speaks of, for one whose levels are not stated: never published as its level.</summary>
    private static int NamedLevel(SchoolUnit unit)
    {
        var name = NameNormalizer.Key(unit.Name ?? "");
        return name.StartsWith("GRADINITA", StringComparison.Ordinal) || name.StartsWith("CRESA", StringComparison.Ordinal) ? 0
            : HighSchoolNames.Any(n => name.StartsWith(n, StringComparison.Ordinal)) ? 3
            : 1;
    }

    /// <summary>The highest level among those offered at a point; a high school with post-secondary classes is a high school.</summary>
    public static string HighestOf(IReadOnlySet<int> levels)
    {
        ArgumentNullException.ThrowIfNull(levels);
        return levels.Contains(3) ? "high-school"
            : levels.Contains(4) ? "post-secondary"
            : levels.Contains(2) ? "lower-secondary"
            : levels.Contains(1) ? "primary"
            : levels.Contains(0) ? "kindergarten"
            : NotStated;
    }

    /// <summary>
    /// One point per position with a unit of the layer, named after that unit (a legal entity first, then by name). What is
    /// said of the point (levels, how many, the others' names) covers every unit there, of any layer.
    /// </summary>
    public static List<OverlayFeature> Features(
        SchoolLayer layer,
        IReadOnlyList<SchoolUnit> units,
        IReadOnlyDictionary<string, SchoolPosition> positions,
        IReadOnlyDictionary<string, IReadOnlyList<int>> levels,
        GeographyReference geography,
        GeometryFactory factory)
    {
        ArgumentNullException.ThrowIfNull(layer);
        ArgumentNullException.ThrowIfNull(units);
        ArgumentNullException.ThrowIfNull(positions);
        ArgumentNullException.ThrowIfNull(levels);
        ArgumentNullException.ThrowIfNull(geography);
        ArgumentNullException.ThrowIfNull(factory);
        var features = new List<OverlayFeature>();
        var points = units
            .Select(u => (Unit: u, Code: SchoolPositions.Code(u.UnitId)))
            .Where(u => positions.ContainsKey(u.Code))
            .GroupBy(u => (Math.Round(positions[u.Code].Longitude, 5), Math.Round(positions[u.Code].Latitude, 5)));
        foreach (var point in points)
        {
            var here = point
                .OrderBy(u => InLayer(layer, u.Unit, levels.GetValueOrDefault(u.Code) ?? []) ? 0 : 1)
                .ThenBy(u => NameNormalizer.Key(u.Unit.Status) == "PJ" ? 0 : 1)
                .ThenBy(u => u.Unit.Name ?? "~", StringComparer.Ordinal).ThenBy(u => u.Code, StringComparer.Ordinal)
                .ToList();
            var (main, code) = here[0];
            if (!InLayer(layer, main, levels.GetValueOrDefault(code) ?? []))
            {
                continue;
            }

            var uat = geography.MunicipalityOf(main.Siruta)!;
            var offered = here.SelectMany(u => levels.GetValueOrDefault(u.Code) ?? []).ToHashSet();
            // A unit without a stated level may offer a higher one than those stated beside it: the point then claims none.
            var unknown = here.Any(u => levels.GetValueOrDefault(u.Code) is not { Count: > 0 } && NamedLevel(u.Unit) > offered.DefaultIfEmpty(-1).Max());
            var item = SchoolNetworkBuilder.Item(main);
            var priv = here.Count(u => NameNormalizer.Key(u.Unit.Ownership) == "PRIVATA");
            var properties = new Dictionary<string, object?>
            {
                ["highest"] = unknown ? NotStated : HighestOf(offered),
                ["classes"] = Classes.Keys.Any(offered.Contains) ? string.Join(", ", Classes.Where(c => offered.Contains(c.Key)).Select(c => c.Value)) : null,
                ["units"] = here.Count,
                ["others"] = here.Count > 1 ? string.Join("; ", here.Skip(1).Select(u => u.Unit.Name ?? u.Code)) : null,
                ["private"] = priv,
                ["locality"] = item.Fields?.GetValueOrDefault(Domain.Items.ItemFields.Locality),
                ["address"] = item.Fields?.GetValueOrDefault(Domain.Items.ItemFields.Address),
                ["positionYear"] = positions[code].Year.ToString(CultureInfo.InvariantCulture),
                ["code"] = code,
                ["municipality"] = LowestLevelPlacing.Label(uat, geography),
                ["uat"] = uat.Id,
            };
            features.Add(new OverlayFeature(code, main.Name ?? code, factory.CreatePoint(new Coordinate(point.Key.Item1, point.Key.Item2)), properties));
        }

        return [.. features.OrderBy(f => f.Id, StringComparer.Ordinal)];
    }

    private static List<string> Notes(string year, DateOnly date, double? apartKm, int shown, int off, int fromMinistry)
    {
        var notes = new List<string>
        {
            $"The schools and kindergartens, their names and addresses are those of the Ministry of Education's school network, school year {year.Replace('-', '–')}.",
            string.Create(CultureInfo.InvariantCulture,
                $"Positions are approximate: Eurostat (data of {date:yyyy-MM-dd}) and the ministry (2017) worked them out from the postal addresses, not on the spot."),
            "A position is used only when it lies in the school's own municipality (UAT) and is not a point where schools of several villages, or of three or more streets, were put together. Eurostat's position comes first, the ministry's next.",
            string.Create(CultureInfo.InvariantCulture,
                $"Of the {shown:N0} units of this layer, {off:N0} have no such position and are not on the map; {fromMinistry:N0} are at the ministry's position of 2017."),
            "The levels are Eurostat's reading of the ministry's data. A unit for which it states none is placed by its name and shown as \"Level not stated\". A unit that offers several levels is in each of their layers; the colour is the highest level at the point.",
            "Units at the same position are one point, named after the main one of the layer; its card names the others.",
            "Telephone numbers and e-mail addresses are not published, and exam results are never shown per school.",
        };
        if (apartKm is { } km)
        {
            notes.Insert(2, string.Create(CultureInfo.InvariantCulture,
                $"For half of the schools with a usable position in both sources, the two are more than {Math.Round(km * 1000 / 50) * 50:0} m apart."));
        }

        return notes;
    }
}
