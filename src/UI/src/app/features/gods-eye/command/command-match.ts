import { fold, lowerFirst } from '../../../core/i18n/text';

/**
 * How the command box matches typed words to names (wave A, ADR-0073; analyst questions, wave C, ADR-0075): word lists
 * of `$localize` messages, a rank of how well a query matches a title (diacritics-insensitive), the closest names when
 * nothing matches, and edit distance. Pure: no Angular.
 */

/** The most lines the list shows (the help, with an empty input, lists every command). */
export const MAX_ACTIONS = 8;

/** A place the search offers for a text (the page's place search). */
export interface CommandPlace {
  readonly id: string;
  readonly name: string;
  /** The name in a sentence, with its parent when another place has the same name (`PlaceNames`). */
  readonly label: string;
  readonly detail: string;
  /** Its geographic level's id. */
  readonly level?: string;
  /** A level above the finest one, a county: `detail` is then its level's name. */
  readonly coarse?: boolean;
  /** Of a town: its name without its kind, folded ("sibiu" of "Municipiul Sibiu"). */
  readonly town?: string;
}

/**
 * The places a distance may be measured from. A county and its town often share a name, and the way to the nearest
 * point is not the same from both: the town comes before the county, and a county says its level ("Sibiu (county)").
 */
export function measuredPlaces(places: readonly CommandPlace[]): CommandPlace[] {
  const counties = new Set(places.filter((p) => p.coarse).map((p) => fold(p.name)));
  const first = places.filter((p) => p.town !== undefined && counties.has(p.town));
  return [...first, ...places.filter((p) => !first.includes(p))].map((p) =>
    p.coarse && p.detail ? { ...p, label: `${p.label} (${lowerFirst(p.detail)})` } : p,
  );
}

/** A geographic level a question may name. */
export interface AnalystLevel {
  readonly id: string;
  readonly name: string;
  readonly plural: string;
}

/** A map layer a question may name. */
export interface AnalystOverlay {
  readonly id: string;
  readonly title: string;
  /** Other words people ask for it by ("school" for "Schools up to…"); the title's own come first. */
  readonly words?: string;
}

export const overlayWords = (layer: AnalystOverlay): string => layer.words ?? '';

/** Words of a message, folded for matching what is typed; `shown` has the same words as they are written. */
export interface WordList extends ReadonlyArray<string> {
  readonly shown: readonly string[];
}

/** A comma-separated list of words of a message. */
export function wordList(message: string): WordList {
  const shown = message
    .split(',')
    .map((w) => w.trim().replace(/\s+/g, ' '))
    .filter((w) => w.length > 0);
  return Object.assign(shown.map(fold), { shown });
}

/** The items whose text matches the query (or its `matcher`), best first (stable within a rank), at most `limit`. */
export function ranked<T>(
  items: readonly T[],
  query: string | ReturnType<typeof matcher>,
  text: (item: T) => string,
  other?: (item: T) => string,
  limit = MAX_ACTIONS,
): T[] {
  const rankOf = typeof query === 'string' ? matcher(query) : query;
  return items
    .map((item, index) => {
      const own = rankOf(text(item));
      const second = other ? rankOf(other(item)) : null;
      const rank = own ?? (second === null ? null : second + 10);
      return { item, index, rank };
    })
    .filter((m): m is { item: T; index: number; rank: number } => m.rank !== null)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((m) => m.item);
}

const wordsOf = (text: string): string[] => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** An answer per text, each worked out once: for one ranking or one parse, never longer. */
function remembered<R>(answer: (text: string) => R): (text: string) => R {
  const known = new Map<string, R>();
  return (text) => {
    if (known.has(text)) {
      return known.get(text)!;
    }
    const result = answer(text);
    known.set(text, result);
    return result;
  };
}

/**
 * How well a folded query matches a text (lower is better), or null: the same, the start, a word's start, inside,
 * every word starting a word, then every word within a typo or two (one per four letters) of a word.
 */
export function matchRank(query: string, text: string): number | null {
  return matcher(query)(text);
}

/**
 * `matchRank` of one query for many texts. Thousands of names share a few words and groups, so what a text or a word
 * gave is remembered as long as the matcher is held.
 */
export function matcher(query: string): (text: string) => number | null {
  const q = fold(query).trim();
  if (!q) {
    return () => 5;
  }
  const queryWords = wordsOf(q);
  const near = queryWords.every((qw) => qw.length >= 4)
    ? queryWords.map((qw) => remembered((word) => withinTypos(qw, word)))
    : null;
  return remembered((text) => {
    const t = fold(text).trim();
    if (t === q) {
      return 0;
    }
    if (t.startsWith(q)) {
      return 1;
    }
    const textWords = wordsOf(t);
    if (textWords.some((w) => w.startsWith(q))) {
      return 2;
    }
    if (t.includes(q)) {
      return 3;
    }
    if (queryWords.length === 0) {
      return null;
    }
    if (queryWords.every((qw) => textWords.some((w) => w.startsWith(qw)))) {
      return 4;
    }
    return near?.every((isNear) => textWords.some(isNear)) ? 6 : null;
  });
}

/**
 * Whether a word, or its start as long as the typed word, is within one typo per four letters typed. Two words are at
 * least their difference in length apart, so most are told apart without counting edits.
 */
function withinTypos(typed: string, word: string): boolean {
  const allowed = Math.floor(typed.length / 4);
  if (Math.abs(word.length - typed.length) <= allowed && editDistance(typed, word) <= allowed) {
    return true;
  }
  return word.length > typed.length && editDistance(typed, word.slice(0, typed.length)) <= allowed;
}

/**
 * The `limit` names nearest to a query that matched none of them (fewest edits between the query and the name, or
 * between the query and the name's start), for "no indicator named …; closest: …". Ties keep the given order.
 */
export function closestNames(query: string, names: readonly string[], limit = 3): string[] {
  const q = fold(query).trim();
  if (!q) {
    return [];
  }
  const edits = remembered((part) => editDistance(q, part));
  return [...new Set(names)]
    .map((name, index) => {
      const t = fold(name);
      const near = Math.min(edits(t.slice(0, q.length)), ...wordsOf(t).map(edits));
      // A name longer than the query by `near` letters or more is at least as many edits away.
      const distance = t.length - q.length < near ? Math.min(near, editDistance(q, t)) : near;
      return { name, index, distance };
    })
    .sort((a, b) => a.distance - b.distance || a.index - b.index)
    .slice(0, limit)
    .map((m) => m.name);
}

/** Edits between two words: insertions, deletions, substitutions and swaps of two neighbours ("tabel" → "table": 1). */
export function editDistance(a: string, b: string): number {
  // Three rows of the table of edits: the row before last (for a swap), the last and the one being filled.
  let beforeLast: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  let row: number[] = [];
  for (let i = 1; i <= a.length; i++) {
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        row[j] = Math.min(row[j], beforeLast[j - 2] + 1);
      }
    }
    [beforeLast, last, row] = [last, row, beforeLast];
  }
  return last[b.length];
}
