import { mean } from '../colour/color-scale';
import { DatasetInfo, IndicatorDefinition } from '../../interfaces/catalog';
import { unrankedCodes } from './coverage-gaps';
import { valueFlag, ValueFlag } from './flags';
import { rankAt, rankMap } from './insights';
import { isCategorical, isRanked, rankDirection } from '../indicators/indicator-traits';
import { ObservationIndex } from './observation-index';

/** One indicator's value for one place, with the context needed to read it. */
export interface ProfileRow {
  readonly indicator: IndicatorDefinition;
  /** Period of `value`: the requested period if the place has a value there, else its latest. */
  readonly period: string | null;
  readonly value: number | null;
  /**
   * Position among peers with a value in the same period: 1 = best with a direction, else the highest (ADR-0015);
   * tied values share the better rank, as in the place files (ADR-0037).
   */
  readonly rank: number | null;
  /** Number of peers with a value in that period. */
  readonly of: number;
  /** Country value in the same period, when published. */
  readonly countryValue: number | null;
  /** Mean of the peers' values in that period (coverage gaps and small groups left out): the reference of a total. */
  readonly average?: number | null;
  /** The source's status flags on `value` and `countryValue` (ADR-0009 amendment); null when none. */
  readonly flag: ValueFlag | null;
  readonly countryFlag: ValueFlag | null;
}

export interface ProfileGroup {
  readonly dataset: DatasetInfo;
  readonly rows: readonly ProfileRow[];
}

export interface PlaceProfileInput {
  readonly placeId: string;
  /** The place and its comparable peers (e.g. all counties), used for ranking. */
  readonly peerIds: ReadonlySet<string>;
  readonly countryId: string;
  readonly datasets: readonly DatasetInfo[];
  /** Loaded observation indexes by dataset id; datasets without one are skipped. */
  readonly indexes: ReadonlyMap<string, ObservationIndex>;
  /** Period to prefer for an indicator (e.g. the one shown on the map). */
  readonly preferredPeriod?: (datasetId: string, indicatorId: string) => string | undefined;
}

/**
 * Everything the published datasets say about one place: each indicator's value, period, rank among peers and
 * the country value. Values are taken as published; nothing is estimated, and a missing value stays null.
 */
export function placeProfile(input: PlaceProfileInput): ProfileGroup[] {
  const groups: ProfileGroup[] = [];
  for (const dataset of input.datasets) {
    const index = input.indexes.get(dataset.id);
    if (!index) {
      continue;
    }
    const rows = dataset.indicators.map((indicator) =>
      profileRow(index, indicator, dataset, input),
    );
    groups.push({ dataset, rows });
  }
  return groups;
}

function profileRow(
  index: ObservationIndex,
  indicator: IndicatorDefinition,
  dataset: DatasetInfo,
  input: PlaceProfileInput,
): ProfileRow {
  const preferred = input.preferredPeriod?.(dataset.id, indicator.id);
  const period =
    preferred !== undefined && index.value(indicator.id, input.placeId, preferred) !== undefined
      ? preferred
      : (index.series(indicator.id, input.placeId).at(-1)?.period ?? null);
  if (period === null) {
    return {
      indicator,
      period: null,
      value: null,
      rank: null,
      of: 0,
      countryValue: null,
      flag: null,
      countryFlag: null,
    };
  }
  // A coverage gap (ADR-0027) or a small group (ADR-0103) gets no rank and is not among the ranked peers.
  const ranked = rankAt(
    index,
    indicator.id,
    period,
    input.peerIds,
    rankDirection(indicator),
    unrankedCodes(dataset),
  );
  // Ties share the better rank (rankMap), as in the place files; sensitive and categorical values get none (ADR-0048).
  const rank = isRanked(indicator) ? (rankMap(ranked).get(input.placeId) ?? null) : null;
  return {
    indicator,
    period,
    value: index.value(indicator.id, input.placeId, period) ?? null,
    rank,
    of: ranked.length,
    countryValue: index.value(indicator.id, input.countryId, period) ?? null,
    // A mean of category codes means nothing (ADR-0048).
    average: isCategorical(indicator) ? null : (mean(ranked.map((r) => r.value)) ?? null),
    flag: valueFlag(dataset, index.flag(indicator.id, input.placeId, period)),
    countryFlag: valueFlag(dataset, index.flag(indicator.id, input.countryId, period)),
  };
}
