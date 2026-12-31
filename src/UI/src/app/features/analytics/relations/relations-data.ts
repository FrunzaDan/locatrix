import { IndicatorSensitivity } from '../../../interfaces/generated/artifacts';
import { LinkControl } from '../../../interfaces/links';
import { RelationIndicator, RelationsArtifact } from '../../../interfaces/relations';
import { MIN_PAIR_PLACES } from '../../../shared/analytics/analytics-questions';
import { partialCorrelation, spearman } from '../../../shared/analytics/stats';
import { isMeasuredByControl } from '../../../shared/analytics/evidence-relations';
import { EvidenceGrade, EvidenceInput, EvidencePoint } from '../../../shared/analytics/evidence';
import { isForbiddenPair } from '../../../shared/indicators/indicator-traits';
import {
  commonPlaces,
  mayBeCopies,
  pearsonAt,
  placesWith,
  rankCorrelation,
  RankedValues,
  ranksIn,
  RankScratch,
  rankValues,
} from './relations-ranks';
import { finish, Steps } from './slices';

/**
 * Pure maths of the Analytics "Relations" tab (ADR-0090): one indicator of a level's relations file against every other
 * one (Spearman ρ on the places with both values, Pearson r, a partial ρ per control), pairs true by definition, near-copies
 * and the inputs of the evidence ladder (ADR-0091). Places, never people; nothing here says better or worse.
 *
 * Speed: each indicator is sorted once ({@link prepareRelations}), so a pair costs a few passes over the places instead of
 * sorts (`relations-ranks.ts`; the real lau file: 460 indicators × 3,181 places).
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
export interface PreparedIndicator extends RankedValues {
  readonly key: string;
  readonly index: number;
  readonly indicator: RelationIndicator;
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
  /** What {@link areCopies} found, whichever indicator is picked, per pair of indexes: 0 not looked at, 1 no, 2 yes. */
  readonly copies: Uint8Array;
}

/** Whether an indicator has one same value at every place that has a value. */
export function isConstant({ distinct }: PreparedIndicator): boolean {
  return distinct === 1;
}

/** Sorts every indicator once and finds the controls among them. */
export function prepareRelations(artifact: RelationsArtifact): PreparedRelations {
  return finish(prepareSteps(artifact));
}

/** {@link prepareRelations} in steps of one indicator (`runInSlices`). */
export function* prepareSteps(artifact: RelationsArtifact): Steps<PreparedRelations> {
  const indicators: PreparedIndicator[] = [];
  const everywhere = Int32Array.from(artifact.places, (_, i) => i);
  for (const [index, indicator] of artifact.indicators.entries()) {
    const ranked = rankValues(indicator.values, everywhere);
    indicators.push({ key: relationKey(indicator), index, indicator, ...ranked });
    yield;
  }
  const byKey = new Map(indicators.map((p) => [p.key, p] as const));
  const controls = artifact.controls.map((control): PreparedControl => ({
    id: control.id,
    control,
    prepared: byKey.get(relationKey(control.indicator)) ?? null,
  }));
  const copies = new Uint8Array(indicators.length ** 2);
  return { artifact, indicators, byKey, controls, copies };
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
  const places = commonPlaces(a, b, scratch);
  const n = places.length;
  if (n < MIN_PAIR_PLACES) {
    return null;
  }
  const ra = ranksIn(a, places, scratch, scratch.a);
  const rb = ranksIn(b, places, scratch, scratch.b);
  const rho = pearsonAt(ra, rb, places);
  const r = pearsonAt(a.values, b.values, places);
  if (!Number.isFinite(rho)) {
    return null;
  }
  const partials = controls.map((c): ControlPartial => {
    const applicable = controlApplies(c, a.indicator) && controlApplies(c, b.indicator);
    if (!applicable || !c.prepared) {
      return { id: c.id, applicable, partial: null, n: 0 };
    }
    // The same places as the pair's when the control has no gap there: then only its own ranks are new.
    const shared = placesWith(places, c.prepared, scratch);
    const m = shared.length;
    if (m < MIN_PAIR_PLACES) {
      return { id: c.id, applicable, partial: null, n: m };
    }
    const same = m === n;
    const pa = same ? ra : ranksIn(a, shared, scratch, new Float64Array(a.values.length));
    const pb = same ? rb : ranksIn(b, shared, scratch, new Float64Array(b.values.length));
    const held = m === a.own.length ? scratch.controlOver(a, c.prepared) : null;
    const pc = held?.ranks ?? ranksIn(c.prepared, shared, scratch, scratch.c);
    const rab = same ? rho : pearsonAt(pa, pb, shared);
    const rac = held?.r ?? pearsonAt(pa, pc, shared);
    const rbc = pearsonAt(pb, pc, shared);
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

/** Whether two indicators nearly copy each other (|ρ| ≥ 0.95 on enough places); computed once per pair of the level. */
function areCopies(
  set: PreparedRelations,
  a: PreparedIndicator,
  b: PreparedIndicator,
  scratch: RankScratch,
): boolean {
  const pair = Math.min(a.index, b.index) * set.indicators.length + Math.max(a.index, b.index);
  if (set.copies[pair] === 0) {
    let copies = false;
    if (mayBeCopies(a, b)) {
      const { rho, n } = rankCorrelation(a, b, scratch);
      copies = n >= MIN_PAIR_PLACES && Math.abs(rho) >= NEAR_COPY_RHO;
    }
    set.copies[pair] = copies ? 2 : 1;
  }
  return set.copies[pair] === 2;
}

/** The most rows listed above that one step compares a row with. */
const STEP_HEADS = 32;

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
  return finish(scanSteps(set, pickedKey));
}

/** {@link scanWith} in steps of one pair, then of some near-copy checks (`runInSlices`). */
export function* scanSteps(set: PreparedRelations, pickedKey: string): Steps<WithScan | null> {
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
    yield;
    if (other === picked) {
      continue;
    }
    if (relationForbidden(picked.indicator, other.indicator)) {
      forbidden++;
      continue;
    }
    const stats = pairStats(picked, other, set.controls, scratch);
    if (!stats) {
      if (commonPlaces(picked, other, scratch).length < MIN_PAIR_PLACES) {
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
  function* headOf(row: Omit<RelationRow, 'copyOf'>): Steps<string | null> {
    if (row.definition) {
      return null;
    }
    const size = Math.abs(row.stats.rho);
    for (let h = 0; h < heads.length; h++) {
      if (h % STEP_HEADS === STEP_HEADS - 1) {
        yield;
      }
      const head = heads[h];
      if (
        size >= copyFloor(head.size) &&
        head.size >= copyFloor(size) &&
        areCopies(set, head.prepared, row.prepared, scratch)
      ) {
        return head.key;
      }
    }
    heads.push({ key: row.key, prepared: row.prepared, size });
    return null;
  }
  const rows: RelationRow[] = [];
  for (const row of computed) {
    yield;
    rows.push({ ...row, copyOf: yield* headOf(row) });
  }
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
