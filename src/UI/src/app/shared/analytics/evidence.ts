import {
  chanceCheck,
  check,
  controlChecks,
  coverageCheck,
  definitionCheck,
  denominatorCheck,
  earlierCheck,
  linearCheck,
  onePlaceCheck,
  registerCheck,
  valuesOf,
  withinCheck,
  zerosCheck,
} from './evidence-checks';
import { DENOMINATOR_PERMUTATIONS, gradeEvidence, MIN_EVIDENCE_PLACES } from './evidence-rules';
import { excludesZero, pearsonOf, rankSide, rhoInterval } from './evidence-stats';

export * from './evidence-rules';
export { fastRanks, fastSpearman, rhoInterval, rhoPValue } from './evidence-stats';

/**
 * How sure a pattern between two indicators across places is (ADR-0091): a ladder of computed checks and a computed
 * grade, never a written conclusion (ADR-0048 amendment: results only from computed readings). Pure functions; the
 * texts live with the component (`shared/ui/evidence-ladder/`). Parts: `evidence-rules.ts` (every threshold with the
 * measurement behind it, the control verdict, the grade rules), `evidence-checks.ts` (the checks), `evidence-stats.ts`
 * (ranks on typed arrays), `evidence-relations.ts` (the inputs from a level's relations file).
 */

/** A check's outcome: it supports the pattern, weakens it, rules it out, only informs, or cannot be made. */
export type EvidenceStatus = 'pass' | 'warn' | 'fail' | 'info' | 'na';

/**
 * The checks, in ladder order.
 * - `strength`: Spearman ρ with its 95 % interval (Fisher z, SE 1.06 / √(n − 3)).
 * - `chance`: only after a scan of many pairs: how many pairs this strong chance alone would give among those tested.
 * - `linear`: r against ρ (a gap: a curve or a few extreme places).
 * - `one-place`: the place whose removal moves ρ most, and ρ without it.
 * - `control`: partial ρ holding one control (size, wealth, age), with the links' verdict (holds, weakens, vanishes,
 *   flips); `na` when either side is the control or of its family.
 * - `within`: same sign within k of m parents (≥ 8 places each), and the share of each side's rank variance lying
 *   between parents.
 * - `denominator`: both per inhabitant: ρ expected from the shared population alone (numerators shuffled, populations
 *   kept), against the ρ seen.
 * - `definition`: same family or a shared input: true by definition, not a finding (fail); same dataset: may share
 *   how the two are counted (warn).
 * - `register`: places whose population by domicile is far above the census residents, where per-inhabitant values
 *   divide by people who live elsewhere; ρ without them.
 * - `earlier`: ρ of the same pair at earlier periods (held, weaker, flipped).
 * - `coverage`: places with both values out of the level's places, and whether the missing ones are smaller.
 * - `zeros`: one side mostly zero or mostly one value.
 */
export type EvidenceCheckId =
  | 'strength'
  | 'chance'
  | 'linear'
  | 'one-place'
  | 'control'
  | 'within'
  | 'denominator'
  | 'definition'
  | 'register'
  | 'earlier'
  | 'coverage'
  | 'zeros';

/**
 * One rung of the ladder: what was computed, for the component to word. The values of each check (all optional, null
 * where not computed):
 * - `strength`: `rho`, `n`, `low`, `high`.
 * - `chance`: `scanned`, `p` (two-sided), `expected` (pairs at least this strong by chance among those scanned).
 * - `linear`: `r`, `rho`, `gap` (|r − ρ|).
 * - `one-place`: `place` (its id; null when a side is sensitive), `rho`, `rhoWithout`, `shift` (ρ without − ρ).
 * - `control`: `rho` and `partial` over the places with the control, `n`, `verdict` ({@link EvidenceControlVerdict}).
 * - `within`: `same`, `opposite`, `groups`, `medianRho` (the parents' median ρ), `betweenX`, `betweenY` (share of each
 *   side's rank variance between parents, 0–1).
 * - `denominator`: `rho`, `nullMedian`, `nullLow`, `nullHigh` (the central 90 % of the shuffled ρ), `percentile`
 *   (share of the shuffled ρ below the one seen, 0–1), `permutations`.
 * - `definition`: `reason` (`same-dataset`, `same-family`, `shared-input`).
 * - `register`: `ratio` (the threshold), `count`, `rho`, `rhoWithout`, `shift`.
 * - `earlier`: `period` (one, or "x/y" when the sides' periods differ), `rho` (earlier), `n`, `rhoNow`, `verdict`
 *   (`held`, `weaker`, `stronger`, `flipped`), `periods` (how many earlier periods were compared); `na` with `reason`
 *   `not-loaded` when the values exist but could not be read.
 * - `coverage`: `n`, `levelPlaces`, `share`, `presentPopulation`, `missingPopulation` (median populations).
 * - `zeros`: `zerosX`, `zerosY`, `oneValueX`, `oneValueY` (shares 0–1).
 */
