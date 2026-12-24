using System.Globalization;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Publishing;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Content;

namespace Locatrix.BusinessLogic.Products.Content;

/// <summary>
/// The view <c>count-layers</c> (ADR-0120): which map layers show the things a count counted ("12 pharmacies" → those
/// pharmacies). A pair is declared in the country's content and held against the published files here, record by record:
/// ids alone would not do, as two sources that both number their records from 1 seem to match. A figure's <c>refs</c> are
/// the counts, its <c>layers</c> the layers, its <c>group</c> the one kind of the layer's legend that is counted, and
/// its text <c>partial</c> says why some records are not on the map. The other way round there is no such text: a layer
/// that shows more than the count counted (every school for the private ones) is no answer to "which ones".
/// </summary>
internal sealed class CountLayers(IArtifactStore store, IReadOnlyList<DatasetInfo> datasets, IReadOnlyList<OverlayInfo> overlays)
{
    /// <summary>The view's id, its file's name.</summary>
    public const string ViewId = "count-layers";

    /// <summary>The text a figure needs when not every record it counts is on its layers.</summary>
    public const string PartialText = "partial";

    /// <summary>A layer that shows less of a count than this would mislead, whatever is said beside it.</summary>
    private const double LeastShare = 0.5;

    /// <summary>The property every point layer names its place with (ADR-0013).</summary>
    private const string PlaceProperty = "uat";

    private sealed record Point(string? Place, string? Kind, string? Year);

    private readonly Dictionary<string, IReadOnlyDictionary<string, Point>?> _points = new(StringComparer.Ordinal);

    /// <summary>
    /// Why a figure's layers do not show what it counts; empty when every record is a point of them in the place it is
    /// counted in, or when most are and the figure says why the others are not.
    /// </summary>
    public IEnumerable<string> Problems(ContentFigure figure)
    {
        ArgumentNullException.ThrowIfNull(figure);
        if (figure.Layers is not { Count: > 0 } layers || figure.Refs.Count == 0)
        {
            return ["it needs a count and a map layer"];
        }

        if (layers.FirstOrDefault(l => PointsOf(l) is null) is { } unread)
        {
            return [$"layer '{unread}' has no file of points to check against"];
        }

        return figure.Refs.SelectMany(r => Problems(r, figure, layers));
    }

    private IEnumerable<string> Problems(ContentIndicator count, ContentFigure figure, IReadOnlyList<string> layers)
    {
        var name = $"{count.DatasetId}/{count.IndicatorId}";
        var records = 0;
        var shown = 0;
        var elsewhere = 0;
        var otherKind = 0;
        var counted = new HashSet<string>(StringComparer.Ordinal);
        foreach (var (place, reference) in Records(count))
        {
            records++;
            var point = reference is null ? null : layers.Select(l => PointsOf(l)!.GetValueOrDefault(reference)).FirstOrDefault(p => p is not null);
            if (point is null)
            {
                continue;
            }

            shown++;
            counted.Add(reference!);
            elsewhere += point.Place is { } at && at != place ? 1 : 0;
            otherKind += figure.Group is { } kind && point.Kind != kind ? 1 : 0;
        }

        if (records == 0)
        {
            yield return $"{name} publishes no records to check";
            yield break;
        }

        if (shown < records * LeastShare)
        {
            yield return string.Create(CultureInfo.InvariantCulture, $"only {shown} of the {records} records of {name} are on the map");
        }
        else if (shown < records && figure.Texts?.ContainsKey(PartialText) != true)
        {
            yield return string.Create(CultureInfo.InvariantCulture, $"{records - shown} of the {records} records of {name} are not on the map and it has no '{PartialText}' text to say so");
        }

        // A point outside every place, or of a year the count does not cover yet, is on the map and in no count.
        var periods = datasets.First(d => d.Id == count.DatasetId).Periods;
        var uncounted = layers.SelectMany(l => PointsOf(l)!).Count(p =>
            p.Value.Place is not null
            && (figure.Group is null || p.Value.Kind == figure.Group)
            && (p.Value.Year is null || periods.Contains(p.Value.Year))
            && !counted.Contains(p.Key));
        if (uncounted > 0)
        {
            yield return string.Create(CultureInfo.InvariantCulture, $"{uncounted} points of the map are not among the records of {name}");
        }

        if (elsewhere > 0)
        {
            yield return string.Create(CultureInfo.InvariantCulture, $"{elsewhere} records of {name} lie in another place on the map");
        }

        if (otherKind > 0)
        {
            yield return string.Create(CultureInfo.InvariantCulture, $"{otherKind} records of {name} are not of the kind '{figure.Group}' on the map");
        }
    }

    /// <summary>Every published record of a count, of every period: where it is counted and the source's id.</summary>
    private IEnumerable<(string Place, string? Ref)> Records(ContentIndicator count)
    {
        var items = datasets.FirstOrDefault(d => d.Id == count.DatasetId)?.Items;
        foreach (var part in items?.Parts.GetValueOrDefault(count.IndicatorId) ?? [])
        {
            if (store.Read(ItemsWriter.PartPath(items!.Path, count.IndicatorId, part)) is not { } bytes)
            {
                continue;
            }

            using var file = JsonDocument.Parse(bytes);
            foreach (var entry in file.RootElement.GetProperty("entries").EnumerateArray())
            {
                var place = entry.GetProperty("place").GetString()!;
                foreach (var item in entry.GetProperty("items").EnumerateArray())
                {
                    yield return (place, item.TryGetProperty("ref", out var reference) ? reference.GetString() : null);
                }
            }
        }
    }

    /// <summary>A layer's features by id; null when it is not published or its file does not hold them all (tiles).</summary>
    private IReadOnlyDictionary<string, Point>? PointsOf(string layerId)
    {
        if (_points.TryGetValue(layerId, out var known))
        {
            return known;
        }

        var overlay = overlays.FirstOrDefault(o => o.Id == layerId);
        return _points[layerId] = overlay is null || overlay.Tiles is not null || store.Read(overlay.Path) is not { } bytes
            ? null
            : Points(bytes, overlay.Style.ColorBy, overlay.Time?.Property);
    }

    private static Dictionary<string, Point> Points(byte[] bytes, string? kindProperty, string? dateProperty)
    {
        using var file = JsonDocument.Parse(bytes);
        var points = new Dictionary<string, Point>(StringComparer.Ordinal);
        foreach (var feature in file.RootElement.GetProperty("features").EnumerateArray())
        {
            var properties = feature.GetProperty("properties");
            points[properties.GetProperty("id").ToString()] = new Point(
                Text(properties, PlaceProperty),
                kindProperty is null ? null : Text(properties, kindProperty),
                dateProperty is not null && Text(properties, dateProperty) is { Length: >= 4 } date ? date[..4] : null);
        }

        return points;
    }

    private static string? Text(JsonElement properties, string name) =>
        properties.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
}
