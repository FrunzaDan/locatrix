using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Products.Logos;

/// <summary>An image accepted as a source's icon or logo.</summary>
/// <param name="Where">What pointed to it and on which page, for the build report.</param>
/// <param name="Light">A logo whose outline is light on transparency (<see cref="LogoLightness"/>): drawn with a dark contour on light pages.</param>
public sealed record FoundImage(LogoKind Kind, byte[] Bytes, LogoImageInfo Info, string Url, string Where, bool Light = false);

/// <summary>What the search for one source found.</summary>
/// <param name="Failed">A request got no answer or an error other than "not found": the source may have one we could not read.</param>
/// <param name="Notes">Why candidates were refused or could not be read, for the build report.</param>
public sealed record LogoSearch(FoundImage? Icon, FoundImage? Logo, bool Failed, IReadOnlyList<string> Notes);

/// <summary>
/// Finds a source's icon and logo (ADR-0085) through the raw cache (<see cref="IRawStore"/>, all under the raw folder
/// <see cref="RawSourceId"/>, so a page several sources share is fetched once). Where: the source's <c>logo</c> hint (its
/// image, or the publisher's own page) or else its URL, read by <see cref="LogoPage"/>; for a source on a CKAN portal
/// (a <c>/dataset/…</c> or <c>/organization/…</c> page) also the organisation's image, when it was uploaded to the
/// portal (a relative <c>image_url</c>) or linked by no other organisation (a link many share is the portal's placeholder),
/// asked for only when the page's own logos gave none. Each candidate is tried in rank order until one passes
/// <see cref="LogoImage"/> and, for an icon, is about square and not drawn white on transparency; a logo with a light
/// outline is taken and marked <see cref="FoundImage.Light"/> (<see cref="LogoLightness"/>), for a contour. On a WordPress page the guessed <c>/favicon.ico</c> is not tried (WordPress answers it with its own mark).
/// </summary>
public sealed partial class LogoFinder(IRawStore raw, TimeSpan timeout)
{
    /// <summary>The raw cache folder of every request made here.</summary>
    public const string RawSourceId = "logos";

    /// <summary>An icon's longer side over its shorter at most.</summary>
    public const double IconAspect = 1.34;

    /// <summary>A logo's longer side over its shorter at most (a wider image is a banner).</summary>
    public const double LogoAspect = 8;

    /// <summary>The rank of a CKAN portal's organisation image among the logos: after the page's own, before a guessed one.</summary>
    public const int PortalRank = 200;

    /// <summary>At most this many candidates of a kind are downloaded per source.</summary>
    public const int MaxTries = 6;

    public async Task<LogoSearch> FindAsync(SourceInfo source, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(source);
        var notes = new List<string>();
        var state = new SearchState();
        var hint = source.LogoHint;
        if (hint?.None is not null)
        {
            return new LogoSearch(null, null, false, notes);
        }

        var candidates = new List<LogoCandidate>();
        if (hint?.Image is { } image)
        {
            candidates.Add(new(image, LogoKind.Logo, 0, "the source file's logo image", 0));
        }
        else
        {
            var page = hint?.From ?? source.Url;
            if (await FetchAsync(page, notes, state, ct) is { } html)
            {
                var text = Encoding.UTF8.GetString(html);
                // WordPress answers /favicon.ico with its own "W" when a site sets no icon: on its pages the guess is not the site's.
                var wordPress = text.Contains("/wp-content/", StringComparison.Ordinal) || text.Contains("/wp-includes/", StringComparison.Ordinal);
                candidates.AddRange(LogoPage.Find(text, new Uri(page))
                    .Where(c => !(wordPress && c.Where == LogoPage.GuessedFavicon))
                    .Select(c => c with { Where = $"{c.Where} on {page}" }));
            }
            else
            {
                var root = new Uri(new Uri(page).GetLeftPart(UriPartial.Authority) + "/");
                candidates.Add(new(new Uri(root, "favicon.ico").AbsoluteUri, LogoKind.Icon, 16, $"the site's /favicon.ico ({page} unread)", 901));
            }
        }

        // The page's own logos first; then the portal's image of the organisation, asked for only when they gave none.
        var logos = candidates.Where(c => c.Kind == LogoKind.Logo).OrderBy(c => c.Rank).ToList();
        var logo = await FirstAsync(logos.Where(c => c.Rank < PortalRank), LogoKind.Logo, notes, state, ct);
        if (logo is null && await CkanImageAsync(source.Url, notes, state, ct) is { } portal)
        {
            logo = await FirstAsync([new(portal, LogoKind.Logo, 0, $"the organisation's image on the portal of {source.Url}", PortalRank)], LogoKind.Logo, notes, state, ct);
        }

        logo ??= await FirstAsync(logos.Where(c => c.Rank >= PortalRank), LogoKind.Logo, notes, state, ct);
        var icon = await FirstAsync(candidates.Where(c => c.Kind == LogoKind.Icon).OrderBy(c => c.Rank), LogoKind.Icon, notes, state, ct);
        if (icon is null && logo is { Light: false, Info.Aspect: <= IconAspect })
        {
            icon = logo with { Kind = LogoKind.Icon };
        }

        return new LogoSearch(icon, logo, state.Failed, notes);
    }

