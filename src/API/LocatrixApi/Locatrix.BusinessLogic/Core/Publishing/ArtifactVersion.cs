using System.Buffers;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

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

    /// <summary>Rows go to the hash in pieces of about this many bytes, so a large dataset is never held as one JSON text.</summary>
    private const int HashPiece = 64 * 1024;

    /// <summary>
    /// A dataset's hash: the credits and then the rows, each as compact JSON (ADR-0009; credits since the ADR-0025
    /// amendment of 2026-12-04). How the rows are split into files plays no part.
    /// </summary>
    /// <param name="observations">In the order of <see cref="ObservationRows.Deduplicate"/>.</param>
    /// <param name="items">The dataset's records as compact JSON (ADR-0083), appended when it has any; null keeps the hash it had without them.</param>
    public static string ContentHash(ArtifactCredits credits, IReadOnlyList<Observation> observations, byte[]? items = null)
    {
        ArgumentNullException.ThrowIfNull(observations);
        using var sha = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        sha.AppendData(JsonSerializer.SerializeToUtf8Bytes(credits, PublishedJson.Compact));
        AppendRows(sha, observations);
        if (items is not null)
        {
            sha.AppendData(items);
        }

        return Short(sha);
    }

    /// <summary>
    /// Adds the observations as one JSON list of rows, <c>[indicator, geo, period, value]</c>, each with its flag or null
    /// after the value when any has one. These bytes are the versions: another number or text format is a new version of
    /// every dataset.
    /// </summary>
    private static void AppendRows(IncrementalHash sha, IReadOnlyList<Observation> observations)
    {
        var flagged = ObservationRows.HasFlags(observations);
        var buffer = new ArrayBufferWriter<byte>(2 * HashPiece);
        using var writer = new Utf8JsonWriter(buffer, new JsonWriterOptions { Encoder = PublishedJson.Compact.Encoder });
        writer.WriteStartArray();
        foreach (var o in observations)
        {
            writer.WriteStartArray();
            writer.WriteStringValue(o.IndicatorId);
            writer.WriteStringValue(o.GeoId);
            writer.WriteStringValue(o.Period);
            writer.WriteNumberValue(o.Value);
            if (flagged)
            {
                writer.WriteStringValue(o.Flag);
            }

            writer.WriteEndArray();
            if (writer.BytesPending >= HashPiece)
            {
                Flush();
            }
        }

        writer.WriteEndArray();
        Flush();

        void Flush()
        {
            writer.Flush();
            sha.AppendData(buffer.WrittenSpan);
            buffer.ResetWrittenCount();
        }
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
