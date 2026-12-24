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
  fastSpearman,
  pearsonOf,
  rhoInterval,
  rhoPValue,
  seeded,
} from './evidence-stats';
import { median, medianOrNull, partialCorrelation } from './stats';

/** The checks of the evidence ladder (ADR-0091), each from its inputs; `weighEvidence` (evidence.ts) runs them in order. */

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

export function onePlaceCheck(
  xs: Float64Array,
  ys: Float64Array,
  ids: readonly string[],
  rho: number,
  sensitive: boolean,
): EvidenceCheck {
  const n = xs.length;
  if (n < MIN_EVIDENCE_PLACES + 1) {
    return check('one-place', 'na');
  }
  // Approximate ρ without each place: Pearson of the full ranks without it (the other ranks move by at most 1).
  const rx = fastRanks(xs);
  const ry = fastRanks(ys);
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
  const approx: { at: number; shift: number }[] = [];
  for (let i = 0; i < n; i++) {
    const ax = sx - rx[i];
    const ay = sy - ry[i];
    const cxy = sxy - rx[i] * ry[i] - (ax * ay) / m;
    const cxx = sxx - rx[i] * rx[i] - (ax * ax) / m;
    const cyy = syy - ry[i] * ry[i] - (ay * ay) / m;
    if (cxx > 0 && cyy > 0) {
      approx.push({ at: i, shift: Math.abs(cxy / Math.sqrt(cxx * cyy) - rho) });
    }
  }
  approx.sort((a, b) => b.shift - a.shift);
  let best: { at: number; without: number } | null = null;
  const keepX = new Float64Array(m);
  const keepY = new Float64Array(m);
  for (const { at } of approx.slice(0, ONE_PLACE_CANDIDATES)) {
    // The exact ranks without the place: each value above it moves down 1, each tied with it 0.5.
    const x0 = xs[at];
    const y0 = ys[at];
    for (let i = 0, j = 0; i < n; i++) {
      if (i !== at) {
        keepX[j] = rx[i] - (xs[i] > x0 ? 1 : xs[i] === x0 ? 0.5 : 0);
        keepY[j++] = ry[i] - (ys[i] > y0 ? 1 : ys[i] === y0 ? 0.5 : 0);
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
      place: sensitive ? null : ids[best.at],
      rho,
      rhoWithout: best.without,
      shift,
    },
  );
}

export function controlChecks(
  input: EvidenceInput,
  points: readonly EvidencePoint[],
): EvidenceCheck[] {
  const notApplicable = new Set(input.controlsNotApplicable ?? []);
  return (input.controlIds ?? []).map((id) => {
    if (notApplicable.has(id)) {
      return check('control', 'na', {}, id);
    }
    const at: number[] = [];
    points.forEach((p, i) => {
      const v = p.controls?.[id];
      if (v !== undefined && Number.isFinite(v)) {
        at.push(i);
      }
    });
    if (at.length < MIN_EVIDENCE_PLACES) {
      return check('control', 'na', { n: at.length }, id);
    }
    const rx = fastRanks(at.map((i) => points[i].x));
    const ry = fastRanks(at.map((i) => points[i].y));
    const rz = fastRanks(at.map((i) => points[i].controls![id]));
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
    return check(
      'control',
      CONTROL_STATUS[verdict],
      { rho: rxy, partial, n: at.length, verdict },
      id,
    );
  });
}

/** The share of the rank variance of `values` lying between the groups (η² of a one-way analysis on ranks). */
function betweenShare(values: ArrayLike<number>, groups: readonly string[]): number | null {
  const r = fastRanks(values);
  const n = r.length;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += r[i];
  mean /= n;
  const sums = new Map<string, { s: number; c: number }>();
  let total = 0;
  for (let i = 0; i < n; i++) {
    total += (r[i] - mean) ** 2;
    const g = sums.get(groups[i]) ?? { s: 0, c: 0 };
    g.s += r[i];
    g.c++;
    sums.set(groups[i], g);
  }
  if (total <= 0) {
    return null;
  }
  let between = 0;
  for (const { s, c } of sums.values()) {
    between += c * (s / c - mean) ** 2;
  }
  return between / total;
}

export function withinCheck(points: readonly EvidencePoint[], rho: number): EvidenceCheck {
  const withParent = points.filter((p) => p.parent !== undefined && p.parent !== null);
  if (withParent.length < MIN_EVIDENCE_PLACES) {
    return check('within', 'na');
  }
  const members = new Map<string, EvidencePoint[]>();
  for (const p of withParent) {
    const list = members.get(p.parent!);
    if (list) list.push(p);
    else members.set(p.parent!, [p]);
  }
  const rhos: number[] = [];
  for (const list of members.values()) {
    if (list.length >= MIN_PARENT_PLACES) {
      const r = fastSpearman(
        list.map((p) => p.x),
        list.map((p) => p.y),
      );
      if (r !== null) {
        rhos.push(r);
      }
    }
  }
  const parents = withParent.map((p) => p.parent!);
  const values = {
    betweenX: betweenShare(
      withParent.map((p) => p.x),
      parents,
    ),
    betweenY: betweenShare(
      withParent.map((p) => p.y),
      parents,
    ),
  };
  if (rhos.length < 2) {
    return check('within', rhos.length === 0 && members.size < 2 ? 'na' : 'info', {
      ...values,
      groups: rhos.length,
    });
  }
  const sign = Math.sign(rho);
  const same = rhos.filter((r) => Math.sign(r) === sign).length;
  const opposite = rhos.filter((r) => Math.sign(r) === -sign).length;
  const groups = rhos.length;
  const all = { ...values, same, opposite, groups, medianRho: median(rhos) };
  if (Math.abs(rho) < EVIDENCE_SIGN_FLOOR) {
    return check('within', 'info', all);
  }
  const status: EvidenceStatus =
    opposite * 2 > groups
      ? 'fail'
      : same > opposite && same >= WITHIN_SHARE * groups
        ? 'pass'
        : 'warn';
  return check('within', status, all);
}

export function denominatorCheck(
  points: readonly EvidencePoint[],
  rho: number,
  perInhabitant: EvidenceInput['perInhabitant'],
  permutations: number,
): EvidenceCheck {
  if (!perInhabitant?.x || !perInhabitant.y) {
    return check('denominator', 'na');
  }
  const kept = points.filter(
    (p) => p.population !== undefined && Number.isFinite(p.population) && p.population > 0,
  );
  if (kept.length < MIN_EVIDENCE_PLACES || permutations < 20) {
    return check('denominator', 'na');
  }
  const n = kept.length;
  const pop = Float64Array.from(kept, (p) => p.population!);
  const rx = fastRanks(Float64Array.from(kept, (p) => p.x));
  const seen =
    kept.length === points.length
      ? rho
      : fastSpearman(
          rx,
          Float64Array.from(kept, (p) => p.y),
        );
  if (seen === null) {
    return check('denominator', 'na');
  }
  const numerators = Float64Array.from(kept, (p, i) => p.y * pop[i]);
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
  rho: number,
  perInhabitant: EvidenceInput['perInhabitant'],
): EvidenceCheck {
  if (!perInhabitant || (!perInhabitant.x && !perInhabitant.y)) {
    return check('register', 'na');
  }
  if (!points.some((p) => p.registerRatio !== undefined && Number.isFinite(p.registerRatio))) {
    return check('register', 'na');
  }
  const far = points.filter((p) => (p.registerRatio ?? 0) >= REGISTER_RATIO);
  if (far.length === 0) {
    return check('register', 'pass', { ratio: REGISTER_RATIO, count: 0, rho });
  }
  const rest = points.filter((p) => (p.registerRatio ?? 0) < REGISTER_RATIO);
  const without =
    rest.length >= MIN_EVIDENCE_PLACES
      ? fastSpearman(
          rest.map((p) => p.x),
          rest.map((p) => p.y),
        )
      : null;
  if (without === null) {
    return check('register', 'na', { ratio: REGISTER_RATIO, count: far.length });
  }
  const shift = without - rho;
  return check('register', Math.abs(shift) >= REGISTER_SHIFT ? 'warn' : 'pass', {
    ratio: REGISTER_RATIO,
    count: far.length,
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

/** The share of `values` equal to 0, and the share holding the most common value. */
function valueShares(values: readonly number[]): { zeros: number; oneValue: number } {
  const counts = new Map<number, number>();
  let most = 0;
  let zeros = 0;
  for (const v of values) {
    const c = (counts.get(v) ?? 0) + 1;
    counts.set(v, c);
    most = Math.max(most, c);
    if (v === 0) zeros++;
  }
  const n = values.length || 1;
  return { zeros: zeros / n, oneValue: most / n };
}

export function zerosCheck(points: readonly EvidencePoint[]): EvidenceCheck {
  if (points.length === 0) {
    return check('zeros', 'na');
  }
  const x = valueShares(points.map((p) => p.x));
  const y = valueShares(points.map((p) => p.y));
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
