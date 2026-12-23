import { IndicatorDirection } from '../../interfaces/catalog';
import { isModelled, KindOf } from '../../core/data/indicator-kind';
import { isRanked, TraitsOf } from '../indicators/indicator-traits';
import { rankAt, rankMap } from './insights';
import { ObservationIndex } from './observation-index';
import { moverWord, MoverWord } from './dashboard-movers';
import { ColorTheme, aboveArm, ratingColor } from '../../core/theme/palette';
import { ReferenceSense } from '../colour/color-scale';

/**
 * Ranks over the years (Compare, wave 17, agent R): where each compared place stood among the places of its level in
 * every period, from the published observations only. Ranks follow `rankAt` and `rankMap` (best or highest first,
 * ties share the better rank, coverage gaps get none), so a rank here is the one the place page shows.
 */

/** A compared place and the places it is ranked among (every entity of its level). */
export interface RankInput {
  readonly id: string;
  readonly peers: readonly string[];
}

/** One place's rank in one period, with the value it comes from and how many places were ranked. */
export interface RankPoint {
  readonly period: string;
  readonly rank: number;
  /** Places ranked in the period (those with a measured value). */
  readonly of: number;
  readonly value: number;
  /** The period of a break in the series since the place's previous ranked period (ADR-0106); absent when none. */
  readonly changed?: string;
}

export interface RankHistory {
  readonly id: string;
  /** Oldest first; a period in which the place has no ranked value is absent. */
  readonly points: readonly RankPoint[];
}

/** Whether the rank view is offered: places may be ranked by the indicator (ADR-0048) and it is observed (ADR-0041). */
export function offersRanks(indicator: (TraitsOf & KindOf) | null | undefined): boolean {
  return !!indicator && isRanked(indicator) && !isModelled(indicator);
}

/**
 * Each place's rank per period. `peers` arrays shared by several places (same level) are ranked once per period.
 * Periods are those of the indicator in which at least one compared place has a value.
 */
export function rankHistory(
  index: ObservationIndex,
  indicatorId: string,
  places: readonly RankInput[],
  direction?: IndicatorDirection,
  gapCodes?: ReadonlySet<string>,
  breakCodes?: ReadonlySet<string>,
): RankHistory[] {
  const periods = index.periods(indicatorId, new Set(places.map((p) => p.id)));
  const points = new Map<string, RankPoint[]>(places.map((p) => [p.id, []]));
  // The latest break in the series since each place's last rank (ADR-0106).
  const changed = new Map<string, string>();
  for (const period of index.periods(indicatorId)) {
    markBreaks(index, indicatorId, period, places, breakCodes, changed);
    if (!periods.includes(period)) {
      continue;
    }
    const byPeers = new Map<
      readonly string[],
      { ranks: Map<string, number>; values: Map<string, number>; of: number }
    >();
    for (const place of places) {
      let group = byPeers.get(place.peers);
      if (!group) {
        const ranked = rankAt(index, indicatorId, period, place.peers, direction, gapCodes);
        group = {
          ranks: rankMap(ranked),
          values: new Map(ranked.map((r) => [r.geoId, r.value])),
          of: ranked.length,
        };
        byPeers.set(place.peers, group);
      }
      const rank = group.ranks.get(place.id);
      const value = group.values.get(place.id);
      if (rank !== undefined && value !== undefined) {
        const since = changed.get(place.id);
        points.get(place.id)?.push({
          period,
          rank,
          of: group.of,
          value,
          ...(since && points.get(place.id)!.length > 0 ? { changed: since } : {}),
        });
        changed.delete(place.id);
      }
    }
  }
  return places.map((p) => ({ id: p.id, points: points.get(p.id) ?? [] }));
}

/**
 * Notes `period` for each place whose series breaks there: its value carries the flag, or it has none in that period and
 * the places it is ranked among do.
 */
