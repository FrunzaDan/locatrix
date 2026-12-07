import { DatasetInfo } from '../../../interfaces/catalog';
import { GeoLevel } from '../../../interfaces/geography';
import { yearOf } from '../../../core/data/observation-parts';
import {
  LORENZ_MAX_POINTS,
  LorenzPoint,
  PeriodSpread,
  RatioBasis,
} from '../../../shared/analytics/inequality';
import { ConceptIndicator, populationsAt } from '../../../shared/indicators/indicator-concepts';

/**
 * The Gaps tab's "Weight by population" (wave 22, plan question 13): Gini, the coefficient of variation, the mean and the
 * Lorenz curve with each place counted by its population of the same year (the catalog's population `concept`,
 * ADR-0057), so they describe the people by the value of their place. The fifths, their ratio and gap still count each
 * place once. Pure, no Angular.
 */

/** A place's value and its weight (its population). */
export interface WeightedValue {
  readonly value: number;
  readonly weight: number;
}

/** Whether every value is finite and every weight finite and above 0. */
function validPairs(pairs: readonly WeightedValue[]): boolean {
  return pairs.every((p) => Number.isFinite(p.value) && Number.isFinite(p.weight) && p.weight > 0);
}

/** Σ wᵢxᵢ ÷ Σ wᵢ; null for no pair or an invalid weight. */
export function weightedMean(pairs: readonly WeightedValue[]): number | null {
  if (pairs.length === 0 || !validPairs(pairs)) {
    return null;
  }
  let total = 0;
  let weights = 0;
  for (const p of pairs) {
    total += p.weight * p.value;
    weights += p.weight;
  }
  return total / weights;
}

/**
 * The weighted standard deviation (√(Σ wᵢ(xᵢ − μ)² ÷ Σ wᵢ), the people's spread) ÷ the weighted mean μ; null under 2
 * places, an invalid weight or μ ≤ 0. With equal weights it is the unweighted coefficient of variation.
 */
export function weightedCv(pairs: readonly WeightedValue[]): number | null {
  const m = pairs.length < 2 ? null : weightedMean(pairs);
  if (m === null || !(m > 0)) {
    return null;
  }
  let squares = 0;
  let weights = 0;
  for (const p of pairs) {
    squares += p.weight * (p.value - m) ** 2;
    weights += p.weight;
  }
  return Math.sqrt(squares / weights) / m;
}

/** The pairs sorted by value, with the running shares of weight and of Σ wx; null when Gini is not defined. */
function cumulative(
  pairs: readonly WeightedValue[],
): { readonly weight: number; readonly total: number }[] | null {
  if (pairs.length < 2 || !validPairs(pairs) || pairs.some((p) => p.value < 0)) {
    return null;
  }
  const sorted = [...pairs].sort((a, b) => a.value - b.value);
  const weights = sorted.reduce((s, p) => s + p.weight, 0);
  const total = sorted.reduce((s, p) => s + p.weight * p.value, 0);
  if (!(total > 0)) {
    return null;
  }
  let w = 0;
  let t = 0;
  return [
    { weight: 0, total: 0 },
    ...sorted.map((p) => {
      w += p.weight;
      t += p.weight * p.value;
      return { weight: w / weights, total: t / total };
    }),
  ];
}

/**
 * The population-weighted Gini of non-negative values: 1 − Σₖ (Pₖ − Pₖ₋₁)(Lₖ + Lₖ₋₁), the places sorted by value, P the
 * share of the weight and L the share of Σ wx up to place k (twice the area between the weighted Lorenz curve and the
 * diagonal). Equal weights give the unweighted Gini; a weight of k is k places of the same value. Null under 2 places,
 * a negative value, an invalid weight or Σ wx of 0.
 */
export function weightedGini(pairs: readonly WeightedValue[]): number | null {
  const points = cumulative(pairs);
  if (!points) {
    return null;
  }
  let area = 0;
  for (let k = 1; k < points.length; k++) {
    area += (points[k].weight - points[k - 1].weight) * (points[k].total + points[k - 1].total);
  }
  return 1 - area;
}

