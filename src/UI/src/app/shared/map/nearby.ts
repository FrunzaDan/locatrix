import { OverlayCollection, OverlayFeature, OverlayInfo } from '../../interfaces/catalog';
import { distanceToBoxKm } from '../live/live-near';
import { IconName } from '../../core/config/icons.constants';
import { explainOverlay, featureIcon, overlayFeatureIcons } from '../indicators/thing-icons';
import { overlayValueText } from './overlay-format';
import { FeatureTest } from './overlay-kinds';

/**
 * "Points nearby" (wave 17, owner question 7): the points of map overlays within a few kilometres of a place's bounding
 * box, nearest first, by straight-line (great-circle) distance, never by road. Worked out in the browser from overlay
 * files already loaded; tiled overlays are never downloaded as GeoJSON, so they are named as not listed.
 */

/** The radii the reader chooses from, in kilometres. */
export const NEARBY_RADII_KM: readonly number[] = [5, 10, 25, 50, 100];
export const DEFAULT_NEARBY_KM = 10;
/** Points listed per layer before "Show more", and how many more each press adds. */
export const NEARBY_FIRST = 10;
export const NEARBY_MORE = 50;

/** A place's [west, south, east, north]; a point is a box of zero size ({@link pointBox}). */
export type Box = readonly [number, number, number, number];

/** The box of zero size at a point, to measure from a point the same way as from a place. */
export function pointBox(position: readonly [number, number]): Box {
  return [position[0], position[1], position[0], position[1]];
}

/**
 * One overlay as the nearby list reads it. God's Eye passes its layer panel's entries as they are (only the active
 * ones are listed, in the year the map shows); the place page passes the files it loaded on request.
 */
export interface NearbyLayerInput {
  readonly info: OverlayInfo;
  readonly active: boolean;
  /** The loaded file, or why there is none yet; undefined before it was asked for. */
  readonly state: OverlayCollection | 'loading' | 'failed' | undefined;
  /** The year shown for an overlay by year (ADR-0045); null lists every feature. */
  readonly year: string | null;
  /** Kinds switched off in the layer's legend (`overlay-kinds.ts`): not listed, as the map does not draw them. */
  readonly hidden?: readonly string[];
}

/** One point of an overlay near a place. */
export interface NearbyPoint {
  readonly id: string;
  readonly name: string;
  /** Straight-line distance from the place's box (or the point) in kilometres; 0 inside it. */
  readonly km: number;
  /** The point's category (its colour property's label) and, for an overlay by year, its date; null without. */
  readonly detail: string | null;
}

/** The points of one layer within the radius, and those it could not place. */
export interface NearbyResult {
  readonly points: readonly NearbyPoint[];
  /** Features without a usable point position (reported, never guessed). */
  readonly unplaced: number;
}

/** Whether the overlay's features can be listed by distance: points whose GeoJSON the app reads (not tiles). */
export function isListable(info: OverlayInfo): boolean {
  return info.geometry === 'point' && !info.tiles;
}

/** A point feature's [lng, lat]; null for any other geometry or coordinates that are not finite numbers. */
export function pointPosition(feature: OverlayFeature): readonly [number, number] | null {
  if (feature.geometry.type !== 'Point' || !Array.isArray(feature.geometry.coordinates)) {
    return null;
  }
  const [lng, lat] = feature.geometry.coordinates as unknown[];
  return typeof lng === 'number' &&
    typeof lat === 'number' &&
    Number.isFinite(lng) &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
    ? [lng, lat]
    : null;
}

/**
 * The features within `km` of the box, nearest first (ties by name, then id, so the order never depends on the file's).
 * `drawn` keeps only what the map shows (its year, ADR-0045; its kinds not switched off). `excludeId` leaves one feature
 * out (the selected one, in its own layer's list).
 */
