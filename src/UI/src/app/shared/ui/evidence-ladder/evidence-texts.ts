import { formatNumber, formatPercent, formatPeriod } from '../../../core/i18n/format';
import {
  EvidenceCheck,
  EvidenceCheckId,
  EvidenceGrade,
  EvidenceGradeReason,
  EvidenceStatus,
  LINEAR_GAP,
  MIN_EVIDENCE_PLACES,
  MIN_PARENT_PLACES,
} from '../../analytics/evidence';

/**
 * Words of the evidence ladder (ADR-0091, area `evidence`). Ask and point: each line says what a check measured, with
 * its numbers; never what the pattern means about people, never a cause.
 */

/** ρ with two decimals. */
const rho2 = (v: number | string | null | undefined): string =>
  typeof v === 'number' ? formatNumber(v, 2) : formatNumber(null);
const count = (v: number | string | null | undefined): string =>
  typeof v === 'number' ? formatNumber(v, 0) : formatNumber(null);
const share = (v: number | string | null | undefined): string =>
  typeof v === 'number' ? formatPercent(v) : formatNumber(null);
/** A ratio threshold such as 1.5 (decimals only when needed). */
const ratio = (v: number | string | null | undefined): string =>
  typeof v === 'number' ? formatNumber(v, Number.isInteger(v) ? 0 : 1) : formatNumber(null);
/** "2019", or "2019 and 2020" when the two sides' periods differ ("2019/2020"). */
function periods(value: number | string | null | undefined): string {
  const parts = String(value ?? '').split('/');
  return parts.length === 2
    ? $localize`:Two periods of a pair, X's and Y's@@evidence.text.twoPeriods:${formatPeriod(parts[0])}:x: (X) and ${formatPeriod(parts[1])}:y: (Y)`
    : formatPeriod(parts[0]);
}

export function statusLabel(status: EvidenceStatus): string {
  switch (status) {
    case 'pass':
      return $localize`:Status of an evidence check, it supports the pattern@@evidence.status.pass:Passes`;
    case 'warn':
      return $localize`:Status of an evidence check, it weakens the pattern@@evidence.status.warn:Caution`;
    case 'fail':
      return $localize`:Status of an evidence check, it rules the pattern out or explains it@@evidence.status.fail:Fails`;
    case 'info':
      return $localize`:Status of an evidence check that only informs@@evidence.status.info:Note`;
    case 'na':
      return $localize`:Status of an evidence check that could not be made@@evidence.status.na:Not tested`;
  }
}

export function gradeLabel(grade: EvidenceGrade): string {
  switch (grade) {
    case 'robust':
      return $localize`:Grade of a pattern, it passed every check made@@evidence.grade.robust:Holds up`;
    case 'partly':
      return $localize`:Grade of a pattern, it survives the checks but weakens in some@@evidence.grade.partly:Partly holds`;
    case 'explained':
      return $localize`:Grade of a pattern, it vanishes or flips once a control is held fixed@@evidence.grade.explained:Goes with another factor`;
    case 'fragile':
      return $localize`:Grade of a pattern, it may not be there@@evidence.grade.fragile:Fragile`;
    case 'definition':
      return $localize`:Grade of a pattern, true by how the two indicators are built@@evidence.grade.definition:True by definition`;
    case 'same-dataset':
      return $localize`:Grade of a pattern, both indicators come from one dataset and may share how they are counted@@evidence.grade.sameDataset:From the same dataset`;
    case 'too-few':
      return $localize`:Grade of a pattern, too few places to weigh it@@evidence.grade.tooFew:Too few places`;
  }
}

