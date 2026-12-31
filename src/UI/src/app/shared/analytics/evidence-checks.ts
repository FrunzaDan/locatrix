import type {
  EvidenceCheck,
  EvidenceCheckId,
  EvidenceInput,
  EvidencePoint,
  EvidenceStatus,
} from './evidence';
import {
  COVERAGE_SHARE,
  COVERAGE_SMALLER,
  CONTROL_STATUS,
  DENOMINATOR_SEED,
  EARLIER_SHIFT,
  evidenceControlVerdict,
  EVIDENCE_SIGN_FLOOR,
  LINEAR_GAP,
  MIN_EVIDENCE_PLACES,
  MIN_PARENT_PLACES,
  NULL_BAND,
  ONE_PLACE_CANDIDATES,
  ONE_PLACE_SHIFT,
  ONE_VALUE_SHARE,
  REGISTER_RATIO,
  REGISTER_SHIFT,
  WEAKEN_SHARE,
  WITHIN_SHARE,
  ZEROS_NOTE,
} from './evidence-rules';
import {
  excludesZero,
  fastRanks,
  partOf,
  pearsonOf,
  PlacePart,
  RankedSide,
  ranksOfPart,
  rhoInterval,
  rhoPValue,
  seeded,
} from './evidence-stats';
import { median, medianOrNull, partialCorrelation } from './stats';

/** The checks of the evidence ladder (ADR-0091), each from its inputs; `weighEvidence` (evidence.ts) runs them in order. */

/** The two sides over all the points, each sorted once for every check. */
export interface RankedPair {
  readonly x: RankedSide;
  readonly y: RankedSide;
}

/** One number per point (`Float64Array.from` with a callback, several times faster). */
export function valuesOf(
  points: readonly EvidencePoint[],
  of: (p: EvidencePoint) => number,
): Float64Array {
  const values = new Float64Array(points.length);
  for (let i = 0; i < points.length; i++) {
    values[i] = of(points[i]);
  }
  return values;
}

export function check(
  id: EvidenceCheckId,
  status: EvidenceStatus,
  values: Record<string, number | string | null> = {},
  controlId?: string,
): EvidenceCheck {
  return controlId === undefined ? { id, status, values } : { id, status, values, controlId };
}

export function chanceCheck(
  rho: number | null,
  n: number,
  scanned: number | undefined,
): EvidenceCheck {
  if (scanned === undefined || scanned < 1 || rho === null) {
    return check('chance', 'na');
  }
  const p = rhoPValue(rho, n);
  if (p === null) {
    return check('chance', 'na');
  }
  const expected = p * scanned;
  return check('chance', expected >= 1 ? 'warn' : 'pass', { scanned, p, expected });
}

export function linearCheck(r: number | null, rho: number | null): EvidenceCheck {
  if (r === null || rho === null) {
    return check('linear', 'na');
  }
  const gap = Math.abs(r - rho);
  return check('linear', gap >= LINEAR_GAP ? 'warn' : 'pass', { r, rho, gap });
}

/** A place's exact rank once a place of rank `left` is out: one above it moves down 1, one tied with it 0.5. */
function rankWithout(rank: number, left: number): number {
  return rank - (rank > left ? 1 : rank === left ? 0.5 : 0);
}

