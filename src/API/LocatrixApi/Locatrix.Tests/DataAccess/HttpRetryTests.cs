using System.Net;
using System.Net.Http.Headers;
using System.Net.Sockets;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Products.Logos;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Locatrix.DataAccess.Remote;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.DataAccess;

/// <summary>What the raw store asks again (and what it must not), and how <c>--changed</c> asks a server for a file's date.</summary>
public sealed class HttpRetryTests : IDisposable
{
    private const string Url = "https://example.org/a.csv";

    private readonly string _dir = Directory.CreateTempSubdirectory("locatrix-retry-").FullName;

    public void Dispose() => Directory.Delete(_dir, recursive: true);

    [Fact]
    public async Task A_get_is_asked_again_after_429_5xx_and_a_failed_connection()
    {
        var server = new Script(Status(429, retryAfter: TimeSpan.Zero), Status(503), () => throw new HttpRequestException("refused"), Ok);
        using var http = new HttpClient(server);
        using var store = Store(http);

        var file = await store.GetAsync("test", Url, TestContext.Current.CancellationToken);

        Assert.Equal(4, server.Requests.Count);
        Assert.Equal(3, new FileInfo(file.Path).Length);
    }

    [Fact]
    public async Task Retry_after_is_waited_for()
    {
        var server = new Script(Status(503, retryAfter: TimeSpan.FromSeconds(1)), Ok);
        using var http = new HttpClient(server);
        using var store = Store(http);
        var timer = System.Diagnostics.Stopwatch.StartNew();

        await store.GetAsync("test", Url, TestContext.Current.CancellationToken);

        Assert.InRange(timer.Elapsed, TimeSpan.FromSeconds(0.9), TimeSpan.FromSeconds(30));
    }

    [Fact]
    public async Task A_server_asking_for_a_long_wait_is_not_asked_again()
    {
        var server = new Script(Status(429, retryAfter: TimeSpan.FromHours(1)), Ok);
        using var http = new HttpClient(server);
        using var store = Store(http);

        var error = await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", Url, TestContext.Current.CancellationToken));

        Assert.Equal((429, 1), (error.StatusCode, error.Attempts));
        Assert.Single(server.Requests);
    }

    [Fact]
    public async Task A_dead_host_gets_all_attempts_once_then_one_per_request_until_it_answers()
    {
        var down = Status(500);
        var server = new Script(down, down, down, down, down, down, Ok, down, Ok);
        using var http = new HttpClient(server);
        using var store = Store(http);
        var ct = TestContext.Current.CancellationToken;

        var first = await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", Url, ct));
        Assert.Equal((500, 5, 5), (first.StatusCode, first.Attempts, server.Requests.Count));
        var second = await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", Url + "?2", ct));
        Assert.Equal((1, 6), (second.Attempts, server.Requests.Count));

        await store.GetAsync("test", Url + "?3", ct); // it answers: its next failure is tried again
        await store.GetAsync("test", Url + "?4", ct);
        Assert.Equal(9, server.Requests.Count);
    }

    [Fact]
    public async Task A_post_and_a_missing_file_are_asked_once()
    {
        var server = new Script(Status(500), Status(404));
        using var http = new HttpClient(server);
        using var store = Store(http);
        var ct = TestContext.Current.CancellationToken;

        await Assert.ThrowsAsync<SourceUnavailableException>(() => store.PostJsonAsync("test", Url, "{}", ct));
        await Assert.ThrowsAsync<SourceUnavailableException>(() => store.GetAsync("test", Url, ct));

        Assert.Equal(["POST", "GET"], server.Requests);
    }

    [Fact]
    public async Task A_caller_that_gives_up_during_the_wait_leaves_the_host_marked_as_dead()
    {
        // The logos gave each address 30 s then: www.anpm.ro, gone from the DNS, cost that for each of its addresses (2026-12-21).
        static HttpResponseMessage Refused() => throw new HttpRequestException("nodename nor servname provided");
        var server = new Script(Refused, Refused);
        using var http = new HttpClient(server);
        using var store = Store(http, retryDelay: TimeSpan.FromHours(1));
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(TestContext.Current.CancellationToken);
        limit.CancelAfter(TimeSpan.FromMilliseconds(200));

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => store.GetAsync("test", Url, limit.Token));
        await Assert.ThrowsAsync<HttpRequestException>(() => store.GetAsync("test", Url + "?2", TestContext.Current.CancellationToken));