/** The one line under the grade: the rule that produced it. */
export function gradeLine(reason: EvidenceGradeReason | undefined, control: string): string {
  switch (reason) {
    case 'few-places':
      return $localize`:Why a pattern got its grade@@evidence.reason.fewPlaces:Fewer than ${MIN_EVIDENCE_PLACES}:min: places have both values.`;
    case 'no-variation':
      return $localize`:Why a pattern got its grade@@evidence.reason.noVariation:One of the two indicators has the same value in all these places.`;
    case 'by-definition':
      return $localize`:Why a pattern got its grade@@evidence.reason.byDefinition:The two indicators share how they are built, so they may go together for that reason alone.`;
    case 'shared-denominator':
      return $localize`:Why a pattern got its grade@@evidence.reason.sharedDenominator:Dividing both by the same population alone gives a pattern this strong.`;
    case 'same-dataset':
      return $localize`:Why a pattern got its grade@@evidence.reason.sameDataset:Both come from one dataset, so part of the pattern may come from how they are counted.`;
    case 'interval-includes-zero':
      return $localize`:Why a pattern got its grade@@evidence.reason.interval:Even its direction is not certain: the 95 % interval of ρ includes 0.`;
    case 'chance':
      return $localize`:Why a pattern got its grade@@evidence.reason.chance:So many pairs were tested that chance alone would give at least one this strong.`;
    case 'control-flips':
      return $localize`:Why a pattern got its grade; control such as "Population density"@@evidence.reason.controlFlips:It turns the other way among places with the same ${control}:control:.`;
    case 'control-vanishes':
      return $localize`:Why a pattern got its grade; control such as "Population density"@@evidence.reason.controlVanishes:It almost disappears among places with the same ${control}:control:.`;
    case 'one-place':
      return $localize`:Why a pattern got its grade@@evidence.reason.onePlace:It rests on a single place: without it, the direction changes or the interval of ρ reaches 0.`;
    case 'within-flips':
      return $localize`:Why a pattern got its grade@@evidence.reason.withinFlips:Inside most larger areas it goes the other way.`;
    case 'earlier-flipped':
      return $localize`:Why a pattern got its grade@@evidence.reason.earlierFlipped:At the earlier period it went the other way.`;
    case 'control-weakens':
      return $localize`:Why a pattern got its grade; control such as "Population density"@@evidence.reason.controlWeakens:It weakens among places with the same ${control}:control:.`;
    case 'within-mixed':
      return $localize`:Why a pattern got its grade@@evidence.reason.withinMixed:It goes the same way in only some of the larger areas.`;
    case 'one-place-moves':
      return $localize`:Why a pattern got its grade@@evidence.reason.onePlaceMoves:One place moves ρ by 0.1 or more.`;
    case 'register-moves':
      return $localize`:Why a pattern got its grade@@evidence.reason.registerMoves:Places whose registered population is far above their residents move ρ by 0.1 or more.`;
    case 'denominator-part':
      return $localize`:Why a pattern got its grade@@evidence.reason.denominatorPart:At least half of its strength comes from dividing both by the same population.`;
    case 'mostly-one-value':
      return $localize`:Why a pattern got its grade@@evidence.reason.mostlyOneValue:On one of the indicators, most places have the same value.`;
    case 'no-control':
      return $localize`:Why a pattern got its grade@@evidence.reason.noControl:It is there, but at this level no other factor could be held equal to test it.`;
    case 'earlier-not-loaded':
      return $localize`:Why a pattern got its grade@@evidence.reason.earlierNotLoaded:The checks made hold, but the one at an earlier period could not be made: its values could not be loaded.`;
    case 'all-hold':
      return $localize`:Why a pattern got its grade@@evidence.reason.allHold:It holds with every factor tested held equal, without its most influential place and, where this could be checked, inside the larger areas.`;
    default:
      return '';
  }
}

/** The short label of a check (a control: "Holding Population density fixed"). */
export function checkLabel(id: EvidenceCheckId, control: string): string {
  switch (id) {
    case 'strength':
      return $localize`:Label of the evidence check of ρ and its interval@@evidence.check.strength:Strength`;
    case 'chance':
      return $localize`:Label of the evidence check of chance among many pairs@@evidence.check.chance:Chance`;
    case 'linear':
      return $localize`:Label of the evidence check comparing r and ρ@@evidence.check.linear:Straight line or not`;
    case 'one-place':
      return $localize`:Label of the evidence check of the most influential place@@evidence.check.onePlace:One place`;
    case 'control':
      return $localize`:Label of the evidence check holding a control fixed; control such as "Population density"@@evidence.check.control:Holding ${control}:control: fixed`;
    case 'within':
      return $localize`:Label of the evidence check inside larger areas (counties)@@evidence.check.within:Inside larger areas`;
    case 'denominator':
      return $localize`:Label of the evidence check of a shared population denominator@@evidence.check.denominator:Shared population`;
    case 'definition':
      return $localize`:Label of the evidence check of a pair true by construction@@evidence.check.definition:How they are built`;
    case 'register':
      return $localize`:Label of the evidence check of places whose registered population is far above their residents@@evidence.check.register:Registered vs resident`;
    case 'earlier':
      return $localize`:Label of the evidence check at an earlier period@@evidence.check.earlier:Earlier period`;
    case 'coverage':
      return $localize`:Label of the evidence check of how many places have both values@@evidence.check.coverage:Places with data`;
    case 'zeros':
      return $localize`:Label of the evidence check of sides that mostly hold one value@@evidence.check.zeros:Zeros and ties`;
  }
}

