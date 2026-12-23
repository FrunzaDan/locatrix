import { IconName } from '../../../core/config/icons.constants';
import { MapBounds } from '../../../shared/map/choropleth-map/choropleth-map.component';
import { boxesMeet } from '../../../shared/map/in-view';
import type { PinRef } from './gods-eye-pins.service';

/** The watch list holds at most this many pins (the link stays short, the panel readable). */
export const PIN_LIMIT = 20;

/** A pin as the list shows it: where it stands against the camera, and the value of a place now. */
export type PinView = 'in' | 'out' | 'unknown';

/** What a place's pin says of the fill indicator: a value of a period, a coverage gap, or nothing at this level. */
export type PinValue =
  | { readonly kind: 'value'; readonly text: string; readonly period: string }
  | { readonly kind: 'gap'; readonly reason: string | null }
  | { readonly kind: 'none' };

/** One row of the watch list, without what depends on the camera. */
export interface PinRow {
  readonly pin: PinRef;
  readonly key: string;
  readonly name: string;
  /** The place's level name or the feature's layer title. */
  readonly chip: string;
  /** What a pinned feature is, as the map draws it; null for a place. */
  readonly icon: IconName | null;
  /** A place: its value now; null for a feature or when no indicator is mapped. */
  readonly value: PinValue | null;
  /** A feature of a layer that is switched off (selecting it switches the layer on). */
  readonly layerOff: boolean;
  /** [west, south, east, north] when known: a place's outline, a feature of a loaded file. */
  readonly box: MapBounds | null;
}

/** A row with where it stands against the camera. */
export interface PinRowInView extends PinRow {
  readonly view: PinView;
}

/** The pin's identity as one string (track key, element ids). */
export function pinKey(pin: PinRef): string {
  return pin.kind === 'place' ? `p:${pin.id}` : `f:${pin.layerId}:${pin.id}`;
}

// ── The link: `p:<placeId>` and `f:<layerId>:<featureId>` joined by ",", with "%", "," and ":" escaped in ids ──

function escapePart(text: string): string {
  return text.replace(
    /[%,:]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`,
  );
}

function unescapePart(text: string): string {
  return text.replace(/%(25|2C|3A)/gi, (_, h: string) =>
    String.fromCharCode(Number.parseInt(h, 16)),
  );
}

/** The link's text of the pins (null when none). */
export function formatPins(pins: readonly PinRef[]): string | null {
  return pins.length === 0
    ? null
    : pins
        .map((p) =>
          p.kind === 'place'
            ? `p:${escapePart(p.id)}`
            : `f:${escapePart(p.layerId)}:${escapePart(p.id)}`,
        )
        .join(',');
}

/** One part of the link's list as a pin; null for an unknown kind, an empty id or the wrong number of fields. */
export function parsePin(part: string): PinRef | null {
  const fields = part.split(':');
  const decoded = fields.slice(1).map(unescapePart);
  if (decoded.some((f) => !f)) {
    return null;
  }
  if (fields[0] === 'p' && fields.length === 2) {
    return { kind: 'place', id: decoded[0]! };
  }
  if (fields[0] === 'f' && fields.length === 3) {
    return { kind: 'feature', layerId: decoded[0]!, id: decoded[1]! };
  }
  return null;
}

/**
 * The pins the link names, in order, without repeats and without more than `PIN_LIMIT`. A part that is not a pin is
 * dropped, never an error (the page's link notice names it: `GodsEyePins.linkProblems`).
 */
export function parsePins(text: string | null | undefined): PinRef[] {
  const pins: PinRef[] = [];
  for (const part of (text ?? '').split(',')) {
    const added = parsePin(part);
    if (added && !pins.some((p) => pinKey(p) === pinKey(added))) {
      pins.push(added);
    }
    if (pins.length === PIN_LIMIT) {
      break;
    }
  }
  return pins;
}

// ── Rows ──

/** A feature's name: its `name` property when it has one, else its layer's title and its id. */
export function featureName(
  properties: { readonly name?: unknown } | undefined,
  layerTitle: string,
  id: string,
): string {
  const name = properties?.name;
  return typeof name === 'string' && name.trim() ? name.trim() : `${layerTitle} ${id}`;
}

/** Where a box stands against the camera's: unknown without either. */
export function pinView(box: MapBounds | null, view: MapBounds | null): PinView {
  if (!box || !view) {
    return 'unknown';
  }
  return boxesMeet(box, view) ? 'in' : 'out';
}

/** The rows with their place against the camera (cheap: runs on every camera move). */
export function rowsInView(
  rows: readonly PinRow[],
  view: MapBounds | null,
): readonly PinRowInView[] {
  return rows.map((r) => ({ ...r, view: pinView(r.box, view) }));
}

/** The box holding every known box, and how many boxes there were (null with none). */
export function unionBox(
  boxes: readonly (MapBounds | null)[],
): { readonly box: MapBounds; readonly known: number } | null {
  const known = boxes.filter((b): b is MapBounds => b !== null);
  if (known.length === 0) {
    return null;
  }
  return {
    known: known.length,
    box: [
      Math.min(...known.map((b) => b[0])),
      Math.min(...known.map((b) => b[1])),
      Math.max(...known.map((b) => b[2])),
      Math.max(...known.map((b) => b[3])),
    ],
  };
}

/** A place's value of the fill indicator now: a measurement, a coverage gap, or none at the level filled. */
export function placeValue(
  id: string,
  values: ReadonlyMap<string, number>,
  gaps: ReadonlySet<string>,
  format: (value: number) => string,
  reason: (id: string) => string | null,
  period: string,
): PinValue {
  const value = values.get(id);
  if (value === undefined) {
    return { kind: 'none' };
  }
  return gaps.has(id)
    ? { kind: 'gap', reason: reason(id) }
    : { kind: 'value', text: format(value), period };
}
