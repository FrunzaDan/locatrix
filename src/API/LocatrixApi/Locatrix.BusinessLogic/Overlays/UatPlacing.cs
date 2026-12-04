using Locatrix.BusinessLogic.Abstractions;
using Locatrix.BusinessLogic.Countries.RO;
using Locatrix.BusinessLogic.Geography;
using Locatrix.BusinessLogic.Pipeline;
using Locatrix.Domain.Build;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Overlays;

/// <summary>
/// Finds the UAT of the point overlays that do not come from OpenStreetMap (earthquakes, stations), with the same
/// <see cref="UatLocator"/> the OSM layers use, over ANCPI's full-resolution polygons. Loaded once per build and
/// shared by the overlays (ADR-0013, 2026-12-04 amendment).
/// </summary>
public sealed class UatPlacing(UatBoundaryBuilder uats) : IDisposable
{
    private readonly SemaphoreSlim gate = new(1, 1);
    private (string Edition, UatLocator Locator, IReadOnlyList<RawRequest> Requests)? cached;

    public async Task<UatLocator> LocatorAsync(GeographyReference geography, CancellationToken ct)
    {
        await gate.WaitAsync(ct);
        try
        {
            if (cached is { } hit && hit.Edition == geography.Edition)
            {
                // The polygon requests were made by the step that filled the cache: this step's fingerprint needs them too (ADR-0038).
                RawRequestLog.Current?.AddShared(hit.Requests);
                return hit.Locator;
            }

            var mark = RawRequestLog.Current?.Count ?? 0;
            var issues = new IssueLog();
            var polygons = await uats.LoadAsync(geography, issues, ct);
            if (issues.HasErrors)
            {
                throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", issues.Issues.Select(i => i.Message)));
            }

            var locator = new UatLocator(polygons, geography);
            cached = (geography.Edition, locator, RawRequestLog.Current?.Since(mark) ?? []);
            return locator;
        }
        finally
        {
            gate.Release();
        }
    }

    /// <summary>
    /// Adds <c>municipality</c> ("Municipiul Cluj-Napoca, Cluj") and <c>uat</c> to a feature's properties when the point
    /// lies in a UAT; a point in none gets neither (and stays on the map). Returns whether it was located.
    /// </summary>
    public static bool AddPlace(Dictionary<string, object?> properties, UatLocator locator, Point point, GeographyReference geography)
    {
        if (locator.Find(point) is not { } uat)
        {
            return false;
        }

        properties["municipality"] = OsmLayers.Municipality(uat, geography);
        properties["uat"] = uat.Id;
        return true;
    }

    /// <summary>The info issue naming how many points lie outside every UAT; none when all are inside.</summary>
    public static void ReportOutside(IssueLog issues, int outside, int total, string what, string? url = null)
    {
        issues.Info("geo.outside",
            $"{outside} of {total} {what} lie outside every UAT polygon (abroad or at sea): they stay on the map, with no UAT or municipality.", url);
    }

    public void Dispose() => gate.Dispose();
}
