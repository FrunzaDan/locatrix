import { AppConfig } from '../app/core/config/app-config.constants';
import { basemapsAt } from './basemaps';

export const environment: AppConfig = {
  appName: 'Locatrix (dev)',
  /** `ng serve` serves `public/` under the language's base href (`/en/data`, `/ro/data`) without copying it. */
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  /** `/basemap/`, as in production: proxied to the basemap server by proxy.conf.mjs. */
  basemaps: basemapsAt('../basemap/'),
};
