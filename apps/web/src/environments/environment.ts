import { AppConfig } from '../app/core/config/app-config';

/** Production configuration. No secrets: the app only reads public, static data artifacts. */
export const environment: AppConfig = {
  appName: 'Locatrix',
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  basemapStyleUrl: 'https://tiles.openfreemap.org/styles/positron',
};
