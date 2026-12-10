import { effect, Signal } from '@angular/core';
import { Map as MapLibreMap } from 'maplibre-gl';

/** Two maps with one camera (Explore's swipe map, ADR-0080): the link and its lifetime. */

/** The part of a MapLibre map that two linked cameras use. */
export type CameraMap = Pick<
  MapLibreMap,
  'on' | 'off' | 'getCenter' | 'getZoom' | 'getBearing' | 'getPitch' | 'jumpTo'
>;

/**
 * Two maps with one camera (Explore's swipe map, ADR-0080): every move of either (drag, zoom, rotate, tilt, a flight)
 * is copied to the other at once, unrounded, so the two drawings stay aligned to the pixel. A copy does not echo back
 * (the copy's own `move` is ignored while it is made). `follower` takes `leader`'s camera at once. Returns the unlink.
 */
export function linkCameras(leader: CameraMap, follower: CameraMap): () => void {
  let copying = false;
  const copy = (from: CameraMap, to: CameraMap) => () => {
    if (copying) {
      return;
    }
    copying = true;
    try {
      to.jumpTo({
        center: from.getCenter(),
        zoom: from.getZoom(),
        bearing: from.getBearing(),
        pitch: from.getPitch(),
      });
    } finally {
      copying = false;
    }
  };
  const leaderMoved = copy(leader, follower);
  const followerMoved = copy(follower, leader);
  leader.on('move', leaderMoved);
  follower.on('move', followerMoved);
  leaderMoved();
  return () => {
    leader.off('move', leaderMoved);
    follower.off('move', followerMoved);
  };
}

/**
 * Links `mine` to the partner's map once both exist (`created` signals), so `mine` takes the partner's camera; unlinks
 * when either changes or goes (the component's effect is destroyed with it). Call in an injection context.
 */
export function followPartner(
  mine: Signal<MapLibreMap | null>,
  partner: () => MapLibreMap | null | undefined,
): void {
  effect((onCleanup) => {
    const own = mine();
    const theirs = partner();
    if (own && theirs && own !== theirs) {
      onCleanup(linkCameras(theirs, own));
    }
  });
}
