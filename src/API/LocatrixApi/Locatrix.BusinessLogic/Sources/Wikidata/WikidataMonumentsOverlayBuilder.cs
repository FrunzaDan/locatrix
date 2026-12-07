using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Geography;
using Locatrix.BusinessLogic.Core.Overlays;
using Locatrix.BusinessLogic.Core.Sources;
using Locatrix.BusinessLogic.Core.Text;
using Locatrix.BusinessLogic.Products.PointCounts;
using Locatrix.BusinessLogic.Sources.Osm;
using Locatrix.Domain.Build;
using Locatrix.Domain.Catalog;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Sources.Wikidata;

/// <summary>One Wikidata item that has a code of the country's heritage register (Romania's LMI code, P1770), as read from the SPARQL answer.</summary>
/// <param name="Codes">The item's register codes, in ordinal order (some items have several).</param>
/// <param name="Longitude">Null when the item has no coordinates (P625).</param>
public sealed record WikidataMonument(string Qid, IReadOnlyList<string> Codes, double? Longitude, double? Latitude, string? LabelRo, string? LabelEn);

/// <summary>The items of one answer, with what could not be read so it can be reported.</summary>
/// <param name="WithSeveralCoordinates">Items with more than one distinct coordinate; the first in text order is kept.</param>
/// <param name="Unreadable">Coordinates that are not a WKT point; the item has none.</param>
public sealed record WikidataMonumentList(IReadOnlyList<WikidataMonument> Items, int WithSeveralCoordinates, int Unreadable);

