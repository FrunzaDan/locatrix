import { OverlayCollection, OverlayGeometry, OverlayValue } from '../../../interfaces/catalog';
import { BoundaryCollection } from '../../../interfaces/geography';

/**
 * The map's public types: what a page passes to `lx-choropleth-map` and what it gets back. Re-exported by
 * `choropleth-map.component.ts`, which pages import.
 */

/** Outline-only boundaries drawn above the fill (e.g. county borders over municipalities). Not interactive. */
export interface MapOverlay {
  /** The polygons, or a PMTiles archive of them (ADR-0016 amendment). */
  readonly boundaries: BoundaryCollection | MapTileSource;
  readonly color: string;
  readonly width: number;
  readonly attribution?: string;
}

/**
 * Points, lines or polygons drawn above the fill (stations, rivers, protected areas). Points and lines (ADR-0045) can
 * be clicked; every feature describes itself in the hover tooltip.
 */
export interface MapFeatureLayer {
  readonly id: string;
  /** Drawn as circles, lines (ADR-0045; width from `sizeBy`, else fixed) or filled areas with an outline. */
  readonly kind: OverlayGeometry;
  /** The features, or a PMTiles archive of them (ADR-0016). */
  readonly data: OverlayCollection | MapTileSource;
  /**
   * Colour of every feature; per value of a category property (other values get `fallback`); or by classes of a
   * numeric property: `colors[i]` from `breaks[i - 1]` (inclusive) up, `fallback` where the value is missing; or by
   * rated bands of a numeric property: the first band whose `upTo` the value does not exceed (the last has none),
   * drawn with its colour and radius; worse bands (higher `rank`) draw on top.
   */
  readonly color:
    | string
    | {
        readonly property: string;
        readonly colors: Readonly<Record<string, string>>;
        readonly fallback: string;
      }
    | {
        readonly property: string;
        readonly breaks: readonly number[];
        readonly colors: readonly string[];
        readonly fallback: string;
      }
    | {
        readonly property: string;
        readonly bands: readonly MapBand[];
        readonly fallback: string;
      };
  /** Point radius or line width from a numeric property, linear over `domain`. */
  readonly sizeBy?: { readonly property: string; readonly domain: readonly [number, number] };
  /** Polygons that tile the land (grid cells): drawn more opaque and without outlines, so they read as one surface. */
  readonly solid?: boolean;
  /**
   * Only the features whose `property` starts with `prefix` are drawn: one year of an overlay by year (ADR-0045), on
   * GeoJSON and tiled layers alike.
   */
  readonly filter?: { readonly property: string; readonly prefix: string };
  /** Points: a numeric property (0–1) that sets each point's opacity (a live layer's age, ADR-0050). */
  readonly opacityBy?: string;
  /** Points: drawn as rings (a faint fill inside a full outline in the colour), a shape of their own (ADR-0050). */
  readonly outlined?: boolean;
  readonly attribution?: string;
  /** Tooltip lines below the feature name. */
  readonly describe: (properties: Readonly<Record<string, OverlayValue>>) => readonly string[];
  /** Lines drawn dashed: straight links that are not a drawn route (ADR-0051, scheduled trains). */
  readonly dashed?: boolean;
  /** Its features show a tooltip but open no card (ADR-0051: the page lists them in its own table). */
  readonly noCard?: boolean;
}

/** A PMTiles archive (absolute URL) and the name of its one vector layer. */
export interface MapTileSource {
  readonly url: string;
  readonly layer: string;
}

/**
 * Boundaries read from a PMTiles archive (ADR-0016, 2026-12-02 amendment): features carry `id` (promoted for
 * feature-state) and `name`. `ids` lists every place in the archive, so values can be set before its tiles load.
 */
export interface MapTileBoundaries extends MapTileSource {
  readonly ids: readonly string[];
}

/** The filled places: a GeoJSON collection or a tile archive. */
export type MapBoundaries = BoundaryCollection | MapTileBoundaries;

/** Whether boundaries come from vector tiles rather than a GeoJSON collection. */
export function isTiled(
  boundaries: BoundaryCollection | MapTileSource,
): boundaries is MapTileSource {
  return 'url' in boundaries;
}

export interface MapBand {
  readonly upTo: number | null;
  readonly color: string;
  readonly radius: number;
  readonly rank: number;
}

export interface MapFeatureRef {
  readonly layerId: string;
  readonly featureId: string;
}

/**
 * A feature picked on the map: its reference and the properties the map drew it with, so a tiled layer's feature
 * (whose GeoJSON is never downloaded) can still show its card.
 */
export interface MapFeaturePick extends MapFeatureRef {
  readonly properties: Readonly<Record<string, OverlayValue>>;
  /**
   * A point feature's [lng, lat] as the map drew it (wave A: "Points nearby" from a point of a tiled layer, whose GeoJSON
   * is never downloaded); absent for lines and areas.
   */
  readonly position?: MapPosition;
}

/** Camera position, as reported by `viewChanged` and accepted by `initialView`. */
export interface MapView {
  readonly center: readonly [number, number];
  readonly zoom: number;
  readonly pitch: number;
  readonly bearing: number;
}

/**
 * What the camera shows, as [west, south, east, north] in degrees (rounded like `MapView`), reported by
 * `boundsChanged` after every move (wave A: counts "in view" on God's Eye).
 */
export type MapBounds = readonly [number, number, number, number];

/** A position on the map as [longitude, latitude], rounded to 5 decimals (about a metre). */
export type MapPosition = readonly [number, number];

export interface FitPadding {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
