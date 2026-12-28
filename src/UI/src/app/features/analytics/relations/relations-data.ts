import { IndicatorSensitivity } from '../../../interfaces/generated/artifacts';
import { LinkControl } from '../../../interfaces/links';
import { RelationIndicator, RelationsArtifact } from '../../../interfaces/relations';
import { MIN_PAIR_PLACES } from '../../../shared/analytics/analytics-questions';
import { partialCorrelation, spearman } from '../../../shared/analytics/stats';
import { isMeasuredByControl } from '../../../shared/analytics/evidence-relations';
import { EvidenceGrade, EvidenceInput, EvidencePoint } from '../../../shared/analytics/evidence';
import { isForbiddenPair } from '../../../shared/indicators/indicator-traits';

/**
 * Pure maths of the Analytics "Relations" tab (ADR-0090): one indicator of a level's relations file against every other
 * one (Spearman ρ on the places with both values, Pearson r, a partial ρ per control), pairs true by definition, near-copies
 * and the inputs of the evidence ladder (ADR-0091). Places, never people; nothing here says better or worse.
 *
 * Speed: each indicator is sorted once ({@link prepareRelations}); the ranks of any subset of places then come from one
 * pass over that order, so a pair costs a few passes over the places instead of sorts (the real lau file: 208
 * indicators × 3,181 places).
 */

/** |ρ| from which a row is a near-copy of a row listed above it. */
export const NEAR_COPY_RHO = 0.95;

/** `<dataset>/<indicator>`. */
export function relationKey(i: {
  readonly datasetId: string;
  readonly indicatorId: string;
}): string {
  return `${i.datasetId}/${i.indicatorId}`;
}

/** An indicator of the file, ready for rank correlations on any subset of places. */
export interface PreparedIndicator {
  readonly key: string;
  readonly index: number;
  readonly indicator: RelationIndicator;
  /** One value per place; NaN where none. */
  readonly values: Float64Array;
  /** The places with a value, smallest value first. */
  readonly order: Int32Array;
  /** Each place's rank among the places with a value, ÷ their count (NaN where none): a quick near-copy screen. */
  readonly spread: Float64Array;
}

/** A control of the level and its indicator in the file (null when the file lacks it). */
export interface PreparedControl {
  readonly id: string;
  readonly control: LinkControl;
  readonly prepared: PreparedIndicator | null;
}

export interface PreparedRelations {
  readonly artifact: RelationsArtifact;
  readonly indicators: readonly PreparedIndicator[];
  readonly byKey: ReadonlyMap<string, PreparedIndicator>;
  readonly controls: readonly PreparedControl[];
}

function prepareIndicator(indicator: RelationIndicator, index: number): PreparedIndicator {
  const n = indicator.values.length;
  const values = new Float64Array(n);
  const present: number[] = [];
  for (let i = 0; i < n; i++) {
    const v = indicator.values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) {
      values[i] = NaN;
    } else {
      values[i] = v;
      present.push(i);
    }
  }
  present.sort((a, b) => values[a] - values[b]);
  const order = Int32Array.from(present);
  const spread = new Float64Array(n).fill(NaN);
  const all = new Uint8Array(n).fill(1);
  maskedRanks({ values, order }, all, spread);
  for (const i of present) {
    spread[i] /= present.length;
  }
  return { key: relationKey(indicator), index, indicator, values, order, spread };
}

/** Whether an indicator has one same value at every place that has a value. */
export function isConstant({ values, order }: PreparedIndicator): boolean {
  return order.length > 0 && values[order[0]] === values[order[order.length - 1]];
}

/** Sorts every indicator once and finds the controls among them. */
export function prepareRelations(artifact: RelationsArtifact): PreparedRelations {
  const indicators = artifact.indicators.map(prepareIndicator);
  const byKey = new Map(indicators.map((p) => [p.key, p] as const));
  const controls = artifact.controls.map((control): PreparedControl => ({
    id: control.id,
    control,
    prepared: byKey.get(relationKey(control.indicator)) ?? null,
  }));
  return { artifact, indicators, byKey, controls };
}