export interface EvidenceCheck {
  readonly id: EvidenceCheckId;
  readonly status: EvidenceStatus;
  /** The control's id (`size`, `wealth`, `age`) for a `control` check. */
  readonly controlId?: string;
  /** The numbers the check computed (ρ, n, k, m, share …), named per check; never shown without its label. */
  readonly values: Readonly<Record<string, number | string | null>>;
}

/**
 * The computed grade, from the checks only ({@link GRADE_RULES}, first rule that applies):
 * - `too-few`: under the places a reading needs, or no variation.
 * - `definition`: true by definition, or the seen ρ lies inside what the shared denominator alone gives.
 * - `same-dataset`: both come from one dataset, so part of it may come from how they are counted.
 * - `fragile`: the interval includes 0, chance alone gives pairs this strong among those scanned, one place carries
 *   it, it flips within most parents, or it had the other sign at the earlier period.
 * - `explained`: it vanishes or flips under a control (`gradeControl` names which).
 * - `partly`: it survives, but weakens under a control, holds in too few parents, moves without its most influential
 *   place or without the places whose register population is far above the residents, is partly a shared
 *   denominator, rests on a side that mostly holds one value, no control could be tested, or the values of an earlier
 *   period exist but could not be read.
 * - `robust`: the interval excludes 0, it holds every applicable control (at least one), within most parents and
 *   without its most influential place, and is not true by definition or a shared-denominator effect.
 */
export type EvidenceGrade =
  'robust' | 'partly' | 'explained' | 'fragile' | 'same-dataset' | 'definition' | 'too-few';

/** Which rule of {@link GRADE_RULES} produced the grade (for the one-line explanation under the chip). */
export type EvidenceGradeReason =
  | 'few-places'
  | 'no-variation'
  | 'by-definition'
  | 'shared-denominator'
  | 'same-dataset'
  | 'interval-includes-zero'
  | 'chance'
  | 'control-vanishes'
  | 'control-flips'
  | 'one-place'
  | 'within-flips'
  | 'earlier-flipped'
  | 'control-weakens'
  | 'within-mixed'
  | 'one-place-moves'
  | 'register-moves'
  | 'denominator-part'
  | 'mostly-one-value'
  | 'no-control'
  | 'earlier-not-loaded'
  | 'all-hold';

/** One place of the pattern. */
export interface EvidencePoint {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  /** The parent place id (within-parent checks); absent at a level without parents. */
  readonly parent?: string;
  /** The value of each control at the place, by control id; a control missing at a place is absent. */
  readonly controls?: Readonly<Record<string, number>>;
  /** The population the per-inhabitant values divide by. */
  readonly population?: number;
  /** Population by domicile ÷ census residents. */
  readonly registerRatio?: number;
}

/** Everything the checks may use; each check that lacks its input is `na`. */
export interface EvidenceInput {
  readonly points: readonly EvidencePoint[];
  /** The places of the level, for coverage. */
  readonly levelPlaces?: number;
  /** The populations of the level's places that are not among the points (coverage: are the missing ones smaller?). */
  readonly missingPopulations?: readonly number[];
  /** The control ids to test, in order (e.g. `['size', 'wealth', 'age']`). */
  readonly controlIds?: readonly string[];
  /** Control ids that do not apply to this pair (a side is the control or in its family). */
  readonly controlsNotApplicable?: readonly string[];
  /** The pair is true by definition, and why; null: checked and not; absent: not known (`na`). */
  readonly definition?: 'same-dataset' | 'same-family' | 'shared-input' | null;
  /** Which sides divide by the population. */
  readonly perInhabitant?: { readonly x: boolean; readonly y: boolean };
  /** The pair was found by scanning this many pairs (the `chance` check); absent for a pair the reader chose. */
  readonly scanned?: number;
  /** The same pair at earlier periods (`period`: one period, or "x/y" when the sides' periods differ). */
  readonly earlier?: readonly {
    readonly period: string;
    readonly rho: number;
    readonly n: number;
  }[];
  /** The pair has values at earlier periods, but they could not be read: the `earlier` check is `na` and says so. */
  readonly earlierNotLoaded?: boolean;
  /** Either side is sensitive: the checks name no place (ADR-0048). */
  readonly sensitive?: boolean;
  /** The axes are drawn on a log scale: r (and the `linear` check) is computed on log10 of the values, as plotted. */
  readonly log?: { readonly x: boolean; readonly y: boolean };
}

