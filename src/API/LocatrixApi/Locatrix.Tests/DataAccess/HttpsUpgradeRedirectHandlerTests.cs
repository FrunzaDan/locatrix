using System.Net;
using Locatrix.DataAccess.Remote;

namespace Locatrix.Tests.DataAccess;

public sealed class HttpsUpgradeRedirectHandlerTests
{
    [Fact]
    public async Task Follows_same_host_http_redirects_over_https_like_geofabrik()
    {
        // The chain Geofabrik answered on 2026-12-04 (curl): latest → folder copy → dated file, each Location in http.
        var server = new Server(new Dictionary<string, Func<HttpResponseMessage>>
        {
            ["https://download.geofabrik.de/europe/romania-latest.osm.pbf"] = () => Redirect(HttpStatusCode.MovedPermanently, "http://download.geofabrik.de/europe/romania/romania-latest.osm.pbf"),
            ["https://download.geofabrik.de/europe/romania/romania-latest.osm.pbf"] = () => Redirect(HttpStatusCode.TemporaryRedirect, "http://download.geofabrik.de/europe/romania/romania-261203.osm.pbf"),
            ["https://download.geofabrik.de/europe/romania/romania-261203.osm.pbf"] = () => new HttpResponseMessage(HttpStatusCode.OK) { Content = new ByteArrayContent([1, 2, 3]) },
        });
        using var http = new HttpClient(new HttpsUpgradeRedirectHandler { InnerHandler = server });
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://download.geofabrik.de/europe/romania-latest.osm.pbf");
        request.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(0, 1);

        using var response = await http.SendAsync(request, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal([1, 2, 3], await response.Content.ReadAsByteArrayAsync(TestContext.Current.CancellationToken));
        Assert.All(server.Requests, r => Assert.Equal("https", r.Uri.Scheme));
        Assert.Equal(3, server.Requests.Count);
        Assert.All(server.Requests, r => Assert.Equal("bytes=0-1", r.Range));
    }

    [Theory]
    [InlineData("https://example.org/a", "http://elsewhere.org/a")] // another host: never followed
    [InlineData("http://example.org/a", "http://example.org/b")] // plain http request: not ours to touch
    [InlineData("https://example.org/a", "/b")] // relative location: the inner handler's business
    public async Task Returns_other_redirects_unchanged(string from, string location)
    {
        var server = new Server(new Dictionary<string, Func<HttpResponseMessage>> { [from] = () => Redirect(HttpStatusCode.Found, location) });
        using var http = new HttpClient(new HttpsUpgradeRedirectHandler { InnerHandler = server });

        using var response = await http.GetAsync(from, TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Found, response.StatusCode);
        Assert.Single(server.Requests);
    }

    [Fact]
    public async Task Stops_after_the_hop_limit()
    {
        var server = new Server(_ => Redirect(HttpStatusCode.Found, "http://example.org/loop"));
        using var http = new HttpClient(new HttpsUpgradeRedirectHandler { InnerHandler = server });

        using var response = await http.GetAsync("https://example.org/loop", TestContext.Current.CancellationToken);

        Assert.Equal(HttpStatusCode.Found, response.StatusCode);
        Assert.Equal(1 + HttpsUpgradeRedirectHandler.MaxHops, server.Requests.Count);
        Assert.All(server.Requests, r => Assert.Equal("https", r.Uri.Scheme));
    }

    [Fact]
    public void Keeps_a_non_default_port_and_the_query()
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://example.org:8443/a");
        using var response = Redirect(HttpStatusCode.MovedPermanently, "http://example.org:8080/b?x=1");

        Assert.Equal(new Uri("https://example.org:8080/b?x=1"), HttpsUpgradeRedirectHandler.UpgradedLocation(request, response));
    }

    private static HttpResponseMessage Redirect(HttpStatusCode status, string location) =>
        new(status) { Headers = { Location = new Uri(location, UriKind.RelativeOrAbsolute) } };

    private sealed class Server(Func<Uri, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public Server(IReadOnlyDictionary<string, Func<HttpResponseMessage>> routes)
            : this(uri => routes.TryGetValue(uri.AbsoluteUri, out var route) ? route() : new HttpResponseMessage(HttpStatusCode.NotFound))
        {
        }

        public List<(Uri Uri, string? Range)> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add((request.RequestUri!, request.Headers.Range?.ToString()));
            return Task.FromResult(answer(request.RequestUri!));
        }
    }
}
