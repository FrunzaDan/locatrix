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
  /** Basemaps offered in God's Eye; the first is the default. Empty = boundaries only. */
  readonly basemaps: readonly BasemapOption[];
}

export interface BasemapOption {
  readonly id: string;
  readonly label: string;
  /** MapLibre style URL. */
  readonly styleUrl: string;
  /** Optional short tip shown when the basemap is selected. */
  readonly hint?: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');
