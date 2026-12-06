using System.Net;
using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.DataAccess.Configuration;
using Locatrix.DataAccess.Raw;
using Microsoft.Extensions.Logging.Abstractions;

namespace Locatrix.Tests.DataAccess;

/// <summary>Form posts through the raw store (wave 17 S): sent URL-encoded, cached by URL and the sorted fields' key.</summary>
public sealed class RawStoreFormTests : IDisposable
{
    private readonly string _dir = Path.Combine(Path.GetTempPath(), "locatrix-rawform-" + Guid.NewGuid().ToString("N"));

    public void Dispose()
    {
        if (Directory.Exists(_dir))
        {
            Directory.Delete(_dir, recursive: true);
        }
    }

    [Fact]
    public void The_key_ignores_the_order_of_the_fields_and_changes_with_any_value()
    {
        KeyValuePair<string, string>[] fields = [new("__VIEWSTATE", "a+b/c="), new("ctl00$dd", "2020"), new("txt", "")];

        var key = RawForm.Key(fields);

        Assert.Matches("^form sha256:[0-9a-f]{64}$", key);
        Assert.Equal(key, RawForm.Key(fields.Reverse()));
        Assert.NotEqual(key, RawForm.Key([fields[0], new("ctl00$dd", "2016"), fields[2]]));
        Assert.NotEqual(key, RawForm.Key(fields[..2]));
    }

    [Fact]
    public async Task Posts_the_fields_url_encoded_and_answers_the_same_post_from_the_cache()
    {
        var handler = new Recorder();
        using var http = new HttpClient(handler);
        using var store = new RawStore(http, new RawStoreOptions { Directory = _dir, RequestDelay = TimeSpan.Zero }, NullLogger<RawStore>.Instance);
        KeyValuePair<string, string>[] fields = [new("ctl00$B_Center$ddLegislatura", "d50a3006"), new("__VIEWSTATE", "x+y/z=")];
        var ct = TestContext.Current.CancellationToken;

        RawFile first;
        using (var scope = RawRequestLog.Begin())
        {
            first = await store.PostFormAsync("test", "https://example.org/list.aspx", fields, ct);
            Assert.Equal(RawForm.Key(fields), Assert.Single(scope.Log.Requests).Body);
        }

        var again = await store.PostFormAsync("test", "https://example.org/list.aspx", [.. fields.Reverse()], ct);
        var other = await store.PostFormAsync("test", "https://example.org/list.aspx", [fields[0]], ct);

        Assert.Equal((false, true, false), (first.FromCache, again.FromCache, other.FromCache));
        Assert.Equal(2, handler.Bodies.Count);
        Assert.Equal("ctl00%24B_Center%24ddLegislatura=d50a3006&__VIEWSTATE=x%2By%2Fz%3D", handler.Bodies[0]);
        Assert.Equal(("POST", "application/x-www-form-urlencoded"), (handler.Method, handler.ContentType));
        using var meta = JsonDocument.Parse(await File.ReadAllTextAsync(Path.ChangeExtension(first.Path, ".json"), ct));
        Assert.Equal(RawForm.Key(fields), meta.RootElement.GetProperty("body").GetString());
        Assert.Equal(first.Sha256, (await store.TryGetCachedAsync("test", "https://example.org/list.aspx", RawForm.Key(fields), ct))!.Sha256);
    }

    private sealed class Recorder : HttpMessageHandler
    {
        public List<string> Bodies { get; } = [];

        public string? Method { get; private set; }

        public string? ContentType { get; private set; }

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Method = request.Method.Method;
            ContentType = request.Content?.Headers.ContentType?.MediaType;
            Bodies.Add(await request.Content!.ReadAsStringAsync(cancellationToken));
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent($"<html>answer {Bodies.Count}</html>") };
        }
    }
}
