import { AppConfig } from '../app/constants/app-config.constants';
import { basemapsAt } from './basemaps';
import { ROMANIA_CONTENT } from './country-content';

export const environment: AppConfig = {
  appName: 'Locatrix (dev)',
  /** `ng serve` serves `public/` under the language's base href (`/en/data`, `/ro/data`) without copying it. */
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  /** `/basemap/`, as in production: proxied to the basemap server by proxy.conf.mjs. */
  basemaps: basemapsAt('../basemap/'),
  /** Plural level names and dashboard indicators for Romania (not in the catalog yet). */
  countryContent: ROMANIA_CONTENT,
};
