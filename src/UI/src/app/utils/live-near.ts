import { byNewest, LiveEvent } from './live-feed';

/** The dossier's "Around here now" radius (ADR-0050): events within this distance of the selected place. */
export const NEAR_KM = 100;

const EARTH_RADIUS_KM = 6371.0088;
const rad = (deg: number): number => (deg * Math.PI) / 180;

/** Great-circle distance in kilometres (haversine). */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = rad(lat2 - lat1);
  const dLng = rad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Distance from a point to a [west, south, east, north] box: 0 inside, else to the box's nearest point. */
export function distanceToBoxKm(
  lat: number,
  lng: number,
  box: readonly [number, number, number, number],
): number {
  const [west, south, east, north] = box;
  const nearestLng = Math.min(Math.max(lng, west), east);
  const nearestLat = Math.min(Math.max(lat, south), north);
  return nearestLng === lng && nearestLat === lat
    ? 0
    : distanceKm(lat, lng, nearestLat, nearestLng);
}

/** An event near a place, with its distance from the place's box (0 = inside it). */
export interface NearEvent {
  readonly event: LiveEvent;
  readonly km: number;
}

/** The events within `km` of a place's box, newest first. */
export function eventsNear(
  events: readonly LiveEvent[],
  box: readonly [number, number, number, number],
  km = NEAR_KM,
): NearEvent[] {
  return byNewest(events)
    .map((event) => ({ event, km: distanceToBoxKm(event.lat, event.lng, box) }))
    .filter((e) => e.km <= km);
}