/** Reusable buffers of one level (one allocation per scan, not per pair). */
export class RankScratch {
  readonly mask: Uint8Array;
  readonly index: Int32Array;
  readonly a: Float64Array;
  readonly b: Float64Array;
  readonly c: Float64Array;
  constructor(readonly places: number) {
    this.mask = new Uint8Array(places);
    this.index = new Int32Array(places);
    this.a = new Float64Array(places);
    this.b = new Float64Array(places);
    this.c = new Float64Array(places);
  }
}

/** Ranks (1 = smallest, ties share their mean rank) of the places in `mask`, written to `out` at each place. */
export function maskedRanks(
  p: Pick<PreparedIndicator, 'values' | 'order'>,
  mask: Uint8Array,
  out: Float64Array,
): void {
  const order = p.order;
  const values = p.values;
  let rank = 0;
  let i = 0;
  while (i < order.length) {
    const value = values[order[i]];
    let end = i;
    let count = 0;
    while (end < order.length && values[order[end]] === value) {
      if (mask[order[end]]) {
        count++;
      }
      end++;
    }
    if (count > 0) {
      const shared = rank + (count + 1) / 2;
      for (let t = i; t < end; t++) {
        if (mask[order[t]]) {
          out[order[t]] = shared;
        }
      }
      rank += count;
    }
    i = end;
  }
}

/** Pearson's r of `a` and `b` at the first `n` places of `index`; NaN without variation. */
function pearsonAt(a: Float64Array, b: Float64Array, index: Int32Array, n: number): number {
  if (n < 3) {
    return NaN;
  }
  let sa = 0;
  let sb = 0;
  for (let k = 0; k < n; k++) {
    sa += a[index[k]];
    sb += b[index[k]];
  }
  const ma = sa / n;
  const mb = sb / n;
  let sab = 0;
  let saa = 0;
  let sbb = 0;
  for (let k = 0; k < n; k++) {
    const da = a[index[k]] - ma;
    const db = b[index[k]] - mb;
    sab += da * db;
    saa += da * da;
    sbb += db * db;
  }
  return saa > 0 && sbb > 0 ? sab / Math.sqrt(saa * sbb) : NaN;
}

/** Marks the places where every one of `sides` has a value; returns how many, their indices in `scratch.index`. */
function fillMask(scratch: RankScratch, sides: readonly PreparedIndicator[]): number {
  const { mask, index } = scratch;
  let n = 0;
  for (let i = 0; i < scratch.places; i++) {
    let all = 1;
    for (const s of sides) {
      if (Number.isNaN(s.values[i])) {
        all = 0;
        break;
      }
    }
    mask[i] = all;
    if (all) {
      index[n++] = i;
    }
  }
  return n;
}

/** Spearman's ρ of two indicators on the places with both values, and n; ρ NaN without variation. */
export function rankCorrelation(
  a: PreparedIndicator,
  b: PreparedIndicator,
  scratch: RankScratch,
): { readonly rho: number; readonly n: number } {
  const n = fillMask(scratch, [a, b]);
  if (n < 3) {
    return { rho: NaN, n };
  }
  maskedRanks(a, scratch.mask, scratch.a);
  maskedRanks(b, scratch.mask, scratch.b);
  return { rho: pearsonAt(scratch.a, scratch.b, scratch.index, n), n };
}

/** A pair's partial ρ holding one control, over the places with all three values. */
export interface ControlPartial {
  readonly id: string;
  /** False when a side is the control, of its dataset or of its family: holding it says nothing. */
  readonly applicable: boolean;
  /** Null when not applicable, under {@link MIN_PAIR_PLACES} places, or undefined. */
  readonly partial: number | null;
  readonly n: number;
}

export interface PairStats {
  readonly n: number;
  readonly rho: number;
  readonly r: number;
  readonly partials: readonly ControlPartial[];
}

/**
 * ρ, r and a partial ρ per control of two indicators; null under {@link MIN_PAIR_PLACES} places with both values or
 * when either does not vary there. The partial ρ is the rank partial correlation (as Links found).
 */
