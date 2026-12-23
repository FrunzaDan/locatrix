import { IconName } from '../../core/config/icons.constants';
import { kindLabel } from '../../core/data/indicator-kind';
import { formatPeriod, formatRank, formatValue } from '../../core/i18n/format';
import { fold } from '../../core/i18n/text';
import { CategoryInfo, DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { PlaceArtifact, PlaceLatest } from '../../interfaces/place';
import { valueFlag, ValueFlag } from '../../shared/analytics/flags';
import { rankOrder } from '../../shared/analytics/insights';
import { categoryIcon } from '../../shared/indicators/data-icons';
import {
  categoryLabel,
  hasBetterSide,
  isCategorical,
  isRanked,
  traitNotes,
  rankDirection,
} from '../../shared/indicators/indicator-traits';

/**
 * The Compare page's tables (`/compare`): per top-level category and dataset, every indicator any of the places has,
 * each place's latest published value, period and rank, from the place files (ADR-0037). Nothing is computed from the
 * values: two values are never subtracted. A row marks the best rank only when every value shown is of the same
 * period, ranked (ADR-0048: not sensitive or categorical), not a coverage gap, and the indicator cites a better side;
 * otherwise it says why it is not compared.
 */

/** One place's value in a row. */
export interface CompareCell {
  readonly latest: PlaceLatest;
  /** The value with its unit, or a categorical value's label. */
  readonly value: string;
  readonly period: string;
  readonly flag: ValueFlag | null;
  /** "12th of 3,181" (rank 1 = best with a direction, else the highest); null when not ranked. */
  readonly rank: string | null;
  /** The best rank among the places (shared by ties). */
  readonly best: boolean;
}

/** Why a row with two values or more names no best place. */
export type RowNote = 'unranked' | 'gap' | 'small' | 'periods' | null;

export interface CompareRow {
  readonly key: string;
  readonly dataset: DatasetInfo;
  readonly indicator: IndicatorDefinition;
  /** One per place, in the places' order; null when the place has no value. */
  readonly cells: readonly (CompareCell | null)[];
  readonly note: RowNote;
  /** "Modelled (RCP4.5)" for a modelled indicator; null for an observed one. */
  readonly kind: string | null;
}

export interface CompareDataset {
  readonly dataset: DatasetInfo;
  readonly rows: readonly CompareRow[];
}

export interface CompareCategory {
  /** A top-level category's id. */
  readonly id: string;
  readonly name: string;
  readonly icon: IconName;
  readonly datasets: readonly CompareDataset[];
  readonly rowCount: number;
  /** Per place, the rows where it has the best rank. */
  readonly best: readonly number[];
  /** Rows with a best rank. */
  readonly compared: number;
  /** Each sensitivity or money note of the category's indicators, once. */
  readonly notes: readonly string[];
}

export interface CompareInput {
  /** The places' files in the places' order; null when one could not be loaded. */
  readonly files: readonly (PlaceArtifact | null)[];
  /** Every dataset, in catalog order. */
  readonly datasets: readonly DatasetInfo[];
  /** The catalog's categories, in order (a child names its parent). */
  readonly categories: readonly CategoryInfo[];
  readonly categoryName: (id: string) => string;
  /** Rows whose indicator or dataset name holds this text (case and accents ignored); empty keeps every row. */
  readonly filter?: string;
  /** Keep only rows where every place has a value. */
  readonly sharedOnly?: boolean;
}

/** The top-level category a category belongs to (itself when it has no parent). */
export function topCategory(id: string, categories: readonly CategoryInfo[]): string {
  const byId = new Map(categories.map((c) => [c.id, c] as const));
  let current = id;
  const seen = new Set<string>();
  for (;;) {
    const parent = byId.get(current)?.parent;
    if (!parent || seen.has(parent)) {
      return current;
    }
    seen.add(current);
    current = parent;
  }
}

function cellOf(dataset: DatasetInfo, indicator: IndicatorDefinition, latest: PlaceLatest) {
  const ranked = isRanked(indicator) && typeof latest.rank === 'number' && latest.of >= 2;
  return {
    latest,
    value: isCategorical(indicator)
      ? (categoryLabel(indicator, latest.value) ?? formatValue(latest.value, '', 0))
      : formatValue(latest.value, indicator.unit, indicator.decimals),
    period: formatPeriod(latest.period),
    flag: valueFlag(dataset, latest.flag),
    rank: ranked ? formatRank(latest.rank, latest.of, rankOrder(rankDirection(indicator))) : null,
  };
}

/** Marks the best rank of a row, or says why the row is not compared (see the file's comment). */
export function compareRow(
  dataset: DatasetInfo,
  indicator: IndicatorDefinition,
  latest: readonly (PlaceLatest | null)[],
): CompareRow {
  const base = latest.map((l) => (l ? cellOf(dataset, indicator, l) : null));
  const shown = base.filter((c) => c !== null);
  let note: RowNote = null;
  let bestRank: number | null = null;
  if (shown.length >= 2) {
    if (!isRanked(indicator)) {
      note = 'unranked';
    } else if (shown.some((c) => c.flag?.coverageGap)) {
      note = 'gap';
    } else if (shown.some((c) => c.flag?.smallGroup)) {
      note = 'small';
    } else if (new Set(shown.map((c) => c.latest.period)).size > 1) {
      note = 'periods';
    } else if (hasBetterSide(indicator)) {
      const ranks = shown.map((c) => c.latest.rank);
      if (ranks.every((r) => typeof r === 'number')) {
        const min = Math.min(...ranks);
        // All tied: nobody is better.
        bestRank = ranks.some((r) => r !== min) ? min : null;
      }
    }
  }
  return {
    key: `${dataset.id}/${indicator.id}`,
    dataset,
    indicator,
    cells: base.map((c) =>
      c ? { ...c, best: bestRank !== null && c.latest.rank === bestRank } : null,
    ),
    note,
    kind: kindLabel(indicator),
  };
}

/** The categories of the Compare page, in catalog order; categories and datasets without a row are left out. */
export function compareCategories(input: CompareInput): CompareCategory[] {
  const files = input.files;
  const needle = fold(input.filter?.trim() ?? '');
  const order = input.categories.filter((c) => !c.parent).map((c) => c.id);
  const byTop = new Map<string, CompareDataset[]>();
  for (const dataset of input.datasets) {
    const entries = files.map((f) => f?.datasets.find((d) => d.id === dataset.id) ?? null);
    if (entries.every((e) => e === null)) {
      continue;
    }
    const datasetMatches = !!needle && fold(dataset.title).includes(needle);
    const rows: CompareRow[] = [];
    for (const indicator of dataset.indicators) {
      const latest = entries.map(
        (e) => e?.indicators.find((i) => i.id === indicator.id)?.latest ?? null,
      );
      const count = latest.filter((l) => l !== null).length;
      if (count === 0 || (input.sharedOnly && count < files.length)) {
        continue;
      }
      if (needle && !datasetMatches && !fold(indicator.name).includes(needle)) {
        continue;
      }
      rows.push(compareRow(dataset, indicator, latest));
    }
    if (rows.length > 0) {
      const top = topCategory(dataset.category, input.categories);
      byTop.set(top, [...(byTop.get(top) ?? []), { dataset, rows }]);
    }
  }
  const rankOf = (id: string) => {
    const i = order.indexOf(id);
    return i < 0 ? order.length : i;
  };
  return [...byTop.keys()]
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b))
    .map((id) => {
      const datasets = byTop.get(id) ?? [];
      const rows = datasets.flatMap((d) => d.rows);
      const best = files.map((_, i) => rows.filter((r) => r.cells[i]?.best).length);
      return {
        id,
        name: input.categoryName(id),
        icon: categoryIcon(id),
        datasets,
        rowCount: rows.length,
        best,
        compared: rows.filter((r) => r.cells.some((c) => c?.best)).length,
        notes: [...new Set(rows.flatMap((r) => traitNotes(r.indicator)))],
      };
    });
}