export function onePlaceCheck(
  points: readonly EvidencePoint[],
  { x: { ranks: rx }, y: { ranks: ry } }: RankedPair,
  rho: number,
  sensitive: boolean,
): EvidenceCheck {
  const n = points.length;
  if (n < MIN_EVIDENCE_PLACES + 1) {
    return check('one-place', 'na');
  }
  // Approximate ρ without each place: Pearson of the full ranks without it (the other ranks move by at most 1).
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += rx[i];
    sy += ry[i];
    sxx += rx[i] * rx[i];
    syy += ry[i] * ry[i];
    sxy += rx[i] * ry[i];
  }
  const m = n - 1;
  // The places that move it most, largest shift first (the earlier place first on a tie).
  const candidates: { at: number; shift: number }[] = [];
  for (let i = 0; i < n; i++) {
    const ax = sx - rx[i];
    const ay = sy - ry[i];
    const cxy = sxy - rx[i] * ry[i] - (ax * ay) / m;
    const cxx = sxx - rx[i] * rx[i] - (ax * ax) / m;
    const cyy = syy - ry[i] * ry[i] - (ay * ay) / m;
    if (cxx > 0 && cyy > 0) {
      const shift = Math.abs(cxy / Math.sqrt(cxx * cyy) - rho);
      if (candidates.length < ONE_PLACE_CANDIDATES || shift > candidates.at(-1)!.shift) {
        let k = candidates.length;
        while (k > 0 && candidates[k - 1].shift < shift) k--;
        candidates.splice(k, 0, { at: i, shift });
        candidates.length = Math.min(candidates.length, ONE_PLACE_CANDIDATES);
      }
    }
  }
  // ρ without each of them, first from sums in one pass; the ones within rounding of the furthest then get the exact ρ.
  const mean = (m + 1) / 2;
  const near = candidates.map(({ at }) => {
    let xx = -((rx[at] - 0.5) ** 2);
    let yy = -((ry[at] - 0.5) ** 2);
    let xy = -(rx[at] - 0.5) * (ry[at] - 0.5);
    for (let i = 0; i < n; i++) {
      const x = rankWithout(rx[i], rx[at]);
      const y = rankWithout(ry[i], ry[at]);
      xx += x * x;
      yy += y * y;
      xy += x * y;
    }
    const square = m * mean * mean;
    const spread = (xx - square) * (yy - square);
    return spread > 0 ? Math.abs((xy - square) / Math.sqrt(spread) - rho) : -1;
  });
  const furthest = near.reduce((a, b) => Math.max(a, b), 0) - 1e-9;
  let best: { at: number; without: number } | null = null;
  const keepX = new Float64Array(m);
  const keepY = new Float64Array(m);
  for (const [c, { at }] of candidates.entries()) {
    if (near[c] < furthest) {
      continue;
    }
    for (let i = 0, j = 0; i < n; i++) {
      if (i !== at) {
        keepX[j] = rankWithout(rx[i], rx[at]);
        keepY[j++] = rankWithout(ry[i], ry[at]);
      }
    }
    const without = pearsonOf(keepX, keepY);
    if (without !== null && (!best || Math.abs(without - rho) > Math.abs(best.without - rho))) {
      best = { at, without };
    }
  }
  if (!best) {
    return check('one-place', 'na');
  }
  const shift = best.without - rho;
  const flips =
    Math.abs(rho) >= EVIDENCE_SIGN_FLOOR &&
    (Math.sign(best.without) !== Math.sign(rho) || Math.abs(best.without) < EVIDENCE_SIGN_FLOOR);
  const carries =
    flips || (excludesZero(rhoInterval(rho, n)) && !excludesZero(rhoInterval(best.without, m)));
  return check(
    'one-place',
    carries ? 'fail' : Math.abs(shift) >= ONE_PLACE_SHIFT ? 'warn' : 'pass',
    {
      place: sensitive ? null : points[best.at].id,
      rho,
      rhoWithout: best.without,
      shift,
    },
  );
}

export function controlChecks(
  input: EvidenceInput,
  points: readonly EvidencePoint[],
  { x, y }: RankedPair,
): EvidenceCheck[] {
  const notApplicable = new Set(input.controlsNotApplicable ?? []);
  return (input.controlIds ?? []).map((id) => {
    if (notApplicable.has(id)) {
      return check('control', 'na', {}, id);
    }
    const values = valuesOf(points, (p) => p.controls?.[id] ?? NaN);
    const part = partOf(points.length, (i) => Number.isFinite(values[i]));
    const n = part.count;
    if (n < MIN_EVIDENCE_PLACES) {
      return check('control', 'na', { n }, id);
    }
    const rx = ranksOfPart(x, part);
    const ry = ranksOfPart(y, part);
    const rz = fastRanks(n === points.length ? values : values.filter((v) => Number.isFinite(v)));
    const rxy = pearsonOf(rx, ry);
    const rxz = pearsonOf(rx, rz);
    const ryz = pearsonOf(ry, rz);
    const partial =
      rxy === null || rxz === null || ryz === null ? null : partialCorrelation(rxy, rxz, ryz);
    if (rxy === null || partial === null) {
      // The control orders the places exactly as a side does: it is that side, not a control of it.
      return check('control', 'na', {}, id);
    }
    const verdict = evidenceControlVerdict(rxy, partial);
    return check('control', CONTROL_STATUS[verdict], { rho: rxy, partial, n, verdict }, id);
  });
}

