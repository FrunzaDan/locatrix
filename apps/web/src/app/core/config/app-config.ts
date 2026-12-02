import { InjectionToken } from '@angular/core';

/** Environment-driven configuration. Components must read country/data settings from here, never hard-code them. */
export interface AppConfig {
  readonly appName: string;
  /** Base URL of the published data artifacts (catalog.json, geo/, datasets/). */
  readonly dataBaseUrl: string;
  /** ISO code of the country shown by default. */
  readonly defaultCountry: string;
  /** MapLibre style URL for the basemap, or null to render boundaries only. */
  readonly basemapStyleUrl: string | null;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');
