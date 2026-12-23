/**
 * City stops on the map (ADR-0116): rings, so that they are not taken for the vehicles' discs, in a neutral grey, as a
 * stop has no value and no mode's colour of its own. It is the grey of `MAP_INK` that is the same in both themes: the
 * basemap is light in the dark theme too, and the light ink of that theme would be lost on it. Drawn from close in only:
 * whole cities of them hide the map.
 */
import type {
  OverlayCollection,
  OverlayFeature,
  OverlayValue,
} from '../../../../interfaces/catalog';
import type { TransitFeed } from '../../../../interfaces/transit';
import { MAP_INK } from '../../../../core/theme/palette';
import { FeatureIcons, thingIcon } from '../../../../shared/indicators/thing-icons';
import type { MapFeatureLayer } from '../../../../shared/map/choropleth-map/map-types';
import { modeIcons } from '../transit-map';
import { linesByStop, stopRef } from './stop-board';

/** Map layer ids of the city stops (no catalog overlay has them). */
export const TRANSIT_STOPS_LAYER = 'transit-stops';
export const TRANSIT_STOP_CHOSEN_LAYER = 'transit-stop-chosen';

/**
 * The zoom stops are drawn from. In the centre of the largest city (4,300 stops) a wide window has about 320 of them
 * there, a third touching another; a zoom further out it has 1,000, two thirds touching.
 */
export const STOPS_ZOOM = 14;
/** Where their icons start to grow in: shown from about 15, where most have room. */
const STOPS_ICON_ZOOM = 14.25;
/** The zoom a stop found by its name or a link is shown at, or closer. */
export const STOP_ZOOM = 16;

const STOP_HINT = $localize`:Map tooltip of a bus or tram stop, what a click does@@cityStop.map.hint:Choose it for its scheduled departures`;

function describeStop(p: Readonly<Record<string, OverlayValue>>): readonly string[] {
  return [
    $localize`:Map tooltip of a bus or tram stop; LINES are the names of the lines that stop there, separated by commas@@cityStop.map.lines:Lines: ${p['lines']}:lines:`,
    String(p['city'] ?? ''),
    STOP_HINT,
  ];
}

/**
 * What a stop is a picture of: its one mode; several that share an icon (buses and trolleybuses) as one of them; else
 * nothing, a plain ring.
 */
export function stopKind(modes: readonly string[]): string {
  const icons = new Set(modes.map(thingIcon));
  return icons.size === 1 ? modes[0] : 'several';
}

/** The stop's name with its platform, when the feed gives one. */
export function stopTitle({ name, platform }: TransitFeed['stops'][number]): string {
  return platform === undefined
    ? name
    : $localize`:A stop's name with its platform, as in "North Station, platform 2"@@cityStop.name.platform:${name}:stop:, platform ${platform}:platform:`;
}

function stopFeature(feed: TransitFeed, city: string, stop: number): OverlayFeature[] {
  const s = feed.stops[stop];
  if (s.id === undefined) {
    return [];
  }
  const id = stopRef(feed.id, s.id);
  const lines = linesByStop(feed)[stop];
  return [
    {
      type: 'Feature',
      id,
      properties: {
        id,
        name: stopTitle(s),
        kind: stopKind([...new Set(lines.map((l) => l.mode))]),
        lines: lines.map((l) => l.name).join(', '),
        city,
      },
      geometry: { type: 'Point', coordinates: [s.longitude, s.latitude] },
    },
  ];
}

/** Every stop of the feeds that a link can name (an older file's cannot: it does not say which times are approximate). */
export function stopPoints(
  feeds: readonly { readonly feed: TransitFeed; readonly name: string }[],
): OverlayCollection {
  return {
    type: 'FeatureCollection',
    features: feeds.flatMap(({ feed, name }) =>
      feed.stops.flatMap((_, stop) => stopFeature(feed, name, stop)),
    ),
  };
}

export function stopIcons(modes: readonly string[]): FeatureIcons {
  const icons = modeIcons(modes);
  return typeof icons === 'string' ? icons : { ...icons, property: 'kind' };
}

export function stopsLayer(data: OverlayCollection, icon: FeatureIcons): MapFeatureLayer {
  return {
    id: TRANSIT_STOPS_LAYER,
    kind: 'point',
    data,
    color: MAP_INK.hatch,
    outlined: true,
    icon,
    iconZoom: STOPS_ICON_ZOOM,
    // The two poles of a street would be one "2" at almost every zoom; the card lists the other one.
    group: false,
    describe: describeStop,
  };
}

/** The stop whose card is open: a full disc, at every zoom. */
export function chosenStopLayer(
  feed: TransitFeed,
  city: string,
  stop: number,
  icon: FeatureIcons,
): MapFeatureLayer {
  return {
    id: TRANSIT_STOP_CHOSEN_LAYER,
    kind: 'point',
    data: { type: 'FeatureCollection', features: stopFeature(feed, city, stop) },
    color: MAP_INK.hatch,
    icon,
    iconZoom: 0,
    group: false,
    describe: describeStop,
  };
}
