import { formatNumber } from '../../core/i18n/format';
import { pluralCategory } from '../../core/i18n/locale';
import { CategoryHighlight } from './overview/place-overview';
import { RankPlotRow } from './overview/rank-plot.component';
import { RowView } from './place-dataset.component';
import { ChildGroup, SectionView, StandOutView } from './place-page.views';
import { GeoEntity, GeoLevel } from '../../interfaces/geography';
import { lowerFirst } from '../../core/i18n/text';
import { verdictClass, verdictIcon, comparisonSense } from '../../shared/colour/color-scale';
import { isRanked, rankDirection } from '../../shared/indicators/indicator-traits';
import { percentileWords } from '../../shared/analytics/distribution';
import { PlaceIndicatorRow, standOuts } from './place-file';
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

/**
 * The stand-outs as the Stands out tab draws them, under their category's name: the best (or highest) ones, then the
 * worst (or lowest).
 */
export function standOutRows(
  standOuts: readonly StandOutView[],
  categoryName: (id: string) => string,
): { readonly top: RankPlotRow[]; readonly bottom: RankPlotRow[] } {
  const rows = standOuts.map<RankPlotRow>((s) => ({
    key: rowKey(s.view),
    title: s.view.row.indicator.name,
    icon: s.icon,
    tone: s.tone,
    tab: null,
    subtitle: categoryName(s.view.row.dataset.category),
    view: s.view,
  }));
  return {
    top: rows.filter((r) => (r.view.meter ?? 0) >= 0.5),
    bottom: rows.filter((r) => (r.view.meter ?? 0) < 0.5),
  };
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
