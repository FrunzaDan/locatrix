using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Abstractions;
namespace Locatrix.BusinessLogic.Sources.Ckan;

public sealed record CkanPackage(
    [property: JsonPropertyName("name")] string Name,
    [property: JsonPropertyName("title")] string Title,
    [property: JsonPropertyName("license_id")] string? LicenseId,
    [property: JsonPropertyName("metadata_modified")] string? MetadataModified,
    [property: JsonPropertyName("resources")] IReadOnlyList<CkanResource> Resources);

public sealed record CkanResource(
    [property: JsonPropertyName("name")] string? Name,
    [property: JsonPropertyName("format")] string? Format,
    [property: JsonPropertyName("url")] string Url,
    [property: JsonPropertyName("last_modified")] string? LastModified,
    [property: JsonPropertyName("description")] string? Description = null);

/// <summary>
/// Minimal client for the CKAN Action API v3, used by data.gov.ro and HDX (data.humdata.org).
/// Responses go through <see cref="IRawStore"/> so API metadata is cached and reproducible as well.
/// </summary>
public sealed class CkanClient(IRawStore raw, string sourceId, string baseUrl)
{
    public async Task<CkanPackage> PackageShowAsync(string id, CancellationToken ct)
    {
        var file = await raw.GetAsync(sourceId, $"{baseUrl}/api/3/action/package_show?id={Uri.EscapeDataString(id)}", ct);
        return Unwrap<CkanPackage>(file);
    }

    public async Task<IReadOnlyList<CkanPackage>> PackageSearchAsync(string query, string? filterQuery, int rows, CancellationToken ct)
    {
        var url = $"{baseUrl}/api/3/action/package_search?q={Uri.EscapeDataString(query)}&rows={rows}";
        if (filterQuery is not null)
        {
            url += "&fq=" + Uri.EscapeDataString(filterQuery);
        }

        var file = await raw.GetAsync(sourceId, url, ct);
        return Unwrap<SearchResult>(file).Results;
    }

    private static T Unwrap<T>(RawFile file)
    {
        using var stream = file.OpenRead();
        var envelope = JsonSerializer.Deserialize<Envelope<T>>(stream)
            ?? throw new InvalidDataException($"Empty CKAN response: {file.Url}");
        if (!envelope.Success || envelope.Result is null)
        {
            throw new InvalidDataException($"CKAN call failed: {file.Url}");
        }

        return envelope.Result;
    }

    private sealed record Envelope<T>(
        [property: JsonPropertyName("success")] bool Success,
        [property: JsonPropertyName("result")] T? Result);

    private sealed record SearchResult(
        [property: JsonPropertyName("count")] int Count,
        [property: JsonPropertyName("results")] IReadOnlyList<CkanPackage> Results);
}
