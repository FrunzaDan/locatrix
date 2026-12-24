import { indicatorKey } from '../../../interfaces/catalog';
import { isRanked, offeredInPickers } from '../../../shared/indicators/indicator-traits';
import { RowView } from '../place-dataset.component';
import { SectionView } from '../place-page.views';
import { ProfileRow, sectionRows } from './place-overview';

/**
 * The figure the Overview looks at (ADR-0121): the one value its map, neighbours, distribution and trend show. The
 * address names it (`figure=<dataset>/<indicator>`), so a link opens the page on it.
 */
export const FIGURE_PARAM = 'figure';

/** `<dataset>/<indicator>` of a row, as the address and the pickers write it. */
export function figureKey(view: RowView): string {
  const { dataset, indicator } = view.row;
  return indicatorKey({ datasetId: dataset.id, indicatorId: indicator.id });
}

/**
 * The rows the Overview can look at, by key: the place's own latest values the map can draw. Left out: another place's
 * value, a sensitive or categorical one (ADR-0048: never lined up by size), a band's bound.
 */
export function figureRows(sections: readonly SectionView[]): ReadonlyMap<string, RowView> {
  return new Map(
    sections
      .flatMap(sectionRows)
      .filter(
        (v) =>
          !v.from &&
          !!v.latest &&
          !!v.explore &&
          isRanked(v.row.indicator) &&
          offeredInPickers({ dataset: v.row.dataset, indicator: v.row.indicator }),
      )
      .map((v) => [figureKey(v), v] as const),
  );
}

/** What the Overview looks at when the address names nothing it can: the population, else the first ranked key value. */
export function defaultFigure(
  population: RowView | null,
  profile: readonly ProfileRow[],
): RowView | null {
  return population?.explore ? population : (profile[0]?.view ?? null);
}
