import { fold } from '../../core/i18n/text';

/**
 * Text search for the global search box (roadmap D1): diacritics and case are ignored (`fold()`), and a match is
 * ranked exact > prefix > word start > contains. Entries are folded once (`searchEntry`), so a query only scans
 * strings; 3,000+ places take well under a millisecond per keystroke.
 */

/** How well a query matches a text: lower is better. */
export const MatchRank = { Exact: 0, Prefix: 1, WordStart: 2, Contains: 3 } as const;
export type MatchRank = (typeof MatchRank)[keyof typeof MatchRank];

/** Ranks of a match in an entry's other texts (tags, category) come after every match in its name. */
const OTHER_TEXT_OFFSET = 4;
/** Every word of a several-word query found at a word start in the name or the context ("florești cluj"). */
const ALL_WORDS_RANK = 8;

/** Results per group, by default. */
export const SEARCH_LIMIT = 8;

/** One searchable thing with its texts folded in advance. */
export interface SearchEntry<T> {
  readonly item: T;
  /** The shown name, for the alphabetical tie-break. */
  readonly name: string;
  /** Folded name first, then the folded other texts matched against the whole query (tags, category). */
  readonly keys: readonly string[];
  /** Folded other names, as good as the name itself: a town's without its kind ("roman" of "Municipiul Roman"). */
  readonly names: readonly string[];
  /** Folded words for what kind of thing it is ("judet", "county"), used as `context`, in inflected forms too. */
  readonly kinds: readonly string[];
  /** Folded texts only used when the query has several words (a place's parent and level word). */
  readonly context: readonly string[];
  /** Tie-break before the name: lower first (a place's level index, coarse first). */
  readonly order: number;
}

/**
 * Builds an entry: `name` and its other `names` are matched first, `others` after them, `context` and `kinds` only for
 * queries of several words.
 */
export function searchEntry<T>(
  item: T,
  name: string,
  others: readonly string[] = [],
  context: readonly string[] = [],
  order = 0,
  { names = [], kinds = [] }: { names?: readonly string[]; kinds?: readonly string[] } = {},
): SearchEntry<T> {
  return {
    item,
    name,
    keys: [fold(name), ...others.map(fold)],
    names: names.map(fold),
    context: context.map(fold),
    kinds: kinds.map(fold),
    order,
  };
}

/** The query as it is matched: folded, trimmed, inner spaces collapsed. */
export function normaliseQuery(query: string): string {
  return fold(query).trim().replace(/\s+/g, ' ');
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

/** Best rank of `query` in `text` (both folded), or null when it does not occur. */
export function matchRank(text: string, query: string): MatchRank | null {
  if (!query) {
    return null;
  }
  let at = text.indexOf(query);
  if (at < 0) {
    return null;
  }
  if (at === 0) {
    return text.length === query.length ? MatchRank.Exact : MatchRank.Prefix;
  }
  while (at >= 0) {
    if (!WORD_CHAR.test(text.charAt(at - 1))) {
      return MatchRank.WordStart;
    }
    at = text.indexOf(query, at + 1);
  }
  return MatchRank.Contains;
}

/** True when `word` starts a word somewhere in `text`. */
function startsWord(text: string, word: string): boolean {
  const rank = matchRank(text, word);
  return rank !== null && rank !== MatchRank.Contains;
}

/** A shorter kind word ("uat") is only matched from its start: too many words begin with it. */
const INFLECTED_FROM = 4;
/** The most letters an ending adds to a kind word ("judet" → "judetului"). */
const LONGEST_ENDING = 4;

/** True when `word` is the start of a kind word, or the kind word with an ending ("judetul" for "judet"). */
function saysKind(kind: string, word: string): boolean {
  return (
    kind.startsWith(word) ||
    (kind.length >= INFLECTED_FROM &&
      word.startsWith(kind) &&
      word.length - kind.length <= LONGEST_ENDING)
  );
}

/** An entry's rank for a normalised query, or null when it does not match. */
export function entryRank<T>(entry: SearchEntry<T>, query: string): number | null {
  let best: number | null = null;
  const consider = (text: string, offset: number) => {
    const rank = matchRank(text, query);
    if (rank !== null) {
      best = best === null ? rank + offset : Math.min(best, rank + offset);
    }
  };
  entry.keys.forEach((key, i) => consider(key, i === 0 ? 0 : OTHER_TEXT_OFFSET));
  entry.names.forEach((name) => consider(name, 0));
  if (best !== null) {
    return best;
  }
  const words = query.split(' ');
  if (words.length > 1) {
    const texts = [...entry.keys, ...entry.names, ...entry.context];
    const found = (w: string) =>
      texts.some((t) => startsWord(t, w)) || entry.kinds.some((k) => saysKind(k, w));
    if (words.every(found)) {
      return ALL_WORDS_RANK;
    }
  }
  return null;
}

export interface SearchResult<T> {
  readonly items: readonly T[];
  /** Matches in all, beyond the ones returned. */
  readonly total: number;
}

/**
 * The best `limit` entries for `query`: by rank, then `order`, then name (`collator`). An empty query finds nothing.
 */
export function search<T>(
  entries: readonly SearchEntry<T>[],
  query: string,
  limit = SEARCH_LIMIT,
  collator: Intl.Collator = new Intl.Collator(),
): SearchResult<T> {
  const q = normaliseQuery(query);
  if (!q) {
    return { items: [], total: 0 };
  }
  const found: { entry: SearchEntry<T>; rank: number }[] = [];
  for (const entry of entries) {
    const rank = entryRank(entry, q);
    if (rank !== null) {
      found.push({ entry, rank });
    }
  }
  found.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.entry.order - b.entry.order ||
      collator.compare(a.entry.name, b.entry.name),
  );
  return { items: found.slice(0, limit).map((f) => f.entry.item), total: found.length };
}
