import { GeoEntity, GeoLevel } from '../../interfaces/geography';

/** At most this many places side by side (owner, 2026-12-11). */
export const MAX_PLACES = 3;

/** The places `?places=` names that can be compared, what was left out and the address to write back. */
export interface CompareSelection {
  readonly places: readonly GeoEntity[];
  /** One sentence per id left out, for `lx-link-notice`. */
  readonly notices: readonly string[];
  /** The canonical `places` value (current ids, joined with commas); null when no place is left. */
  readonly query: string | null;
}

export interface CompareLookup {
  /** The place an id names (a former id opens the current place); undefined when unknown. */
  readonly entity: (id: string) => GeoEntity | undefined;
  /** Whether a place can be compared: its level has place files and it is not the country itself. */
  readonly comparable: (place: GeoEntity) => boolean;
  /** A level's name in lower case, for the words: "county". */
  readonly levelName: (level: GeoLevel) => string;
  /** A place's name in a sentence, with its parent when another place has the same name. */
  readonly name: (id: string) => string;
}

/** The ids of a `places` value: split on commas, trimmed, empty ones dropped. */
export function placeIds(raw: string | null | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

/**
 * Reads `?places=`: known, comparable places of the first one's level, each once, at most {@link MAX_PLACES}; every
 * other id is left out with a notice (a repeat is dropped without one).
 */
export function readPlaces(
  raw: string | null | undefined,
  lookup: CompareLookup,
): CompareSelection {
  const places: GeoEntity[] = [];
  const notices: string[] = [];
  for (const id of placeIds(raw)) {
    const place = lookup.entity(id);
    if (!place) {
      notices.push(
        $localize`:Notice when the address names an unknown place to compare; ID is what it names@@comparePage.places.unknown:“${id}:id:” is not a place in the published geography, so it was left out.`,
      );
      continue;
    }
    if (places.some((p) => p.id === place.id)) {
      continue;
    }
    const name = lookup.name(place.id);
    if (!lookup.comparable(place)) {
      notices.push(
        $localize`:Notice when the address names a place that cannot be compared (the country, or a level without place files); NAME is the place@@comparePage.places.notComparable:${name}:name: cannot be compared here, so it was left out.`,
      );
      continue;
    }
    const first = places[0];
    if (first && first.level !== place.level) {
      const level = lookup.levelName(place.level);
      const firstLevel = lookup.levelName(first.level);
      notices.push(
        $localize`:Notice when the address names places of two levels; NAME is the place left out, LEVEL its level, FIRST the level of the first place@@comparePage.places.level:${name}:name: is a ${level}:level:, not a ${firstLevel}:first:: only places of one level are compared, so it was left out.`,
      );
      continue;
    }
    if (places.length >= MAX_PLACES) {
      const max = MAX_PLACES;
      notices.push(
        $localize`:Notice when the address names more places than can be compared; NAME is a place left out, MAX the most places compared@@comparePage.places.tooMany:At most ${max}:max: places are compared at a time, so ${name}:name: was left out.`,
      );
      continue;
    }
    places.push(place);
  }
  return {
    places,
    notices,
    query: places.length > 0 ? places.map((p) => p.id).join(',') : null,
  };
}

/** `places` with `id` added (no repeat, at most {@link MAX_PLACES}), as the address's value. */
export function withPlace(places: readonly string[], id: string): string {
  return [...new Set([...places, id])].slice(0, MAX_PLACES).join(',');
}

/** `places` without `id`, as the address's value; null when none is left. */
export function withoutPlace(places: readonly string[], id: string): string | null {
  const rest = places.filter((p) => p !== id);
  return rest.length > 0 ? rest.join(',') : null;
}