function markBreaks(
  index: ObservationIndex,
  indicatorId: string,
  period: string,
  places: readonly RankInput[],
  breakCodes: ReadonlySet<string> | undefined,
  changed: Map<string, string>,
): void {
  if (!breakCodes || !index.flagCodes(indicatorId, period).some((c) => breakCodes.has(c))) {
    return;
  }
  const breaks = (id: string) => breakCodes.has(index.flag(indicatorId, id, period) ?? '');
  for (const place of places) {
    const own = index.value(indicatorId, place.id, period) !== undefined;
    if (own ? breaks(place.id) : place.peers.some(breaks)) {
      changed.set(place.id, period);
    }
  }
}

/** A place's move between its first and last ranked period. */
export interface RankMover {
  readonly id: string;
  readonly from: RankPoint;
  readonly to: RankPoint;
  /** The method changed at this period, so the move is counted from the first rank after it; null: from the first. */
  readonly changed: string | null;
  /** Places gained (positive: up the table, towards rank 1), lost (negative) or 0. */
  readonly places: number;
  readonly word: MoverWord;
}

/** The movers of a history, biggest riser first, and how many places had too few ranked periods to move. */
export interface RankMovers {
  readonly movers: readonly RankMover[];
  readonly skipped: number;
}

/**
 * Change in rank between each place's first and last ranked period, or from the first one after the last break in the
 * series (ADR-0106): two methods rank places differently. With a direction, up the table is `better` and
 * down is `worse` (rank 1 is the best); without one rank 1 is the highest value, so moving up is `up` and down `down`.
 */
export function rankMovers(
  history: readonly RankHistory[],
  direction: IndicatorDirection | undefined,
): RankMovers {
  const movers: RankMover[] = [];
  let skipped = 0;
  for (const h of history) {
    const from = [...h.points].reverse().find((p) => p.changed) ?? h.points[0];
    const to = h.points.at(-1);
    if (!from || !to || from.period === to.period) {
      skipped++;
      continue;
    }
    const places = from.rank - to.rank;
    movers.push({
      id: h.id,
      from,
      to,
      changed: from.changed ?? null,
      places,
      word: moverWord(places, direction ? 'higher-is-better' : undefined),
    });
  }
  return { movers: movers.sort((a, b) => b.places - a.places), skipped };
}

/**
 * The colour of a move: better green and worse red only with a direction; else green above, yellow below. For a total of
 * something bad (`burden`, ADR-0097) moving up towards the highest is red and moving down green.
 */
export function moverColor(
  word: MoverWord,
  theme: ColorTheme = 'light',
  sense: ReferenceSense = 'above',
): string {
  if (sense === 'burden' && (word === 'up' || word === 'down')) {
    return ratingColor(word === 'up' ? -0.6 : 0.6, theme);
  }
  switch (word) {
    case 'better':
      return ratingColor(0.6, theme);
    case 'worse':
      return ratingColor(-0.6, theme);
    case 'up':
      return aboveArm('higher', 1, theme)[0];
    case 'down':
      return aboveArm('lower', 3, theme)[2];
    default:
      return ratingColor(0, theme);
  }
}

/** Whether the number of ranked places differs between the periods of any place (ranks then are not like for like). */
export function placesRankedVary(history: readonly RankHistory[]): boolean {
  return history.some((h) => new Set(h.points.map((p) => p.of)).size > 1);
}

/** The periods of a history, oldest first, each once. */
export function rankPeriods(history: readonly RankHistory[]): string[] {
  return [...new Set(history.flatMap((h) => h.points.map((p) => p.period)))].sort();
}

/** The history cut to the first `count` periods (the play): real points only, nothing in between. */
export function revealPeriods(
  history: readonly RankHistory[],
  count: number | null,
): readonly RankHistory[] {
  if (count === null) {
    return history;
  }
  const shown = new Set(rankPeriods(history).slice(0, Math.max(count, 0)));
  return history.map((h) => ({ id: h.id, points: h.points.filter((p) => shown.has(p.period)) }));
}
