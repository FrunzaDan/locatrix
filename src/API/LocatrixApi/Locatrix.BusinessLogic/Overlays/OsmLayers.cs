using System.Globalization;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.BusinessLogic.Sources;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Geography;
using Locatrix.Domain.Observations;
using NetTopologySuite.Index.Strtree;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>What the OSM-based artifacts share: licence, properties, the personal-data rule and the build report (ADR-0018).</summary>
public static partial class OsmLayers
{
    /// <summary>Every artifact derived from OSM is published under ODbL 1.0, like its source.</summary>
    public static Licence Licence => SourceRegistry.OpenStreetMap.Licence;

    /// <summary>
    /// Locatrix's flag on a count of 0 from OpenStreetMap (and on a ratio computed from it): nothing is mapped there,
    /// which is not a measured zero because OSM's coverage is uneven (ADR-0027). OSM itself has no such code.
    /// </summary>
    public const string NoneMappedFlag = "unmapped";

    /// <summary>The catalog label of <see cref="NoneMappedFlag"/>.</summary>
    public const string NoneMappedLabel = "none mapped in OpenStreetMap";

    /// <summary>
    /// A count's observations with every 0 flagged <see cref="NoneMappedFlag"/>; the value stays 0, as counted.
    /// </summary>
    public static List<Observation> FlagNoneMapped(IEnumerable<Observation> observations) =>
        observations.Select(o => o.Value == 0 ? o with { Flag = NoneMappedFlag } : o).ToList();

    /// <summary>An operator recurring this often in a layer is an organisation (chains, transport companies), not a person.</summary>
    public const int RecurringOperator = 3;

    public static readonly OverlayProperty MunicipalityProperty = new("municipality", "Municipality (UAT)", OverlayPropertyKind.Text);
    public static readonly OverlayProperty UatProperty = new("uat", "UAT code", OverlayPropertyKind.Text);
    public static readonly OverlayProperty OsmProperty = new("osm", "OpenStreetMap element", OverlayPropertyKind.Url);

    /// <summary>"Municipiul Cluj-Napoca, Cluj": the UAT and its county.</summary>
    public static string Municipality(LocatedPoi poi, GeographyReference geography)
        => Municipality(poi.Uat ?? throw new InvalidOperationException("The point lies in no UAT."), geography);

    /// <summary>"Municipiul Cluj-Napoca, Cluj": a UAT and its county.</summary>
    public static string Municipality(GeoEntity uat, GeographyReference geography)
    {
        var county = uat.ParentId is { } parent ? geography.Matcher.ById(parent)?.Name : null;
        return county is null ? uat.Name : $"{uat.Name}, {county}";
    }

    /// <summary>The properties every OSM point carries after its own: where it is and its OSM element.</summary>
    /// <param name="withUat">Also the UAT code (to join with per-UAT datasets); left out of large layers to save bytes.</param>
    public static void AddPlace(Dictionary<string, object?> properties, LocatedPoi poi, GeographyReference geography, bool withUat = true)
    {
        properties["municipality"] = Municipality(poi, geography);
        if (withUat)
        {
            properties["uat"] = poi.Uat!.Id;
        }

        properties["osm"] = poi.Poi.Url;
    }

    /// <summary>A trimmed tag value; null when absent or blank.</summary>
    public static string? Tag(LocatedPoi poi, string key) =>
        poi.Poi.Tags.TryGetValue(key, out var value) && !string.IsNullOrWhiteSpace(value) ? value.Trim() : null;

    /// <summary>
    /// The operator values that may be published: those that name a company or public body (SRL, S.A., Regia,
    /// Primăria…) or recur in at least <see cref="RecurringOperator"/> features. A rare value without either could
    /// be a person's name (seen in the data: a pharmacy "operated" by a named individual), so it is left out.
    /// </summary>
    public static IReadOnlySet<string> PublishableOperators(IEnumerable<string?> operators)
    {
        var counts = operators.OfType<string>().GroupBy(o => o, StringComparer.Ordinal).ToDictionary(g => g.Key, g => g.Count(), StringComparer.Ordinal);
        return counts.Where(c => c.Value >= RecurringOperator || IsOrganisation(c.Key)).Select(c => c.Key).ToHashSet(StringComparer.Ordinal);
    }

    public static bool IsOrganisation(string name) => OrganisationPattern().IsMatch(name);

