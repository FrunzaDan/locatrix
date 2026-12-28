import { InjectionToken } from '@angular/core';

/** Environment-driven configuration. Components must read country/data settings from here, never hard-code them. */
export interface AppConfig {
  readonly appName: string;
  /** Base URL of the published data artifacts (catalog.json, geo/, datasets/). */
  readonly dataBaseUrl: string;
  /** ISO code of the country shown by default. */
  readonly defaultCountry: string;
  /**
   * Basemaps offered in God's Eye; the first is the default and the one Explore uses. Empty = boundaries only.
   * Each lists its sources in order of preference (ADR-0019).
   */
  readonly basemaps: readonly BasemapOption[];
  /**
   * Other names readers search a place by, by place id: its name in another language ("Bucharest"). Only the searches
   * read them; a place is always shown by its published name.
   */
  readonly placeAliases?: Readonly<Record<string, readonly string[]>>;
  // The country's own content (dashboard, level words, examples) is published data (`content/<CC>.json`, ADR-0063),
  // read by `ContentStore`: nothing here names a dataset, an indicator or a level.
}

export interface BasemapOption {
  readonly id: string;
  readonly label: string;
  /**
   * Tried in order: the first that answers is drawn; when none does the map shows boundaries only. Typically the
   * self-hosted archive first and a public style as the fallback.
   */
  readonly sources: readonly BasemapSource[];
  /** Optional short tip shown when the basemap is selected. */
  readonly hint?: string;
  /**
   * God's Eye opens with this basemap when the link names none (owner, 2026-12-16); without one marked it opens with
   * the first. The other maps (place, Explore, embeds) always draw the first.
   */
  readonly godsEyeDefault?: boolean;
}

export type BasemapSource = SelfHostedBasemap | StyleUrlBasemap;

/**
 * A basemap served as static files (ADR-0019): one PMTiles archive plus the fonts and sprites of its style, as
 * written by `Locatrix.Cli basemap`. Moving it to another host is a change of `baseUrl` only; a host on another
 * origin must allow CORS (including the `Range` request header) and answer Range requests with 206.
 */
export interface SelfHostedBasemap {
  readonly kind: 'pmtiles';
  /** Folder of the archive, `fonts/` and `sprites/`: relative to the app (`basemap/`) or absolute. */
  readonly baseUrl: string;
  /** Archive file in that folder (default `basemap.pmtiles`). */
  readonly archive?: string;
  /** Protomaps style flavor: colours of the layers (and of the sprite). */
  readonly flavor: BasemapFlavor;
  /** Extrudes buildings by their height from zoom 14 (the archive must go to zoom 15). */
  readonly buildings3d?: boolean;
  /**
   * Label language (OSM `name:<lang>`, falling back to the local name). Default: the build's language (`en`, `ro`;
   * ADR-0019, ADR-0026); set it only to pin one language for every build.
   */
  readonly labelLanguage?: string;
}

export type BasemapFlavor = 'light' | 'white' | 'grayscale' | 'dark' | 'black';

/** A complete MapLibre style hosted elsewhere (e.g. OpenFreeMap: no SLA, risk R-06). */
export interface StyleUrlBasemap {
  readonly kind: 'style';
  readonly url: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG');