/// <summary>
/// Historic monuments of a country's heritage register that Wikidata holds with coordinates (plan 2026-12-06 Q3): the
/// pack names the register (<see cref="ICountryPack.HeritageRegister"/>: its Wikidata property, code label and texts; for
/// Romania the list of historic monuments, LMI, property P1770). One SPARQL request to the Wikimedia Query Service for every
/// item with the register's property, its coordinates (P625) and its labels in the country's language and in English.
/// Wikidata's structured data is CC0 (https://www.wikidata.org/wiki/Wikidata:Licensing, checked 2026-12-04). It is a
/// community-edited subset of the official list (for Romania about 30,000 entries), so the layer says how many of the
/// items with a code have coordinates and never claims to be the list. A pack without a register gets no layer: the
/// step is skipped with the info issue <c>wikidata.no-register</c>.
/// </summary>
/// <param name="countryCode">The pack it serves: its id is that country's (<c>ro-wikidata-monuments</c>, ADR-0063).</param>
/// <param name="register">The pack's register; null when it has none (the step is skipped with an info issue).</param>
public sealed partial class WikidataMonumentsOverlayBuilder(LowestLevelPlacing placing, string countryCode, HeritageRegister? register)
    : IOverlayBuilder, IDeclaredOverlayProperties, ICountrySpecific
{
    /// <summary>The layer's properties for a register, declared before it runs so its point count is checked at start-up (ADR-0045).</summary>
    public static IReadOnlyList<OverlayProperty> PropertiesOf(HeritageRegister? register) =>
    [
        .. register is null ? Array.Empty<OverlayProperty>() : [new OverlayProperty(register.CodeKey, register.CodeLabel, OverlayPropertyKind.Text)],
        new OverlayProperty("wikidata", "Wikidata item", OverlayPropertyKind.Url),
        OsmLayers.MunicipalityProperty,
        OsmLayers.UatProperty,
    ];

    public IReadOnlyList<OverlayProperty> DeclaredProperties => PropertiesOf(register);

    public const string ServiceUrl = "https://query.wikidata.org/sparql";

    /// <summary>
    /// The SPARQL query of a register's property (such as P1770): every item with a code, its coordinates and its labels
    /// in <paramref name="language"/> (bound as <c>labelRo</c>, the name <see cref="Parse"/> reads, so the request of
    /// Romania's register is unchanged and its raw cache kept) and in English.
    /// </summary>
    public static string Query(string property, string language) =>
        $"SELECT ?item ?code ?coord ?labelRo ?labelEn WHERE {{ ?item wdt:{property} ?code . OPTIONAL {{ ?item wdt:P625 ?coord . }} " +
        $"OPTIONAL {{ ?item rdfs:label ?labelRo . FILTER(LANG(?labelRo) = \"{language}\") }} " +
        "OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = \"en\") } }";

    public static string RequestUrl(string property, string language) =>
        $"{ServiceUrl}?format=json&query={Uri.EscapeDataString(Query(property, language))}";

    /// <summary>The id without its country's prefix.</summary>
    public const string LocalId = "wikidata-monuments";

    public string OverlayId => CountryIds.Of(countryCode, LocalId);

    public string CountryCode => countryCode;

    public async Task<OverlayBuildOutput> BuildAsync(OverlayContext context, CancellationToken ct)
    {
        var register = context.Country.HeritageRegister
            ?? throw new OverlaySkippedException("wikidata.no-register", $"{context.Country.Name} has no register of historic monuments on Wikidata; no monuments layer is built.");
        var url = RequestUrl(register.WikidataProperty, register.LabelLanguage);
        var file = await context.Raw.GetAsync(SourceRegistry.Wikidata.Id, url, ct);
        var list = Parse(file.ReadAllBytes());
        var total = list.Items.Count;
        context.RowsRead = total;
        var located = list.Items.Where(m => m.Longitude is not null).ToList();
        if (located.Count == 0)
        {
            throw new InvalidDataException($"No Wikidata item with {register.WithCode} has coordinates in the response.");
        }

        if (list.WithSeveralCoordinates > 0)
        {
            context.Issues.Info("wikidata.several-coordinates",
                $"{list.WithSeveralCoordinates} items have more than one coordinate on Wikidata; the first in text order is shown.", url);
        }

        if (list.Unreadable > 0)
        {
            context.Issues.Warning(IssueCodes.ValueInvalid, $"{list.Unreadable} coordinates are not a WGS 84 point; those items have no point on the map.", url);
        }

        var noLabel = located.Count(m => m.LabelRo is null && m.LabelEn is null);
        if (noLabel > 0)
        {
            context.Issues.Info("wikidata.no-label", $"{noLabel} items have neither a {context.Country.Adjective} nor an English label; they are named by their Wikidata number.", url);
        }

        var factory = new GeometryFactory(new PrecisionModel(), 4326);
        var locator = await placing.LocatorAsync(context.Geography, ct);
        var outside = 0;
        var features = located
            .Select(m =>
            {
                var point = factory.CreatePoint(new Coordinate(m.Longitude!.Value, m.Latitude!.Value));
                var properties = new Dictionary<string, object?>
                {
                    [register.CodeKey] = string.Join("; ", m.Codes),
                    ["wikidata"] = "https://www.wikidata.org/wiki/" + m.Qid,
                };
                if (!LowestLevelPlacing.AddPlace(properties, locator, point, context.Geography))
                {
                    outside++;
                }

                return new OverlayFeature(m.Qid, m.LabelRo ?? m.LabelEn ?? m.Qid, point, properties);
            })
            .ToList();
        LowestLevelPlacing.ReportOutside(context.Issues, outside, features.Count, "monuments", CountryPacks.LowestLevelPolygonsOf(context.Country).SourceUrl);
        context.Issues.Info("wikidata.summary",
            $"{total} Wikidata items have {register.WithCode}; {located.Count} have coordinates and are published.", url);

        var draft = new OverlayDraft(
            OverlayId,
            register.Title,
            register.Description,
            Categories.Heritage,
            OverlayGeometry.Point,
            [SourceRegistry.Wikidata.Id],
            file.RetrievedAt.Year.ToString(CultureInfo.InvariantCulture),
            PropertiesOf(register),
            new OverlayStyle(),
            [url],
            file.RetrievedAt,
            null,
            [
                $"A subset of the official list of historic monuments: {OsmLayers.CountText(located.Count)} of the {OsmLayers.CountText(total)} Wikidata items with {register.WithCode} have coordinates, and only those are on the map.",
                "Wikidata is edited by volunteers: the monuments and coordinates are what its community has entered, not the official register, and can be wrong or out of date.",
                register.CodeNote,
                $"Names are Wikidata's {context.Country.Adjective} labels, or English ones when there is no {context.Country.Adjective} label.",
                $"Each monument's municipality (UAT) is found by Locatrix in {context.Country.LowestLevelPolygonsName}; points outside every UAT have none.",
                .. list.WithSeveralCoordinates > 0
                    ? [$"{OsmLayers.CountText(list.WithSeveralCoordinates)} items have more than one coordinate on Wikidata; the first in text order is shown."]
                    : Array.Empty<string>(),
            ],
            Decimals: 5);

        return new OverlayBuildOutput(draft, features);
    }

    /// <summary>
    /// Reads a SPARQL JSON answer with the variables item, code, coord, labelRo, labelEn: rows of one item are merged
    /// (its codes; its first coordinate in text order). Items come out in the order of their Wikidata number.
    /// </summary>
    public static WikidataMonumentList Parse(byte[] json)
    {
        using var doc = JsonDocument.Parse(json);
        var items = new Dictionary<string, (SortedSet<string> Codes, SortedSet<string> Points, string? Ro, string? En)>(StringComparer.Ordinal);
        var unreadable = 0;
        foreach (var row in doc.RootElement.GetProperty("results").GetProperty("bindings").EnumerateArray())
        {
            var item = Value(row, "item") ?? throw new InvalidDataException("A SPARQL row has no item.");
            var qid = item[(item.LastIndexOf('/') + 1)..];
            if (!items.TryGetValue(qid, out var entry))
            {
                entry = (new SortedSet<string>(StringComparer.Ordinal), new SortedSet<string>(StringComparer.Ordinal), null, null);
            }

            if (Value(row, "code") is { Length: > 0 } code)
            {
                entry.Codes.Add(code.Trim());
            }

            if (Value(row, "coord") is { } coord)
            {
                if (TryPoint(coord, out _, out _))
                {
                    entry.Points.Add(coord);
                }
                else
                {
                    unreadable++;
                }
            }

            items[qid] = (entry.Codes, entry.Points, entry.Ro ?? Value(row, "labelRo"), entry.En ?? Value(row, "labelEn"));
        }

        var several = 0;
        var result = new List<WikidataMonument>();
        foreach (var (qid, (codes, points, ro, en)) in items.OrderBy(i => QidNumber(i.Key)).ThenBy(i => i.Key, StringComparer.Ordinal))
        {
            double? lon = null, lat = null;
            if (points.Count > 0)
            {
                TryPoint(points.First(), out var x, out var y);
                (lon, lat) = (x, y);
                several += points.Count > 1 ? 1 : 0;
            }

            result.Add(new WikidataMonument(qid, [.. codes], lon, lat, ro, en));
        }

        return new WikidataMonumentList(result, several, unreadable);
    }

    /// <summary>"Point(21.814335 46.109258)" (WKT, longitude first) to its coordinates.</summary>
    public static bool TryPoint(string wkt, out double longitude, out double latitude)
    {
        longitude = latitude = 0;
        if (PointRegex().Match(wkt) is not { Success: true } m
            || !Numbers.TryParseFinite(m.Groups["x"].Value, out longitude)
            || !Numbers.TryParseFinite(m.Groups["y"].Value, out latitude))
        {
            return false;
        }

        return longitude is >= -180 and <= 180 && latitude is >= -90 and <= 90;
    }

    private static string? Value(JsonElement row, string name) =>
        row.TryGetProperty(name, out var v) && v.TryGetProperty("value", out var value) ? value.GetString() : null;

    private static long QidNumber(string qid) =>
        long.TryParse(qid.AsSpan(1), NumberStyles.None, CultureInfo.InvariantCulture, out var n) ? n : long.MaxValue;

    [GeneratedRegex(@"^Point\(\s*(?<x>-?\d+(\.\d+)?(E-?\d+)?)\s+(?<y>-?\d+(\.\d+)?(E-?\d+)?)\s*\)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex PointRegex();
}
