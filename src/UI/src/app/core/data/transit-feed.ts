import type {
  PreviousTransitFeedArtifact,
  TransitFeed,
  TransitFeedArtifact,
  TransitTrip,
} from '../../interfaces/transit';
import type { ContractRead } from './contract-version';

/**
 * A city's transit file as the app uses it (ADR-0074). The file writes a trip as `[pattern, profile, service, start]`
 * (contract version 5): here each trip is an object again, sharing the stops of its pattern and the times of its profile
 * with the others, so the largest city takes a few megabytes. A file of the contract before (a feed the last build could
 * not renew) gives the same trips. Parts that do not fit together are an error, never a trip drawn wrong.
 */
export function readTransitFeed(
  file: TransitFeedArtifact | PreviousTransitFeedArtifact,
  read: ContractRead,
): TransitFeed {
  return read === 'previous'
    ? fromPrevious(file as PreviousTransitFeedArtifact)
    : expand(file as TransitFeedArtifact);
}

function expand(file: TransitFeedArtifact): TransitFeed {
  const { patterns, profiles, trips: rows, ...head } = file;
  if (!patterns || !profiles) {
    throw new Error(`${file.id}: the file has no patterns or profiles`);
  }
  const offsets = profiles.map((steps) => {
    let sum = 0;
    return [0, ...steps.map((step) => (sum += step))];
  });
  const trips = rows.map(([p, f, service, start]): TransitTrip => {
    const pattern = patterns[p];
    if (!pattern || offsets[f]?.length !== pattern.stops.length || !file.services[service]) {
      throw new Error(
        `${file.id}: a trip's pattern ${p}, profile ${f} and service ${service} do not fit`,
      );
    }
    return {
      route: pattern.route,
      service,
      ...(pattern.headsign === undefined ? {} : { headsign: pattern.headsign }),
      stops: pattern.stops,
      start,
      offsets: offsets[f],
    };
  });
  return { ...head, trips };
}

function fromPrevious(file: PreviousTransitFeedArtifact): TransitFeed {
  return {
    ...file,
    trips: file.trips.map(({ times, ...trip }) => ({
      ...trip,
      start: times[0],
      offsets: times.map((time) => time - times[0]),
    })),
  };
}