export function pairStats(
  a: PreparedIndicator,
  b: PreparedIndicator,
  controls: readonly PreparedControl[],
  scratch: RankScratch,
): PairStats | null {
  const n = fillMask(scratch, [a, b]);
  if (n < MIN_PAIR_PLACES) {
    return null;
  }
  maskedRanks(a, scratch.mask, scratch.a);
  maskedRanks(b, scratch.mask, scratch.b);
  const rho = pearsonAt(scratch.a, scratch.b, scratch.index, n);
  const r = pearsonAt(a.values, b.values, scratch.index, n);
  if (!Number.isFinite(rho)) {
    return null;
  }
  const partials = controls.map((c): ControlPartial => {
    const applicable = controlApplies(c, a.indicator) && controlApplies(c, b.indicator);
    if (!applicable || !c.prepared) {
      return { id: c.id, applicable, partial: null, n: 0 };
    }
    const m = fillMask(scratch, [a, b, c.prepared]);
    if (m < MIN_PAIR_PLACES) {
      return { id: c.id, applicable, partial: null, n: m };
    }
    maskedRanks(a, scratch.mask, scratch.a);
    maskedRanks(b, scratch.mask, scratch.b);
    maskedRanks(c.prepared, scratch.mask, scratch.c);
    const rab = pearsonAt(scratch.a, scratch.b, scratch.index, m);
    const rac = pearsonAt(scratch.a, scratch.c, scratch.index, m);
    const rbc = pearsonAt(scratch.b, scratch.c, scratch.index, m);
    const partial =
      Number.isFinite(rab) && Number.isFinite(rac) && Number.isFinite(rbc)
        ? partialCorrelation(rab, rac, rbc)
        : null;
    return { id: c.id, applicable, partial, n: m };
  });
  return { n, rho, r: Number.isFinite(r) ? r : NaN, partials };
}

function shares(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  return !!a && !!b && a.some((x) => b.includes(x));
}

/** Whether holding the control says something about an indicator: not the control, its dataset or its family. */
export function controlApplies(control: PreparedControl, indicator: RelationIndicator): boolean {
  return !isMeasuredByControl(
    {
      datasetId: control.control.indicator.datasetId,
      families: control.prepared?.indicator.families,
    },
    indicator,
  );
}

export type Definition = NonNullable<EvidenceInput['definition']>;

/** Why a pair is true by definition (same dataset, same family, a shared input), or null when it is not. */
export function definitionOf(a: RelationIndicator, b: RelationIndicator): Definition | null {
  if (a.datasetId === b.datasetId) {
    return 'same-dataset';
  }
  if (shares(a.families, b.families)) {
    return 'same-family';
  }
  const ka = relationKey(a);
  const kb = relationKey(b);
  if (a.inputs?.includes(kb) || b.inputs?.includes(ka) || shares(a.inputs, b.inputs)) {
    return 'shared-input';
  }
  return null;
}

const SENSITIVITIES: readonly IndicatorSensitivity[] = ['identity', 'civic', 'justice'];

function sensitivityOf(i: RelationIndicator): IndicatorSensitivity | undefined {
  return SENSITIVITIES.find((s) => s === i.sensitivity);
}

/** Justice × civic or identity (ADR-0048): never computed. */
export function relationForbidden(a: RelationIndicator, b: RelationIndicator): boolean {
  return isForbiddenPair({ sensitivity: sensitivityOf(a) }, { sensitivity: sensitivityOf(b) });
}

/** One row of What goes with…: the other indicator and what the pair computed. */
export interface RelationRow {
  readonly key: string;
  readonly prepared: PreparedIndicator;
  readonly stats: PairStats;
  /** True by definition with the picked indicator: shown apart, never ranked. */
  readonly definition: Definition | null;
  /** The key of the row listed above that this one nearly copies (|ρ| ≥ 0.95 between the two); null for a head. */
  readonly copyOf: string | null;
}

export interface WithScan {
  readonly picked: PreparedIndicator;
  /** Rows by |ρ|, strongest first (true-by-definition rows included, marked). */
  readonly rows: readonly RelationRow[];
  /** Pairs computed (the chance check's count). */
  readonly scanned: number;
  /** Pairs never computed: justice × civic or identity. */
  readonly forbidden: number;
  /** Pairs with under {@link MIN_PAIR_PLACES} places with both values. */
  readonly tooFew: number;
  /** Pairs with enough places, but one side has the same value at all of them. */
  readonly constant: number;
}