export function pointsNear(
  info: OverlayInfo,
  collection: OverlayCollection,
  box: Box,
  km: number,
  drawn?: FeatureTest,
  excludeId?: string,
): NearbyResult {
  const points: NearbyPoint[] = [];
  let unplaced = 0;
  for (const feature of collection.features) {
    if (
      (drawn && !drawn(feature)) ||
      (excludeId !== undefined && feature.properties.id === excludeId)
    ) {
      continue;
    }
    const position = pointPosition(feature);
    if (!position) {
      unplaced++;
      continue;
    }
    const distance = distanceToBoxKm(position[1], position[0], box);
    if (distance <= km) {
      points.push({
        id: feature.properties.id,
        name: feature.properties.name,
        km: distance,
        detail: pointDetail(info, feature),
      });
    }
  }
  points.sort((a, b) => a.km - b.km || compareText(a.name, b.name) || compareText(a.id, b.id));
  return { points, unplaced };
}

/** The nearest feature of one kind of thing a layer has. */
export interface NearestOfKind {
  readonly icon: IconName | null;
  /** The kind in words: its categories' names, or the layer's title when the layer is of one kind. */
  readonly kind: string;
  readonly point: NearbyPoint;
  readonly position: readonly [number, number];
}

/**
 * The nearest feature of each kind of thing in a layer, nearest first, by straight-line distance and whatever the
 * distance. Things with one icon are one kind: a layer of stops gives its nearest bus, tram and train stop, a layer of
 * schools one school, not one per level.
 */
export function nearestOfKinds(
  info: OverlayInfo,
  collection: OverlayCollection,
  from: readonly [number, number],
): readonly NearestOfKind[] {
  const icons = overlayFeatureIcons(info);
  const box = pointBox(from);
  const best = new Map<
    IconName | null,
    { km: number; feature: OverlayFeature; position: readonly [number, number] }
  >();
  for (const feature of collection.features) {
    const position = pointPosition(feature);
    if (!position) {
      continue;
    }
    const km = distanceToBoxKm(position[1], position[0], box);
    const icon = featureIcon(icons, feature.properties);
    const last = best.get(icon);
    if (!last || km < last.km) {
      best.set(icon, { km, feature, position });
    }
  }
  const labels = new Map((info.style.categories ?? []).map((c) => [c.value, c.label]));
  const wordsOf = (icon: IconName | null): string =>
    explainOverlay(info)
      .values.filter((v) => v.icon === icon)
      .map((v) => labels.get(v.value) ?? v.value)
      .join(' / ');
  return [...best]
    .map(([icon, { km, feature, position }]) => ({
      icon,
      kind: (icons !== null && typeof icons === 'object' && wordsOf(icon)) || info.title,
      point: {
        id: feature.properties.id,
        name: feature.properties.name,
        km,
        detail: pointDetail(info, feature),
      },
      position,
    }))
    .sort((a, b) => a.point.km - b.point.km || compareText(a.kind, b.kind));
}

/** "School" (the category label), "4 Mar 1977, 19:21 UTC" (an overlay by year), both joined, or null. */
export function pointDetail(info: OverlayInfo, feature: OverlayFeature): string | null {
  const parts: string[] = [];
  const colorBy = info.style.colorBy;
  const category = colorBy ? info.properties.find((p) => p.id === colorBy) : undefined;
  const value = colorBy ? feature.properties[colorBy] : undefined;
  if (category && value !== null && value !== undefined && value !== '') {
    parts.push(overlayValueText(info, category, value));
  }
  const time = info.time?.property;
  const date = time ? info.properties.find((p) => p.id === time) : undefined;
  const when = time ? feature.properties[time] : undefined;
  if (date && typeof when === 'string' && when !== '') {
    parts.push(overlayValueText(info, date, when));
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** The radius from a choice, falling back to the default for anything not offered. */
export function nearbyRadius(km: number | null | undefined): number {
  return km !== null && km !== undefined && NEARBY_RADII_KM.includes(km) ? km : DEFAULT_NEARBY_KM;
}

/** How many points of a list to show: the first {@link NEARBY_FIRST}, plus {@link NEARBY_MORE} per "Show more". */
export function shownCount(total: number, mores: number): number {
  return Math.min(total, NEARBY_FIRST + Math.max(0, mores) * NEARBY_MORE);
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
