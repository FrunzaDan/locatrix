import { fold } from '../../../core/i18n/text';
import { IconName } from '../../../core/config/icons.constants';
import { closestNames, matchRank } from '../command/command-match';

/**
 * Finding a layer by words (ADR-0117): the command box's matcher (`matchRank`: diacritics and case ignored, a typo or
 * two forgiven) over each switchable layer's title, the kinds its legend has, the other words people ask for it by,
 * its category and its description. Pure.
 */

/** One switchable layer: an overlay, a live layer, the scheduled trains or the city transit. */
export interface FinderLayer {
  /** An overlay's id, `live:<id>` or `scheduled:<name>`. */
  readonly key: string;
  readonly title: string;
  readonly category: string;
  readonly description: string;
  /** The labels of its kinds, as its legend names them. */
  readonly kinds: readonly string[];
  /** Other words people ask for it by. */
  readonly words: readonly string[];
  readonly icon: IconName;
  readonly on: boolean;
}

/** What matched, where the title alone does not say it. */
export interface FinderReason {
  readonly via: 'kind' | 'word' | 'description';
  readonly text: string;
}

export interface FinderMatch<L extends FinderLayer = FinderLayer> {
  readonly layer: L;
  readonly reason: FinderReason | null;
}

/** `matchRank`'s answer for a match that needed a typo forgiven. */
const TYPO_RANK = 6;
/** How far apart the fields are ranked: a title before a kind, a kind before a category, a description last. */
const FIELD = 10;
/** A match that needed a typo comes after every match as typed, whatever its field. */
const AS_TYPED_END = 100;
/** A description is long: shorter queries would be found inside half of them. */
const MIN_DESCRIPTION_QUERY = 3;

interface Hit {
  readonly rank: number;
  readonly reason: FinderReason | null;
}

function best(
  query: string,
  texts: readonly string[],
): { readonly rank: number; readonly text: string } | null {
  let found: { rank: number; text: string } | null = null;
  for (const text of texts) {
    const rank = matchRank(query, text);
    if (rank !== null && (found === null || rank < found.rank)) {
      found = { rank, text };
    }
  }
  return found;
}

/** A description is matched by the words as typed or their starts: typos would find something in every one. */
function inDescription(query: string, description: string): Hit | null {
  if (fold(query).trim().length < MIN_DESCRIPTION_QUERY) {
    return null;
  }
  const found = best(
    query,
    [...description.split(/(?<=[.;])\s+/), description].filter((part) => part.length > 0),
  );
  // 3 is "somewhere inside a word".
  return found && found.rank < TYPO_RANK && found.rank !== 3
    ? { rank: 3 * FIELD + found.rank, reason: { via: 'description', text: found.text } }
    : null;
}

function hitOf(layer: FinderLayer, query: string): Hit | null {
  const title = matchRank(query, layer.title);
  const kind = best(query, layer.kinds);
  const word = best(query, layer.words);
  const category = matchRank(query, layer.category);
  const hits: Hit[] = [
    ...(title === null ? [] : [{ rank: title, reason: null }]),
    ...(kind
      ? [{ rank: FIELD + kind.rank, reason: { via: 'kind' as const, text: kind.text } }]
      : []),
    ...(word
      ? [{ rank: FIELD + word.rank, reason: { via: 'word' as const, text: word.text } }]
      : []),
    ...(category === null ? [] : [{ rank: 2 * FIELD + category, reason: null }]),
  ];
  const described = inDescription(query, layer.description);
  if (described) {
    hits.push(described);
  }
  const ranked = hits.map((h) =>
    h.rank % FIELD === TYPO_RANK ? { ...h, rank: AS_TYPED_END + h.rank } : h,
  );
  return ranked.sort((a, b) => a.rank - b.rank)[0] ?? null;
}

/**
 * The layers a query finds, best first, the given order within a rank; empty for an empty query. Matches that needed a
 * typo forgiven are left out when another layer matched as typed.
 */
export function searchLayers<L extends FinderLayer>(
  layers: readonly L[],
  query: string,
): FinderMatch<L>[] {
  if (!fold(query).trim()) {
    return [];
  }
  const hits = layers.flatMap((layer) => {
    const hit = hitOf(layer, query);
    return hit ? [{ layer, ...hit }] : [];
  });
  const asTyped = hits.filter((h) => h.rank < AS_TYPED_END);
  return (asTyped.length > 0 ? asTyped : hits)
    .sort((a, b) => a.rank - b.rank)
    .map(({ layer, reason }) => ({ layer, reason }));
}

/** The names nearest to a query that found nothing. */
export function closestLayers(layers: readonly FinderLayer[], query: string): string[] {
  return closestNames(
    query,
    layers.map((l) => l.title),
  );
}