    [GeneratedRegex(@"(?<![\p{L}])(S\.?\s?R\.?\s?L\.?|S\.?\s?A\.?|S\.?\s?C\.?|SNC|R\.?A\.?|GmbH|Kft\.?|Ltd\.?|ТОВ|Societatea|Compania|Regia|Prim[aă]ria|Municipiul|Ora[sș]ul|Comuna|Serviciul|Asocia[tț]ia|Administra[tț]ia)(?![\p{L}])", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex OrganisationPattern();

    /// <summary>
    /// Reports what the extract could not place, what lies outside the UATs (the extract reaches into neighbouring
    /// countries) and the UAT polygons' own problems; returns the points inside a UAT.
    /// </summary>
    /// <param name="reportBoundaries">Say where the points were located (once per step: false for a step's further layers).</param>
    public static List<LocatedPoi> InsideCountry(
        IReadOnlyList<LocatedPoi> pois, IReadOnlyList<OsmUnplaced> unplaced, OsmPoiSnapshot snapshot, IssueLog issues, string what, bool reportBoundaries = true)
    {
        var uatProblems = snapshot.UatIssues.Count(i => i.Severity != Domain.Build.IssueSeverity.Info);
        if (reportBoundaries)
        {
            issues.Info("geo.boundaries",
                $"Points located in the full-resolution UAT polygons{(uatProblems > 0 ? $" ({uatProblems} problems with them are reported under boundaries-lau)" : "")}.",
                UatBoundaryBuilder.ServiceUrl);
        }

        if (unplaced.Count > 0)
        {
            issues.Warning("osm.unplaced",
                $"{unplaced.Count} {what} could not be reduced to a point and are left out: " +
                string.Join("; ", unplaced.Take(10).Select(u => $"{u.Type.ToString().ToLowerInvariant()}/{u.Id} ({u.Reason})")) +
                (unplaced.Count > 10 ? "; …" : ""), OsmPoiSource.ExtractUrl);
        }

        var outside = pois.Where(p => p.Uat is null).ToList();
        if (outside.Count > 0)
        {
            issues.Info("osm.outside",
                $"{outside.Count} {what} lie outside every UAT polygon and are left out (Geofabrik's extract reaches a few km into the neighbouring countries and the sea): " +
                string.Join(", ", outside.Take(10).Select(p => p.Poi.Key)) + (outside.Count > 10 ? ", …" : ""), OsmPoiSource.ExtractUrl);
        }

        return pois.Where(p => p.Uat is not null).ToList();
    }

    /// <summary>The note of a count or layer that merges nested elements (<see cref="MergeNested"/>).</summary>
    public const string MergedNestedNote =
        "An element whose point lies inside a larger area tagged the same way (a hospital's grounds and one of its buildings, a school yard and the school building) is counted once, as that area.";

    /// <summary>
    /// Leaves out every element whose point lies inside a larger area of the same set (an area of OSM's areas, ADR-0036):
    /// the same place mapped twice, as grounds and as a building or a point. The largest area of a chain is kept; of two
    /// equal areas, the one with the lower OSM key. Input order is kept.
    /// </summary>
    /// <returns>The kept elements and the number left out.</returns>
    public static (List<LocatedPoi> Kept, int Merged) MergeNested(IReadOnlyList<LocatedPoi> pois)
    {
        var areas = new STRtree<(LocatedPoi Poi, double Size)>();
        var any = false;
        foreach (var p in pois.Where(p => p.Poi.Area is not null))
        {
            areas.Insert(p.Poi.Area!.EnvelopeInternal, (p, p.Poi.Area.Area));
            any = true;
        }

        if (!any)
        {
            return ([.. pois], 0);
        }

        areas.Build();
        var kept = new List<LocatedPoi>(pois.Count);
        foreach (var p in pois)
        {
            var size = p.Poi.Area?.Area ?? 0;
            var inside = areas.Query(p.Poi.Location.EnvelopeInternal).Any(a =>
                !ReferenceEquals(a.Poi, p)
                && (a.Size > size || (a.Size == size && string.CompareOrdinal(a.Poi.Poi.Key, p.Poi.Key) < 0))
                && a.Poi.Poi.Area!.Covers(p.Poi.Location));
            if (!inside)
            {
                kept.Add(p);
            }
        }

        return (kept, pois.Count - kept.Count);
    }

    /// <summary>The notes every OSM artifact carries: where the data comes from, its date and its licence.</summary>
    public static IReadOnlyList<string> SourceNotes(OsmPoiSnapshot snapshot) =>
    [
        $"From OpenStreetMap, as in Geofabrik's Romania extract with data up to {snapshot.SnapshotTime} (UTC). OpenStreetMap is mapped by volunteers: coverage differs from place to place, and a missing point does not mean there is none.",
        "© OpenStreetMap contributors. This is a database derived from OpenStreetMap, licensed under the Open Database License 1.0 (opendatacommons.org/licenses/odbl/1-0/); the whole of it is the downloadable file. Locatrix's other datasets are separate and keep their own licences (ADR-0018).",
        "Each point's municipality (UAT) is found by Locatrix in ANCPI's UAT polygons; elements mapped as areas or lines are placed at a point inside the area or on the line.",
        "Only the tags listed here are published: no contact details, notes or descriptions (they can name people).",
    ];

    public const string CoordinatesNote = "Coordinates are rounded to 5 decimals (about 1 m).";

    public static string Period(OsmPoiSnapshot snapshot) => $"as of {snapshot.SnapshotDate}";

    public static string CountText(int count) => count.ToString("N0", CultureInfo.InvariantCulture);
}