/**
 * The weighted Lorenz curve: from (0, 0) to (1, 1), places sorted from the smallest value, across the share of the
 * people (`places` holds it), up the share of Σ wx; null when {@link weightedGini} is. Beyond `maxPoints` the places
 * are thinned evenly, the ends kept.
 */
export function weightedLorenz(
  pairs: readonly WeightedValue[],
  maxPoints: number = LORENZ_MAX_POINTS,
): LorenzPoint[] | null {
  const points = cumulative(pairs);
  if (!points) {
    return null;
  }
  const n = points.length - 1;
  const steps = Math.min(n, Math.max(2, maxPoints) - 1);
  const indices = [
    ...new Set(Array.from({ length: steps + 1 }, (_, k) => Math.round((k * n) / steps))),
  ];
  return indices.map((i) => ({ places: points[i].weight, total: points[i].total }));
}

/** The pairs of the places having both a value and a weight above 0, and how many places with a value lack one. */
export function weightedPairs(
  values: ReadonlyMap<string, number>,
  weights: ReadonlyMap<string, number>,
): { readonly pairs: WeightedValue[]; readonly withoutWeight: number } {
  const pairs: WeightedValue[] = [];
  let withoutWeight = 0;
  for (const [id, value] of values) {
    const weight = weights.get(id);
    if (weight !== undefined && Number.isFinite(weight) && weight > 0) {
      pairs.push({ value, weight });
    } else {
      withoutWeight++;
    }
  }
  return { pairs, withoutWeight };
}

/** One period's weighted measures. */
export interface PeriodWeighting {
  readonly period: string;
  /** Whether a population of the period's year is published at the level; false: every measure below is null. */
  readonly hasPopulation: boolean;
  /** Places counted (a value and a population above 0). */
  readonly n: number;
  /** Places with a value but no population above 0: left out of the weighted measures. */
  readonly withoutWeight: number;
  readonly mean: number | null;
  /** Null without a ratio basis, a value below 0, under 2 places or a mean ≤ 0. */
  readonly cv: number | null;
  /** Null without a ratio basis, a value below 0, under 2 places or Σ wx of 0. */
  readonly gini: number | null;
}

/** A period's weighted measures; `weights` null: no population of the period's year (nothing weighted). */
export function periodWeighting(
  period: string,
  values: ReadonlyMap<string, number>,
  weights: ReadonlyMap<string, number> | null,
  basis: RatioBasis | null,
): PeriodWeighting {
  if (!weights) {
    return {
      period,
      hasPopulation: false,
      n: 0,
      withoutWeight: values.size,
      mean: null,
      cv: null,
      gini: null,
    };
  }
  const { pairs, withoutWeight } = weightedPairs(values, weights);
  const ratio = !!basis && pairs.every((p) => p.value >= 0);
  return {
    period,
    hasPopulation: true,
    n: pairs.length,
    withoutWeight,
    mean: weightedMean(pairs),
    cv: ratio ? weightedCv(pairs) : null,
    gini: ratio ? weightedGini(pairs) : null,
  };
}

/** The spread as the weighted view shows it: Gini and the coefficient of variation weighted, the fifths unchanged. */
export function applyWeighting(spread: PeriodSpread, weighting: PeriodWeighting): PeriodSpread {
  return { ...spread, cv: weighting.cv, gini: weighting.gini };
}

/** The population a period is weighted by: the indicator, and its period of the same year. */
export interface WeightSource {
  readonly population: ConceptIndicator;
  readonly period: string;
}

/**
 * The population of each period's year at the level (the catalog's population concepts, ADR-0057). One population is
 * kept across the series where it can be: the one holding the most of the periods' years first, then the order of
 * `populationsAt` (resident before domicile, published before partial, catalog order); a period's year none holds is
 * left out (no weighted measures there). The population's period is the one equal to the period, else the latest of
 * the same year.
 */
