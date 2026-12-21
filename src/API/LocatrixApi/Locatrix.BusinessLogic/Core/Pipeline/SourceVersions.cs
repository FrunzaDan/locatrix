using System.Globalization;
using System.Text.Json;
using System.Text.RegularExpressions;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Build;

namespace Locatrix.BusinessLogic.Core.Pipeline;

/// <summary>
/// Turns the requests a step made (<see cref="RawRequestLog"/>) into the sources' own "last modified" dates (ADR-0034):
/// what <c>build --changed</c> later compares with the live sources. Requests covered by a source's metadata (a CKAN
/// package's resource files, a TEMPO matrix's pivot queries) and files that cannot change (<see cref="IsPinned"/>) add
/// nothing; requests nothing can date are counted.
/// </summary>
public static partial class SourceVersions
{
    private const int MaxExamples = 5;

    /// <summary>The step's sources, or null when it made no request.</summary>
    public static StepSources? From(IReadOnlyList<RawRequest> requests)
    {
        ArgumentNullException.ThrowIfNull(requests);
        if (requests.Count == 0)
        {
            return null;
        }

        var versions = new List<SourceVersion>();
        var coveredUrls = new HashSet<string>(StringComparer.Ordinal);
        var coveredMatrices = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var pending = new List<RawRequest>();
        foreach (var request in requests)
        {
            var kind = KindOf(request.Url, request.Body);
            if (kind is null)
            {
                pending.Add(request);
                continue;
            }

            var marker = ReadMarker(kind, request.File, out var covers);
            coveredUrls.UnionWith(covers);
            if (kind == SourceKinds.Tempo)
            {
                coveredMatrices.Add(IdOf(kind, request.Url));
            }

            versions.Add(new SourceVersion(kind, IdOf(kind, request.Url), request.Url, marker));
        }

        var unprobed = new List<string>();
        foreach (var request in pending)
        {
            if (coveredUrls.Contains(request.Url) || (request.Body is null && IsPinned(request.Url)) || (request.Body is not null && TempoMatrixOfQuery(request.Body) is { } code && coveredMatrices.Contains(code)))
            {
                continue;
            }

            if (request.Body is null && request.File.LastModified is { } lastModified)
            {
                versions.Add(new SourceVersion(SourceKinds.Http, request.Url, request.Url, lastModified));
            }
            else
            {
                unprobed.Add(request.Url);
            }
        }

        var distinctUnprobed = unprobed.Distinct(StringComparer.Ordinal).ToList();
        return new StepSources(
            versions.DistinctBy(v => (v.Kind, v.Url)).ToList(),
            distinctUnprobed.Count,
            distinctUnprobed.Take(MaxExamples).ToList());
    }

    /// <summary>
    /// Whether a URL names a file of a GitHub repository at one commit (its full 40-digit hash, not a branch or a tag):
    /// the commit's hash is made from its files, so the URL never serves other bytes and has nothing to check.
    /// </summary>
    public static bool IsPinned(string url) => PinnedGitHubUrl().IsMatch(url);

    /// <summary>The kind of source a request's answer can date by itself; null for files and queries.</summary>
    public static string? KindOf(string url, string? body)
    {
        ArgumentNullException.ThrowIfNull(url);
        if (body is not null)
        {
            return null;
        }

        if (url.Contains("/api/3/action/package_show", StringComparison.Ordinal))
        {
            return SourceKinds.Ckan;
        }

        if (url.Contains("/api/3/action/package_search", StringComparison.Ordinal))
        {
            return SourceKinds.CkanSearch;
        }

        if (TempoMatrixUrl().IsMatch(url))
        {
            return SourceKinds.Tempo;
        }

        return EurostatDataUrl().IsMatch(url) ? SourceKinds.Eurostat : null;
    }