/** Places the near-copy screen looks at (every k-th place). */
const SCREEN_PLACES = 256;
/** Under this |r| of the spread ranks at the screened places, two indicators are not near-copies. */
const SCREEN_FLOOR = 0.8;

/**
 * A quick screen before the exact ρ: r of the two indicators' ranks (each among its own places) at about 256 places
 * spread over the list. Near-copies (|ρ| ≥ 0.95) pass it; most pairs do not, so few exact ρ are computed.
 */
function mayBeCopies(a: PreparedIndicator, b: PreparedIndicator): boolean {
  const n = a.values.length;
  const step = Math.max(1, Math.floor(n / SCREEN_PLACES));
  let k = 0;
  let sa = 0;
  let sb = 0;
  let saa = 0;
  let sbb = 0;
  let sab = 0;
  for (let i = 0; i < n; i += step) {
    const x = a.spread[i];
    const y = b.spread[i];
    if (Number.isNaN(x) || Number.isNaN(y)) {
      continue;
    }
    k++;
    sa += x;
    sb += y;
    saa += x * x;
    sbb += y * y;
    sab += x * y;
  }
  if (k < MIN_PAIR_PLACES) {
    return true;
  }
  const cov = sab - (sa * sb) / k;
  const va = saa - (sa * sa) / k;
  const vb = sbb - (sb * sb) / k;
  return va > 0 && vb > 0 && Math.abs(cov / Math.sqrt(va * vb)) >= SCREEN_FLOOR;
}

/** The smallest |ρ| a near-copy of a row with |ρ| = x can have with the picked indicator (minus a margin). */
function copyFloor(x: number): number {
  const c = NEAR_COPY_RHO;
  return x * c - Math.sqrt(Math.max(0, 1 - x * x)) * Math.sqrt(1 - c * c) - 0.05;
}

/**
 * The picked indicator against every other one of the file: forbidden pairs skipped (never computed), pairs with too
 * few places counted, rows sorted by |ρ| and near-copies folded under the strongest row they copy. Rows true by
 * definition are neither heads nor copies.
 */
export function scanWith(set: PreparedRelations, pickedKey: string): WithScan | null {
  const picked = set.byKey.get(pickedKey);
  if (!picked) {
    return null;
  }
  const scratch = new RankScratch(set.artifact.places.length);
  let forbidden = 0;
  let tooFew = 0;
  let constant = 0;
  const computed: Omit<RelationRow, 'copyOf'>[] = [];
  for (const other of set.indicators) {
    if (other === picked) {
      continue;
    }
    if (relationForbidden(picked.indicator, other.indicator)) {
      forbidden++;
      continue;
    }
    const stats = pairStats(picked, other, set.controls, scratch);
    if (!stats) {
      if (rankCorrelation(picked, other, scratch).n < MIN_PAIR_PLACES) {
        tooFew++;
      } else {
        constant++;
      }
      continue;
    }
    computed.push({
      key: other.key,
      prepared: other,
      stats,
      definition: definitionOf(picked.indicator, other.indicator),
    });
  }
  computed.sort(
    (a, b) => Math.abs(b.stats.rho) - Math.abs(a.stats.rho) || a.prepared.index - b.prepared.index,
  );
  const heads: { key: string; prepared: PreparedIndicator; size: number }[] = [];
  const rows = computed.map((row): RelationRow => {
    if (row.definition) {
      return { ...row, copyOf: null };
    }
    const size = Math.abs(row.stats.rho);
    for (const head of heads) {
      if (
        size < copyFloor(head.size) ||
        head.size < copyFloor(size) ||
        !mayBeCopies(head.prepared, row.prepared)
      ) {
        continue;
      }
      const { rho, n } = rankCorrelation(head.prepared, row.prepared, scratch);
      if (n >= MIN_PAIR_PLACES && Math.abs(rho) >= NEAR_COPY_RHO) {
        return { ...row, copyOf: head.key };
      }
    }
    heads.push({ key: row.key, prepared: row.prepared, size });
    return { ...row, copyOf: null };
  });
  return { picked, rows, scanned: computed.length, forbidden, tooFew, constant };
}

