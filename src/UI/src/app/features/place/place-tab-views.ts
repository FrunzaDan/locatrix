import { formatNumber } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { CategoryHighlight } from './overview/place-overview';
import { RankPlotRow } from './overview/rank-plot.component';
import { RowView } from './place-dataset.component';
import { ChildGroup, SectionView, StandOutView } from './place-page.views';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { lowerFirst } from '../../core/i18n/text';
import { verdictClass, verdictIcon, comparisonSense } from '../../shared/colour/color-scale';
import { isRanked, isRate, rankDirection } from '../../shared/indicators/indicator-traits';
import { percentileWords } from '../../shared/analytics/distribution';
import { PlaceIndicatorRow, STAND_OUT_MIN_PEERS, standOuts } from './place-file';
import { ChildPlace } from './place-children-table.component';

/** The view models of the place page's tabs (2026-12-09), already in words. */

function rowKey(view: RowView): string {
  return `${view.row.dataset.id}/${view.row.indicator.id}`;
}

/** Each category's key values with a position among peers, drawn at the top of its tab, by category id. */
export function categoryKeyRows(
  highlights: readonly CategoryHighlight[],
): Map<string, RankPlotRow[]> {
  return new Map(
    highlights.map((h) => [
      h.id,
      h.metrics
        .filter((m) => m.meter !== null)
        .map((m) => ({
          key: rowKey(m),
          title: m.row.indicator.name,
          icon: null,
          tab: null,
          subtitle: null,
          view: m,
        })),
    ]),
  );
}

/** The stand-outs of one category in one list of the Stands out tab, the ones to read first on top. */
export interface StandOutGroup {
  /** The category, which is also its tab. */
  readonly id: string;
  readonly name: string;
  readonly rows: readonly RankPlotRow[];
}

/**
 * The stand-outs as the Stands out tab draws them: the best (or highest) ones, then the worst (or lowest), each by the
 * page's category tabs, in their order (ADR-0126).
 */
export function standOutGroups(
  standOuts: readonly StandOutView[],
  sections: readonly SectionView[],
): { readonly top: StandOutGroup[]; readonly bottom: StandOutGroup[] } {
  const groups = (side: readonly StandOutView[]) =>
    sections.flatMap((section) => {
      const datasets = new Set(sectionDatasetLinks(section).map((d) => d.id));
      const own = side.filter((s) => datasets.has(s.view.row.dataset.id));
      return own.length > 0
        ? [{ id: section.id, name: section.name, rows: mostTelling(own).map(standOutRow) }]
        : [];
    });
  return {
    top: groups(standOuts.filter((s) => isHigh(s.view))),
    bottom: groups(standOuts.filter((s) => !isHigh(s.view))),
  };
}

/**
 * The most extreme first, as they come. Many tie (a big city is the highest in every total): among equals the shares
 * and rates come before the totals, then each dataset's first value before any dataset's second.
 */
function mostTelling(standOuts: readonly StandOutView[]): StandOutView[] {
  const seen = new Map<string, number>();
  return standOuts
    .map((s) => {
      const { dataset, indicator } = s.view.row;
      const extreme = Math.abs((s.view.meter ?? 0.5) - 0.5);
      const total = isRate(indicator) ? 0 : 1;
      const tie = `${extreme}/${total}/${dataset.id}`;
      const nth = seen.get(tie) ?? 0;
      seen.set(tie, nth + 1);
      return { s, extreme, total, nth };
    })
    .sort((a, b) => b.extreme - a.extreme || a.total - b.total || a.nth - b.nth)
    .map(({ s }) => s);
}

function standOutRow(s: StandOutView): RankPlotRow {
  return {
    key: rowKey(s.view),
    title: s.view.row.indicator.name,
    icon: s.icon,
    tone: s.tone,
    tab: null,
    subtitle: null,
    view: s.view,
  };
}

/** Whether a stand-out value is among the best or highest; the others are among the worst or lowest. */
export function isHigh(view: RowView): boolean {
  return (view.meter ?? 0) >= 0.5;
}

/**
 * How many values each list of the Stands out tab has, for the numbers that lead there; null where nothing can stand out
 * (the country, or fewer places than {@link STAND_OUT_MIN_PEERS}, as the regions).
 */
