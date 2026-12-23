using Locatrix.Domain.Transit;

namespace Locatrix.BusinessLogic.Sources.Gtfs;

/// <summary>One trip of a route, as read from the feed.</summary>
/// <param name="Route">Index into the feed's routes.</param>
/// <param name="Service">Index into the feed's services.</param>
/// <param name="Headsign">Where it is bound, as the vehicle shows it; null when the feed gives none.</param>
/// <param name="Stops">Indexes into the feed's stops, in order (at least two).</param>
/// <param name="Times">
/// One time per stop, seconds from midnight of the service date: the departure, the arrival at the last stop; never
/// decreasing.
/// </param>
/// <param name="Way">The feed's own line it runs along (ADR-0111); null when there is none that fits.</param>
public sealed record TransitTrip(int Route, int Service, string? Headsign, IReadOnlyList<int> Stops, IReadOnlyList<int> Times, TransitWay? Way = null);

/// <summary>The trips of a feed as its file writes them (contract version 5): what they repeat is written once.</summary>
/// <param name="Patterns">See <see cref="TransitFeedArtifact.Patterns"/>; numbered as the trips first use them.</param>
/// <param name="Profiles">See <see cref="TransitFeedArtifact.Profiles"/>; numbered as the trips first use them.</param>
/// <param name="Trips">See <see cref="TransitFeedArtifact.Trips"/>; in the order of the trips read.</param>
public sealed record PackedTrips(IReadOnlyList<TransitPattern> Patterns, IReadOnlyList<int[]> Profiles, IReadOnlyList<int[]> Trips);

/// <summary>Writes trips as patterns and profiles, and reads them back: exactly the same trips in the same order.</summary>
public static class TransitTrips
{
    public static PackedTrips Pack(IReadOnlyList<TransitTrip> trips)
    {
        ArgumentNullException.ThrowIfNull(trips);
        var patterns = new List<TransitPattern>();
        var profiles = new List<int[]>();
        var patternIndex = new Dictionary<(int Route, string? Headsign, string Stops, int? Shape, string Along), int>();
        var profileIndex = new Dictionary<string, int>(StringComparer.Ordinal);
        var rows = new List<int[]>(trips.Count);
        foreach (var trip in trips)
        {
            if (trip.Stops.Count == 0 || trip.Stops.Count != trip.Times.Count)
            {
                throw new InvalidDataException($"A trip has {trip.Stops.Count} stops and {trip.Times.Count} times.");
            }

            var patternKey = (trip.Route, trip.Headsign, string.Join(',', trip.Stops), trip.Way?.Shape, string.Join(',', trip.Way?.Along ?? []));
            if (!patternIndex.TryGetValue(patternKey, out var pattern))
            {
                patternIndex[patternKey] = pattern = patterns.Count;
                patterns.Add(new TransitPattern(trip.Route, trip.Headsign, trip.Stops, trip.Way?.Shape, trip.Way?.Along));
            }

            var steps = new int[trip.Times.Count - 1];
            for (var i = 0; i < steps.Length; i++)
            {
                steps[i] = trip.Times[i + 1] - trip.Times[i];
            }

            var profileKey = string.Join(',', steps);
            if (!profileIndex.TryGetValue(profileKey, out var profile))
            {
                profileIndex[profileKey] = profile = profiles.Count;
                profiles.Add(steps);
            }

            rows.Add([pattern, profile, trip.Service, trip.Times[0]]);
        }

        return new PackedTrips(patterns, profiles, rows);
    }

    /// <summary>The trips of a feed's file, each with its stops and times; a file whose parts do not fit together throws.</summary>
    public static IReadOnlyList<TransitTrip> Expand(TransitFeedArtifact feed)
    {
        ArgumentNullException.ThrowIfNull(feed);
        return [.. feed.Trips.Select(row =>
        {
            var pattern = feed.Patterns[row[0]];
            var steps = feed.Profiles[row[1]];
            if (steps.Length != pattern.Stops.Count - 1)
            {
                throw new InvalidDataException($"{feed.Id}: a trip of {pattern.Stops.Count} stops has {steps.Length} times between them.");
            }

            var times = new int[pattern.Stops.Count];
            times[0] = row[3];
            for (var i = 0; i < steps.Length; i++)
            {
                times[i + 1] = times[i] + steps[i];
            }

            return new TransitTrip(pattern.Route, row[2], pattern.Headsign, pattern.Stops, times,
                pattern is { Shape: { } shape, Along: { } along } ? new TransitWay(shape, along) : null);
        })];
    }
}
