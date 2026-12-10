import { isModelled } from '../../core/data/indicator-kind';
import { PlaceLatest } from '../../interfaces/place';
import { isRanked } from '../indicators/indicator-traits';
import { ShareRow } from './share-rows';

/** One value the share card shows: the row it comes from and its latest value (with period). */
export interface CardPick {
  readonly label: string;
  readonly row: ShareRow;
  readonly latest: PlaceLatest;
}

/** The card shows at most this many values. */
export const CARD_METRICS = 4;

/**
 * The values of a share card: the catalog's headline indicators the place has (in the catalog's order), then the
 * most recent other values, one per dataset. A modelled value (ADR-0041) or a sensitive or categorical one
 * (ADR-0048) is never a card value; every pick has a latest value with its period.
 */
export function pickCardMetrics(
  rows: readonly ShareRow[],
  kpis: readonly {
    readonly datasetId: string;
    readonly indicatorId: string;
    readonly label: string;
  }[],
  max = CARD_METRICS,
): CardPick[] {
  const eligible = rows.flatMap((row, order) =>
    row.latest && !isModelled(row.indicator) && isRanked(row.indicator)
      ? [{ row, order, latest: row.latest }]
      : [],
  );
  const picks: CardPick[] = [];
  for (const kpi of kpis) {
    const found = eligible.find(
      (e) => e.row.dataset.id === kpi.datasetId && e.row.indicator.id === kpi.indicatorId,
    );
    if (found && picks.length < max) {
      picks.push({ label: kpi.label, row: found.row, latest: found.latest });
    }
  }
  const datasets = new Set(picks.map((p) => p.row.dataset.id));
  const others = eligible
    .filter((e) => !picks.some((p) => p.row === e.row))
    .sort((a, b) =>
      a.latest.period === b.latest.period
        ? a.order - b.order
        : a.latest.period < b.latest.period
          ? 1
          : -1,
    );
  for (const o of others) {
    if (picks.length >= max) {
      break;
    }
    if (!datasets.has(o.row.dataset.id)) {
      datasets.add(o.row.dataset.id);
      picks.push({ label: o.row.indicator.name, row: o.row, latest: o.latest });
    }
  }
  return picks;
}

/** The picks whose series has a line to draw (two values or more): what the embedded trend chart can show. */
export function trendPicks(picks: readonly CardPick[]): CardPick[] {
  return picks.filter((p) => p.row.series.length >= 2);
}
