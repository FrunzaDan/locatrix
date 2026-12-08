import { Catalog } from '../interfaces/catalog';
import { TransitFeedArtifact, TransitIndexArtifact } from '../interfaces/transit';
import { testCatalog } from './fake-data-source';

/**
 * City transit of the fictional country of `FakeDataSource` (ADR-0074): one feed, "Northtown" in North (XX1, 0–0.4° E).
 * Route 1 (bus) runs every day 08:00 Market (0.1, 0.5) → 08:10 Station (0.3, 0.5) → 08:20 Park (0.3, 0.7); route T2
 * (tram) runs on weekdays 08:05 Park → 08:15 Market, and not on 2027-01-01 (removed date).
 */
export const TEST_TRANSIT_FEED: TransitFeedArtifact = {
  schemaVersion: 4,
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
    { name: 'Market', longitude: 0.1, latitude: 0.5 },
    { name: 'Station', longitude: 0.3, latitude: 0.5 },
    { name: 'Park', longitude: 0.3, latitude: 0.7 },
  ],
  services: [
    { calendars: [{ from: '2026-12-01', to: '2027-06-30', days: 127 }], added: [], removed: [] },
    {
      calendars: [{ from: '2026-12-01', to: '2027-06-30', days: 31 }],
      added: [],
      removed: ['2027-01-01'],
    },
  ],
  trips: [
    { route: 0, service: 0, headsign: 'Park', stops: [0, 1, 2], times: [28800, 29400, 30000] },
    { route: 1, service: 1, headsign: 'Market', stops: [2, 0], times: [29100, 29700] },
  ],
};

export const TEST_TRANSIT_INDEX: TransitIndexArtifact = {
  schemaVersion: 4,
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
