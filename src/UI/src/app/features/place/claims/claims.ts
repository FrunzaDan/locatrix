import { topLevelCategory } from '../../../core/stores/category-tree';
import { WrittenFigure, WrittenView } from '../../../core/stores/country-content';
import { CategoryInfo, DatasetInfo } from '../../../interfaces/catalog';
import { GeoEntity } from '../../../interfaces/geography';
import { PlaceArtifact } from '../../../interfaces/place';
import { ValueFlag, valueFlag } from '../../../shared/analytics/flags';
import { SMALL_GROUP } from '../../../shared/analytics/small-groups';

/**
 * "Check a claim" (view `claims`, ADR-0104): what people say about a place, and the published figures that speak to it. A
 * claim is a figure with an `op` (how it is read); the figures it is read with have its id as `group`. This file holds the
 * list of claims and every number worked out: sums, differences and ranks of published values, nothing else.
 */

/**
 * How a claim is read:
 * - `halved`, `growing`: the people registered, the last year against earlier ones;
 * - `more`: the claim's figure is above its first companion (then the third above the last: a second source);
 * - `fewer`: the last year is below `number` years before, alone and three years together;
 * - `below`: the claim's figure is below its first companion's in the same year (two sources);
 * - `country`: the place's share is below the country's;
 * - `lowest`, `lowest-named` (says which place is), `highest`: its rank among its neighbours in the hierarchy;
 * - `low`, `moves`, `zero`, `change`: the figures only, no lead: the claim is not exact or would judge;
 * - `none`: no published figure answers it.
 */
export const CLAIM_OPS = [
  'halved',
  'growing',
  'more',
  'fewer',
  'below',
  'country',
  'lowest',
  'lowest-named',
  'highest',
  'low',
  'moves',
  'zero',
  'change',
  'none',
] as const;
export type ClaimOp = (typeof CLAIM_OPS)[number];

/** The ops that read the values of the other places too. */
const RANKED_OPS: ReadonlySet<ClaimOp> = new Set(['lowest', 'lowest-named', 'highest', 'low']);

export interface Claim {
  readonly id: string;
  readonly op: ClaimOp;
  /** What people say. */
  readonly text: string;
  readonly figure: WrittenFigure;
  readonly companions: readonly WrittenFigure[];
  /** The top-level category it is listed under; null for the claims no figure answers. */
  readonly category: string | null;
}

/** The id of a claim's button on the page, for links to it. */
export function claimAnchor(id: string): string {
  return `claim-${id}`;
}

/** A text of `texts` for this very place (`claim-<id>`), else for its level (`claim-<level>`), else for all; '' without any. */
export function textFor(
  texts: Pick<WrittenView, 'text'>,
  key: string,
  { id, level }: Pick<GeoEntity, 'id' | 'level'>,
): string {
  return texts.text(`${key}-${id}`) || texts.text(`${key}-${level}`) || texts.text(key);
}

/** A few claims in the content's order, for a page without a place yet: only those worded the same for every level. */
export function claimExamples(view: WrittenView | undefined, count = 3): string[] {
  return (view?.figures ?? [])
    .filter((f) => CLAIM_OPS.some((op) => op === f.op) && f.op !== 'none')
    .map((f) => f.text('claim'))
    .filter((text) => !!text)
    .slice(0, count);
}

/** The claims that can be made of the place, in the content's order, those no figure answers last. */
export function claimsOf(
  view: WrittenView | undefined,
  place: Pick<GeoEntity, 'id' | 'level' | 'parentId'>,
  datasets: readonly Pick<DatasetInfo, 'id' | 'category' | 'geoLevels'>[],
  categories: readonly CategoryInfo[],
): Claim[] {
  const claims = (view?.figures ?? []).flatMap((figure): Claim[] => {
    const op = CLAIM_OPS.find((o) => o === figure.op);
    const text = textFor(figure, 'claim', place);
    const dataset = datasets.find((d) => d.id === figure.refs[0].datasetId);
    if (!op || !text || !dataset) {
      return [];
    }
    const compared = op === 'country' || RANKED_OPS.has(op);
    if (
      op !== 'none' &&
      (!dataset.geoLevels.includes(place.level) || (compared && !place.parentId))
    ) {
      return [];
    }
    return [
      {
        id: figure.id,
        op,
        text,
        figure,
        companions: view?.figures.filter((f) => f.group === figure.id) ?? [],
        category: op === 'none' ? null : topLevelCategory(dataset.category, categories),
      },
    ];
  });
  return [...claims.filter((c) => c.category), ...claims.filter((c) => !c.category)];
}

export interface ClaimValue {
  readonly period: string;
  readonly value: number;
  readonly flag: ValueFlag | null;
}

