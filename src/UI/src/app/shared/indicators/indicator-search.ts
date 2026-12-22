import { MatchRank, matchRank, normaliseQuery } from './search';
import { fold } from '../../core/i18n/text';

/**
 * Search for the indicator picker (`lx-indicator-select`): every word of the query must occur, folded for case and
 * diacritics (`fold()`), in the indicator's name, its group or dataset title, its category (or the parent category),
 * its unit or its dataset's tags. Matches in the name rank first, then in the dataset, then in the category, then in
 * the unit and tags; within a tier exact > prefix > word start > contains. Entries are folded once per catalog, so a
 * keystroke only scans strings (1,400+ indicators in well under a millisecond).
 */

/** One choice of a picker group, as the pages pass it. */
export interface PickerItem {
  readonly label: string;
  readonly value: string;
}

/** A picker group (a dataset, sometimes with its category path or level), as the pages pass it. */
export interface PickerGroup {
  readonly label: string;
  readonly items: readonly PickerItem[];
}

/** The texts an indicator is also found by, besides its name and its group's label (all optional). */
export interface IndicatorFacts {
  /** The dataset's title (often the group label already). */
  readonly dataset?: string;
  /** The category's name and its parent category's name. */
  readonly categories?: readonly string[];
  /** The unit (code and word), the dataset's tags and what the indicator measures (its concept, ADR-0100). */
  readonly others?: readonly string[];
}

/** A run of text, marked when it matches a word of the query. */
export interface MarkedSegment {
  readonly text: string;
  readonly match: boolean;
}

/** Where a word was found: lower is better. */
export const SearchTier = { Name: 0, Dataset: 1, Category: 2, Other: 3 } as const;
export type SearchTier = (typeof SearchTier)[keyof typeof SearchTier];

/** One indicator with its texts folded in advance. */
export interface IndicatorEntry {
  readonly value: string;
  readonly label: string;
  readonly groupLabel: string;
  /** The position of the group and of the item in it, the tie-break that keeps the pages' order. */
  readonly groupIndex: number;
  readonly itemIndex: number;
  /** Folded texts per tier: name, dataset (group label and title), categories, unit and tags. */
  readonly tiers: readonly (readonly string[])[];
}

/** A shown choice: its label split into marked runs. */
export interface ResultItem {
  readonly value: string;
  readonly label: string;
  readonly segments: readonly MarkedSegment[];
}

/** A shown group: its label split into marked runs, its choices in rank order. */
export interface ResultGroup {
  /** Unique per picker: the group's position in the input and its label. */
  readonly key: string;
  readonly label: string;
  readonly segments: readonly MarkedSegment[];
  readonly items: readonly ResultItem[];
}

/** Folds every text of every choice once; `facts` gives the extra texts of a value (none when it returns nothing). */
export function indicatorEntries(
  groups: readonly PickerGroup[],
  facts: (value: string) => IndicatorFacts | undefined = () => undefined,
): IndicatorEntry[] {
  const entries: IndicatorEntry[] = [];
  groups.forEach((g, groupIndex) => {
    const groupFolded = fold(g.label);
    g.items.forEach((item, itemIndex) => {
      const f = facts(item.value);
      entries.push({
        value: item.value,
        label: item.label,
        groupLabel: g.label,
        groupIndex,
        itemIndex,
        tiers: [
          [fold(item.label)],
          f?.dataset ? [groupFolded, fold(f.dataset)] : [groupFolded],
          (f?.categories ?? []).map(fold),
          (f?.others ?? []).map(fold),
        ],
      });
    });
  });
  return entries;
}

/** The words of a query, folded; empty for a blank query. */
export function queryWords(query: string): string[] {
  const q = normaliseQuery(query);
  return q === '' ? [] : [...new Set(q.split(' '))];
}

/** Score of one word in an entry (tier × 4 + match rank), or null when no text holds it. */
function wordScore(entry: IndicatorEntry, word: string): number | null {
  for (let tier = 0; tier < entry.tiers.length; tier++) {
    let best: number | null = null;
    for (const text of entry.tiers[tier]) {
      const rank = matchRank(text, word);
      if (rank !== null && (best === null || rank < best)) {
        best = rank;
      }
    }
    // A better tier always wins over a better match in a later tier.
    if (best !== null) {
      return tier * 4 + best;
    }
  }
  return null;
}

/** Score of a whole query in an entry (lower is better), or null when a word is missing. A whole-name match wins. */
export function entryScore(entry: IndicatorEntry, words: readonly string[]): number | null {
  let total = 0;
  for (const word of words) {
    const score = wordScore(entry, word);
    if (score === null) {
      return null;
    }
    total += score;
  }
  // The query as a phrase at the start of the name comes before scattered words ("population density").
  const phrase = words.join(' ');
  const name = entry.tiers[SearchTier.Name][0] ?? '';
  const whole = words.length > 1 ? matchRank(name, phrase) : null;
  return whole === null ? total : Math.min(total, whole === MatchRank.Exact ? -2 : -1);
}

/**
 * The groups shown for a query. A blank query shows every group in the pages' order. Otherwise only the choices that
 * hold every word, ranked; a group comes where its best choice ranks, its choices in rank order (ties keep the
 * pages' order), and the matched words are marked in the labels.
 */
