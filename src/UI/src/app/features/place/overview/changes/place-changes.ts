import { percentChange } from '../../../../shared/analytics/computed-values';
import { valueFlag } from '../../../../shared/analytics/flags';
import { consecutivePeriods, missingPeriods } from '../../../../shared/analytics/period-steps';
import { hasBetterSide } from '../../../../shared/indicators/indicator-traits';
import { RowView } from '../../place-dataset.component';
import { PlacePoint } from '../../place-file';
import { SectionView } from '../../place-page.views';
import { keyMetrics } from '../place-overview';

/**
 * "What changed" on the Overview (UX wave 6, ADR-0080): the place's largest moves between two consecutive published
 * periods of its key values. Only the two published values of each move are the source's; the change between them is
 * the % change Explore's change map computes (`percentChange`, `shared/analytics/computed-values.ts`), and the page
 * says so. Nothing else is computed.
 *
 * Rules:
 * - Candidates: the place's key values, the ones the Overview's category cards show (`keyMetrics`: rows whose
 *   `overviewScore` is not null, so no ancestor's, sensitive, categorical, modelled or band-bound value; at most three
 *   per category, one per dataset), in page order. Not the ones only the country's content names (`key-values`): the
 *   births of a village jump from year to year and would fill the timeline. Every row of the place would let tiny budget lines dominate (a
 *   line going from 22 thousand to 17 million lei is a +78,000 % move).
 * - Each pair of neighbouring published values of a row's series is a possible move. Left out, and counted by reason
 *   (in this order): the later value carries a `seriesBreak` flag (a break falls between them); either value carries
 *   any other flag (provisional, estimated, a coverage gap…); the two periods are not consecutive in the dataset's
 *   frequency (a missing year, a snapshot) and a period the dataset publishes lies between them (so elections four
 *   years apart are a move); the earlier value is 0 or below (a % change has no meaning there, as on
 *   Explore's change map).
 * - Picked: the largest moves by size of the % change (|change|), at most {@link CHANGES_MAX}, at most
 *   {@link CHANGES_PER_DATASET} per dataset; ties in page order (section, row, then the newer pair first). The newest
 *   move of each row ranks as if it were {@link LATEST_BONUS} times its size, so a recent move beats an older one of
 *   about the same size; the change shown is never altered.
 * - The timeline: newest first (by the later period's year, then the end of the period within that year: a month, a
 *   quarter's last month, a year's December), ties in page order.
 */

/** The most moves in the timeline. */
export const CHANGES_MAX = 8;
/** The most moves of one dataset, so one table does not fill the timeline. */
export const CHANGES_PER_DATASET = 2;
/** How much larger a row's newest move counts when picking (never when shown). */
export const LATEST_BONUS = 1.25;

/** One move of a key value between two consecutive published periods. */
export interface PlaceMove {
  /** `dataset/indicator/period`, unique on the page. */
  readonly key: string;
  readonly view: RowView;
  /** The tab (top-level category) that holds the row. */
  readonly sectionId: string;
  /** The earlier and the later published value, as the place file publishes them. */
  readonly from: PlacePoint;
  readonly to: PlacePoint;
  /** % change from `from` to `to`, computed: (b − a) / a × 100. */
  readonly change: number;
  /** The row's newest move. */
  readonly latest: boolean;
  /** Page order of the row (section, then row). */
  readonly order: number;
}

/** Pairs of published values left out, by reason. */
export interface MovesLeftOut {
  /** Across a break in the series (the later value's flag marks one). */
  readonly breaks: number;
  /** Either value carries another flag. */
  readonly flagged: number;
  /** The two periods are not consecutive in the dataset's frequency. */
  readonly gaps: number;
  /** The earlier value is 0 or below: no % change. */
  readonly base: number;
}

export interface PlaceChanges {
  /** The moves shown, in timeline order (newest first). */
  readonly moves: readonly PlaceMove[];
  /** Pairs of neighbouring published values considered (moves and left out). */
  readonly pairs: number;
  /** Moves that could be shown (before the caps). */
  readonly possible: number;
  readonly leftOut: MovesLeftOut;
}

/** One year of the timeline and its moves, newest first. */
export interface ChangeYear {
  readonly year: string;
  readonly moves: readonly PlaceMove[];
}

type Reason = keyof MovesLeftOut;