    /// <summary>A short name for the source: the CKAN package id, the TEMPO matrix or Eurostat dataset code, else the URL.</summary>
    public static string IdOf(string kind, string url)
    {
        ArgumentNullException.ThrowIfNull(url);
        switch (kind)
        {
            case SourceKinds.Ckan:
                var uri = new Uri(url);
                var id = System.Web.HttpUtility.ParseQueryString(uri.Query)["id"];
                return id is null ? url : $"{uri.Host}:{id}";
            case SourceKinds.Tempo:
                return TempoMatrixUrl().Match(url).Groups["code"].Value;
            case SourceKinds.Eurostat:
                return EurostatDataUrl().Match(url).Groups["code"].Value;
            default:
                return url;
        }
    }

    /// <summary>The date in a metadata answer of <paramref name="kind"/>; null when the answer has none or cannot be read.</summary>
    public static string? MarkerOf(string kind, ReadOnlySpan<byte> json) => Marker(kind, json, out _);

    private static string? ReadMarker(string kind, RawFile file, out IReadOnlyCollection<string> covers)
    {
        covers = [];
        try
        {
            return Marker(kind, File.ReadAllBytes(file.Path), out covers);
        }
        catch (IOException)
        {
            return null;
        }
    }

    private static string? Marker(string kind, ReadOnlySpan<byte> json, out IReadOnlyCollection<string> covers)
    {
        covers = [];
        JsonDocument document;
        try
        {
            var reader = new Utf8JsonReader(json);
            if (!JsonDocument.TryParseValue(ref reader, out var parsed))
            {
                return null;
            }

            document = parsed;
        }
        catch (JsonException)
        {
            return null;
        }

        using (document)
        {
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return null;
            }

            switch (kind)
            {
                case SourceKinds.Ckan:
                    if (!root.TryGetProperty("result", out var package) || package.ValueKind != JsonValueKind.Object)
                    {
                        return null;
                    }

                    covers = ResourceUrls([package]);
                    return Text(package, "metadata_modified");
                case SourceKinds.CkanSearch:
                    if (!root.TryGetProperty("result", out var result) || !result.TryGetProperty("results", out var results)
                        || results.ValueKind != JsonValueKind.Array)
                    {
                        return null;
                    }

                    var packages = results.EnumerateArray().ToList();
                    covers = ResourceUrls(packages);
                    var latest = packages.Select(p => Text(p, "metadata_modified")).Where(m => m is not null).Max(StringComparer.Ordinal);
                    var count = result.TryGetProperty("count", out var n) && n.TryGetInt32(out var c) ? c : packages.Count;
                    return string.Create(CultureInfo.InvariantCulture, $"{count} packages, latest {latest ?? "undated"}");
                case SourceKinds.Tempo:
                    return Text(root, "ultimaActualizare");
                case SourceKinds.Eurostat:
                    return Text(root, "updated");
                default:
                    return null;
            }
        }
    }

    private static string? Text(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()
            : null;

    private static HashSet<string> ResourceUrls(IEnumerable<JsonElement> packages) =>
        packages
            .Where(p => p.ValueKind == JsonValueKind.Object && p.TryGetProperty("resources", out var r) && r.ValueKind == JsonValueKind.Array)
            .SelectMany(p => p.GetProperty("resources").EnumerateArray())
            .Select(r => Text(r, "url"))
            .OfType<string>()
            .ToHashSet(StringComparer.Ordinal);

    /// <summary>The matrix code (<c>matCode</c>) of a TEMPO pivot query body.</summary>
    public static string? TempoMatrixOfQuery(string body)
    {
        try
        {
            using var document = JsonDocument.Parse(body);
            return Text(document.RootElement, "matCode");
        }
        catch (JsonException)
        {
            return null;
        }
    }

    [GeneratedRegex(@"^https://(raw\.githubusercontent\.com/[^/?#]+/[^/?#]+|github\.com/[^/?#]+/[^/?#]+/raw)/[0-9a-f]{40}/[^?#]+$")]
    private static partial Regex PinnedGitHubUrl();

    [GeneratedRegex(@"/tempo-ins/matrix/(?<code>[A-Za-z0-9_]+)$")]
    private static partial Regex TempoMatrixUrl();

    [GeneratedRegex(@"^https://ec\.europa\.eu/eurostat/api/dissemination/statistics/1\.0/data/(?<code>[A-Za-z0-9_$]+)(\?|$)")]
    private static partial Regex EurostatDataUrl();
}
