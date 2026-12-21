using System.Collections.Concurrent;
using System.Net;
using Locatrix.BusinessLogic.Core.Abstractions;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace Locatrix.DataAccess.Remote;

/// <summary>
/// HTTP reads without a cache, for the basemap extract (byte ranges of a 140 GB archive, fonts, sprites). Transient
/// failures (network errors, timeouts, 429 and 5xx) are retried with a growing delay; anything else fails at once.
/// </summary>
public sealed class HttpRemoteFiles(HttpClient http, ILogger<HttpRemoteFiles> logger) : IRemoteFiles
{
    private const int Attempts = 5;

    /// <summary>Hosts that refused a HEAD request but answered a GET: asked with a GET from then on.</summary>
    private readonly ConcurrentDictionary<string, byte> _refusesHead = new(StringComparer.OrdinalIgnoreCase);

    public Task<RemoteFileInfo> HeadAsync(string url, CancellationToken ct) => WithRetries(url, async () =>
    {
        using var request = new HttpRequestMessage(HttpMethod.Head, url);
        using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
        Ensure(response, url);
        var length = response.Content.Headers.ContentLength
            ?? throw new InvalidDataException($"No Content-Length for {url}.");
        var ranges = response.Headers.AcceptRanges.Contains("bytes");
        return new RemoteFileInfo(length, response.Headers.ETag?.Tag, ranges, LastModifiedOf(response));
    }, ct);

    /// <summary>
    /// A HEAD request, which needs no <c>Content-Length</c> in the answer (data.gov.ro sends none); where the host refuses
    /// it (prezenta.roaep.ro drops the connection, odp.meteoromania.ro answers 405; both seen 2026-12-21), a GET whose
    /// body is not read (<see cref="UnreadBodies"/>).
    /// </summary>
    public Task<string?> LastModifiedAsync(string url, CancellationToken ct) => WithRetries(url, async () =>
    {
        var host = new Uri(url).Host;
        if (!_refusesHead.ContainsKey(host))
        {
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Head, url);
                using var head = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
                if (head.StatusCode is not (HttpStatusCode.BadRequest or HttpStatusCode.Forbidden or HttpStatusCode.MethodNotAllowed or HttpStatusCode.NotImplemented))
                {
                    Ensure(head, url);
                    return LastModifiedOf(head);
                }
            }
            catch (HttpRequestException error)
            {
                logger.LogDebug("{Url}: {Error} to a HEAD request; asking with a GET", url, error.Message);
            }
        }

        using var response = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
        Ensure(response, url);
        _refusesHead[host] = 0;
        return LastModifiedOf(response);
    }, ct);

    public Task<byte[]> GetAsync(string url, CancellationToken ct) => WithRetries(url, async () =>
    {
        using var response = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
        Ensure(response, url);
        return await response.Content.ReadAsByteArrayAsync(ct);
    }, ct);

    public Task<byte[]> ReadRangeAsync(string url, long offset, int length, string? expectedETag, CancellationToken ct)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(offset);
        ArgumentOutOfRangeException.ThrowIfNegativeOrZero(length);
        return WithRetries(url, async () =>
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            request.Headers.Range = new System.Net.Http.Headers.RangeHeaderValue(offset, offset + length - 1);
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            Ensure(response, url);
            if (response.StatusCode != HttpStatusCode.PartialContent)
            {
                throw new InvalidDataException($"{url} answered {(int)response.StatusCode} to a Range request (206 expected).");
            }

            var range = response.Content.Headers.ContentRange;
            if (range?.From != offset || range.To != offset + length - 1)
            {
                throw new InvalidDataException($"{url} returned the range {range}, not bytes {offset}-{offset + length - 1}.");
            }

            if (expectedETag is not null && response.Headers.ETag?.Tag is { } etag && etag != expectedETag)
            {
                throw new InvalidDataException($"{url} changed while it was read (ETag {etag}, expected {expectedETag}).");
            }

            var bytes = new byte[length];
            await using var body = await response.Content.ReadAsStreamAsync(ct);
            await body.ReadExactlyAsync(bytes, ct);
            if (await body.ReadAsync(new byte[1], ct) != 0)
            {
                throw new InvalidDataException($"{url} sent more than the {length} bytes requested.");
            }

            return bytes;
        }, ct);
    }

    /// <summary>The <c>Last-Modified</c> header in its HTTP form (RFC 9110), as the raw cache keeps it.</summary>
    internal static string? LastModifiedOf(HttpResponseMessage response) =>
        response.Content.Headers.LastModified?.ToString("R", System.Globalization.CultureInfo.InvariantCulture);

    private static void Ensure(HttpResponseMessage response, string url)
    {
        if (!response.IsSuccessStatusCode)
        {
            throw new SourceUnavailableException(url, (int)response.StatusCode);
        }
    }

    private static bool Transient(Exception error, CancellationToken ct) => error switch
    {
        SourceUnavailableException e => e.StatusCode is 408 or 429 or >= 500,
        HttpRequestException or IOException => true,
        TaskCanceledException => !ct.IsCancellationRequested, // HttpClient timeout, not Ctrl+C
        _ => false,
    };

    private async Task<T> WithRetries<T>(string url, Func<Task<T>> action, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await action();
            }
            catch (Exception error) when (attempt < Attempts && Transient(error, ct))
            {
                var delay = TimeSpan.FromSeconds(Math.Pow(2, attempt));
                logger.LogWarning("{Url}: {Error}; retry {Attempt} of {Max} in {Delay}s", url, error.Message, attempt, Attempts - 1, delay.TotalSeconds);
                await Task.Delay(delay, ct);
            }
        }
    }
}

public static class RemoteFilesDependencyInjection
{
    /// <summary>
    /// <see cref="IRemoteFiles"/> over HTTP: the basemap command, and the source probes of <c>build --changed</c> (small
    /// metadata answers and HEAD requests; the pipeline's downloads go through the raw cache).
    /// </summary>
    public static IServiceCollection AddRemoteFiles(this IServiceCollection services)
    {
        services.AddHttpClient<IRemoteFiles, HttpRemoteFiles>(http =>
        {
            http.Timeout = TimeSpan.FromMinutes(5);
            http.DefaultRequestHeaders.UserAgent.ParseAdd("Locatrix-DataPipeline/0.1");
        }).UseSocketsHttpHandler((handler, _) => handler.MaxResponseDrainSize = UnreadBodies.MaxDrain)
            .AddHttpMessageHandler(() => new HttpsUpgradeRedirectHandler());
        return services;
    }
}