export function weightSources(
  datasets: readonly DatasetInfo[],
  countryCode: string,
  level: GeoLevel | null,
  periods: readonly string[],
): Map<string, WeightSource> {
  const sources = new Map<string, WeightSource>();
  if (!level || periods.length === 0) {
    return sources;
  }
  const years = new Set(periods.map(yearOf));
  const held = (c: ConceptIndicator) => new Set(c.dataset.periods.map(yearOf));
  const ranked = populationsAt(datasets, countryCode, level, periods.at(-1))
    .map((c) => ({ c, years: held(c) }))
    .map((r) => ({ ...r, cover: [...years].filter((y) => r.years.has(y)).length }))
    .filter((r) => r.cover > 0)
    .sort((a, b) => b.cover - a.cover);
  for (const period of periods) {
    const year = yearOf(period);
    const best = ranked.find((r) => r.years.has(year));
    if (best) {
      const same = best.c.dataset.periods.filter((p) => yearOf(p) === year);
      sources.set(period, {
        population: best.c,
        period: same.includes(period) ? period : same.at(-1)!,
      });
    }
  }
  return sources;
}

/** Why the weighting cannot be offered: a total or a value without a ratio basis, or no population of any period. */
export type WeightReason = 'rates-only' | 'no-population';

/**
 * Null when the weighting can be offered: the indicator is a rate (a total already grows with the population, and a
 * value without a ratio basis has no Gini) and a population of at least one period's year is published at the level.
 * While the periods are not known yet, only the indicator is judged.
 */
export function weightReason(
  basis: RatioBasis | null,
  sources: ReadonlyMap<string, WeightSource>,
  periodsKnown: boolean,
): WeightReason | null {
  if (basis !== 'rate') {
    return 'rates-only';
  }
  return periodsKnown && sources.size === 0 ? 'no-population' : null;
}

/** What to load: each population dataset with the periods it weights. */
export function weightNeeds(
  sources: ReadonlyMap<string, WeightSource>,
): { readonly datasetId: string; readonly periods: readonly string[] }[] {
  const byDataset = new Map<string, Set<string>>();
  for (const s of sources.values()) {
    const id = s.population.dataset.id;
    byDataset.set(id, (byDataset.get(id) ?? new Set()).add(s.period));
  }
  return [...byDataset].map(([datasetId, periods]) => ({
    datasetId,
    periods: [...periods].sort(),
  }));
}

/** The populations used, each with the indicator's periods it weights (in order), for the notes and the credits. */
export function weightRuns(
  periods: readonly string[],
  sources: ReadonlyMap<string, WeightSource>,
): { readonly population: ConceptIndicator; readonly periods: readonly string[] }[] {
  const runs = new Map<string, { population: ConceptIndicator; periods: string[] }>();
  for (const period of periods) {
    const source = sources.get(period);
    if (!source) {
      continue;
    }
    const key = `${source.population.ref.datasetId}/${source.population.ref.indicatorId}`;
    const run = runs.get(key) ?? { population: source.population, periods: [] };
    run.periods.push(period);
    runs.set(key, run);
  }
  return [...runs.values()];
}

/**
 * `some` of `all` (both in order) as runs: consecutive periods of `all` joined as [first, last], a lone one as
 * [period]. "2010–2013, 2015" reads from [["2010", "2013"], ["2015"]].
 */
export function periodRuns(all: readonly string[], some: readonly string[]): string[][] {
  const wanted = new Set(some);
  const runs: string[][] = [];
  let current: string[] = [];
  for (const p of all) {
    if (wanted.has(p)) {
      current.push(p);
    } else if (current.length > 0) {
      runs.push(current);
      current = [];
    }
  }
  if (current.length > 0) {
    runs.push(current);
  }
  return runs.map((r) => (r.length === 1 ? [r[0]] : [r[0], r.at(-1)!]));
}

/**
 * The places with a value but no population above 0 at one period at least, counted once, over the periods that have a
 * population of their year (a period with none is noted as a period instead).
 */
export function placesWithoutWeight(
  periods: readonly { readonly period: string; readonly values: ReadonlyMap<string, number> }[],
  weightsAt: ReadonlyMap<string, ReadonlyMap<string, number> | null>,
): number {
  const ids = new Set<string>();
  for (const { period, values } of periods) {
    const weights = weightsAt.get(period);
    if (!weights) {
      continue;
    }
    for (const id of values.keys()) {
      const w = weights.get(id);
      if (w === undefined || !Number.isFinite(w) || !(w > 0)) {
        ids.add(id);
      }
    }
  }
  return ids.size;
}