/** What a control did to a pattern, in a word: the ladder's rows and the Relations chips. */
export function controlVerdictWord(verdict: unknown): string {
  switch (verdict) {
    case 'holds':
      return $localize`:What a control did to a pattern@@evidence.verdict.holds:holds`;
    case 'strengthens':
      return $localize`:What a control did to a pattern@@evidence.verdict.strengthens:gets stronger`;
    case 'weakens':
      return $localize`:What a control did to a pattern@@evidence.verdict.weakens:weakens`;
    case 'vanishes':
      return $localize`:What a control did to a pattern@@evidence.verdict.vanishes:almost vanishes`;
    case 'flips':
      return $localize`:What a control did to a pattern@@evidence.verdict.flips:turns the other way`;
    default:
      return '';
  }
}

function earlierVerdictWord(verdict: unknown): string {
  switch (verdict) {
    case 'held':
      return $localize`:The pattern at an earlier period compared with now@@evidence.earlier.held:about as strong`;
    case 'weaker':
      return $localize`:The pattern at an earlier period compared with now@@evidence.earlier.weaker:much weaker then`;
    case 'stronger':
      return $localize`:The pattern at an earlier period compared with now@@evidence.earlier.stronger:much stronger then`;
    case 'flipped':
      return $localize`:The pattern at an earlier period compared with now@@evidence.earlier.flipped:the other way then`;
    default:
      return '';
  }
}

function definitionReason(reason: unknown): string {
  switch (reason) {
    case 'same-family':
      return $localize`:Why a pair is true by construction@@evidence.definition.family:Both measure the same thing.`;
    case 'shared-input':
      return $localize`:Why a pair is true by construction@@evidence.definition.input:Both are computed from a shared published indicator.`;
    case 'same-dataset':
      return $localize`:Why a pair is true by construction@@evidence.definition.dataset:Both come from one dataset and may share parts of how they are counted.`;
    default:
      return '';
  }
}

