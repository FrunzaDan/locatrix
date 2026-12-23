import { effect, Signal } from '@angular/core';
import { LngLat, Map as MapLibreMap, MercatorCoordinate } from 'maplibre-gl';

/** Two maps that move together (Explore's swipe map, ADR-0080; Compare's places side by side): the link and its lifetime. */

/**
 * How two linked maps move: `same`, one camera for both; `relative`, each keeps its own place and they move by the same
 * amount on screen.
 */
export type CameraLink = 'same' | 'relative';

/** The part of a MapLibre map that two linked cameras use. */
export type CameraMap = Pick<
  MapLibreMap,
  'on' | 'off' | 'getCenter' | 'getZoom' | 'getBearing' | 'getPitch' | 'jumpTo'
>;

/** A camera position, unrounded. */
interface Camera {
  readonly center: LngLat;
  readonly zoom: number;
  readonly bearing: number;
  readonly pitch: number;
}

function cameraOf(map: CameraMap): Camera {
  return {
    center: map.getCenter(),
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
  };
}

/**
 * Two maps that move together: every move of either (drag, zoom, rotate, tilt, a flight) is copied to the other at once,
 * unrounded, and a copy does not echo back (the copy's own `move` is ignored while it is made). `same`: the follower
 * takes the leader's camera at once, so the two drawings stay aligned to the pixel. `relative`: nobody moves at first;
 * where each map is then is its home, and every copy is reckoned from the homes, so moving back brings both back.
 * Returns the unlink.
 */
export function linkCameras(
  leader: CameraMap,
  follower: CameraMap,
  mode: CameraLink = 'same',
): () => void {
  const home = new Map([leader, follower].map((map) => [map, cameraOf(map)]));
  let copying = false;
  const copy = (from: CameraMap, to: CameraMap) => () => {
    if (copying) {
      return;
    }
    copying = true;
    try {
      const camera = cameraOf(from);
      to.jumpTo(mode === 'relative' ? movedAlike(camera, home.get(from)!, home.get(to)!) : camera);
    } finally {
      copying = false;
    }
  };
  const leaderMoved = copy(leader, follower);
  const followerMoved = copy(follower, leader);
  leader.on('move', leaderMoved);
  follower.on('move', followerMoved);
  if (mode === 'same') {
    leaderMoved();
  }
  return () => {
    leader.off('move', leaderMoved);
    follower.off('move', followerMoved);
  };
}

/** Where a map with home `to` goes when one with home `from` is at `camera`: as many pixels and zoom levels from home. */
function movedAlike(camera: Camera, from: Camera, to: Camera): Camera {
  const [at, start, end] = [camera, from, to].map((c) => MercatorCoordinate.fromLngLat(c.center));
  const scale = 2 ** (from.zoom - to.zoom);
  return {
    ...camera,
    center: new MercatorCoordinate(
      end.x + (at.x - start.x) * scale,
      end.y + (at.y - start.y) * scale,
    ).toLngLat(),
    zoom: to.zoom + camera.zoom - from.zoom,
  };
}

/**
 * Links `mine` to the partner's map once both exist (`created` signals), `mine` being the follower; unlinks when either,
 * or the mode, changes or goes (the component's effect is destroyed with it). Call in an injection context.
 */
export function followPartner(
  mine: Signal<MapLibreMap | null>,
  partner: () => MapLibreMap | null | undefined,
  mode: () => CameraLink = () => 'same',
): void {
  effect((onCleanup) => {
    const own = mine();
    const theirs = partner();
    if (own && theirs && own !== theirs) {
      onCleanup(linkCameras(theirs, own, mode()));
    }
  });
}
