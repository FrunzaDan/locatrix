import { IconName } from '../../../core/config/icons.constants';
import { formatPeriod, formatValue } from '../../../core/i18n/format';
import { IndicatorRef } from '../../../interfaces/catalog';
import { GeoEntity } from '../../../interfaces/geography';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import { isRanked, isSensitive, rankDirection } from '../../../shared/indicators/indicator-traits';
import { search, SearchEntry, searchEntry } from '../../../shared/indicators/search';
import {
  distinct,
  FingerprintDot,
  FingerprintRow,
  keyMetrics,
  NamedFigure,
  overviewScore,
  sectionRows,
  withNamed,
} from '../overview/place-overview';
import { RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import { decimalsBetween } from '../place-row-view';
import { VERSUS_TAB } from '../place-tabs';

/**
 * Two places side by side on the place page (UX wave 4, `?vs=<id>`): which place the address names, the key values
 * both are shown with, and what the words may say about each pair. Nothing is computed: published values are picked
 * and two published values (or ranks) of the same period are compared, never subtracted.
 */

/** What `?vs=` names, against the page's place. */
export type VersusTarget =
  | { readonly kind: 'none' }
  | { readonly kind: 'ok'; readonly other: GeoEntity }
  | { readonly kind: 'self' }
  | { readonly kind: 'unknown'; readonly id: string }
  | { readonly kind: 'level'; readonly other: GeoEntity };

/**
 * The place `vs` names, if it can stand beside `place`: a known place (a former id opens the current one, through
 * `lookup`) of the same level, not the place itself. Owner question 7 (assumed): another level is refused.
 */
export function versusTarget(
  vs: string | null | undefined,
  place: GeoEntity | undefined,
  lookup: (id: string) => GeoEntity | undefined,
): VersusTarget {
  const id = vs?.trim();
  if (!id || !place) {
    return { kind: 'none' };
  }
  const other = lookup(id);
  if (!other) {
    return { kind: 'unknown', id };
  }
  if (other.id === place.id) {
    return { kind: 'self' };
  }
  return other.level === place.level ? { kind: 'ok', other } : { kind: 'level', other };
}

/** The address of the side-by-side tab with `other` beside the page's place (merged into the current one). */
export function versusQuery(other: string): Record<string, string | null> {
  return { tab: VERSUS_TAB, vs: other, twins: null };
}

/** Which side: A is the page's place, B the other one. */
export type Side = 'a' | 'b';

/** What the words may say about one pair of values. */
export type PairFinding =
  /** Only one place has a value. */
  | { readonly kind: 'only'; readonly side: Side }
  /** A sensitive or categorical value (ADR-0048): shown as published, never ranked or compared. */
  | { readonly kind: 'unranked' }
  /** A value is a coverage gap: it is not compared. */
  | { readonly kind: 'gap' }
  /** The latest periods differ: the values are not compared. */
  | { readonly kind: 'periods'; readonly a: string; readonly b: string }
  /**
   * Same period: which value is higher (or both the same) and, when the indicator cites a better side and both are
   * ranked, which ranks better (rank 1 = best).
   */
  | {
      readonly kind: 'compared';
      readonly higher: Side | 'same';
      readonly better: Side | 'same' | null;
    };

/** Compares two published values of one indicator, see {@link PairFinding}. */
export function pairFinding(a: RowView | null, b: RowView | null): PairFinding | null {
  if (!a?.latest || !b?.latest) {
    return a?.latest ? { kind: 'only', side: 'a' } : b?.latest ? { kind: 'only', side: 'b' } : null;
  }
  if (!isRanked(a.row.indicator)) {
    return { kind: 'unranked' };
  }
  if (a.flag?.coverageGap || b.flag?.coverageGap) {
    return { kind: 'gap' };
  }
  if (a.latest.period !== b.latest.period) {
    return {
      kind: 'periods',
      a: formatPeriod(a.latest.period),
      b: formatPeriod(b.latest.period),
    };
  }
  const va = a.latest.value;
  const vb = b.latest.value;
  const higher: Side | 'same' = va === vb ? 'same' : va > vb ? 'a' : 'b';
  const ra = a.latest.rank;
  const rb = b.latest.rank;
  const better: Side | 'same' | null =
    rankDirection(a.row.indicator) && typeof ra === 'number' && typeof rb === 'number'
      ? ra === rb
        ? 'same'
        : ra < rb
          ? 'a'
          : 'b'
      : null;
  return { kind: 'compared', higher, better };
}

/** The pair, with more decimals where one value is said to be higher and both would read the same ("23.0 %" twice). */
function toldApart(
  a: RowView | null,
  b: RowView | null,
): { readonly a: RowView | null; readonly b: RowView | null } {
  const finding = pairFinding(a, b);
  if (!a?.latest || !b?.latest || finding?.kind !== 'compared' || finding.higher === 'same') {
    return { a, b };
  }
  const { unit, decimals } = a.row.indicator;
  const apart = decimalsBetween(a.latest.value, b.latest.value, decimals);
  if (apart === decimals) {
    return { a, b };
  }
  const written = (view: RowView, value: number): RowView => ({
    ...view,
    value: formatValue(value, unit, Math.max(apart, view.comparison?.valueDecimals ?? 0)),
  });
  return { a: written(a, a.latest.value), b: written(b, b.latest.value) };
}

/** The finding in words, with the places' names. */
export function findingText(finding: PairFinding, a: string, b: string): string {
  const name = (side: Side) => (side === 'a' ? a : b);
  switch (finding.kind) {
    case 'only': {
      const only = name(finding.side);
      return $localize`:Under two places' values of one indicator when only one place has a value; NAME is that place@@placeVersus.finding.only:Only ${only}:name: has a value.`;
    }
    case 'unranked':
      return $localize`:Under two places' sensitive or categorical values, which are shown but never compared@@placeVersus.finding.unranked:Shown as published, not ranked or compared.`;
    case 'gap':
      return $localize`:Under two places' values when one is a coverage gap, so they are not compared@@placeVersus.finding.gap:The source has no data for one of the values, so they are not compared.`;
    case 'periods': {
      const pa = finding.a;
      const pb = finding.b;
      return $localize`:Under two places' values from different latest periods, e.g. 2023 and 2024@@placeVersus.finding.periods:The latest periods differ (${pa}:periodA: and ${pb}:periodB:), so they are not compared.`;
    }
    case 'compared':
      return comparedText(finding.higher, finding.better, name);
  }
}

function comparedText(
  higher: Side | 'same',
  better: Side | 'same' | null,
  name: (side: Side) => string,
): string {
  if (higher === 'same') {
    return $localize`:Under two places' values of the same period that are equal@@placeVersus.finding.same:Both have the same value.`;
  }
  const high = name(higher);
  if (better === null) {
    return $localize`:Under two places' values of the same period; NAME is the place with the higher value@@placeVersus.finding.higher:${high}:name: is higher.`;
  }
  if (better === higher) {
    return $localize`:Under two places' values of the same period; NAME has the higher value and the better rank@@placeVersus.finding.higherBetter:${high}:name: is higher and ranks better.`;
  }
  if (better === 'same') {
    return $localize`:Under two places' values of the same period; NAME is higher but both share a rank@@placeVersus.finding.higherSameRank:${high}:name: is higher; both share a rank.`;
  }
  const good = name(better);
  return $localize`:Under two places' values of the same period where lower is better; HIGH has the higher value, BETTER the better rank@@placeVersus.finding.higherOtherBetter:${high}:high: is higher; ${good}:better: ranks better.`;
}

/** One indicator of the side-by-side tab: each place's row (null when it has no value) and the words. */
export interface VersusPair {
  readonly key: string;
  readonly a: RowView | null;
  readonly b: RowView | null;
  /** Either row: the indicator, its dataset, its link. */
  readonly view: RowView;
  readonly finding: PairFinding | null;
}

/** One category of the side-by-side tab: its key values for both places. */
export interface VersusCategory {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly pairs: readonly VersusPair[];
  /** The datasets of the pairs shown, each once (for their sources). */
  readonly sourceIds: readonly string[];
}

function rowKey(view: RowView): string {
  return `${view.row.dataset.id}/${view.row.indicator.id}`;
}

/** At most this many values per category, as on the Overview, unless the country's content names more. */
export const VERSUS_PER_CATEGORY = 3;

/**
 * Per category (in `order`, the catalog's), the values both places are shown with: the Overview's key values of
 * each (`keyMetrics`, the page's place's first), those both places have before the others, one per dataset, at most
 * {@link VERSUS_PER_CATEGORY}. The figures the country's content names (`named`, ADR-0127) come after the populations
 * here too, each once: from the first of its datasets both places are in, else either. A category without a ranked key value shows up to two plain values (categorical, not
 * sensitive), side by side and never compared. Categories with nothing to show are left out.
 */
export function versusCategories(
  a: readonly SectionView[],
  b: readonly SectionView[],
  order: readonly string[],
  latestYear: number,
  named: readonly NamedFigure[] = [],
): VersusCategory[] {
  const ids = [...new Set([...a.map((s) => s.id), ...b.map((s) => s.id)])];
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  ids.sort((x, y) => rank(x) - rank(y));
  return ids.flatMap((id) => {
    const sa = a.find((s) => s.id === id) ?? null;
    const sb = b.find((s) => s.id === id) ?? null;
    const rowsA = new Map((sa ? sectionRows(sa) : []).map((v) => [rowKey(v), v] as const));
    const rowsB = new Map((sb ? sectionRows(sb) : []).map((v) => [rowKey(v), v] as const));
    const keyed = [
      ...(sa ? keyMetrics(sa, latestYear, 6) : []),
      ...(sb ? keyMetrics(sb, latestYear, 6) : []),
    ];
    const both = (key: string) => rowsA.has(key) && rowsB.has(key);
    const wanted = named.flatMap((refs) => {
      const found = refs
        .map((r) => `${r.datasetId}/${r.indicatorId}`)
        .map((key) => ({ key, view: rowsA.get(key) ?? rowsB.get(key) }))
        .filter((f) => f.view && overviewScore(f.view, latestYear) !== null);
      const view = (found.find((f) => both(f.key)) ?? found[0])?.view;
      return view ? [view] : [];
    });
    let picked = withNamed(
      sharedFirst(keyed, (v) => both(rowKey(v))),
      wanted,
      VERSUS_PER_CATEGORY,
    );
    if (picked.length === 0) {
      const plain = [...rowsA.values(), ...rowsB.values()].filter(
        (v) => v.latest && !isRanked(v.row.indicator) && !isSensitive(v.row.indicator),
      );
      picked = distinct(plain).slice(0, 2);
    }
    if (picked.length === 0) {
      return [];
    }
    const pairs = picked.map((view) => {
      const key = rowKey(view);
      const ra = rowsA.get(key) ?? null;
      const rb = rowsB.get(key) ?? null;
      return { key, ...toldApart(ra, rb), view, finding: pairFinding(ra, rb) };
    });
    const section = sa ?? sb!;
    return [
      {
        id,
        name: section.name,
        icon: categoryIcon(id),
        pairs,
        sourceIds: [...new Set(pairs.flatMap((p) => p.view.row.dataset.sourceIds))],
      },
    ];
  });
}

/** `views` without repeats, those `first` accepts before the others (order kept). */
function sharedFirst(views: readonly RowView[], first: (v: RowView) => boolean): RowView[] {
  const unique = [...new Map(views.map((v) => [rowKey(v), v] as const)).values()];
  return [...unique.filter(first), ...unique.filter((v) => !first(v))];
}

/** The indicator "Compare in Analytics" opens: the first pair both places have and may be ranked, else the first. */
export function analyticsIndicator(categories: readonly VersusCategory[]): IndicatorRef | null {
  const pairs = categories.flatMap((c) => c.pairs);
  const pick =
    pairs.find((p) => p.a && p.b && isRanked(p.view.row.indicator)) ??
    pairs.find((p) => isRanked(p.view.row.indicator));
  return pick
    ? { datasetId: pick.view.row.dataset.id, indicatorId: pick.view.row.indicator.id }
    : null;
}

/** One category of the two fingerprints: each place's ranked values as dots, and how many sit in each tenth. */
export interface VersusFingerprintRow {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly a: readonly FingerprintDot[];
  readonly b: readonly FingerprintDot[];
  readonly counts: {
    readonly a: { readonly top: number; readonly bottom: number };
    readonly b: { readonly top: number; readonly bottom: number };
  };
}

/** The two places' fingerprints (`fingerprint()` of each) on the same lanes, by category in `order`. */
export function versusFingerprint(
  a: readonly FingerprintRow[],
  b: readonly FingerprintRow[],
  order: readonly string[],
): VersusFingerprintRow[] {
  const ids = [...new Set([...a.map((r) => r.id), ...b.map((r) => r.id)])];
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return ids
    .sort((x, y) => rank(x) - rank(y))
    .map((id) => {
      const ra = a.find((r) => r.id === id);
      const rb = b.find((r) => r.id === id);
      const row = (ra ?? rb)!;
      return {
        id,
        name: row.name,
        icon: row.icon,
        a: ra?.dots ?? [],
        b: rb?.dots ?? [],
        counts: {
          a: { top: ra?.top ?? 0, bottom: ra?.bottom ?? 0 },
          b: { top: rb?.top ?? 0, bottom: rb?.bottom ?? 0 },
        },
      };
    });
}

/** A place the picker offers: its id, name and parent's name. */
export interface VersusChoice {
  readonly id: string;
  readonly name: string;
  readonly parent: string | null;
}

/**
 * The places of `place`'s level matching `query` (the global search's ranking, `shared/indicators/search.ts`: a
 * parent's name helps a query of several words), the place itself and `exclude` left out; at most `limit`. The page
 * gives `entryOf` from `PlaceSearch`, so a town is found by its name without its kind, as in the other searches.
 */
export function versusChoices(
  candidates: readonly GeoEntity[],
  place: GeoEntity,
  exclude: readonly string[],
  query: string,
  parentName: (id: string | undefined) => string | null,
  limit = 8,
  collator?: Intl.Collator,
  entryOf: (place: GeoEntity, choice: VersusChoice) => SearchEntry<VersusChoice> = (e, choice) =>
    searchEntry(choice, e.name, [], choice.parent ? [choice.parent] : []),
): { readonly items: readonly VersusChoice[]; readonly total: number } {
  const entries = candidates
    .filter((e) => e.level === place.level && e.id !== place.id && !exclude.includes(e.id))
    .map((e) => entryOf(e, { id: e.id, name: e.name, parent: parentName(e.parentId) }));
  return search(entries, query, limit, collator);
}

/** What the side-by-side tab is called (`placeTabs`' `versus`): none without `vs`, the other place's name when valid. */
export function versusTabName(target: VersusTarget): { readonly name: string | null } | null {
  return target.kind === 'none' ? null : { name: target.kind === 'ok' ? target.other.name : null };
}