/** The places by parent: the group of each place (in order of first appearance; −1 without a parent), and its size. */
interface Groups {
  readonly of: Int32Array;
  readonly sizes: readonly number[];
}

function groupByParent(points: readonly EvidencePoint[]): Groups {
  const of = new Int32Array(points.length);
  const sizes: number[] = [];
  const numbers = new Map<string, number>();
  points.forEach(({ parent }, i) => {
    if (parent === undefined || parent === null) {
      of[i] = -1;
      return;
    }
    let g = numbers.get(parent);
    if (g === undefined) {
      g = sizes.length;
      numbers.set(parent, g);
      sizes.push(0);
    }
    sizes[g]++;
    of[i] = g;
  });
  return { of, sizes };
}

/** The share of the rank variance lying between the groups (η² of a one-way analysis on ranks). */
function betweenShare(side: RankedSide, part: PlacePart, groups: Groups): number | null {
  const r = ranksOfPart(side, part);
  const n = r.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += r[i];
  mean /= n;
  const sums = new Float64Array(groups.sizes.length);
  let total = 0;
  for (let i = 0; i < groups.of.length; i++) {
    if (groups.of[i] >= 0) {
      const rank = r[part.seat[i]];
      total += (rank - mean) ** 2;
      sums[groups.of[i]] += rank;
    }
  }
  if (total <= 0) {
    return null;
  }
  let between = 0;
  groups.sizes.forEach((c, g) => {
    between += c * (sums[g] / c - mean) ** 2;
  });
  return between / total;
}

/** Each place's rank among the places of its group, the groups one after the other and in place order inside each. */
function ranksInGroups({ ranks, order }: RankedSide, { of, sizes }: Groups): Float64Array[] {
  const sorted = sizes.map((size) => new Uint32Array(size));
  const filled = new Uint32Array(sizes.length);
  for (const place of order) {
    const g = of[place];
    if (g >= 0) sorted[g][filled[g]++] = place;
  }
  const inGroup = new Float64Array(of.length);
  for (const places of sorted) {
    for (let i = 0; i < places.length;) {
      let j = i;
      while (j + 1 < places.length && ranks[places[j + 1]] === ranks[places[i]]) j++;
      const rank = (i + j) / 2 + 1;
      for (; i <= j; i++) inGroup[places[i]] = rank;
    }
  }
  const result = sizes.map((size) => new Float64Array(size));
  filled.fill(0);
  for (let i = 0; i < of.length; i++) {
    const g = of[i];
    if (g >= 0) result[g][filled[g]++] = inGroup[i];
  }
  return result;
}

export function withinCheck(
  points: readonly EvidencePoint[],
  { x, y }: RankedPair,
  rho: number,
): EvidenceCheck {
  const groups = groupByParent(points);
  const part = partOf(points.length, (i) => groups.of[i] >= 0);
  if (part.count < MIN_EVIDENCE_PLACES) {
    return check('within', 'na');
  }
  const rhos: number[] = [];
  const inX = ranksInGroups(x, groups);
  const inY = ranksInGroups(y, groups);
  groups.sizes.forEach((size, g) => {
    const r = size >= MIN_PARENT_PLACES ? pearsonOf(inX[g], inY[g]) : null;
    if (r !== null) {
      rhos.push(r);
    }
  });
  const values = {
    betweenX: betweenShare(x, part, groups),
    betweenY: betweenShare(y, part, groups),
  };
  if (rhos.length < 2) {
    return check('within', rhos.length === 0 && groups.sizes.length < 2 ? 'na' : 'info', {
      ...values,
      groups: rhos.length,
    });
  }
  const sign = Math.sign(rho);
  const same = rhos.filter((r) => Math.sign(r) === sign).length;
  const opposite = rhos.filter((r) => Math.sign(r) === -sign).length;
  const read = rhos.length;
  const all = { ...values, same, opposite, groups: read, medianRho: median(rhos) };
  if (Math.abs(rho) < EVIDENCE_SIGN_FLOOR) {
    return check('within', 'info', all);
  }
  const status: EvidenceStatus =
    opposite * 2 > read ? 'fail' : same > opposite && same >= WITHIN_SHARE * read ? 'pass' : 'warn';
  return check('within', status, all);
}

