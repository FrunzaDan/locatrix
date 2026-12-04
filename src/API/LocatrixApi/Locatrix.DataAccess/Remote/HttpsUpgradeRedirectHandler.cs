namespace Locatrix.DataAccess.Remote;

/// <summary>
/// Follows a redirect from https to plain http on the same host by asking for the same location over https instead.
/// .NET refuses https → http redirects (it returns the 3xx), which is right: this handler never downgrades. Some hosts
/// redirect to http only by habit and serve the same file over https (Geofabrik since 2026-12: "romania-latest.osm.pbf"
/// → <c>http://…/romania-261203.osm.pbf</c>, which answers 200 over https). A redirect to another host, a relative
/// location, a request with a body, or a chain longer than <see cref="MaxHops"/> is returned unchanged.
/// </summary>
public sealed class HttpsUpgradeRedirectHandler : DelegatingHandler
{
    /// <summary>Most upgraded redirects followed for one request.</summary>
    public const int MaxHops = 5;

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(request);
        var response = await base.SendAsync(request, cancellationToken);
        for (var hop = 0; hop < MaxHops && UpgradedLocation(request, response) is { } upgraded; hop++)
        {
            var next = new HttpRequestMessage(request.Method, upgraded) { Version = request.Version, VersionPolicy = request.VersionPolicy };
            foreach (var header in request.Headers)
            {
                next.Headers.TryAddWithoutValidation(header.Key, header.Value);
            }

            response.Dispose();
            request = next;
            response = await base.SendAsync(request, cancellationToken);
        }

        return response;
    }

    /// <summary>The https form of the response's location when it is a same-host https → http redirect of a request without a body; else null.</summary>
    public static Uri? UpgradedLocation(HttpRequestMessage request, HttpResponseMessage response)
    {
        ArgumentNullException.ThrowIfNull(request);
        ArgumentNullException.ThrowIfNull(response);
        var status = (int)response.StatusCode;
        if (status is not (301 or 302 or 303 or 307 or 308) || request.Content is not null
            || request.RequestUri is not { Scheme: "https" } from
            || response.Headers.Location is not { IsAbsoluteUri: true, Scheme: "http" } to
            || !string.Equals(from.Host, to.Host, StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        return new UriBuilder(to) { Scheme = Uri.UriSchemeHttps, Port = to.IsDefaultPort ? -1 : to.Port }.Uri;
    }
}
