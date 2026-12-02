import { AppConfig } from '../app/constants/app-config.constants';

/** Production configuration. No secrets: the app only reads public, static data artifacts. */
export const environment: AppConfig = {
  appName: 'Locatrix',
  dataBaseUrl: 'data',
  defaultCountry: 'RO',
  basemapStyleUrl: 'https://tiles.openfreemap.org/styles/positron',
  basemaps: [
    { id: 'light', label: 'Light', styleUrl: 'https://tiles.openfreemap.org/styles/positron' },
    {
      id: 'detailed',
      label: 'Detailed',
      styleUrl: 'https://tiles.openfreemap.org/styles/liberty',
      hint: 'Zoom in past street level and tilt the map (right-drag or Ctrl+drag) to see 3D buildings.',
    },
  ],
};
