import { MapFeatureRef, MapView } from '../choropleth-map/choropleth-map.component';

/**
 * God's Eye keeps its state in the URL so any view can be shared:
 * `?layer=<dataset>/<indicator>|none&period=…&place=<geo id>&basemap=…&borders=0&opacity=0.6&view=lng,lat,zoom,pitch,bearing`
 * `&overlays=<overlay id>,…&feature=<overlay id>/<feature id>`.
 */
export const NO_LAYER = 'none';
export const DEFAULT_OPACITY = 0.85;

/** "24.97,45.94,6.2,0,0" → view; invalid or out-of-range input → null. */
export function parseView(text: string | null | undefined): MapView | null {
  if (!text) {
    return null;
  }
  const parts = text.split(',').map(Number);
  if (parts.length < 3 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [lng, lat, zoom, pitch = 0, bearing = 0] = parts;
  if (Math.abs(lng) > 180 || Math.abs(lat) > 90 || zoom < 0 || zoom > 24) {
    return null;
  }
  return {
    center: [lng, lat],
    zoom,
    pitch: Math.min(Math.max(pitch, 0), 85),
    bearing: ((((bearing + 180) % 360) + 360) % 360) - 180,
  };
}

export function formatView(view: MapView): string {
  const parts = [view.center[0], view.center[1], view.zoom];
  if (view.pitch !== 0 || view.bearing !== 0) {
    parts.push(view.pitch, view.bearing);
  }
  return parts.join(',');
}

/** Opacity from the URL, clamped to the slider range; anything else → default. */
export function parseOpacity(text: string | null | undefined): number {
  const value = Number(text);
  return text && Number.isFinite(value) ? Math.min(Math.max(value, 0.2), 1) : DEFAULT_OPACITY;
}

/** "earthquakes/us7000tyw8" → { layerId, featureId }; anything else → null. */
export function parseFeatureRef(text: string | null | undefined): MapFeatureRef | null {
  const slash = text?.indexOf('/') ?? -1;
  if (!text || slash <= 0 || slash === text.length - 1) {
    return null;
  }
  return { layerId: text.slice(0, slash), featureId: text.slice(slash + 1) };
}

export function formatFeatureRef(ref: MapFeatureRef | null): string | null {
  return ref ? `${ref.layerId}/${ref.featureId}` : null;
}

/** "air-quality-stations:pm10Mean,other:value" → overlay id → property id (later entries win). */
export function parseMeasureRefs(text: string | null | undefined): ReadonlyMap<string, string> {
  const refs = new Map<string, string>();
  for (const part of (text ?? '').split(',')) {
    const colon = part.indexOf(':');
    if (colon > 0 && colon < part.length - 1) {
      refs.set(part.slice(0, colon), part.slice(colon + 1));
    }
  }
  return refs;
}

export function formatMeasureRefs(refs: ReadonlyMap<string, string>): string | null {
  const parts = [...refs].map(([overlay, property]) => `${overlay}:${property}`);
  return parts.length > 0 ? parts.join(',') : null;
}
