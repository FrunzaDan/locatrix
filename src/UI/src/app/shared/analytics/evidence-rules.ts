import { MAX_SHARED_VALUE_SHARE } from './standouts';
import type {
  EvidenceCheck,
  EvidenceCheckId,
  EvidenceGrade,
  EvidenceGradeReason,
  EvidenceStatus,
} from './evidence';

/**
 * The rules of the evidence ladder (ADR-0091): every threshold, with the measurement on the published data behind it
 * (research of the relations wave, 2026-12-17, section 4 of each report), what a control did to a pattern, and the
 * grade rules.
 */

/** Fewest places a reading needs (as the correlation tabs). */
export const MIN_EVIDENCE_PLACES = 10;
/** Below this |ρ| a sign is not a direction (as the paradox check, `correlation-reading.ts` SIGN_FLOOR). */
export const EVIDENCE_SIGN_FLOOR = 0.1;
/**
 * |r − ρ| from which a few places or a curve drive the Pearson line: land.md §4.4 ("gap > 0.2 flags tails": APIA
 * declarations × beds r −0.13 / ρ −0.45), structure.md §4.4 (0.25), profile.md §4.3 (median gap 0.10 at nuts3 without
 * log, so a lower threshold would flag most money pairs).
 */
export const LINEAR_GAP = 0.2;
/**
 * |shift of ρ| without one place that counts as moving the pattern: profile.md §4.10 (leave-one-out |Δρ| > 0.08 in
 * 2.2 % of county rate pairs, 0.137 at most), services.md §4.10 (> 0.15: "driven by"); 0.1 sits between them.
 */
export const ONE_PLACE_SHIFT = 0.1;
/** How many places, ranked by an approximate leave-one-out, get an exact ρ without them (`one-place`). */
export const ONE_PLACE_CANDIDATES = 20;
/**
 * Population by domicile ÷ census residents from which a place's per-inhabitant values divide by many people who live
 * elsewhere: time.md §4.3 (× 1.5) and people.md §4.4. Measured on the published absent-population share 2021
 * (domicile 1 January vs census 1 December): 17 of 3,181 municipalities at ≥ 1.5 (largest 2.57), 91 at ≥ 1.33
 * (identity.md's census ÷ domicile < 0.75), 217 at ≥ 1.25; at 1.5 their per-inhabitant values are at most two thirds of
 * the per-resident value.
 */
export const REGISTER_RATIO = 1.5;
/** |shift of ρ| without those places that is worth a warning (as {@link ONE_PLACE_SHIFT}). */
export const REGISTER_SHIFT = 0.1;
/**
 * Shuffles of the numerators in the `denominator` check: 200 gives the null's 5th and 95th percentiles to about ±0.01
 * at n ≥ 40 (land.md §4.1: APIA ha × Saligny per head ρ 0.46 against a null of 0.49; beds × food units 0.70 vs 0.01).
 */
export const DENOMINATOR_PERMUTATIONS = 200;
/** The fixed seed of the shuffles, so a pattern always gets the same null. */
export const DENOMINATOR_SEED = 20261217;
/** The central share of the shuffled ρ inside which the seen ρ is "mostly the shared denominator". */
export const NULL_BAND = 0.9;
/** |shift of ρ| from an earlier period that counts as weaker or stronger (time.md §4.7: |ρ| moved by > 0.3). */
export const EARLIER_SHIFT = 0.3;
/**
 * Share of the level's places with both values under which the pattern covers a selection (profile.md §4.13: n under
 * 1,500 of 3,181 municipalities, 47 %, means "towns only" or "places with a network").
 */
export const COVERAGE_SHARE = 0.5;
/** Missing places whose median population is at most this share of the present ones' are "the smaller places". */
export const COVERAGE_SMALLER = 0.5;
/** Share of zeros (or one value) that is reported (profile.md §4.4: 383 lau indicators over 25 % zeros). */
export const ZEROS_NOTE = 0.25;
/** Share holding one value above which ranks are mostly one tie (as the stand-outs, {@link MAX_SHARED_VALUE_SHARE}). */
export const ONE_VALUE_SHARE = MAX_SHARED_VALUE_SHARE;