/** A figure's values, oldest first: with several indicators their sum, only where every one has a value. */
export function valuesOf(
  figure: WrittenFigure,
  file: Pick<PlaceArtifact, 'datasets'>,
  datasets: readonly Pick<DatasetInfo, 'id' | 'flags'>[],
): ClaimValue[] {
  const parts = figure.refs.map((ref) => {
    const own = file.datasets.find((d) => d.id === ref.datasetId);
    const indicator = own?.indicators.find((i) => i.id === ref.indicatorId);
    const info = datasets.find((d) => d.id === ref.datasetId);
    return new Map(
      (own?.periods ?? []).flatMap((period, i) => {
        const value = indicator?.values[i];
        const flag = valueFlag(info, indicator?.flags?.[i]);
        return typeof value === 'number' && !flag?.coverageGap
          ? [[period, { period, value, flag }] as const]
          : [];
      }),
    );
  });
  return [...parts[0].values()].flatMap(({ period }) => {
    const all = parts.map((p) => p.get(period));
    const known = all.filter((v): v is ClaimValue => !!v);
    return known.length === parts.length
      ? [
          {
            period,
            value: known.reduce((sum, v) => sum + v.value, 0),
            flag: known.find((v) => v.flag)?.flag ?? null,
          },
        ]
      : [];
  });
}

/** Whether the source changed its method between two years: the values are then not compared. */
export function isBroken(values: readonly ClaimValue[], from: string, to: string): boolean {
  return values.some((v) => v.period > from && v.period <= to && v.flag?.seriesBreak);
}

/** The value of `years` years before the last one, when both years have one and can be compared. */
export function yearsBefore(values: readonly ClaimValue[], years: number): ClaimValue | null {
  const last = values.at(-1);
  if (!last || !/^\d{4}$/.test(last.period)) {
    return null;
  }
  const then = values.find((v) => v.period === String(Number(last.period) - years));
  return then && !isBroken(values, then.period, last.period) ? then : null;
}

export interface YearsTogether {
  readonly from: number;
  readonly to: number;
  readonly value: number;
}

/** The sum of the years `from` to `to`; null unless every one has a value of the same method. */
export function together(
  values: readonly ClaimValue[],
  from: number,
  to: number,
): YearsTogether | null {
  const years = Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  const found = years.map((y) => values.find((v) => v.period === y));
  const known = found.filter((v): v is ClaimValue => !!v);
  return known.length === years.length && !isBroken(values, String(from), String(to))
    ? { from, to, value: known.reduce((sum, v) => sum + v.value, 0) }
    : null;
}

/** What the figures say of an exact claim: so, not so, or not the same thing. */
export type Verdict = 'so' | 'not' | 'mixed';

/** One verdict from several comparisons; null for none. */
export function verdictOf(comparisons: readonly boolean[]): Verdict | null {
  if (comparisons.length === 0) {
    return null;
  }
  return comparisons.every((c) => c) ? 'so' : comparisons.some((c) => c) ? 'mixed' : 'not';
}

/** Whether a compared count is too small for a lead: one person more would turn it round. */
export function isSmall(...values: readonly number[]): boolean {
  return values.some((v) => v < SMALL_GROUP);
}

/** What a claim about the place's rank needs of the other places; null when it has none or the place has no value. */
export interface PeersNeed {
  readonly datasetId: string;
  readonly indicatorId: string;
  readonly period: string;
}

export function peersNeed(claim: Claim, values: readonly ClaimValue[]): PeersNeed | null {
  const last = values.at(-1);
  return last && RANKED_OPS.has(claim.op) ? { ...claim.figure.refs[0], period: last.period } : null;
}

export interface Rank {
  /** 1 = the lowest value (`from: 'low'`) or the highest. */
  readonly place: number;
  readonly of: number;
  /** How many others have the same value. */
  readonly tied: number;
}

export interface Peers {
  /** The ranked values of the places with the same parent, this one included when it is ranked. */
  readonly values: ReadonlyMap<string, number>;
  /** How many such places there are, ranked or not. */
  readonly total: number;
}

/** The place's rank among its peers; null when it is not ranked or alone. */
export function rankOf(peers: Peers, id: string, from: 'low' | 'high'): Rank | null {
  const own = peers.values.get(id);
  if (own === undefined || peers.values.size < 2) {
    return null;
  }
  const others = [...peers.values].filter(([other]) => other !== id).map(([, value]) => value);
  return {
    place: 1 + others.filter((v) => (from === 'low' ? v < own : v > own)).length,
    of: peers.values.size,
    tied: others.filter((v) => v === own).length,
  };
}

/** The lowest and highest value of the peers and the places with the lowest; null without two of them. */
export function rangeOf({ values }: Peers): {
  readonly low: number;
  readonly high: number;
  readonly lowest: readonly string[];
} | null {
  if (values.size < 2) {
    return null;
  }
  const low = Math.min(...values.values());
  return {
    low,
    high: Math.max(...values.values()),
    lowest: [...values].filter(([, v]) => v === low).map(([id]) => id),
  };
}
