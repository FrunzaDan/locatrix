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

            if (!Uri.TryCreate(layer.Url.Replace("{window}", "x", StringComparison.Ordinal), UriKind.Absolute, out var uri)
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

            if (layer.Url.Contains("{window}", StringComparison.Ordinal) != layer.Windows is { Count: > 0 })
            {
                issues.Error(LiveInvalid, $"Live layer {layer.Id}: {{window}} in the URL and the windows list must come together; left out.");
                continue;
            }

            kept.Add(layer);
        }

        return kept.Count == 0 ? null : kept;
    }
}
