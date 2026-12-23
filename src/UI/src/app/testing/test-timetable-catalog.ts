import { Catalog } from '../interfaces/catalog';
import { testCatalog } from './fake-data-source';

/** The fake catalog with `timetables/XX.json` published (ADR-0051) and, with `tracks`, its tracks (ADR-0110). */
export function timetableCatalog(tracks = false): Catalog {
  const catalog = testCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({
      ...c,
      timetable: 'timetables/XX.json',
      ...(tracks ? { timetableTracks: 'timetables/XX.tracks.json' } : {}),
    })),
  };
}