    private async Task<FoundImage?> FirstAsync(IEnumerable<LogoCandidate> candidates, LogoKind kind, List<string> notes, SearchState state, CancellationToken ct)
    {
        foreach (var candidate in candidates.Take(MaxTries))
        {
            if (await FetchAsync(candidate.Url, notes, state, ct) is not { } bytes)
            {
                continue;
            }

            var info = LogoImage.Read(bytes, out var problem);
            var limit = kind == LogoKind.Icon ? IconAspect : LogoAspect;
            var light = info is not null && LogoLightness.Light(bytes, info, kind == LogoKind.Icon);
            if (info is not null && info.Aspect > limit)
            {
                problem = $"{info.Describe()}, too {(kind == LogoKind.Icon ? "far from square for an icon" : "wide for a logo")}";
                info = null;
            }
            else if (light && kind == LogoKind.Icon)
            {
                // An icon drawn white on transparency is lost at its small size; a logo is drawn with a contour instead.
                problem = $"{info!.Describe()}, light on a transparent background";
                info = null;
            }

            if (info is null)
            {
                notes.Add($"{candidate.Url} ({candidate.Where}): {problem}");
                continue;
            }

            return new FoundImage(kind, bytes, info, candidate.Url, candidate.Where, light);
        }

        return null;
    }

    /// <summary>
    /// The image of the CKAN organisation behind a dataset or organisation page, or null: an upload (a relative
    /// <c>image_url</c>), or a link no other organisation of the portal has (a link many share is the portal's placeholder,
    /// as data.gov.ro's <c>logo.jpg</c> for 173 of 182 organisations on 2026-12-11).
    /// </summary>
    private async Task<string?> CkanImageAsync(string pageUrl, List<string> notes, SearchState state, CancellationToken ct)
    {
        var match = CkanPage().Match(pageUrl);
        if (!match.Success)
        {
            return null;
        }

        var origin = match.Groups["origin"].Value;
        var id = Uri.EscapeDataString(Uri.UnescapeDataString(match.Groups["id"].Value));
        var dataset = match.Groups["kind"].Value == "dataset";
        var api = dataset
            ? $"{origin}/api/3/action/package_show?id={id}"
            : $"{origin}/api/3/action/organization_show?id={id}&include_datasets=false&include_users=false&include_extras=false";
        var organisation = await CkanResultAsync(api, notes, state, ct) is { } result ? (dataset ? Member(result, "organization") : result) : null;
        var imageUrl = organisation is { } o ? Text(o, "image_url") : null;
        if (string.IsNullOrWhiteSpace(imageUrl))
        {
            return null;
        }

        if (!Uri.TryCreate(imageUrl, UriKind.Absolute, out var linked))
        {
            return Text(organisation!.Value, "image_display_url") is { } shown && Uri.TryCreate(shown, UriKind.Absolute, out var uri)
                ? uri.AbsoluteUri : $"{origin}/uploads/group/{imageUrl}";
        }

        var all = await CkanResultAsync($"{origin}/api/3/action/organization_list?all_fields=true&limit=1000", notes, state, ct);
        var sharing = all is { ValueKind: JsonValueKind.Array } list
            ? list.EnumerateArray().Count(org => Text(org, "image_url") is { } other && SameImage(other, linked))
            : int.MaxValue;
        if (sharing > 1)
        {
            notes.Add($"{imageUrl} (the organisation's image on the portal): {(sharing == int.MaxValue ? "the portal's organisations could not be listed" : $"shared by {sharing} organisations, a placeholder")}");
            return null;
        }

        return linked.AbsoluteUri;
    }

    private static bool SameImage(string other, Uri linked) =>
        Uri.TryCreate(other, UriKind.Absolute, out var uri) && uri.Host == linked.Host && uri.PathAndQuery == linked.PathAndQuery;

    /// <summary>The <c>result</c> of a CKAN action (a copy, so it outlives the document), or null.</summary>
    private async Task<JsonElement?> CkanResultAsync(string api, List<string> notes, SearchState state, CancellationToken ct)
    {
        if (await FetchAsync(api, notes, state, ct) is not { } json)
        {
            return null;
        }

        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.GetProperty("result").Clone();
        }
        catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
        {
            notes.Add($"{api}: not a CKAN answer ({ex.Message})");
            return null;
        }
    }

    private static JsonElement? Member(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object ? value : null;

    private static string? Text(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    /// <summary>A file's bytes through the raw cache, or null (with a note) when it could not be had.</summary>
    private async Task<byte[]?> FetchAsync(string url, List<string> notes, SearchState state, CancellationToken ct)
    {
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limit.CancelAfter(timeout);
        try
        {
            var file = await raw.GetAsync(RawSourceId, url, limit.Token);
            return file.ReadAllBytes();
        }
        catch (SourceUnavailableException ex) when (ex.StatusCode is 404 or 410)
        {
            notes.Add($"{url}: not found (HTTP {ex.StatusCode})");
            return null;
        }
        catch (Exception ex) when (ex is SourceUnavailableException or HttpRequestException or IOException)
        {
            state.Failed = true;
            notes.Add($"{url}: {ex.Message}");
            return null;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            // Our own time limit, not the user's cancellation: recorded like a timeout, so the next build tries again (ADR-0038).
            RawRequestLog.Current?.AddFailure(new RawFailure(RawSourceId, url, null, 0));
            state.Failed = true;
            notes.Add($"{url}: no answer within {timeout.TotalSeconds:0} s");
            return null;
        }
    }

    private sealed class SearchState
    {
        public bool Failed { get; set; }
    }

    [GeneratedRegex(@"^(?<origin>https?://[^/]+)/(?<kind>dataset|organization)/(?<id>[^/?#]+)/?(?:[?#].*)?$")]
    private static partial Regex CkanPage();
}