/** Values of each place for the evidence checks, from the file. */
export function evidencePoints(
  set: PreparedRelations,
  x: PreparedIndicator,
  y: PreparedIndicator,
): EvidencePoint[] {
  const { artifact } = set;
  const points: EvidencePoint[] = [];
  for (let i = 0; i < artifact.places.length; i++) {
    const xv = x.values[i];
    const yv = y.values[i];
    if (Number.isNaN(xv) || Number.isNaN(yv)) {
      continue;
    }
    const controls: Record<string, number> = {};
    for (const c of set.controls) {
      const v = c.prepared?.values[i];
      if (v !== undefined && !Number.isNaN(v)) {
        controls[c.id] = v;
      }
    }
    const parent = artifact.parents?.[i];
    const population = artifact.population[i];
    const ratio = artifact.registerRatio?.[i];
    points.push({
      id: artifact.places[i],
      x: xv,
      y: yv,
      ...(parent ? { parent } : {}),
      controls,
      ...(population !== null && population !== undefined ? { population } : {}),
      ...(ratio !== null && ratio !== undefined ? { registerRatio: ratio } : {}),
    });
  }
  return points;
}

/** ρ of the same two indicators at their earlier periods (≥ 30 places with both); empty when either has none. */
export function earlierRho(
  x: RelationIndicator,
  y: RelationIndicator,
): { period: string; rho: number; n: number }[] {
  if (!x.earlierPeriod || !y.earlierPeriod || !x.earlierValues || !y.earlierValues) {
    return [];
  }
  const xs: number[] = [];
  const ys: number[] = [];
  x.earlierValues.forEach((v, i) => {
    const w = y.earlierValues?.[i];
    if (v !== null && w !== null && w !== undefined && Number.isFinite(v) && Number.isFinite(w)) {
      xs.push(v);
      ys.push(w);
    }
  });
  const rho = xs.length >= MIN_PAIR_PLACES ? spearman(xs, ys) : null;
  if (rho === null) {
    return [];
  }
  const period =
    x.earlierPeriod === y.earlierPeriod ? x.earlierPeriod : `${x.earlierPeriod}/${y.earlierPeriod}`;
  return [{ period, rho, n: xs.length }];
}

/** Everything `weighEvidence` needs for a row of What goes with…. */
export function rowEvidenceInput(
  set: PreparedRelations,
  scan: WithScan,
  row: RelationRow,
): EvidenceInput {
  const x = scan.picked.indicator;
  const y = row.prepared.indicator;
  return {
    points: evidencePoints(set, scan.picked, row.prepared),
    levelPlaces: set.artifact.places.length,
    controlIds: set.controls.map((c) => c.id),
    controlsNotApplicable: row.stats.partials.filter((p) => !p.applicable).map((p) => p.id),
    definition: row.definition,
    perInhabitant: { x: x.perInhabitant, y: y.perInhabitant },
    scanned: scan.scanned,
    earlier: earlierRho(x, y),
    sensitive: !!x.sensitivity || !!y.sensitivity,
  };
}

/** Grades from the most to the least sure (the grade sort). */
export const GRADE_ORDER: readonly EvidenceGrade[] = [
  'robust',
  'partly',
  'explained',
  'fragile',
  'same-dataset',
  'definition',
  'too-few',
];

/**
 * The grades a row of What goes with… can have (the filter): pairs true by definition sit apart, and a pair of too few
 * places is counted, never listed.
 */
export const FILTER_GRADES: readonly EvidenceGrade[] = GRADE_ORDER.filter(
  (g) => g !== 'same-dataset' && g !== 'definition' && g !== 'too-few',
);

/** Whether the level's places have a parent place in the file (Explain's comparison inside each). */
export function hasParents(set: PreparedRelations): boolean {
  return !!set.artifact.parents?.some((p) => !!p);
}

/** The control whose holding moves ρ most (the 3D tab's Z); null when no control applies. */
export function strongestControl(stats: PairStats): string | null {
  let best: string | null = null;
  let gap = -1;
  for (const p of stats.partials) {
    if (p.applicable && p.partial !== null) {
      const g = Math.abs(stats.rho - p.partial);
      if (g > gap) {
        gap = g;
        best = p.id;
      }
    }
  }
  return best;
}