        Assert.Equal(2, server.Requests.Count);
    }

    [Fact]
    public async Task Only_a_logo_is_given_up_when_its_host_name_does_not_resolve()
    {
        static HttpResponseMessage Unknown() => throw new HttpRequestException("unknown host", new SocketException((int)SocketError.HostNotFound));
        static HttpResponseMessage Refused() => throw new HttpRequestException("refused", new SocketException((int)SocketError.ConnectionRefused));
        var server = new Script(Unknown, Unknown, Unknown, Ok, Refused, Ok);
        using var http = new HttpClient(server);
        using var store = Store(http);
        var ct = TestContext.Current.CancellationToken;

        await Assert.ThrowsAsync<HttpRequestException>(() => store.GetAsync(LogoFinder.RawSourceId, Url, ct));
        Assert.Single(server.Requests);

        // A source's data on the same host still gets every attempt: the network may have failed for a moment.
        await store.GetAsync("test", Url, ct);
        Assert.Equal(4, server.Requests.Count);

        await store.GetAsync(LogoFinder.RawSourceId, Url, ct); // a logo's other failures are tried again
        Assert.Equal(6, server.Requests.Count);
    }

    [Fact]
    public async Task A_files_date_needs_no_length_in_the_answer()
    {
        // data.gov.ro sends no Content-Length: until 2026-12-21 every one of its files was "cannot tell" under --changed.
        var server = new Script(() => Answer(200, new ByteArrayContent([]) { Headers = { LastModified = DateTimeOffset.UnixEpoch, ContentLength = null } }));
        using var http = new HttpClient(server);

        Assert.Equal("Thu, 01 Jan 1970 00:00:00 GMT", await Remote(http).LastModifiedAsync(Url, TestContext.Current.CancellationToken));
        Assert.Equal(["HEAD"], server.Requests);
    }

    [Theory]
    [InlineData(405)]
    [InlineData(0)] // the connection is dropped, as prezenta.roaep.ro does
    public async Task A_host_that_refuses_head_is_asked_with_a_get_and_remembered(int refusal)
    {
        HttpResponseMessage File() => Answer(200, new ByteArrayContent([1]) { Headers = { LastModified = DateTimeOffset.UnixEpoch } });
        var server = new Script(refusal == 0 ? () => throw new HttpRequestException("empty reply") : Status(refusal), File, File);
        using var http = new HttpClient(server);
        IRemoteFiles remote = Remote(http);
        var ct = TestContext.Current.CancellationToken;

        Assert.Equal("Thu, 01 Jan 1970 00:00:00 GMT", await remote.LastModifiedAsync(Url, ct));
        Assert.NotNull(await remote.LastModifiedAsync(Url + "?2", ct));

        Assert.Equal(["HEAD", "GET", "GET"], server.Requests);
    }

    private static HttpRemoteFiles Remote(HttpClient http) => new(http, NullLogger<HttpRemoteFiles>.Instance);

    private RawStore Store(HttpClient http, TimeSpan retryDelay = default) =>
        new(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero, RetryDelay = retryDelay }, NullLogger<RawStore>.Instance);

    private static HttpResponseMessage Ok() => Answer(200, new ByteArrayContent([1, 2, 3]));

    private static HttpResponseMessage Answer(int status, HttpContent content) => new((HttpStatusCode)status) { Content = content };

    private static Func<HttpResponseMessage> Status(int status, TimeSpan? retryAfter = null) => () =>
    {
        var response = Answer(status, new ByteArrayContent([]));
        response.Headers.RetryAfter = retryAfter is { } wait ? new RetryConditionHeaderValue(wait) : null;
        return response;
    };

    /// <summary>Answers in the order given; one more request than answers fails the test.</summary>
    private sealed class Script(params Func<HttpResponseMessage>[] answers) : HttpMessageHandler
    {
        public List<string> Requests { get; } = [];

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Requests.Add(request.Method.Method);
            return Task.FromResult(answers[Requests.Count - 1]());
        }
    }
}