export function standOutTenths(
  standOuts: readonly StandOutView[],
  peers: number | null,
): { readonly top: number; readonly bottom: number } | null {
  if (peers === null || peers < STAND_OUT_MIN_PEERS) {
    return null;
  }
  const top = standOuts.filter((s) => isHigh(s.view)).length;
  return { top, bottom: standOuts.length - top };
}

/** The datasets of a category, for its tab's "jump to" links, in page order. */
export function sectionDatasetLinks(section: SectionView): { id: string; title: string }[] {
  return [...section.datasets, ...section.children.flatMap((c) => c.datasets)].map((d) => ({
    id: d.dataset.id,
    title: d.dataset.title,
  }));
}

/** "42 values · 5 datasets" under a category tab's heading. */
export function categoryCountText(values: number, datasets: number): string {
  const v = formatNumber(values);
  const d = formatNumber(datasets);
  const valueText =
    pluralCategory(values) === 'one'
      ? $localize`:Under a category's heading on a place's page, how many values it has; exactly one@@placeTabs.category.valuesOne:${v}:count: value`
      : pluralCategory(values) === 'few'
        ? $localize`:Under a category's heading on a place's page, how many values it has; a few (Romanian 2–19)@@placeTabs.category.valuesFew:${v}:count: values`
        : $localize`:Under a category's heading on a place's page, how many values it has; many@@placeTabs.category.valuesOther:${v}:count: values`;
  const datasetText =
    pluralCategory(datasets) === 'one'
      ? $localize`:Under a category's heading on a place's page, how many datasets its values come from; exactly one@@placeTabs.category.datasetsOne:${d}:count: dataset`
      : pluralCategory(datasets) === 'few'
        ? $localize`:Under a category's heading on a place's page, how many datasets its values come from; a few (Romanian 2–19)@@placeTabs.category.datasetsFew:${d}:count: datasets`
        : $localize`:Under a category's heading on a place's page, how many datasets its values come from; many@@placeTabs.category.datasetsOther:${d}:count: datasets`;
  return `${valueText} · ${datasetText}`;
}

/** The stand-out values in words, with their verdict icon and tone. Sensitive and categorical values never stand out (ADR-0048). */
export function standOutViews(
  rows: readonly PlaceIndicatorRow[],
  views: readonly RowView[],
  levelNoun: string,
): StandOutView[] {
  const byRow = new Map(views.map((v) => [v.row, v] as const));
  return standOuts(rows.filter((r) => isRanked(r.indicator))).map((s) => {
    const direction = rankDirection(s.row.indicator);
    const verdict = s.side === 'top' ? 'better' : 'worse';
    const sense = comparisonSense(s.row.indicator);
    return {
      view: byRow.get(s.row)!,
      text:
        percentileWords(
          {
            rank: s.latest.rank ?? s.latest.of,
            of: s.latest.of,
            tied: s.latest.tied,
            percentile: s.percentile,
          },
          direction,
          levelNoun,
        ) ?? '',
      icon: verdictIcon(verdict, sense),
      tone: verdictClass(verdict, sense),
    };
  });
}

/** The places inside a place, one table per level, coarse first (`levelOrder`: the country's levels in order). */
export function childGroups(
  place: GeoEntity,
  levelOrder: readonly string[],
  children: readonly GeoEntity[],
  levelPlural: (level: GeoLevel) => string,
): ChildGroup[] {
  const byLevel = new Map<GeoLevel, ChildPlace[]>();
  for (const child of children) {
    byLevel.set(child.level, [
      ...(byLevel.get(child.level) ?? []),
      { id: child.id, name: child.name },
    ]);
  }
  return [...byLevel]
    .sort(([a], [b]) => levelOrder.indexOf(a) - levelOrder.indexOf(b))
    .map(([level, places]) => {
      const plural = levelPlural(level);
      const name = place.name;
      return {
        level,
        caption: $localize`:Caption of the table of the places of one level inside a place, e.g. Municipalities in Cluj@@placePage.page.childrenCaption:${plural}:places: in ${name}:place:`,
        noun: lowerFirst(plural),
        places,
      };
    });
}
