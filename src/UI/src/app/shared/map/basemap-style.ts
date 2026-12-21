import { Flavor, layers, namedFlavor } from '@protomaps/basemaps';
import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import {
  BasemapFlavor,
  BasemapSource,
  SelfHostedBasemap,
} from '../../core/config/app-config.constants';
import { ColorTheme } from '../../core/theme/palette';

/** What the map draws under the data: a style URL, a built style, or nothing (boundaries only). */
export type BasemapStyle = string | StyleSpecification | null;

/** Source id of the self-hosted archive in the built style. */
export const BASEMAP_SOURCE = 'basemap';

/** Default archive name, as written by `Locatrix.Cli basemap`. */
export const DEFAULT_ARCHIVE = 'basemap.pmtiles';

/** Absolute URLs of a self-hosted basemap's files. `glyphs` keeps MapLibre's `{fontstack}`/`{range}` placeholders. */
export interface SelfHostedUrls {
  readonly archive: string;
  readonly glyphs: string;
  readonly sprite: string;
  /** One glyph range, fetched to check the fonts are there. */
  readonly glyphSample: string;
}

/**
 * Resolves the configured folder against the page (relative URLs work on any host that serves the app and the
 * basemap together). Placeholders are appended after resolution because `URL` would percent-encode the braces.
 */
export function selfHostedUrls(source: SelfHostedBasemap, documentBase: string): SelfHostedUrls {
  if (!source.baseUrl.trim()) {
    throw new Error('A self-hosted basemap needs a baseUrl.');
  }
  const folder = new URL(
    source.baseUrl.endsWith('/') ? source.baseUrl : `${source.baseUrl}/`,
    documentBase,
  ).href;
  const archive = source.archive ?? DEFAULT_ARCHIVE;
  if (archive.includes('/') || !archive.endsWith('.pmtiles')) {
    throw new Error(`Basemap archive must be a .pmtiles file name in baseUrl, not "${archive}".`);
  }
  return {
    archive: new URL(archive, folder).href,
    glyphs: `${folder}fonts/{fontstack}/{range}.pbf`,
    sprite: `${folder}sprites/v4/${source.flavor}`,
    glyphSample: `${folder}fonts/Noto%20Sans%20Regular/0-255.pbf`,
  };
}

/**
 * Map credits for a self-hosted basemap: OpenStreetMap (ODbL; the tiles are a Produced Work), Protomaps (whose
 * build and style these are, with our additions), and ESA WorldCover (CC BY 4.0) when the flavor draws landcover.
 */
export function basemapAttribution(flavor: Flavor): string {
  const parts = [
    '<a href="https://github.com/protomaps/basemaps">Protomaps</a>',
    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  ];
  if (flavor.landcover) {
    parts.push('landcover <a href="https://esa-worldcover.org">ESA WorldCover</a> (CC BY 4.0)');
  }
  return parts.join(' · ');
}

/** Zoom from which buildings are extruded; the archive's zoom 15 holds every building with its height. */
export const BUILDINGS_3D_MIN_ZOOM = 14;

/**
 * The MapLibre style of a self-hosted basemap: the `@protomaps/basemaps` layers of the flavor (BSD-3 code, CC0
 * design), reading the archive through the `pmtiles://` protocol. Labels in `source.labelLanguage`, else in
 * `language` (the build's, ADR-0026), each falling back to the local name. With `buildings3d`, buildings become
 * `fill-extrusion` from zoom 14 (height and base from the tiles' `height`/`min_height`, rising over one zoom).
 */
export function selfHostedStyle(
  source: SelfHostedBasemap,
  urls: SelfHostedUrls,
  language = 'en',
): StyleSpecification {
  const named = namedFlavor(source.flavor);
  // Past the archive's edge there is only the background: in the land's colour, not the flavor's grey, which reads as
  // a part of the page that failed to load.
  const flavor: Flavor = { ...named, background: named.earth };
  let styleLayers = layers(BASEMAP_SOURCE, flavor, {
    lang: source.labelLanguage ?? language,
  }) as LayerSpecification[];
  if (source.buildings3d) {
    styleLayers = withBuildings3d(styleLayers, flavor);
  }
  return {
    version: 8,
    glyphs: urls.glyphs,
    sprite: urls.sprite,
    sources: {
      [BASEMAP_SOURCE]: {
        type: 'vector',
        url: `pmtiles://${urls.archive}`,
        attribution: basemapAttribution(flavor),
      },
    },
    layers: styleLayers,
  };
}

