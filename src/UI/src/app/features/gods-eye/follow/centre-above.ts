import type { MapPosition, MapView } from '../../../shared/map/choropleth-map/map-types';

/** MapLibre's world at zoom 0, in pixels. */
const WORLD_PX = 512;

/** The centre of a map seen at `view` that puts `position` `pixels` above the middle of the screen (web Mercator). */
export function centreAbove(
  position: MapPosition,
  { zoom, bearing }: Pick<MapView, 'zoom' | 'bearing'>,
  pixels: number,
): MapPosition {
  const world = WORLD_PX * 2 ** zoom;
  const down = (bearing * Math.PI) / 180;
  const x = position[0] / 360 - (pixels * Math.sin(down)) / world;
  const y =
    Math.asinh(Math.tan((position[1] * Math.PI) / 180)) / (2 * Math.PI) -
    (pixels * Math.cos(down)) / world;
  return [x * 360, (Math.atan(Math.sinh(y * 2 * Math.PI)) * 180) / Math.PI];
}
