using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Overlays.FloodZones;
using Locatrix.BusinessLogic.Pipeline;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>
/// When IGSU's flood areas stop being valid, read from the cached analysis (<see cref="FloodZoneAnalysis"/>, ADR-0038)
/// of the cached package: the CKAN answer and the zip are looked up in the raw cache only, so nothing is downloaded or
/// recomputed. Shared by the flood overlay and the flood-share dataset. A package or analysis that is not cached, or
/// cannot be read, throws with the reason: the pipeline then reports the validity as unknown on a published step.
/// </summary>
public sealed class FloodValidity(FloodZoneAnalysis analysis, IComputeCache? cache = null)
{
    public const string What = "The IGSU flood areas";

    public async Task<SourceValidity?> ValidUntilAsync(IRawStore raw, GeographyReference geography, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(raw);
        ArgumentNullException.ThrowIfNull(geography);
        if (cache is null)
        {
            return null;
        }

        FloodZonesFile file;
        try
        {
            file = await FloodZonesSource.LoadAsync(new CachedOnly(raw), ct);
        }
        catch (Exception ex) when (ex is InvalidOperationException or InvalidDataException or IOException or System.Text.Json.JsonException)
        {
            throw new InvalidDataException($"the IGSU package is not in the raw cache or cannot be read: {ex.Message}", ex);
        }

        if (cache.OpenRead(FloodZoneAnalysis.CacheArea, analysis.CacheKeyOf(file.Sha256, geography)) is not { } stream)
        {
            throw new InvalidDataException("the flood analysis of the cached IGSU package is not in the compute cache (data/raw/_computed)");
        }

        try
        {
            using (stream)
            {
                var validTo = FloodResultFile.Read(stream).Result.Stats.ValidTo;
                return validTo.Count == 0 ? null : new SourceValidity(DateOnly.FromDateTime(validTo.Max), What);
            }
        }
        catch (InvalidDataException ex)
        {
            throw new InvalidDataException($"the cached flood analysis cannot be read: {ex.Message}", ex);
        }
    }

    /// <summary>A raw store that answers from its cache only.</summary>
    private sealed class CachedOnly(IRawStore inner) : IRawStore
    {
        public async Task<RawFile> GetAsync(string sourceId, string url, CancellationToken ct) =>
            await inner.TryGetCachedAsync(sourceId, url, null, ct) ?? throw new InvalidOperationException($"{url} is not cached.");

        public Task<RawFile> PostJsonAsync(string sourceId, string url, string jsonBody, CancellationToken ct) =>
            throw new InvalidOperationException("No requests are made to check the validity.");

        public Task<RawFile?> TryGetCachedAsync(string sourceId, string url, string? jsonBody, CancellationToken ct) =>
            inner.TryGetCachedAsync(sourceId, url, jsonBody, ct);
    }
}
