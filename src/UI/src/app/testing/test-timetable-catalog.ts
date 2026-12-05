import { Catalog } from '../interfaces/catalog';
import { testCatalog } from './fake-data-source';

/** The fake catalog with `timetables/XX.json` published (ADR-0051). */
export function timetableCatalog(): Catalog {
  const catalog = testCatalog();
  return {
    ...catalog,
    countries: catalog.countries.map((c) => ({ ...c, timetable: 'timetables/XX.json' })),
  };
}