/** What a check measured, in one sentence with its numbers. */
export function checkText(
  check: EvidenceCheck,
  names: { x: string; y: string; control: string; place: (id: string) => string },
): string {
  const v = check.values;
  if (check.status === 'na') {
    switch (check.id) {
      case 'chance':
        return $localize`:An evidence check not made@@evidence.na.chance:Only for a pair found by scanning many pairs; this one was chosen.`;
      case 'control':
        return typeof v['n'] === 'number'
          ? $localize`:An evidence check not made@@evidence.na.controlFew:Too few places have data for this factor.`
          : $localize`:An evidence check not made@@evidence.na.control:Not applied: one of the indicators is this factor or measures the same thing.`;
      case 'within':
        return $localize`:An evidence check not made@@evidence.na.within:These places have no larger areas to compare inside.`;
      case 'denominator':
        return $localize`:An evidence check not made@@evidence.na.denominator:Applies only when both indicators are per inhabitant and the population is known.`;
      case 'definition':
        return $localize`:An evidence check not made@@evidence.na.definition:Not known: one of the indicators is not among those tested at this level.`;
      case 'register':
        return $localize`:An evidence check not made@@evidence.na.register:Applies only when an indicator is per inhabitant and the census residents are known.`;
      case 'earlier':
        return v['reason'] === 'not-loaded'
          ? $localize`:An evidence check not made@@evidence.na.earlierNotLoaded:Could not be made: the values of the earlier period could not be loaded.`
          : $localize`:An evidence check not made@@evidence.na.earlier:The data loaded have no earlier period for both indicators.`;
      case 'coverage':
        return $localize`:An evidence check not made@@evidence.na.coverage:The number of places at this level is not known.`;
      default:
        return $localize`:An evidence check not made@@evidence.na.default:Not computed for these places.`;
    }
  }
  switch (check.id) {
    case 'strength':
      return $localize`:What the strength check measured@@evidence.text.strength:ρ = ${rho2(v['rho'])}:rho: across ${count(v['n'])}:n: places (0 is no link, 1 or −1 the strongest); 95 % interval ${rho2(v['low'])}:low: to ${rho2(v['high'])}:high:.`;
    case 'chance':
      return $localize`:What the chance check measured@@evidence.text.chance:Among ${count(v['scanned'])}:scanned: pairs tested, chance alone would give about ${formatNumber(Number(v['expected']), 1)}:expected: at least this strong.`;
    case 'linear':
      return $localize`:What the linear check measured@@evidence.text.linear:Pearson r (straight line) = ${rho2(v['r'])}:r: against ρ (order of the places) = ${rho2(v['rho'])}:rho:; a gap of ${formatNumber(LINEAR_GAP, 1)}:gap: or more means a curve or a few extreme places drive r.`;
    case 'one-place': {
      const place = typeof v['place'] === 'string' ? names.place(v['place']) : null;
      return place
        ? $localize`:What the one-place check measured; place name@@evidence.text.onePlace:Without ${place}:place:, the place that moves it most, ρ = ${rho2(v['rhoWithout'])}:without: (from ${rho2(v['rho'])}:rho:).`
        : $localize`:What the one-place check measured, place not named (sensitive data)@@evidence.text.onePlaceUnnamed:Without the place that moves it most, ρ = ${rho2(v['rhoWithout'])}:without: (from ${rho2(v['rho'])}:rho:).`;
    }
    case 'control':
      return $localize`:What a control check measured; verdict such as "holds"@@evidence.text.control:With this factor held equal ρ = ${rho2(v['partial'])}:partial: (partial ρ), against ρ = ${rho2(v['rho'])}:rho: without it, over ${count(v['n'])}:n: places: the pattern ${controlVerdictWord(v['verdict'])}:verdict:.`;
    case 'within':
      return typeof v['same'] === 'number'
        ? $localize`:What the within check measured@@evidence.text.within:Same direction in ${count(v['same'])}:same: of ${count(v['groups'])}:groups: larger areas (median ρ ${rho2(v['medianRho'])}:median:); ${share(v['betweenX'])}:betweenX: of the differences on X and ${share(v['betweenY'])}:betweenY: on Y are between these areas, not inside them.`
        : $localize`:What the within check measured when too few larger areas have enough places@@evidence.text.withinFew:Fewer than two larger areas have ${MIN_PARENT_PLACES}:min: places or more; ${share(v['betweenX'])}:betweenX: of the differences on X and ${share(v['betweenY'])}:betweenY: on Y are between these areas, not inside them.`;
    case 'denominator':
      return $localize`:What the shared-population check measured@@evidence.text.denominator:Both divide by the population. Shuffling at random what is divided, with the populations kept, gives, nine times in ten, ρ from ${rho2(v['nullLow'])}:low: to ${rho2(v['nullHigh'])}:high: (median ${rho2(v['nullMedian'])}:median:); here ρ = ${rho2(v['rho'])}:rho:.`;
    case 'definition':
      return check.status === 'pass'
        ? $localize`:What the definition check found@@evidence.text.definitionNone:They come from different datasets, do not measure the same thing and are not computed from the same indicator.`
        : definitionReason(v['reason']);
    case 'register':
      return v['count'] === 0
        ? $localize`:What the register check found@@evidence.text.registerNone:No place has a registered population ${ratio(v['ratio'])}:ratio:× its census residents or more.`
        : $localize`:What the register check measured@@evidence.text.register:${count(v['count'])}:count: places have a registered population ${ratio(v['ratio'])}:ratio:× their census residents or more; without them ρ = ${rho2(v['rhoWithout'])}:without: (from ${rho2(v['rho'])}:rho:).`;
    case 'earlier':
      return $localize`:What the earlier-period check measured; verdict such as "about as strong"@@evidence.text.earlier:In ${periods(v['period'])}:period:: ρ = ${rho2(v['rho'])}:rho: over ${count(v['n'])}:n: places (now ${rho2(v['rhoNow'])}:now:), ${earlierVerdictWord(v['verdict'])}:verdict:.`;
    case 'coverage':
      return typeof v['missingPopulation'] === 'number' &&
        typeof v['presentPopulation'] === 'number'
        ? $localize`:What the coverage check measured@@evidence.text.coveragePopulation:${count(v['n'])}:n: of ${count(v['levelPlaces'])}:places: places (${share(v['share'])}:share:) have both values; median population ${count(v['presentPopulation'])}:present: of those with both, ${count(v['missingPopulation'])}:missing: of the others.`
        : $localize`:What the coverage check measured@@evidence.text.coverage:${count(v['n'])}:n: of ${count(v['levelPlaces'])}:places: places (${share(v['share'])}:share:) have both values.`;
    case 'zeros':
      return $localize`:What the zeros check measured; X and Y names@@evidence.text.zeros:Most common value: ${share(v['oneValueX'])}:x: of places on ${names.x}:xName:, ${share(v['oneValueY'])}:y: on ${names.y}:yName: (zeros: ${share(v['zerosX'])}:zerosX: and ${share(v['zerosY'])}:zerosY:).`;
  }
}