export function searchIndicators(entries: readonly IndicatorEntry[], query: string): ResultGroup[] {
  const words = queryWords(query);
  const scored: { entry: IndicatorEntry; score: number }[] = [];
  for (const entry of entries) {
    const score = words.length === 0 ? 0 : entryScore(entry, words);
    if (score !== null) {
      scored.push({ entry, score });
    }
  }
  if (words.length > 0) {
    scored.sort(
      (a, b) =>
        a.score - b.score ||
        a.entry.groupIndex - b.entry.groupIndex ||
        a.entry.itemIndex - b.entry.itemIndex,
    );
  }
  const groups = new Map<number, { label: string; items: ResultItem[] }>();
  for (const { entry } of scored) {
    const group = groups.get(entry.groupIndex) ?? { label: entry.groupLabel, items: [] };
    group.items.push(marked({ value: entry.value, label: entry.label }, words));
    groups.set(entry.groupIndex, group);
  }
  return [...groups].map(([index, g]) =>
    marked({ key: `${index}:${g.label}`, label: g.label, items: g.items }, words),
  );
}

/**
 * `item` with its `segments`, worked out on first read: a short query matches most of 1,400 labels, and only the
 * rows drawn need their marks.
 */
function marked<T extends { readonly label: string }>(
  item: T,
  words: readonly string[],
): T & { readonly segments: readonly MarkedSegment[] } {
  let segments: readonly MarkedSegment[] | undefined;
  return Object.defineProperty(item, 'segments', {
    enumerable: true,
    get: () => (segments ??= markMatches(item.label, words)),
  }) as T & { readonly segments: readonly MarkedSegment[] };
}

/** How many choices the groups hold. */
export function resultCount(groups: readonly ResultGroup[]): number {
  return groups.reduce((n, g) => n + g.items.length, 0);
}

/**
 * The first `limit` choices, in order, their groups cut where the limit falls (groups left empty are dropped). The
 * picker draws a long list in steps so that opening it and typing answer in the same frame.
 */
export function firstChoices(groups: readonly ResultGroup[], limit: number): ResultGroup[] {
  const out: ResultGroup[] = [];
  let left = Math.max(0, limit);
  for (const g of groups) {
    if (left === 0) {
      break;
    }
    out.push(g.items.length <= left ? g : { ...g, items: g.items.slice(0, left) });
    left -= Math.min(left, g.items.length);
  }
  return out;
}

/**
 * Splits `text` into runs so the query's words can be marked (`<mark>`), matched folded: "brasov" marks "Brașov".
 * With no words, or no match, the text is one unmarked run.
 */
export function markMatches(text: string, words: readonly string[]): MarkedSegment[] {
  const wanted = words.filter((w) => w.length > 0);
  if (text === '' || wanted.length === 0) {
    return [{ text, match: false }];
  }
  // The folded text, and for each folded character the index of the original character it came from.
  const chars = Array.from(text);
  let folded = '';
  const origin: number[] = [];
  chars.forEach((c, i) => {
    const f = fold(c);
    folded += f;
    // One entry per UTF-16 unit, as `indexOf` counts.
    origin.push(...new Array<number>(f.length).fill(i));
  });
  const marked = new Array<boolean>(chars.length).fill(false);
  for (const word of wanted) {
    let at = folded.indexOf(word);
    while (at !== -1) {
      for (let k = at; k < at + word.length; k++) {
        marked[origin[k]] = true;
      }
      at = folded.indexOf(word, at + word.length);
    }
  }
  const segments: MarkedSegment[] = [];
  chars.forEach((c, i) => {
    const last = segments.at(-1);
    if (last && last.match === marked[i]) {
      segments[segments.length - 1] = { text: last.text + c, match: last.match };
    } else {
      segments.push({ text: c, match: marked[i] });
    }
  });
  return segments;
}

// ── Recently used ────────────────────────────────────────────────────────────

/** The one `localStorage` key of the recently chosen indicators (keys only, never what the reader typed). */
export const RECENT_INDICATORS_KEY = 'lx-recent-indicators';

/** How many recently chosen indicators are kept. */
export const RECENT_INDICATORS_LIMIT = 5;

/** The list stored in `raw`: anything that is not a list of non-empty strings is dropped, never thrown on. */
export function parseRecentIndicators(raw: string | null): readonly string[] {
  if (!raw) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const keys = (parsed as unknown[]).filter(
    (k): k is string => typeof k === 'string' && k.length > 0 && k.length <= 200,
  );
  return [...new Set(keys)].slice(0, RECENT_INDICATORS_LIMIT);
}

/** `key` first, an earlier copy of it removed, at most {@link RECENT_INDICATORS_LIMIT} kept. */
export function pushRecentIndicator(list: readonly string[], key: string): readonly string[] {
  return [key, ...list.filter((k) => k !== key)].slice(0, RECENT_INDICATORS_LIMIT);
}

/** Reads the stored list (empty when storage is blocked). */
export function loadRecentIndicators(
  storage: Pick<Storage, 'getItem'> | undefined,
): readonly string[] {
  try {
    return parseRecentIndicators(storage?.getItem(RECENT_INDICATORS_KEY) ?? null);
  } catch {
    return [];
  }
}

/** Stores the list; a blocked storage is ignored (the list still works in memory). */
export function saveRecentIndicators(
  storage: Pick<Storage, 'setItem'> | undefined,
  list: readonly string[],
): void {
  try {
    storage?.setItem(RECENT_INDICATORS_KEY, JSON.stringify(list));
  } catch {
    // Storage blocked (private mode, policy).
  }
}

/** The recent keys still offered by this picker (a page's rules may hide some), each with its label and group. */
export function recentChoices(
  recent: readonly string[],
  entries: readonly IndicatorEntry[],
): IndicatorEntry[] {
  const byValue = new Map(entries.map((e) => [e.value, e] as const));
  return recent.map((k) => byValue.get(k)).filter((e): e is IndicatorEntry => !!e);
}
