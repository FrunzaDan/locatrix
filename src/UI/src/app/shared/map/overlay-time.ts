import { OverlayFeature, OverlayInfo } from '../../interfaces/catalog';

/**
 * Overlays shown one year at a time (ADR-0045): an overlay with `time` has a date property; the map draws the features
 * of one year (the latest by default), chosen in the layer panel and kept in the URL as `otime=<overlay>:<year>,…`.
 * The years are those of the overlay's `period` ("2001–2025"), so a tiled layer, whose features are not all downloaded,
 * knows them too.
 */

/**
 * Whether the map draws the overlay from its GeoJSON file while it shows `year` (null: no years): always without tiles;
 * with tiles only for the one period the file holds whole (`filePeriod`), every other one coming from the tiles.
 */
export function drawsFile(info: OverlayInfo, year: string | null): boolean {
  return !info.tiles || (info.filePeriod !== undefined && info.filePeriod === year);
}

/** The years an overlay with `time` covers, latest first; none when it has no `time` or its period is not years. */
export function overlayYears(info: OverlayInfo): string[] {
  if (info.time?.resolution !== 'year') {
    return [];
  }
  const match = /^(\d{4})(?:\s*[–-]\s*(\d{4}))?$/.exec(info.period.trim());
  if (!match) {
    return [];
  }
  const from = Number(match[1]);
  const to = Number(match[2] ?? match[1]);
  const years: string[] = [];
  for (let year = Math.max(from, to); year >= Math.min(from, to); year--) {
    years.push(String(year));
  }
  return years;
}

/** The year shown: the one asked for when the overlay has it, else its latest; null without years. */
export function overlayYear(
  years: readonly string[],
  requested: string | undefined,
): string | null {
  return requested !== undefined && years.includes(requested) ? requested : (years[0] ?? null);
}

/** "ro-firms-fire-detections:2019,ro-earthquakes:2005" → overlay id → year (later entries win; anything else is skipped). */
export function parseOverlayTimes(text: string | null | undefined): ReadonlyMap<string, string> {
  const times = new Map<string, string>();
  for (const part of (text ?? '').split(',')) {
    const colon = part.lastIndexOf(':');
    const year = part.slice(colon + 1);
    if (colon > 0 && /^\d{4}$/.test(year)) {
      times.set(part.slice(0, colon), year);
    }
  }
  return times;
}

export function formatOverlayTimes(times: ReadonlyMap<string, string>): string | null {
  const parts = [...times].map(([overlay, year]) => `${overlay}:${year}`);
  return parts.length > 0 ? parts.join(',') : null;
}

/** The map's filter of one year: features whose date property starts with the year. */
export interface YearFilter {
  readonly property: string;
  readonly prefix: string;
}

export function yearFilter(info: OverlayInfo, year: string | null): YearFilter | undefined {
  return info.time && year ? { property: info.time.property, prefix: year } : undefined;
}

/** Whether a feature passes a year filter (the GeoJSON side of the map's filter: same rule). */
export function inYear(feature: OverlayFeature, filter: YearFilter | undefined): boolean {
  if (!filter) {
    return true;
  }
  const value = feature.properties[filter.property];
  return typeof value === 'string' && value.startsWith(filter.prefix);
}
