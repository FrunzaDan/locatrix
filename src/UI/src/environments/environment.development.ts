import { AppConfig } from '../app/core/config/app-config.constants';
import { basemapsAt } from './basemaps';
import { PLACE_ALIASES } from './place-aliases';

export const environment: AppConfig = {
  appName: 'Clar (dev)',
  /** `ng serve` serves `public/` under the language's base href (`/en/data`, `/ro/data`) without copying it. */
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  /** `/basemap/`, as in production: proxied to the basemap server by proxy.conf.mjs. */
  basemaps: basemapsAt('../basemap/'),
  placeAliases: PLACE_ALIASES,
};