/** The moves of one row's series, oldest first, and the pairs left out with their reason. */
export function rowMoves(
  view: RowView,
  sectionId: string,
  order: number,
): { readonly moves: PlaceMove[]; readonly leftOut: Reason[] } {
  const { dataset, indicator, series } = view.row;
  const moves: PlaceMove[] = [];
  const leftOut: Reason[] = [];
  for (let i = 1; i < series.length; i++) {
    const from = series[i - 1];
    const to = series[i];
    const fromFlag = valueFlag(dataset, from.flag);
    const toFlag = valueFlag(dataset, to.flag);
    if (toFlag?.seriesBreak) {
      leftOut.push('breaks');
      continue;
    }
    if (fromFlag || toFlag) {
      leftOut.push('flagged');
      continue;
    }
    // Consecutive in the frequency, or with no period the dataset publishes between them (elections every 4 years).
    const between = missingPeriods(from.period, to.period, dataset.temporalResolution);
    const unpublishedOnly =
      between.length > 0 &&
      dataset.periods.length > 0 &&
      between.every((x) => !dataset.periods.includes(x));
    if (
      !consecutivePeriods(from.period, to.period, dataset.temporalResolution) &&
      !unpublishedOnly
    ) {
      leftOut.push('gaps');
      continue;
    }
    const change = percentChange(from.value, to.value);
    if (change === null) {
      leftOut.push('base');
      continue;
    }
    moves.push({
      key: `${dataset.id}/${indicator.id}/${to.period}`,
      view,
      sectionId,
      from,
      to,
      change,
      latest: false,
      order,
    });
  }
  const last = moves.at(-1);
  if (last) {
    moves[moves.length - 1] = { ...last, latest: true };
  }
  return { moves, leftOut };
}

/** The year of a period (its first four digits) and where it ends in that year (1–12), for the timeline's order. */
function periodEnd(period: string): { readonly year: number; readonly month: number } {
  const year = Number(/^\d{4}/.exec(period)?.[0] ?? 0);
  const quarter = /^\d{4}-Q([1-4])$/.exec(period);
  if (quarter) {
    return { year, month: Number(quarter[1]) * 3 };
  }
  const month = /^\d{4}-(\d{2})$/.exec(period);
  return { year, month: month ? Number(month[1]) : 12 };
}

/** Newest first by the later period, ties in page order (then the newer pair of a row first). */
export function timelineOrder(a: PlaceMove, b: PlaceMove): number {
  const ea = periodEnd(a.to.period);
  const eb = periodEnd(b.to.period);
  return eb.year - ea.year || eb.month - ea.month || a.order - b.order;
}

/** The place's largest moves (see the rules above); `latestYear` as the Overview's cards are picked with. */
export function placeChanges(
  sections: readonly SectionView[],
  latestYear: number,
  max = CHANGES_MAX,
  perDataset = CHANGES_PER_DATASET,
): PlaceChanges {
  const leftOut = { breaks: 0, flagged: 0, gaps: 0, base: 0 };
  const all: PlaceMove[] = [];
  let order = 0;
  for (const section of sections) {
    for (const view of keyMetrics(section, latestYear)) {
      const found = rowMoves(view, section.id, order++);
      all.push(...found.moves);
      for (const reason of found.leftOut) {
        leftOut[reason]++;
      }
    }
  }
  const weight = (m: PlaceMove) => Math.abs(m.change) * (m.latest ? LATEST_BONUS : 1);
  const ranked = all
    .map((move, i) => ({ move, i }))
    .sort(
      (a, b) =>
        weight(b.move) - weight(a.move) ||
        a.move.order - b.move.order ||
        // The newer pair of a row first.
        b.i - a.i,
    );
  const picked: PlaceMove[] = [];
  const perSet = new Map<string, number>();
  for (const { move } of ranked) {
    if (picked.length >= max) {
      break;
    }
    const id = move.view.row.dataset.id;
    const n = perSet.get(id) ?? 0;
    if (n < perDataset) {
      perSet.set(id, n + 1);
      picked.push(move);
    }
  }
  return {
    moves: picked.sort(timelineOrder),
    pairs: all.length + leftOut.breaks + leftOut.flagged + leftOut.gaps + leftOut.base,
    possible: all.length,
    leftOut,
  };
}

/** The timeline's moves grouped under their year markers (the later period's year), newest first. */
export function changeYears(moves: readonly PlaceMove[]): ChangeYear[] {
  const years: { year: string; moves: PlaceMove[] }[] = [];
  for (const move of moves) {
    const year = String(periodEnd(move.to.period).year);
    const last = years.at(-1);
    if (last?.year === year) {
      last.moves.push(move);
    } else {
      years.push({ year, moves: [move] });
    }
  }
  return years;
}

/**
 * How a move is coloured and said: with a cited better side (`direction`), better (green) or worse (red); without
 * one, higher (green) or lower (ochre, never red), the words saying higher or lower only. No change: neutral.
 */
export type MoveTone = 'better' | 'worse' | 'higher' | 'lower' | 'same';

export function moveTone(move: Pick<PlaceMove, 'change' | 'view'>): MoveTone {
  if (move.change === 0) {
    return 'same';
  }
  const up = move.change > 0;
  const indicator = move.view.row.indicator;
  if (!hasBetterSide(indicator)) {
    return up ? 'higher' : 'lower';
  }
  const better = indicator.direction === 'higher-is-better' ? up : !up;
  return better ? 'better' : 'worse';
}

/** The `lx-verdict-*` class of a tone (styles.scss, colours from `palette.ts`); none for no change. */
export function toneClass(tone: MoveTone): string {
  switch (tone) {
    case 'better':
    case 'higher':
      return 'lx-verdict-better';
    case 'worse':
      return 'lx-verdict-worse';
    case 'lower':
      return 'lx-verdict-lower';
    default:
      return '';
  }
}
