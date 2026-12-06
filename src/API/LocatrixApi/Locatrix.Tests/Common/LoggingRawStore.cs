using Locatrix.BusinessLogic.Core.Abstractions;
namespace Locatrix.Tests.Common;

/// <summary>
/// A raw store that answers each request with the body whose key the URL contains, and records it in the open
/// <see cref="RawRequestLog"/> like the real store (ADR-0034). Files go to a temp folder removed on dispose.
/// </summary>
public sealed class LoggingRawStore : IRawStore, IDisposable
{
    private readonly string _folder = Directory.CreateTempSubdirectory("locatrix-raw-test-").FullName;

    public Dictionary<string, byte[]> Bodies { get; } = new(StringComparer.Ordinal);

    public Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
    {
        var body = Bodies.First(b => url.Contains(b.Key, StringComparison.Ordinal)).Value;
        var path = Path.Combine(_folder, $"{Guid.NewGuid():N}.bin");
        File.WriteAllBytes(path, body);
        var file = new RawFile(url, path, Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(body)), DateTimeOffset.UnixEpoch, FromCache: true);
        RawRequestLog.Current?.Add(new RawRequest(sourceId, url, null, file));
        return Task.FromResult(file);
    }

    public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

    public void Dispose() => Directory.Delete(_folder, recursive: true);
}
