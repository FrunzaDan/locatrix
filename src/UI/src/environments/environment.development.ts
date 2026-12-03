import { AppConfig } from '../app/constants/app-config.constants';
import { basemapsAt } from './basemaps';

export const environment: AppConfig = {
  appName: 'Locatrix (dev)',
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  /** Same origin as the app (dev: proxied to the basemap server by proxy.conf.json). */
  basemaps: basemapsAt('basemap/'),
};
