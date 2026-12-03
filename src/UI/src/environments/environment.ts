import { AppConfig } from '../app/constants/app-config.constants';
import { basemapsAt } from './basemaps';

/** Production configuration. No secrets: the app only reads public, static data artifacts. */
export const environment: AppConfig = {
  appName: 'Locatrix',
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  /**
   * Self-hosted basemap folder, here next to the app. Another host: its absolute URL, e.g.
   * 'https://tiles.example.org/locatrix/' (needs CORS and Range/206, ADR-0019). Missing → public styles, then none.
   */
  basemaps: basemapsAt('basemap/'),
};
