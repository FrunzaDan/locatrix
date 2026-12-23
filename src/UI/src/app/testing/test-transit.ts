import { Catalog } from '../interfaces/catalog';
import { TransitFeed, TransitFeedArtifact, TransitIndexArtifact } from '../interfaces/transit';
import { readTransitFeed } from '../core/data/transit-feed';
import { testCatalog } from './fake-data-source';

/**
 * City transit of the fictional country of `FakeDataSource` (ADR-0074): one feed, "Northtown" in North (XX1, 0–0.4° E).
 * Route 1 (bus) runs every day 08:00 Market (0.1, 0.5) → 08:10 Station (0.3, 0.5) → 08:20 Park (0.3, 0.7); route T2
 * (tram) runs on weekdays 08:05 Park → 08:15 Market, and not on 2027-01-01 (removed date).
 */
export const TEST_TRANSIT_HEAD: Omit<
  TransitFeedArtifact,
  'patterns' | 'profiles' | 'trips' | 'shapes' | 'timeKinds' | 'profileTimeKinds'
> = {
  schemaVersion: 5,
  version: '20261207-00000000',
  id: 'gtfs-xx-northtown',
  name: 'Northtown · NT',
  sourceId: 'src',
  timeZone: 'Europe/Bucharest',
  validFrom: '2026-12-01',
  validTo: '2027-06-30',
  routes: [
    { name: '1', mode: 'bus' },
    { name: 'T2', mode: 'tram', color: '#C62828' },
  ],
  stops: [
    { name: 'Market', longitude: 0.1, latitude: 0.5, id: 'm/1' },
    { name: 'Station', longitude: 0.3, latitude: 0.5, id: 's' },
    { name: 'Park', longitude: 0.3, latitude: 0.7, id: 'p' },
  ],
  services: [
    { calendars: [{ from: '2026-12-01', to: '2027-06-30', days: 127 }], added: [], removed: [] },
    {
      calendars: [{ from: '2026-12-01', to: '2027-06-30', days: 31 }],
      added: [],
      removed: ['2027-01-01'],
    },
  ],
};

/** The feed's file: its trips packed as the contract writes them. */
export const TEST_TRANSIT_FILE: TransitFeedArtifact = {
  ...TEST_TRANSIT_HEAD,
  patterns: [
    { route: 0, headsign: 'Park', stops: [0, 1, 2] },
    { route: 1, headsign: 'Market', stops: [2, 0] },
  ],
  profiles: [[600, 600], [600]],
  trips: [
    [0, 0, 0, 28800],
    [1, 1, 1, 29100],
  ],
};

/**
 * The same with a published route for the bus: from Market east and north round a corner, down a street to Station and
 * back up it to Park.
 */
export const TEST_ROUTED_FILE: TransitFeedArtifact = {
  ...TEST_TRANSIT_FILE,
  shapes: [[10000, 50000, 10000, 0, 0, 10000, 10000, 0, 0, -10000, 0, 20000]],
  patterns: [
    { ...TEST_TRANSIT_FILE.patterns[0], shape: 0, along: [0, 44477, 22239] },
    TEST_TRANSIT_FILE.patterns[1],
  ],
};

/** The same feed as the data source gives it. */
export const TEST_TRANSIT_FEED: TransitFeed = readTransitFeed(TEST_TRANSIT_FILE, 'current');

export const TEST_TRANSIT_INDEX: TransitIndexArtifact = {
  schemaVersion: 5,
  version: '20261207-00000000',
  countryCode: 'XX',
  timeZone: 'Europe/Bucharest',
  feeds: [
    {
      id: TEST_TRANSIT_FEED.id,
      name: TEST_TRANSIT_FEED.name,
      sourceId: 'src',
      path: 'transit/XX/gtfs-xx-northtown.json',
      bbox: [0.1, 0.5, 0.3, 0.7],
      validFrom: TEST_TRANSIT_FEED.validFrom,
      validTo: TEST_TRANSIT_FEED.validTo,
      stops: 3,
      trips: 2,
      modes: ['bus', 'tram'],
    },
  ],
};

/** The fake catalog with `transit/XX/index.json` published (and the timetable, so trains and transit share a clock). */
export function transitCatalog(): Catalog {
  const catalog = testCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({
      ...c,
      timetable: 'timetables/XX.json',
      transit: 'transit/XX/index.json',
    })),
  };
}
