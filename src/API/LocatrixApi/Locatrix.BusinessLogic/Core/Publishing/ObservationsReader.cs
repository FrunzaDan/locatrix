using System.Text.Json;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.Domain.Catalog;
using Locatrix.Domain.Observations;

namespace Locatrix.BusinessLogic.Core.Publishing;

/// <summary>Reads published observations back (derived datasets and places read their inputs this way).</summary>
public sealed class ObservationsReader(IArtifactStore store)
{
    /// <summary>
    /// Reads the observations a catalog entry points to (rows of [indicator, geo, period, value(, flag)]), from one file
    /// or, for a dataset published in parts, from every part its manifest lists (ADR-0009, 2026-12-03 amendment). Files
    /// of the current contract or of the one before are read; others throw (<see cref="PublishedFileVersion"/>).
    /// </summary>
    public IReadOnlyList<Observation> Read(DatasetInfo dataset)
    {
        ArgumentNullException.ThrowIfNull(dataset);
        using var doc = JsonDocument.Parse(ReadRequired(dataset.ObservationsPath));
        PublishedFileVersion.Check(doc.RootElement, dataset.ObservationsPath);
        if (!doc.RootElement.TryGetProperty("parts", out var parts))
        {
            return Parse(doc.RootElement);
        }

        var observations = new List<Observation>();
        foreach (var part in parts.EnumerateArray())
        {
            var partPath = part.GetProperty("path").GetString()!;
            using var partDoc = JsonDocument.Parse(ReadRequired(partPath));
            PublishedFileVersion.Check(partDoc.RootElement, partPath);
            observations.AddRange(Parse(partDoc.RootElement));
        }

        return observations;
    }

    /// <summary>
    /// Parses an observations artifact. The <c>flag</c> column is optional (ADR-0009, 2026-12-02 amendment): artifacts
    /// published before it, and datasets whose source sets no flags, have four columns.
    /// </summary>
    public static List<Observation> Parse(JsonElement artifact)
    {
        var columns = artifact.GetProperty("columns").EnumerateArray().Select(c => c.GetString()).ToList();
        if (!columns.SequenceEqual(ObservationRows.Columns) && !columns.SequenceEqual(ObservationRows.FlaggedColumns))
        {
            throw new InvalidDataException($"Unexpected observation columns: {string.Join(", ", columns)}");
        }

        return artifact.GetProperty("rows").EnumerateArray()
            .Select(r => new Observation(r[0].GetString()!, r[1].GetString()!, r[2].GetString()!, r[3].GetDouble(),
                r.GetArrayLength() > 4 && r[4].ValueKind == JsonValueKind.String ? r[4].GetString() : null))
            .ToList();
    }

    private byte[] ReadRequired(string relativePath) =>
        store.Read(relativePath) ?? throw new FileNotFoundException($"Published observations not found: {relativePath}");
}
