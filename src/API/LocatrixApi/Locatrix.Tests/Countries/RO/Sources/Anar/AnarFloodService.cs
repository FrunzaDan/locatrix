using System.Collections.Concurrent;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Countries.RO.Sources.Anar;

namespace Locatrix.Tests.Countries.RO.Sources.Anar;

/// <summary>The flood service with areas 1 to <paramref name="count"/>; a page with the area <paramref name="broken"/> gets an error, as the real one gives.</summary>
internal sealed partial class AnarFloodService(int count, int broken, int unread = 0) : IRawStore, IDisposable
{
    public static readonly byte[] ServerError = Encoding.UTF8.GetBytes("""{"error":{"code":500,"message":"Error performing query operation","details":[]}}""");

    private readonly string _folder = Directory.CreateTempSubdirectory("locatrix-floods-test-").FullName;
    private readonly ConcurrentDictionary<string, string> _files = new(StringComparer.Ordinal);

    /// <summary>Areas with a shape of their own (the JSON of a feature, by id); the others are one small triangle, a rain flood of once in 10 years.</summary>
    public Dictionary<int, string> Features { get; } = [];

    /// <summary>The number of the areas with climate change.</summary>
    public int Climate { get; set; } = 2;

    /// <summary>The largest longitude of the box of the area without a shape.</summary>
    public double BoxEast { get; set; } = 21.3;

    public async Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct)
    {
        var path = _files.GetOrAdd(url, _ => Path.Combine(_folder, Guid.NewGuid().ToString("N")));
        var answer = Answer(url);
        await File.WriteAllBytesAsync(path, answer, ct);
        var file = new RawFile(url, path, Convert.ToHexStringLower(SHA256.HashData(answer)), DateTimeOffset.UnixEpoch, false);
        RawRequestLog.Current?.Add(new RawRequest(sourceId, url, null, file));
        return file;
    }

    public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) => throw new NotSupportedException();

    public void Dispose() => Directory.Delete(_folder, recursive: true);

    private byte[] Answer(string url)
    {
        if (url == AnarFloodZones.IdsUrl)
        {
            return Encoding.UTF8.GetBytes($$"""{"objectIds":[{{string.Join(',', Enumerable.Range(1, count))}}]}""");
        }

        if (url == AnarFloodZones.ClimateIdsUrl)
        {
            return Encoding.UTF8.GetBytes($$"""{"objectIds":[{{string.Join(',', Enumerable.Range(1001, Climate))}}]}""");
        }

        if (url == AnarFloodZones.CountUrl)
        {
            return Encoding.UTF8.GetBytes($$"""{"count":{{count + Climate + unread}}}""");
        }

        if (url.Contains("returnExtentOnly", StringComparison.Ordinal))
        {
            return Encoding.UTF8.GetBytes(string.Create(CultureInfo.InvariantCulture, $$$"""{"extent":{"xmin":21.2,"ymin":45.7,"xmax":{{{BoxEast}}},"ymax":45.8}}"""));
        }

        var ids = Ids().Match(url).Groups["ids"].Value.Split(',').Select(i => int.Parse(i, CultureInfo.InvariantCulture)).ToList();
        var facts = url.Contains("returnGeometry=false", StringComparison.Ordinal);
        return ids.Contains(broken) && !facts
            ? ServerError
            : Encoding.UTF8.GetBytes($$"""{"features":[{{string.Join(',', ids.Select(i => Features.GetValueOrDefault(i) ?? Feature(i, facts)))}}]}""");
    }

    private static string Feature(int id, bool facts) => $$"""
        {"attributes":{"nzHazardAreaS.OBJECTID":{{id}},"nzHazardAreaS.toh_hazardCategory":"flood","nzHazardAreaS.toh_specificHazardType_code":"Inundații pluviale",
        "nzHazardAreaS.loo_qtLikelihood_probOfO":10,"nzHazardAreaS.beginLifespanVersion":1778811260000}{{(facts ? "" : ""","geometry":{"rings":[[[25,45],[25,45.01],[25.01,45.01],[25,45]]]}""")}}}
        """;

    [GeneratedRegex(@"objectIds=(?<ids>[\d,]+)", RegexOptions.CultureInvariant | RegexOptions.ExplicitCapture)]
    private static partial Regex Ids();
}
