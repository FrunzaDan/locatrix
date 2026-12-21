using System.Text.Json;
using System.Text.Json.Serialization;
using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Formats;
using Locatrix.Domain.Catalog;

namespace Locatrix.BusinessLogic.Countries.RO.Sources.Ins.Tempo;

public sealed record TempoMatrix(
    [property: JsonPropertyName("matrixName")] string MatrixName,
    [property: JsonPropertyName("ultimaActualizare")] string? LastUpdate,
    [property: JsonPropertyName("dimensionsMap")] IReadOnlyList<TempoDimension> Dimensions,
    [property: JsonPropertyName("details")] TempoDetails Details);

public sealed record TempoDimension(
    [property: JsonPropertyName("dimCode")] int Code,
    [property: JsonPropertyName("label")] string Label,
    [property: JsonPropertyName("options")] IReadOnlyList<TempoOption> Options);

public sealed record TempoOption(
    [property: JsonPropertyName("label")] string Label,
    [property: JsonPropertyName("nomItemId")] int Id,
    [property: JsonPropertyName("parentId")] int? ParentId);

public sealed record TempoDetails(
    [property: JsonPropertyName("matMaxDim")] int MaxDim,
    [property: JsonPropertyName("matUMSpec")] int UmSpec,
    [property: JsonPropertyName("matRegJ")] int RegJ);

/// <summary>
/// Client for the (undocumented) JSON service behind INS TEMPO-Online. Endpoints verified 2026-12-02:
/// GET /matrix/{code} for metadata, POST /pivot for data (CSV text). HTTP only, no CORS: server-side use only.
/// </summary>
public sealed class TempoClient(IRawStore raw)
{
    public const string SourceId = "ins-tempo";
    public const string BaseUrl = "http://statistici.insse.ro:8077/tempo-ins";

    /// <summary>
    /// The page where people open one matrix (ADR-0084): TEMPO-Online's classic interface takes the matrix code
    /// (<c>ind=</c>) and shows its query page (verified 2026-12-11 for TUR101C and INT101O; HTTP only). The newer
    /// interface on port 8077 has no link to one matrix.
    /// </summary>
    public const string TablePageUrl = "http://statistici.insse.ro/tempoins/index.jsp?page=tempo3&lang=ro&ind=";

    /// <summary>The source table of a value read from <paramref name="matrix"/>, with the page that opens it.</summary>
    public static SourceTable Table(string matrix) => new(matrix, TablePageUrl + matrix);

    /// <summary>
    /// Attempts per request when TEMPO answers HTTP 5xx (a transient 500 was seen in ~30 queries, 2026-12-03). A timeout
    /// or an empty answer is not retried: the pivot can hang for hours, and the step fails as before. Nor is a request the
    /// raw store already tried several times (<see cref="SourceUnavailableException.Attempts"/>: a GET, not a pivot).
    /// </summary>
    public const int Attempts = 3;

    /// <summary>Wait before the first retry; doubled before each later one.</summary>
    public TimeSpan RetryDelay { get; init; } = TimeSpan.FromSeconds(5);

    public async Task<TempoMatrix> GetMatrixAsync(string code, CancellationToken ct)
    {
        var file = await WithRetries(() => raw.GetAsync(SourceId, $"{BaseUrl}/matrix/{code}", ct), ct);
        try
        {
            using var stream = file.OpenRead();
            return JsonSerializer.Deserialize<TempoMatrix>(stream)
                   ?? throw new InvalidDataException($"Empty TEMPO metadata for {code}");
        }
        catch (JsonException ex)
        {
            throw new InvalidDataException($"TEMPO metadata for {code} has an unexpected shape.", ex);
        }
    }

    /// <summary>Runs a pivot query. <paramref name="selection"/> holds the selected option ids per dimension, in dimension order.</summary>
    public async Task<TempoTable> QueryAsync(string code, TempoMatrix matrix, IReadOnlyList<IReadOnlyList<int>> selection, CancellationToken ct)
    {
        if (selection.Count != matrix.Dimensions.Count)
        {
            throw new ArgumentException("One selection per dimension is required.", nameof(selection));
        }

        var encQuery = string.Join(':', selection.Select(ids => string.Join(',', ids)));
        var body = JsonSerializer.Serialize(new
        {
            language = "ro",
            encQuery,
            matCode = code,
            matMaxDim = matrix.Details.MaxDim,
            matUMSpec = matrix.Details.UmSpec,
            matRegJ = matrix.Details.RegJ,
        });

        var file = await WithRetries(() => raw.PostJsonAsync(SourceId, $"{BaseUrl}/pivot", body, ct), ct);
        return TempoTable.Parse(System.Text.Encoding.UTF8.GetString(file.ReadAllBytes()), matrix.Dimensions.Count + 1) with { RetrievedAt = file.RetrievedAt };
    }

    private async Task<RawFile> WithRetries(Func<Task<RawFile>> fetch, CancellationToken ct)
    {
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                return await fetch();
            }
            catch (SourceUnavailableException e) when (e is { StatusCode: >= 500, Attempts: 1 } && attempt < Attempts)
            {
                await Task.Delay(RetryDelay * Math.Pow(2, attempt - 1), ct);
            }
        }
    }
}

/// <summary>Pivot response: header row + rows of "dim1, dim2, …, value".</summary>
public sealed record TempoTable(IReadOnlyList<string> Header, IReadOnlyList<string[]> Rows)
{
    public DateTimeOffset RetrievedAt { get; init; }

    public static TempoTable Parse(string text, int expectedColumns)
    {
        var lines = CsvReader.Parse(text.Trim(), ',')
            .Select(r => r.Select(f => f.Trim()).ToArray())
            .Where(r => r.Length > 1)
            .ToList();
        if (lines.Count == 0)
        {
            throw new InvalidDataException("TEMPO returned an empty table.");
        }

        if (lines[0].Length != expectedColumns)
        {
            throw new InvalidDataException(
                $"TEMPO table shape changed: expected {expectedColumns} columns, got {lines[0].Length} ({string.Join(" | ", lines[0])}).");
        }

        return new TempoTable(lines[0], lines.Skip(1).ToList());
    }
}
