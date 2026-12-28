import { AppConfig } from '../app/core/config/app-config.constants';
import { basemapsAt } from './basemaps';
import { PLACE_ALIASES } from './place-aliases';

/** Production configuration. No secrets: the app only reads public, static data artifacts. */
export const environment: AppConfig = {
  appName: 'Clar',
  /**
   * The published data, served once for every language (ADR-0026): each language's build lives in its own folder
   * (`<app root>/en/`, `<app root>/ro/`, the page's base href), so `../data` is `<app root>/data/` from both, on any
   * host and under any path.
   */
  dataBaseUrl: '../data',
  defaultCountry: 'RO',
  /**
   * Self-hosted basemap folder, here next to the app (`<app root>/basemap/`, shared by the languages like the data).
   * Another host: its absolute URL, e.g. 'https://tiles.example.org/locatrix/' (needs CORS and Range/206, ADR-0019).
   * Missing → public styles, then none.
   */
  basemaps: basemapsAt('../basemap/'),
  placeAliases: PLACE_ALIASES,
};