export function denominatorCheck(
  points: readonly EvidencePoint[],
  { x, y }: RankedPair,
  rho: number,
  perInhabitant: EvidenceInput['perInhabitant'],
  permutations: number,
): EvidenceCheck {
  if (!perInhabitant?.x || !perInhabitant.y) {
    return check('denominator', 'na');
  }
  const hasPopulation = ({ population }: EvidencePoint) =>
    population !== undefined && Number.isFinite(population) && population > 0;
  const kept = points.filter(hasPopulation);
  if (kept.length < MIN_EVIDENCE_PLACES || permutations < 20) {
    return check('denominator', 'na');
  }
  const n = kept.length;
  const pop = valuesOf(kept, (p) => p.population!);
  const populated = partOf(points.length, (i) => hasPopulation(points[i]));
  const rx = ranksOfPart(x, populated);
  const seen = n === points.length ? rho : pearsonOf(rx, ranksOfPart(y, populated));
  if (seen === null) {
    return check('denominator', 'na');
  }
  const numerators = valuesOf(kept, (p) => p.y * p.population!);
  const shuffled = new Float64Array(n);
  const ratios = new Float64Array(n);
  const next = seeded(DENOMINATOR_SEED);
  const nulls: number[] = [];
  for (let k = 0; k < permutations; k++) {
    shuffled.set(numerators);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const t = shuffled[i];
      shuffled[i] = shuffled[j];
      shuffled[j] = t;
    }
    for (let i = 0; i < n; i++) {
      ratios[i] = shuffled[i] / pop[i];
    }
    const r = pearsonOf(rx, fastRanks(ratios));
    if (r !== null) {
      nulls.push(r);
    }
  }
  if (nulls.length < 20) {
    return check('denominator', 'na');
  }
  nulls.sort((a, b) => a - b);
  const q = (share: number) => nulls[Math.min(nulls.length - 1, Math.floor(share * nulls.length))];
  const tail = (1 - NULL_BAND) / 2;
  const nullLow = q(tail);
  const nullHigh = q(1 - tail);
  const nullMedian = median(nulls);
  const percentile = nulls.filter((v) => v < seen).length / nulls.length;
  const inside = seen >= nullLow && seen <= nullHigh;
  const part =
    !inside &&
    Math.sign(nullMedian) === Math.sign(seen) &&
    Math.abs(nullMedian) >= WEAKEN_SHARE * Math.abs(seen);
  return check('denominator', inside ? 'fail' : part ? 'warn' : 'pass', {
    rho: seen,
    nullMedian,
    nullLow,
    nullHigh,
    percentile,
    permutations: nulls.length,
  });
}

export function definitionCheck(definition: EvidenceInput['definition']): EvidenceCheck {
  if (definition === undefined) {
    return check('definition', 'na');
  }
  return definition === null
    ? check('definition', 'pass')
    : check('definition', definition === 'same-dataset' ? 'warn' : 'fail', { reason: definition });
}

export function registerCheck(
  points: readonly EvidencePoint[],
  { x, y }: RankedPair,
  rho: number,
  perInhabitant: EvidenceInput['perInhabitant'],
): EvidenceCheck {
  if (!perInhabitant || (!perInhabitant.x && !perInhabitant.y)) {
    return check('register', 'na');
  }
  if (!points.some((p) => p.registerRatio !== undefined && Number.isFinite(p.registerRatio))) {
    return check('register', 'na');
  }
  const far = points.filter((p) => (p.registerRatio ?? 0) >= REGISTER_RATIO).length;
  if (far === 0) {
    return check('register', 'pass', { ratio: REGISTER_RATIO, count: 0, rho });
  }
  const rest = partOf(points.length, (i) => (points[i].registerRatio ?? 0) < REGISTER_RATIO);
  const without =
    rest.count >= MIN_EVIDENCE_PLACES
      ? pearsonOf(ranksOfPart(x, rest), ranksOfPart(y, rest))
      : null;
  if (without === null) {
    return check('register', 'na', { ratio: REGISTER_RATIO, count: far });
  }
  const shift = without - rho;
  return check('register', Math.abs(shift) >= REGISTER_SHIFT ? 'warn' : 'pass', {
    ratio: REGISTER_RATIO,
    count: far,
    rho,
    rhoWithout: without,
    shift,
  });
}

