using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// The live layers of the catalog (ADR-0050): each pack's <see cref="ICountryPack.LiveLayers"/>, kept only when every
/// source it credits is in the catalog's sources, its URL is https and it names its drawing kind and its feed kind (the
/// web app's adapter, ADR-0063); a layer that fails is left out and reported as
/// an error naming it, so the browser never fetches an uncredited feed.
/// </summary>
public static class CatalogLive
{
    /// <summary>Issue code of a live layer left out.</summary>
    public const string LiveInvalid = "live.invalid";

    /// <summary>Replaced by the browser with one of the layer's windows (<c>all_{window}.geojson</c>).</summary>
    public const string WindowToken = "{window}";

    /// <summary>
    /// Replaced by the browser, at each request, with the window's start in UTC to the minute (<c>2026-12-08T07:31:00</c>),
    /// for a feed that takes a start time rather than a named window (EMSC's <c>starttime</c>).
    /// </summary>
    public const string StartToken = "{start}";

    /// <summary>The windows whose length the web app knows, so <see cref="StartToken"/> can be filled in.</summary>
    public static readonly IReadOnlyList<string> StartWindows = ["hour", "day", "week", "month"];

    /// <summary>The live layers to publish, or null when there are none.</summary>
    public static IReadOnlyList<LiveLayerInfo>? Published(
        IEnumerable<ICountryPack> packs, IReadOnlyList<SourceInfo> sources, IssueLog issues)
    {
        ArgumentNullException.ThrowIfNull(packs);
        ArgumentNullException.ThrowIfNull(sources);
        ArgumentNullException.ThrowIfNull(issues);
        var known = new HashSet<string>(sources.Select(s => s.Id), StringComparer.Ordinal);
        var kept = new List<LiveLayerInfo>();
        foreach (var layer in packs.SelectMany(p => p.LiveLayers))
        {
            var missing = layer.SourceIds.Where(id => !known.Contains(id)).ToList();
            if (layer.SourceIds.Count == 0 || missing.Count > 0)
            {
                issues.Error(LiveInvalid,
                    $"Live layer {layer.Id}: source(s) {string.Join(", ", missing.DefaultIfEmpty("(none)"))} not in the catalog; left out.");
                continue;
            }

            if (!Uri.TryCreate(layer.Url.Replace(WindowToken, "x", StringComparison.Ordinal).Replace(StartToken, "x", StringComparison.Ordinal),
                    UriKind.Absolute, out var uri)
                || uri.Scheme != Uri.UriSchemeHttps)
            {
                issues.Error(LiveInvalid, $"Live layer {layer.Id}: the URL is not an absolute https URL; left out.");
                continue;
            }

            if (string.IsNullOrWhiteSpace(layer.Feed) || string.IsNullOrWhiteSpace(layer.Kind))
            {
                issues.Error(LiveInvalid, $"Live layer {layer.Id}: it needs a drawing kind and a feed kind (ADR-0063); left out.");
                continue;
            }

            var timed = layer.Url.Contains(WindowToken, StringComparison.Ordinal) || layer.Url.Contains(StartToken, StringComparison.Ordinal);
            if (timed != layer.Windows is { Count: > 0 })
            {
                issues.Error(LiveInvalid, $"Live layer {layer.Id}: {{window}} or {{start}} in the URL and the windows list must come together; left out.");
                continue;
            }

            if (layer.Url.Contains(StartToken, StringComparison.Ordinal) && layer.Windows!.FirstOrDefault(w => !StartWindows.Contains(w)) is { } odd)
            {
                issues.Error(LiveInvalid, $"Live layer {layer.Id}: {{start}} needs windows of a known length ({string.Join(", ", StartWindows)}), not \"{odd}\"; left out.");
                continue;
            }

            kept.Add(layer);
        }

        return kept.Count == 0 ? null : kept;
    }
}