/** Fewest places of a parent whose ρ the `within` check computes (as `withinGroupR`, wave 19). */
export const MIN_PARENT_PLACES = 8;

// The links' control rule (ADR-0058, `features/analytics/links/links.ts` `controlVerdict`): shared/ may not import a
// feature, so the three numbers are repeated here; `correlation-evidence.spec.ts` checks they stay equal.

/** A partial ρ under this size (absolute) no longer carries a link (links.ts PARTIAL_FLOOR). */
export const PARTIAL_FLOOR = 0.3;
/** A partial ρ below this share of |ρ| (but above the floor) is "weakened" (links.ts WEAKEN_SHARE). */
export const WEAKEN_SHARE = 0.5;
/** The share of parent places a sign must hold in (links.ts WITHIN_SHARE). */
export const WITHIN_SHARE = 2 / 3;

/**
 * The links' verdict (links.ts): holds, weakens (under half of |ρ| or under the floor), vanishes (under both, or under
 * the floor with the other sign) or flips.
 */
function linksVerdict(rho: number, partial: number): 'holds' | 'weakens' | 'vanishes' | 'flips' {
  if (!Number.isFinite(partial)) {
    return 'vanishes';
  }
  const aboveFloor = Math.abs(partial) >= PARTIAL_FLOOR;
  if (Math.sign(partial) !== Math.sign(rho)) {
    return aboveFloor ? 'flips' : 'vanishes';
  }
  const aboveHalf = Math.abs(partial) >= WEAKEN_SHARE * Math.abs(rho);
  return aboveFloor && aboveHalf ? 'holds' : aboveFloor || aboveHalf ? 'weakens' : 'vanishes';
}

/**
 * What one control did to a pattern: the links' verdict ({@link controlVerdict}) for |ρ| ≥ 0.3; below, where the
 * links' floor of 0.3 would call every partial "vanishes", the floor is half of |ρ| (so holds or vanishes, or flips).
 * `strengthens`: same sign and |partial ρ| at least 0.1 above |ρ| (a control that hid part of it: hospital distance ×
 * deaths 0.28 → 0.58 holding the 75+ share, services.md §4.1).
 */
export type EvidenceControlVerdict = 'holds' | 'strengthens' | 'weakens' | 'vanishes' | 'flips';

/** How much stronger a partial ρ must be than ρ to say the control hid part of the pattern. */
export const STRENGTHEN_GAP = 0.1;

export function evidenceControlVerdict(rho: number, partial: number): EvidenceControlVerdict {
  let verdict: EvidenceControlVerdict;
  if (Math.abs(rho) >= PARTIAL_FLOOR) {
    verdict = linksVerdict(rho, partial);
  } else {
    const floor = WEAKEN_SHARE * Math.abs(rho);
    verdict =
      !Number.isFinite(partial) || Math.abs(partial) < floor || Math.abs(partial) < 1e-9
        ? 'vanishes'
        : Math.sign(partial) !== Math.sign(rho)
          ? 'flips'
          : 'holds';
  }
  return verdict === 'holds' && Math.abs(partial) >= Math.abs(rho) + STRENGTHEN_GAP
    ? 'strengthens'
    : verdict;
}

export const CONTROL_STATUS: Record<EvidenceControlVerdict, EvidenceStatus> = {
  holds: 'pass',
  strengthens: 'pass',
  weakens: 'warn',
  vanishes: 'fail',
  flips: 'fail',
};

/** One rule of the grade: when `applies`, the grade and the reason; the first rule that applies wins. */
export interface GradeRule {
  readonly grade: EvidenceGrade;
  readonly reason: EvidenceGradeReason;
  readonly applies: (checks: GradeView) => boolean;
  /** The control the rule names (`explained`, `control-weakens`). */
  readonly control?: (checks: GradeView) => string | undefined;
}

/** What the rules read: the status of each check (controls: every one), n and ρ. */
export interface GradeView {
  readonly n: number;
  readonly rho: number | null;
  readonly status: (id: EvidenceCheckId) => EvidenceStatus;
  readonly controls: readonly EvidenceCheck[];
  /** The earlier check has values to compare with that could not be read. */
  readonly earlierNotLoaded: boolean;
}