/** Flat buildings below {@link BUILDINGS_3D_MIN_ZOOM}, extruded from there (inserted where the flat layer was). */
export function withBuildings3d(
  styleLayers: LayerSpecification[],
  flavor: Flavor,
): LayerSpecification[] {
  const index = styleLayers.findIndex((l) => l.id === 'buildings');
  if (index < 0) {
    return styleLayers;
  }
  const flat = { ...styleLayers[index], maxzoom: BUILDINGS_3D_MIN_ZOOM } as LayerSpecification;
  const extruded: LayerSpecification = {
    id: 'buildings_3d',
    type: 'fill-extrusion',
    source: BASEMAP_SOURCE,
    'source-layer': 'buildings',
    minzoom: BUILDINGS_3D_MIN_ZOOM,
    filter: ['in', ['get', 'kind'], ['literal', ['building', 'building_part']]],
    paint: {
      'fill-extrusion-color': flavor.buildings,
      'fill-extrusion-height': [
        'interpolate',
        ['linear'],
        ['zoom'],
        BUILDINGS_3D_MIN_ZOOM,
        0,
        BUILDINGS_3D_MIN_ZOOM + 1,
        ['coalesce', ['get', 'height'], 0],
      ],
      'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
      'fill-extrusion-opacity': 0.85,
    },
  };
  return [...styleLayers.slice(0, index), flat, extruded, ...styleLayers.slice(index + 1)];
}

/**
 * The dark counterpart of each `@protomaps/basemaps` flavor (D12): the detailed light map turns `dark`, the plain white
 * and grey ones turn `black` (the same minimal map, dark); dark flavors stay.
 */
export const DARK_FLAVOR: Readonly<Record<BasemapFlavor, BasemapFlavor>> = {
  light: 'dark',
  white: 'black',
  grayscale: 'black',
  dark: 'dark',
  black: 'black',
};

/**
 * A basemap source as drawn in `theme`: in dark, a self-hosted archive with its flavor's dark counterpart (same
 * archive, fonts and folder; another sprite). A style URL (the public fallback) stays as it is: its host offers no
 * dark style we vouch for.
 */
export function themedSource(source: BasemapSource, theme: ColorTheme): BasemapSource {
  if (theme === 'light' || source.kind !== 'pmtiles') {
    return source;
  }
  const flavor = DARK_FLAVOR[source.flavor];
  return flavor === source.flavor ? source : { ...source, flavor };
}

/** Checks that a source can be drawn; resolves to the style, or rejects with the reason. */
export type BasemapProbe = (source: BasemapSource) => Promise<Exclude<BasemapStyle, null>>;

/** The source that was drawn, or why each one was skipped. */
export interface ResolvedBasemap {
  readonly style: BasemapStyle;
  /** Index in the option's sources, or -1 for boundaries only. */
  readonly sourceIndex: number;
  readonly skipped: readonly string[];
}

/** Tries the sources in order and returns the first that loads; none → boundaries only (style null). */
export async function resolveBasemap(
  sources: readonly BasemapSource[],
  probe: BasemapProbe,
): Promise<ResolvedBasemap> {
  const skipped: string[] = [];
  for (const [i, source] of sources.entries()) {
    try {
      return { style: await probe(source), sourceIndex: i, skipped };
    } catch (error) {
      skipped.push(
        `${describeSource(source)}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  return { style: null, sourceIndex: -1, skipped };
}

export function describeSource(source: BasemapSource): string {
  return source.kind === 'pmtiles'
    ? `${source.baseUrl}${source.archive ?? DEFAULT_ARCHIVE} (${source.flavor})`
    : source.url;
}
