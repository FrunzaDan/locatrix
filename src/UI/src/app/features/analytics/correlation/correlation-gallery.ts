import {
  CORRELATION_THEMES,
  CorrelationTheme,
} from '../../../core/config/country-content.constants';
import { fold } from '../../../core/i18n/text';

/** The theme filter of the examples gallery: a named theme, `other` (examples without one), or null for all. */
export type ThemeFilter = CorrelationTheme | typeof OTHER_THEME | null;
/** The filter value of the examples that have no named theme. */
export const OTHER_THEME = 'other';

/** What the gallery needs of one example: its words to search and show, and what marks it. */
export interface GalleryItem {
  readonly id: string;
  readonly title: string;
  readonly question: string;
  /** The example's theme, or `other` when it has none. */
  readonly theme: CorrelationTheme | typeof OTHER_THEME;
  readonly themeLabel: string;
  /** The names of its indicators and their datasets, and its level, searched with the texts. */
  readonly searchable: readonly string[];
}

/** One theme chip: its filter value, label and how many examples it holds. */
export interface ThemeCount {
  readonly id: CorrelationTheme | typeof OTHER_THEME;
  readonly label: string;
  readonly count: number;
}

/**
 * The themes that hold at least one of the examples, in the order of {@link CORRELATION_THEMES} and "Other" last, each
 * with its count. Themes without examples are not offered.
 */
export function themeCounts(items: readonly GalleryItem[]): ThemeCount[] {
  const order: readonly (CorrelationTheme | typeof OTHER_THEME)[] = [
    ...CORRELATION_THEMES,
    OTHER_THEME,
  ];
  return order.flatMap((id) => {
    const of = items.filter((i) => i.theme === id);
    return of.length > 0 ? [{ id, label: of[0].themeLabel, count: of.length }] : [];
  });
}

/** The words of a search, folded (lower case, no diacritics), empty words dropped. */
export function searchTerms(query: string): string[] {
  return [
    ...new Set(
      fold(query)
        .split(/\s+/)
        .filter((w) => w.length > 0),
    ),
  ];
}

/** Whether every word of the search is in the example's title, question, indicators, datasets, level or theme. */
export function matchesSearch(item: GalleryItem, terms: readonly string[]): boolean {
  if (terms.length === 0) {
    return true;
  }
  const text = fold([item.title, item.question, item.themeLabel, ...item.searchable].join(' '));
  return terms.every((t) => text.includes(t));
}

/** The examples of a theme (null: all) that match the search, in their order. */
export function filterGallery<T extends GalleryItem>(
  items: readonly T[],
  theme: ThemeFilter,
  terms: readonly string[],
): T[] {
  return items.filter((i) => (theme === null || i.theme === theme) && matchesSearch(i, terms));
}

/**
 * The example one step before (−1) or after (+1) the current one in the list. Without a current example in the list,
 * "next" is the first and "previous" the last. Null past either end (no wrap: the position "1 of 12" stays truthful).
 */
export function stepFrom<T extends { readonly id: string }>(
  list: readonly T[],
  currentId: string | null,
  delta: -1 | 1,
): T | null {
  if (list.length === 0) {
    return null;
  }
  const at = currentId === null ? -1 : list.findIndex((i) => i.id === currentId);
  if (at < 0) {
    return delta > 0 ? list[0] : list[list.length - 1];
  }
  return list[at + delta] ?? null;
}

/** A random example of the list other than the current one; null when there is none. `random` returns [0, 1). */
export function surprisePick<T extends { readonly id: string }>(
  list: readonly T[],
  currentId: string | null,
  random: () => number = Math.random,
): T | null {
  const others = list.filter((i) => i.id !== currentId);
  if (others.length === 0) {
    return null;
  }
  const at = Math.min(others.length - 1, Math.floor(random() * others.length));
  return others[at];
}

/** A piece of a text, marked when it matches a search word. */
export interface TextPart {
  readonly text: string;
  readonly marked: boolean;
}

/**
 * A text cut into pieces, the parts matching any search word marked (case and diacritics ignored, so "brasov" marks
 * "Brașov"). The pieces join back into the text unchanged. Overlapping matches merge.
 */
export function markParts(text: string, terms: readonly string[]): TextPart[] {
  if (terms.length === 0 || text.length === 0) {
    return text.length === 0 ? [] : [{ text, marked: false }];
  }
  // Fold one character at a time, so each folded position maps back to the character it came from.
  const chars = [...text];
  let folded = '';
  const origin: number[] = [];
  chars.forEach((c, i) => {
    const f = fold(c);
    folded += f;
    origin.push(...Array.from({ length: f.length }, () => i));
  });
  const marked = new Array<boolean>(chars.length).fill(false);
  for (const term of terms) {
    let from = folded.indexOf(term);
    while (from >= 0) {
      for (let k = from; k < from + term.length; k++) {
        marked[origin[k]] = true;
      }
      from = folded.indexOf(term, from + 1);
    }
  }
  const parts: TextPart[] = [];
  chars.forEach((c, i) => {
    const last = parts.at(-1);
    if (last && last.marked === marked[i]) {
      parts[parts.length - 1] = { text: last.text + c, marked: last.marked };
    } else {
      parts.push({ text: c, marked: marked[i] });
    }
  });
  return parts;
}