type EarlierVerdict = 'held' | 'weaker' | 'stronger' | 'flipped';

function earlierVerdict(now: number, then: number): EarlierVerdict {
  if (
    Math.abs(now) >= EVIDENCE_SIGN_FLOOR &&
    Math.abs(then) >= EVIDENCE_SIGN_FLOOR &&
    Math.sign(now) !== Math.sign(then)
  ) {
    return 'flipped';
  }
  const shift = Math.abs(then) - Math.abs(now);
  return shift <= -EARLIER_SHIFT ? 'weaker' : shift >= EARLIER_SHIFT ? 'stronger' : 'held';
}

const earlierOrder: Record<EarlierVerdict, number> = {
  flipped: 3,
  weaker: 2,
  stronger: 1,
  held: 0,
};

export function earlierCheck(
  rho: number,
  earlier: EvidenceInput['earlier'],
  notLoaded = false,
): EvidenceCheck {
  const usable = (earlier ?? []).filter(
    (e) => Number.isFinite(e.rho) && e.n >= MIN_EVIDENCE_PLACES,
  );
  if (usable.length === 0) {
    return check('earlier', 'na', notLoaded ? { reason: 'not-loaded' } : {});
  }
  const judged = usable.map((e) => ({ e, verdict: earlierVerdict(rho, e.rho) }));
  const worst = judged.reduce((a, b) =>
    earlierOrder[b.verdict] > earlierOrder[a.verdict] ? b : a,
  );
  return check(
    'earlier',
    worst.verdict === 'flipped' ? 'fail' : worst.verdict === 'held' ? 'pass' : 'warn',
    {
      period: worst.e.period,
      rho: worst.e.rho,
      n: worst.e.n,
      rhoNow: rho,
      verdict: worst.verdict,
      periods: usable.length,
    },
  );
}

export function coverageCheck(
  input: EvidenceInput,
  points: readonly EvidencePoint[],
): EvidenceCheck {
  const levelPlaces = input.levelPlaces;
  if (!levelPlaces || levelPlaces <= 0) {
    return check('coverage', 'na');
  }
  const n = points.length;
  const share = Math.min(1, n / levelPlaces);
  const present = medianOrNull(
    points.flatMap((p) =>
      p.population !== undefined && Number.isFinite(p.population) ? [p.population] : [],
    ),
  );
  const missing = medianOrNull((input.missingPopulations ?? []).filter((v) => Number.isFinite(v)));
  const smaller =
    present !== null && missing !== null && present > 0 && missing <= COVERAGE_SMALLER * present;
  return check(
    'coverage',
    share < COVERAGE_SHARE || (share < 1 && smaller) ? 'warn' : share >= 1 ? 'pass' : 'info',
    { n, levelPlaces, share, presentPopulation: present, missingPopulation: missing },
  );
}

/** The share of a side's values equal to 0, and the share holding the most common value. */
function valueShares(
  { ranks, order }: RankedSide,
  valueAt: (place: number) => number,
): { zeros: number; oneValue: number } {
  const n = order.length;
  let most = 0;
  let zeros = 0;
  for (let i = 0; i < n;) {
    let end = i + 1;
    while (end < n && ranks[order[end]] === ranks[order[i]]) end++;
    most = Math.max(most, end - i);
    if (valueAt(order[i]) === 0) zeros = end - i;
    i = end;
  }
  return { zeros: zeros / n, oneValue: most / n };
}

export function zerosCheck(points: readonly EvidencePoint[], sides: RankedPair): EvidenceCheck {
  if (points.length === 0) {
    return check('zeros', 'na');
  }
  const x = valueShares(sides.x, (i) => points[i].x);
  const y = valueShares(sides.y, (i) => points[i].y);
  const top = Math.max(x.oneValue, y.oneValue, x.zeros, y.zeros);
  return check(
    'zeros',
    Math.max(x.oneValue, y.oneValue) > ONE_VALUE_SHARE
      ? 'warn'
      : top > ZEROS_NOTE
        ? 'info'
        : 'pass',
    { zerosX: x.zeros, zerosY: y.zeros, oneValueX: x.oneValue, oneValueY: y.oneValue },
  );
}