const controlWith = (v: GradeView, verdicts: readonly string[]) =>
  v.controls.find((c) => verdicts.includes(String(c.values['verdict'])))?.controlId;

/** The grade rules in order (ADR-0091); the table the spec walks through. */
export const GRADE_RULES: readonly GradeRule[] = [
  { grade: 'too-few', reason: 'few-places', applies: (v) => v.n < MIN_EVIDENCE_PLACES },
  { grade: 'too-few', reason: 'no-variation', applies: (v) => v.rho === null },
  {
    grade: 'definition',
    reason: 'by-definition',
    applies: (v) => v.status('definition') === 'fail',
  },
  {
    grade: 'definition',
    reason: 'shared-denominator',
    applies: (v) => v.status('denominator') === 'fail',
  },
  // One dataset is not one definition: the two may only share how they are counted (the check says so with a caution).
  {
    grade: 'same-dataset',
    reason: 'same-dataset',
    applies: (v) => v.status('definition') === 'warn',
  },
  {
    grade: 'fragile',
    reason: 'interval-includes-zero',
    applies: (v) => v.status('strength') !== 'pass',
  },
  { grade: 'fragile', reason: 'chance', applies: (v) => v.status('chance') === 'warn' },
  {
    grade: 'explained',
    reason: 'control-flips',
    applies: (v) => !!controlWith(v, ['flips']),
    control: (v) => controlWith(v, ['flips']),
  },
  {
    grade: 'explained',
    reason: 'control-vanishes',
    applies: (v) => !!controlWith(v, ['vanishes']),
    control: (v) => controlWith(v, ['vanishes']),
  },
  { grade: 'fragile', reason: 'one-place', applies: (v) => v.status('one-place') === 'fail' },
  { grade: 'fragile', reason: 'within-flips', applies: (v) => v.status('within') === 'fail' },
  { grade: 'fragile', reason: 'earlier-flipped', applies: (v) => v.status('earlier') === 'fail' },
  {
    grade: 'partly',
    reason: 'control-weakens',
    applies: (v) => !!controlWith(v, ['weakens']),
    control: (v) => controlWith(v, ['weakens']),
  },
  { grade: 'partly', reason: 'within-mixed', applies: (v) => v.status('within') === 'warn' },
  { grade: 'partly', reason: 'one-place-moves', applies: (v) => v.status('one-place') === 'warn' },
  { grade: 'partly', reason: 'register-moves', applies: (v) => v.status('register') === 'warn' },
  {
    grade: 'partly',
    reason: 'denominator-part',
    applies: (v) => v.status('denominator') === 'warn',
  },
  { grade: 'partly', reason: 'mostly-one-value', applies: (v) => v.status('zeros') === 'warn' },
  {
    grade: 'partly',
    reason: 'no-control',
    applies: (v) => !v.controls.some((c) => c.status === 'pass'),
  },
  // Never "holds everything" while a check that could be made was not: its values did not load.
  {
    grade: 'partly',
    reason: 'earlier-not-loaded',
    applies: (v) => v.earlierNotLoaded,
  },
  { grade: 'robust', reason: 'all-hold', applies: () => true },
];

/** The grade of a set of checks: the first rule of {@link GRADE_RULES} that applies. */
export function gradeEvidence(
  n: number,
  rho: number | null,
  checks: readonly EvidenceCheck[],
): { grade: EvidenceGrade; reason: EvidenceGradeReason; control?: string } {
  const view: GradeView = {
    n,
    rho,
    status: (id) => checks.find((c) => c.id === id)?.status ?? 'na',
    controls: checks.filter((c) => c.id === 'control'),
    earlierNotLoaded: checks.some((c) => c.id === 'earlier' && c.values['reason'] === 'not-loaded'),
  };
  const rule = GRADE_RULES.find((r) => r.applies(view))!;
  const control = rule.control?.(view);
  return control === undefined
    ? { grade: rule.grade, reason: rule.reason }
    : { grade: rule.grade, reason: rule.reason, control };
}