/** What to leave out of one weighing (a scan of many pairs). */
export interface EvidenceOptions {
  /** Checks not to compute: they come out `na` (the slowest is `denominator`, then `one-place` and `control`). */
  readonly skip?: readonly EvidenceCheckId[];
  /** Shuffles of the `denominator` check; default {@link DENOMINATOR_PERMUTATIONS}. */
  readonly permutations?: number;
}

export interface Evidence {
  readonly n: number;
  readonly r: number | null;
  readonly rho: number | null;
  /** The 95 % interval of ρ; null under 4 places. */
  readonly interval: { readonly low: number; readonly high: number } | null;
  readonly checks: readonly EvidenceCheck[];
  readonly grade: EvidenceGrade;
  /** The rule that produced the grade. */
  readonly gradeReason?: EvidenceGradeReason;
  /** The control that explained the pattern (`explained`) or weakened it (`partly`, `control-weakens`). */
  readonly gradeControl?: string;
}

// ---- Weighing ----

/**
 * Weighs a pattern: every check in ladder order (one `control` check per control id) and the grade. Points with a
 * value that is not finite are left out first. Each side is sorted once; a check over part of the points takes its ranks
 * from that order (`ranksOfPart`). About 1.5 ms at 3,181 places without `denominator`, about 20 ms with it (measured on
 * the lau relations file, 2026-12-31, M2); a scan can skip checks with `options.skip`.
 */
export function weighEvidence(input: EvidenceInput, options: EvidenceOptions = {}): Evidence {
  const skip = new Set(options.skip ?? []);
  const points = input.points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  const n = points.length;
  const xs = valuesOf(points, (p) => p.x);
  const ys = valuesOf(points, (p) => p.y);
  const logX = !!input.log?.x && xs.every((v) => v > 0);
  const logY = !!input.log?.y && ys.every((v) => v > 0);
  const r = pearsonOf(logX ? xs.map(Math.log10) : xs, logY ? ys.map(Math.log10) : ys);
  const sides = { x: rankSide(xs), y: rankSide(ys) };
  const rho = pearsonOf(sides.x.ranks, sides.y.ranks);
  const interval = rho === null ? null : rhoInterval(rho, n);
  const enough = n >= MIN_EVIDENCE_PLACES && rho !== null;
  const strength = check(
    'strength',
    !enough || !interval ? 'na' : excludesZero(interval) ? 'pass' : 'fail',
    { rho, n, low: interval?.low ?? null, high: interval?.high ?? null },
  );
  const run = (id: EvidenceCheckId, make: () => EvidenceCheck): EvidenceCheck =>
    enough && !skip.has(id) ? make() : check(id, 'na');
  const controls =
    enough && !skip.has('control')
      ? controlChecks(input, points, sides)
      : (input.controlIds ?? []).map((id) => check('control', 'na', {}, id));
  const checks: EvidenceCheck[] = [
    strength,
    run('chance', () => chanceCheck(rho, n, input.scanned)),
    run('linear', () => linearCheck(r, rho)),
    run('one-place', () => onePlaceCheck(points, sides, rho!, !!input.sensitive)),
    ...controls,
    run('within', () => withinCheck(points, sides, rho!)),
    run('denominator', () =>
      denominatorCheck(
        points,
        sides,
        rho!,
        input.perInhabitant,
        options.permutations ?? DENOMINATOR_PERMUTATIONS,
      ),
    ),
    skip.has('definition') ? check('definition', 'na') : definitionCheck(input.definition),
    run('register', () => registerCheck(points, sides, rho!, input.perInhabitant)),
    run('earlier', () => earlierCheck(rho!, input.earlier, input.earlierNotLoaded)),
    skip.has('coverage') ? check('coverage', 'na') : coverageCheck(input, points),
    skip.has('zeros') ? check('zeros', 'na') : zerosCheck(points, sides),
  ];
  const graded = gradeEvidence(n, rho, checks);
  return {
    n,
    r,
    rho,
    interval,
    checks,
    grade: graded.grade,
    gradeReason: graded.reason,
    ...(graded.control === undefined ? {} : { gradeControl: graded.control }),
  };
}
