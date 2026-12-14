using Locatrix.BusinessLogic.Core.Abstractions;
using Locatrix.BusinessLogic.Core.Countries;
using Locatrix.BusinessLogic.Core.Pipeline;
using Locatrix.Domain.Geography;
using NetTopologySuite.Geometries;

namespace Locatrix.BusinessLogic.Core.Geography;

/// <summary>
/// Finds the lowest-level place (the municipality) of point overlays and datasets that do not come from OpenStreetMap
/// (earthquakes, fires, stations, transit stops) with a <see cref="LowestLevelLocator"/> over the country's
/// full-resolution polygons (<see cref="ICountryPack.LowestLevelPolygons"/>). Loaded once per build and country, and
/// shared by the builders (ADR-0013, 2026-12-04 amendment).
/// </summary>
public sealed class LowestLevelPlacing(IEnumerable<ICountryPack> packs) : IDisposable
{
    private readonly IReadOnlyList<ICountryPack> packs = [.. packs];
    private readonly SemaphoreSlim gate = new(1, 1);

    /// <summary>
    /// The locator per country (<see cref="RunMemo{T}"/>, keyed by the geography's edition), with the polygon requests of
    /// the step that built it. Let go with the other shared results once the run is past the derived datasets
    /// (<see cref="RunMemo.LetGoAll"/>): a later step (the timetable stops) builds it again from the same files.
    /// </summary>
    private readonly Dictionary<string, RunMemo<Located>> memos = new(StringComparer.Ordinal);

    /// <summary>The locator over the polygons of the geography's country (its pack is found by the geography's code).</summary>
    public async Task<LowestLevelLocator> LocatorAsync(GeographyReference geography, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(geography);
        RunMemo<Located> memo;
        await gate.WaitAsync(ct);
        try
        {
            if (!memos.TryGetValue(geography.CountryCode, out memo!))
            {
                memos[geography.CountryCode] = memo = new RunMemo<Located>();
            }
        }
        finally
        {
            gate.Release();
        }

        var built = false;
        var located = await memo.GetAsync(geography.Edition, new IssueLog(), async (_, token) =>
        {
            built = true;
            var source = CountryPacks.LowestLevelPolygonsOf(CountryPacks.Of(packs, geography.CountryCode));
            var mark = RawRequestLog.Current?.Count ?? 0;
            var issues = new IssueLog();
            var polygons = await source.LoadAsync(geography, issues, token);
            if (issues.HasErrors)
            {
                throw new InvalidDataException("UAT polygons could not be loaded: " + string.Join("; ", issues.Issues.Select(i => i.Message)));
            }

            return new Located(new LowestLevelLocator(polygons, geography), RawRequestLog.Current?.Since(mark) ?? []);
        }, ct);

        if (!built)
        {
            // The polygon requests were made by the step that built the locator: this step's fingerprint needs them too (ADR-0038).
            RawRequestLog.Current?.AddShared(located.Requests);
        }

        return located.Locator;
    }

    /// <summary>
    /// Adds <c>municipality</c> ("Municipiul Cluj-Napoca, Cluj") and <c>uat</c> to a feature's properties when the point
    /// lies in a lowest-level place; a point in none gets neither (and stays on the map). Returns whether it was located.
    /// </summary>
    public static bool AddPlace(Dictionary<string, object?> properties, LowestLevelLocator locator, Point point, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(properties);
        ArgumentNullException.ThrowIfNull(locator);
        if (locator.Find(point) is not { } place)
        {
            return false;
        }

        properties["municipality"] = Label(place, geography);
        properties["uat"] = place.Id;
        return true;
    }

    /// <summary>"Municipiul Cluj-Napoca, Cluj": a place and its parent.</summary>
    public static string Label(GeoEntity place, GeographyReference geography)
    {
        ArgumentNullException.ThrowIfNull(place);
        ArgumentNullException.ThrowIfNull(geography);
        var parent = place.ParentId is { } id ? geography.Matcher.ById(id)?.Name : null;
        return parent is null ? place.Name : $"{place.Name}, {parent}";
    }

    /// <summary>The info issue naming how many points lie outside every lowest-level polygon; none when all are inside.</summary>
    public static void ReportOutside(IssueLog issues, int outside, int total, string what, string? url = null)
    {
        ArgumentNullException.ThrowIfNull(issues);
        issues.Info("geo.outside",
            $"{outside} of {total} {what} lie outside every UAT polygon (abroad or at sea): they stay on the map, with no UAT or municipality.", url);
    }

    public void Dispose()
    {
        gate.Dispose();
        foreach (var memo in memos.Values)
        {
            memo.Dispose();
        }
    }

    private sealed record Located(LowestLevelLocator Locator, IReadOnlyList<RawRequest> Requests);
}
