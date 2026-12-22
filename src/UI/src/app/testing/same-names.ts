import { of } from 'rxjs';
import { FakeDataSource } from './fake-data-source';

/**
 * Testland whose two regions are both called "Alba", one in East and one in West: every list that names them has to say
 * which is which. The ids and values stay those of the source.
 */
export function withSameNames<T extends FakeDataSource>(source: T): T {
  source.geography = (countryCode) =>
    of({
      countryCode,
      edition: 'test',
      source: 'test',
      entities: [
        { id: 'XX', countryCode, name: 'Testland', level: 'country' },
        { id: 'E', countryCode, name: 'East', level: 'nuts2', parentId: 'XX' },
        { id: 'W', countryCode, name: 'West', level: 'nuts2', parentId: 'XX' },
        { id: 'XX1', countryCode, name: 'Alba', level: 'nuts3', parentId: 'E' },
        { id: 'XX2', countryCode, name: 'Alba', level: 'nuts3', parentId: 'W' },
      ],
    });
  return source;
}
