import type {
  PreviousTransitFeedArtifact,
  TransitFeed,
  TransitFeedArtifact,
  TransitTrip,
  TransitWay,
} from '../../interfaces/transit';
import type { ContractRead } from './contract-version';

/**
 * A city's transit file as the app uses it (ADR-0074). The file writes a trip as `[pattern, profile, service, start]`
 * (contract version 5): here each trip is an object again, sharing the stops of its pattern and the times of its profile
 * with the others, so the largest city takes a few megabytes; its way is a line of the file, decoded once, with the
 * metres of each stop along it (ADR-0111), and the letters that say which of its times are approximate (ADR-0116). A
 * file of the contract before (a feed the last build could not renew) gives the same trips. Parts that do not fit
 * together are an error, never a trip drawn wrong.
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
  const {
    patterns,
    profiles,
    trips: rows,
    shapes = [],
    timeKinds = [],
    profileTimeKinds = [],
    ...head
  } = file;
  if (!patterns || !profiles) {
    throw new Error(`${file.id}: the file has no patterns or profiles`);
  }
  const offsets = profiles.map((steps) => runningSum([0, ...steps]));
  const kinds = profiles.map((steps, f): string | undefined => {
    if (timeKinds.length === 0) {
      return undefined;
    }
    const letters = timeKinds[profileTimeKinds[f]];
    if (letters?.length !== steps.length + 1) {
      throw new Error(`${file.id}: profile ${f} and the kinds of its times do not fit`);
    }
    return /[^g]/.test(letters) ? letters : undefined;
  });
  const lines = shapes.map(pointsOf);
  const ways = patterns.map(({ stops, shape, along }): TransitWay | undefined => {
    if (shape === undefined) {
      return undefined;
    }
    if (!lines[shape] || along?.length !== stops.length) {
      throw new Error(`${file.id}: a pattern of ${stops.length} stops and its line do not fit`);
    }
    return { points: lines[shape], along: runningSum(along) };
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
      ...(kinds[f] === undefined ? {} : { timeKinds: kinds[f] }),
      ...(ways[p] ? { way: ways[p] } : {}),
    };
  });
  return { ...head, trips };
}

function runningSum(steps: readonly number[]): number[] {
  let sum = 0;
  return steps.map((step) => (sum += step));
}

/** The points of a line, written as steps of a hundred-thousandth of a degree. */
function pointsOf(steps: readonly number[]): TransitWay['points'] {
  const points: [number, number][] = [];
  let longitude = 0;
  let latitude = 0;
  for (let i = 0; i + 1 < steps.length; i += 2) {
    longitude += steps[i];
    latitude += steps[i + 1];
    points.push([longitude / 1e5, latitude / 1e5]);
  }
  return points;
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
