using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>
/// A published dataset's or overlay's version: <c>yyyyMMdd-&lt;sha8&gt;</c>, the build date and the first 8 hex digits of
/// the SHA-256 of its content (ADR-0009). Content that did not change keeps its version, date included.
/// </summary>
public static class ArtifactVersion
{
    /// <summary>The previous version when it ends with <paramref name="hash"/>; otherwise a new one dated <paramref name="buildTime"/>.</summary>
    public static string Next(string? previous, string hash, DateTimeOffset buildTime) =>
        previous?.EndsWith(hash, StringComparison.Ordinal) == true
            ? previous
            : $"{buildTime.ToString("yyyyMMdd", CultureInfo.InvariantCulture)}-{hash}";

    /// <summary>
    /// A dataset's hash: the credits and then the rows, each as compact JSON (ADR-0009; credits since the ADR-0025
    /// amendment of 2026-12-04). How the rows are split into files plays no part.
    /// </summary>
    /// <param name="items">The dataset's records as compact JSON (ADR-0083), appended when it has any; null keeps the hash it had without them.</param>
    public static string ContentHash(ArtifactCredits credits, IReadOnlyList<object?[]> rows, byte[]? items = null)
    {
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        sha.AppendData(JsonSerializer.SerializeToUtf8Bytes(credits, PublishedJson.Compact));
        sha.AppendData(JsonSerializer.SerializeToUtf8Bytes(rows, PublishedJson.Compact));
        if (items is not null)
        {
            sha.AppendData(items);
        }

        return Short(sha);
    }

    /// <summary>
    /// An overlay's hash: its GeoJSON bytes followed by its tile archive's, when it has one. The contract's number is hashed
    /// as the one versions were first made with (4): a new contract alone is no new version, so the changelog and "what's
    /// new" do not say that a layer's data changed.
    /// </summary>
    public static string OverlayHash(byte[] geoJson, byte[]? archive)
    {
        ArgumentNullException.ThrowIfNull(geoJson);
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        var head = GeoJsonHead(ContractVersion.Current);
        var hasHead = geoJson.AsSpan().StartsWith(head);
        sha.AppendData(hasHead ? GeoJsonHead(4) : []);
        sha.AppendData(geoJson.AsSpan(hasHead ? head.Length : 0));
        if (archive is not null)
        {
            sha.AppendData(archive);
        }

        return Short(sha);
    }

    private static byte[] GeoJsonHead(int contract) =>
        Encoding.UTF8.GetBytes(string.Create(CultureInfo.InvariantCulture, $$"""{"type":"FeatureCollection","schemaVersion":{{contract}},"""));

    /// <summary>A file's hash, as a manifest lists each yearly part.</summary>
    public static string FileHash(byte[] bytes) => Convert.ToHexStringLower(SHA256.HashData(bytes))[..8];

    private static string Short(IncrementalHash sha) => Convert.ToHexStringLower(sha.GetHashAndReset())[..8];
}
