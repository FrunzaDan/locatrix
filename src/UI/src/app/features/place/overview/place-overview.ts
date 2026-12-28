import { IconName } from '../../../core/config/icons.constants';
import { isModelled } from '../../../core/data/indicator-kind';
import { categoryIcon } from '../../../shared/indicators/data-icons';
import {
  isRanked,
  isRate,
  offeredInPickers,
  rankDirection,
} from '../../../shared/indicators/indicator-traits';
import { CompositionView, RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import { valueFlag } from '../../../shared/analytics/flags';
import { breaksBetween } from '../../../shared/analytics/series-breaks';
import { standOutEnd } from '../../../shared/analytics/small-groups';

/**
 * The Overview tab's choices (2026-12-09): which published values of each category it shows first. Nothing is computed
 * here: it only picks rows the page already shows in full on the category's tab, by rules the tab says in words.
 */

/** The most values shown per category on the Overview, unless the country's content names more ({@link keyMetrics}). */
export const OVERVIEW_PER_CATEGORY = 3;
/** A series this long (or longer) is drawn as a trend on the Overview. */
export const TREND_MIN_POINTS = 5;

/** One category on the Overview: its key values and how many values its tab holds. */
export interface CategoryHighlight {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly metrics: readonly RowView[];
  /** Every value on the category's tab, an ancestor's included. */
  readonly valueCount: number;
  readonly datasetCount: number;
}

/** The place's own rows of a section, sub-categories included, in page order. */
export function sectionRows(section: SectionView): RowView[] {
  return [...section.datasets, ...section.children.flatMap((c) => c.datasets)]
    .filter((d) => !d.from)
    .flatMap((d) => d.rows);
}

/**
 * How strongly a row asks to be on the Overview; null when it may not be (an ancestor's value, a sensitive or
 * categorical one (ADR-0048), a modelled one (ADR-0041), a band's bound, no latest value). A population first, then
 * values with a better side, rates and shares (comparable between places of any size), long and recent series.
 */
export function overviewScore(view: RowView, latestYear: number): number | null {
  const { indicator, dataset } = view.row;
  if (
    view.from ||
    !view.latest ||
    !isRanked(indicator) ||
    isModelled(indicator) ||
    !offeredInPickers({ dataset, indicator })
  ) {
    return null;
  }
  let score = 0;
  if (indicator.concept?.startsWith('population')) {
    score += 8;
  }
  if (rankDirection(indicator)) {
    score += 4;
  }
  if (isRate(indicator)) {
    score += 2;
  }
  if (view.row.series.length >= TREND_MIN_POINTS) {
    score += 1;
  }
  const year = Number(/^\d{4}/.exec(view.latest.period)?.[0]);
  if (Number.isFinite(year) && latestYear - year <= 3) {
    score += 1;
  }
  return score;
}

/** A figure the country's content names for its category's card: the same thing in one or more datasets, best first. */
export type NamedFigure = readonly {
  readonly datasetId: string;
  readonly indicatorId: string;
}[];

const isPopulation = (view: RowView): boolean =>
  !!view.row.indicator.concept?.startsWith('population');

/**
 * The key values of a section: the best-scored rows, one per dataset (so one table does not fill the card) and one per
 * `concept` (two datasets may publish the same population, ADR-0127), ties kept in page order. The figures the
 * country's content names (`named`, ADR-0127) come right after the populations, whatever their score, each as the
 * first of its datasets the place has a value in; a card with them may hold more than `max`.
 */
export function keyMetrics(
  section: SectionView,
  latestYear: number,
  max = OVERVIEW_PER_CATEGORY,
  named: readonly NamedFigure[] = [],
): RowView[] {
  const scored = sectionRows(section)
    .map((view, order) => ({ view, order, score: overviewScore(view, latestYear) }))
    .filter((s): s is { view: RowView; order: number; score: number } => s.score !== null)
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .map((s) => s.view);
  const wanted = named.flatMap((refs) => {
    const found = refs
      .map((r) =>
        scored.find(
          (v) => v.row.dataset.id === r.datasetId && v.row.indicator.id === r.indicatorId,
        ),
      )
      .find((v) => v !== undefined);
    return found ? [found] : [];
  });
  return withNamed(scored, wanted, max);
}

/**
 * The populations of `views`, then the `wanted` ones, then the others in their order, one per dataset and per concept:
 * at most `max`, or as many as the populations and the wanted ones are.
 */
export function withNamed(
  views: readonly RowView[],
  wanted: readonly RowView[],
  max: number,
): RowView[] {
  const populations = distinct(views.filter(isPopulation)).slice(0, max);
  const first = [...populations, ...wanted.filter((v) => !populations.includes(v))];
  return distinct(views, first).slice(0, Math.max(max, first.length));
}

/** `first`, then the `views` of a dataset and a concept not there yet. */
export function distinct(views: readonly RowView[], first: readonly RowView[] = []): RowView[] {
  const picked = [...first];
  const datasets = new Set(first.map((v) => v.row.dataset.id));
  const concepts = new Set(first.map((v) => v.row.indicator.concept));
  for (const view of views) {
    const { dataset, indicator } = view.row;
    if (datasets.has(dataset.id) || (indicator.concept && concepts.has(indicator.concept))) {
      continue;
    }
    datasets.add(dataset.id);
    concepts.add(indicator.concept);
    picked.push(view);
  }
  return picked;
}

/** Each section with its key values; a section with none still shows, with its counts. */
export function categoryHighlights(
  sections: readonly SectionView[],
  latestYear: number,
  named: readonly NamedFigure[] = [],
): CategoryHighlight[] {
  return sections.map((s) => {
    const datasets = [...s.datasets, ...s.children.flatMap((c) => c.datasets)];
    return {
      id: s.id,
      name: s.name,
      icon: categoryIcon(s.id),
      metrics: keyMetrics(s, latestYear, OVERVIEW_PER_CATEGORY, named),
      valueCount: datasets.reduce((n, d) => n + d.rows.length, 0),
      datasetCount: datasets.length,
    };
  });
}

/** What the page holds of the place itself: an ancestor's values stand on the tabs too, and are not counted here. */
export function coverageOf(
  sections: readonly SectionView[],
  missing: number,
): {
  readonly values: number;
  readonly categories: number;
  readonly datasets: number;
  /** The datasets published for the level: those with a value here and the `missing` ones. */
  readonly published: number;
  readonly share: number;
} {
  const own = sections
    .map((s) => ({
      values: sectionRows(s).length,
      datasets: [...s.datasets, ...s.children.flatMap((c) => c.datasets)].filter((d) => !d.from)
        .length,
    }))
    .filter((s) => s.datasets > 0);
  const datasets = own.reduce((n, s) => n + s.datasets, 0);
  const published = datasets + missing;
  return {
    values: own.reduce((n, s) => n + s.values, 0),
    categories: own.length,
    datasets,
    published,
    share: published > 0 ? datasets / published : 0,
  };
}

/** One row of the "where it ranks" chart: a category's first ranked key value. */
export interface ProfileRow {
  readonly categoryId: string;
  readonly categoryName: string;
  readonly icon: IconName;
  readonly view: RowView;
}

/** The first key value with a position among peers of each category, in category order. */
export function rankProfile(highlights: readonly CategoryHighlight[]): ProfileRow[] {
  return highlights.flatMap((h) => {
    const view = h.metrics.find((m) => m.meter !== null);
    return view ? [{ categoryId: h.id, categoryName: h.name, icon: h.icon, view }] : [];
  });
}

/** The place's population and area rows (catalog `concept`, ADR-0057), for the facts beside the map. */
export function glanceRows(sections: readonly SectionView[]): {
  readonly population: RowView | null;
  readonly area: RowView | null;
} {
  const rows = sections.flatMap(sectionRows).filter((r) => r.latest);
  return {
    population:
      rows.find((r) => r.row.indicator.concept === 'population.domicile') ??
      rows.find((r) => r.row.indicator.concept?.startsWith('population')) ??
      null,
    area: rows.find((r) => r.row.indicator.concept?.startsWith('area')) ?? null,
  };
}

/**
 * The series drawn large on the Overview: the key value with the longest series of at least
 * {@link TREND_MIN_POINTS} points, a population first; null when none is that long.
 */
export function featuredTrend(highlights: readonly CategoryHighlight[]): RowView | null {
  const candidates = highlights
    .flatMap((h) => h.metrics)
    .filter((m) => m.row.series.length >= TREND_MIN_POINTS);
  const population = candidates.find((m) => m.row.indicator.concept?.startsWith('population'));
  if (population) {
    return population;
  }
  return candidates.reduce<RowView | null>(
    (best, m) => (!best || m.row.series.length > best.row.series.length ? m : best),
    null,
  );
}

/**
 * Full bars shown on the Overview: the first of each section whose parts are not sensitive (identity data stays on
 * its tab, with its note), at most `max`.
 */
export function overviewCompositions(
  sections: readonly SectionView[],
  max = 2,
): { readonly sectionId: string; readonly composition: CompositionView }[] {
  const found: { sectionId: string; composition: CompositionView }[] = [];
  for (const s of sections) {
    const datasets = [...s.datasets, ...s.children.flatMap((c) => c.datasets)].filter(
      (d) => !d.from,
    );
    for (const d of datasets) {
      const plain = d.dataset.indicators.every((i) => !i.sensitivity);
      const composition = plain ? d.compositions.find((c) => c.parts.length > 1) : undefined;
      if (composition) {
        found.push({ sectionId: s.id, composition });
        break;
      }
    }
    if (found.length >= max) {
      break;
    }
  }
  return found;
}

/** One ranked value on the fingerprint: where it sits (0–1) and what it is. */
export interface FingerprintDot {
  readonly key: string;
  readonly view: RowView;
  readonly meter: number;
}

/** One category's row of the fingerprint: every ranked value of the place in it, and how many sit in each tenth. */
export interface FingerprintRow {
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly dots: readonly FingerprintDot[];
  readonly top: number;
  readonly bottom: number;
}

/**
 * The place's profile: per category, every own ranked value at its percentile among the places of its level (the
 * published `percentile`, nothing computed), with the count of values in the top and bottom 10 % (`standOutEnd`:
 * widely shared values and low counts of a small place left out). Categories with no ranked value are left out.
 */
export function fingerprint(sections: readonly SectionView[]): FingerprintRow[] {
  return sections.flatMap((s) => {
    const dots = sectionRows(s).flatMap((view) =>
      view.meter !== null && isRanked(view.row.indicator)
        ? [{ key: `${view.row.dataset.id}/${view.row.indicator.id}`, view, meter: view.meter }]
        : [],
    );
    const ends = dots.map((d) =>
      d.view.latest ? standOutEnd(d.view.row.indicator, d.view.latest) : null,
    );
    return dots.length > 0
      ? [
          {
            id: s.id,
            name: s.name,
            icon: categoryIcon(s.id),
            dots,
            top: ends.filter((e) => e === 'top').length,
            bottom: ends.filter((e) => e === 'bottom').length,
          },
        ]
      : [];
  });
}

/**
 * A series drawn as a small chart in "Over time": its row and which way it went, from the first published value to the
 * last. `first` is the first value after the last break in the series: across a break there is no change (ADR-0106).
 */
export interface TrendTile {
  readonly view: RowView;
  readonly first: { readonly period: string; readonly value: number };
  readonly last: { readonly period: string; readonly value: number };
  /** Last minus first, for the arrow only (never shown as a number); null when only the last follows the new method. */
  readonly change: number | null;
}

/** The key values with the longest series (at least 3 points), longest first, at most `max`. */
export function trendTiles(highlights: readonly CategoryHighlight[], max = 6): TrendTile[] {
  return highlights
    .flatMap((h) => h.metrics)
    .filter((m) => m.row.series.length >= 3)
    .sort((a, b) => b.row.series.length - a.row.series.length)
    .slice(0, max)
    .map((view) => {
      const { series, dataset } = view.row;
      const last = series[series.length - 1];
      const flagged = series.map((p) => ({ period: p.period, flag: valueFlag(dataset, p.flag) }));
      const start = breaksBetween(flagged, series[0].period, last.period).at(-1)?.period;
      const first = series.find((p) => p.period === start) ?? series[0];
      return { view, first, last, change: first === last ? null : last.value - first.value };
    });
}

/** One bar of the neighbours chart. */
export interface NeighbourBar {
  readonly id: string;
  readonly name: string;
  readonly value: number;
  /** The bar's length, 0–1 of the largest value shown. */
  readonly share: number;
  readonly isPlace: boolean;
}

/**
 * The place and its neighbours with a value, largest first: the values the map is coloured with, as published.
 * Fewer than two places: nothing to compare.
 */
export function neighbourBars(
  values: ReadonlyMap<string, number>,
  place: { readonly id: string; readonly name: string },
  neighbours: readonly { readonly id: string; readonly name: string }[],
): NeighbourBar[] {
  const rows = [{ id: place.id, name: place.name }, ...neighbours].flatMap((p) => {
    const value = values.get(p.id);
    return value !== undefined && Number.isFinite(value) ? [{ ...p, value }] : [];
  });
  if (rows.length < 2) {
    return [];
  }
  const max = Math.max(...rows.map((r) => Math.abs(r.value)));
  return rows
    .sort((a, b) => b.value - a.value)
    .map((r) => ({
      ...r,
      share: max > 0 ? Math.max(0, r.value) / max : 0,
      isPlace: r.id === place.id,
    }));
}
