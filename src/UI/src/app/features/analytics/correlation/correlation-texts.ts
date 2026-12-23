import type {
  AgreementReading,
  CorrelationReading,
  ThreeWayReading,
  TrendStep,
} from './correlation-reading';
import { PERCENT_CHANGE_FORMULA } from '../../../shared/analytics/computed-values';
import { ChangeBreak } from '../../../shared/analytics/series-breaks';
import { differenceSize } from '../../../shared/analytics/value-view-difference';
import { formatNumber, formatPercent } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { joinPlaceNames } from '../../../shared/geography/place-names';

/**
 * Texts of the correlation panel built from values: strength bands, counts, the written reading of the chart and the
 * marks of values computed in the browser (ADR-0030). Every number in them comes from the points shown.
 */

/** Conventional descriptive bands for |r| (Evans, 1996). Descriptive only, not a significance test. */
export function strength(r: number): string {
  const a = Math.abs(r);
  const band =
    a < 0.2
      ? $localize`:Strength of a correlation, |r| below 0.2, describes an association@@data.correlationPanel.strength.veryWeak:very weak`
      : a < 0.4
        ? $localize`:Strength of a correlation, |r| 0.2 to 0.4, describes an association@@data.correlationPanel.strength.weak:weak`
        : a < 0.6
          ? $localize`:Strength of a correlation, |r| 0.4 to 0.6, describes an association@@data.correlationPanel.strength.moderate:moderate`
          : a < 0.8
            ? $localize`:Strength of a correlation, |r| 0.6 to 0.8, describes an association@@data.correlationPanel.strength.strong:strong`
            : $localize`:Strength of a correlation, |r| 0.8 and above, describes an association@@data.correlationPanel.strength.veryStrong:very strong`;
  return r >= 0
    ? $localize`:Strength and direction of a positive correlation, such as strong positive@@data.correlationPanel.strength.positive:${band}:strength: positive`
    : $localize`:Strength and direction of a negative correlation, such as strong negative@@data.correlationPanel.strength.negative:${band}:strength: negative`;
}

/** "42 places" in the plural form of the language (see `countOfPeople` in utils/format.ts). */
export function placeCount(n: number): string {
  const count = formatNumber(n);
  switch (pluralCategory(n)) {
    case 'one':
      return $localize`:A count of places correlated, plural form "one"@@data.correlationPanel.placesOne:${count}:count: place`;
    case 'few':
      return $localize`:A count of places correlated, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English)@@data.correlationPanel.placesFew:${count}:count: places`;
    default:
      return $localize`:A count of places correlated, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@data.correlationPanel.placesOther:${count}:count: places`;
  }
}

/** "a or b or c", for levels and flag labels inside a sentence. */
export function orList(items: readonly string[]): string {
  return items.reduce(
    (list, item) =>
      $localize`:Two alternatives inside a sentence, such as county or municipality@@data.correlationPanel.or:${list}:first: or ${item}:second:`,
  );
}

/** "3 places are left out: a value is flagged “none mapped”, which is not a measured value." */
export function gapsText(count: number, labels: string): string {
  const n = formatNumber(count);
  switch (pluralCategory(count)) {
    case 'one':
      return $localize`:Caveat, plural form "one"; labels are quoted flag labels@@data.correlationPanel.gapsOne:${n}:count: place is left out: a value is flagged ${labels}:labels:, which is not a measured value.`;
    case 'few':
      return $localize`:Caveat, plural form "few" (Romanian 0, 2–19, 101–119…; unused in English); labels are quoted flag labels@@data.correlationPanel.gapsFew:${n}:count: places are left out: a value is flagged ${labels}:labels:, which is not a measured value.`;
    default:
      return $localize`:Caveat, plural form "other" (English 0, 2+; Romanian 20+, which takes "de"); labels are quoted flag labels@@data.correlationPanel.gapsOther:${n}:count: places are left out: a value is flagged ${labels}:labels:, which is not a measured value.`;
  }
}

/** "“estimated”": a catalog label quoted inside a sentence, with the language's quotation marks. */
export function quoted(text: string): string {
  return $localize`:A label quoted inside a sentence@@data.correlationPanel.quoted:“${text}:label:”`;
}

/**
 * The three-way reading in sentences: the partial correlation against r, what holding Z fixed does (explains part of
 * the association, hides part of it, reverses it, or changes little), and R² with X alone and with X and Z.
 */
export function threeWaySentences(
  t: ThreeWayReading,
  xName: string,
  yName: string,
  zName: string,
): string[] {
  const lines: string[] = [];
  const r = formatNumber(t.rxy, 2);
  if (t.partial !== null) {
    const partial = formatNumber(t.partial, 2);
    lines.push(
      $localize`:3D correlation reading on the partial correlation@@data.correlationPanel.reading3d.partial:With ${zName}:zName: held fixed, the association between ${xName}:xName: and ${yName}:yName: is ${partial}:partial: (partial correlation), against r = ${r}:r: when ${zName}:zName: is ignored.`,
    );
    switch (t.effect) {
      case 'explains':
        lines.push(
          $localize`:3D correlation reading; Z accounts for part of the X-Y association@@data.correlationPanel.reading3d.explains:Part of the link between ${xName}:xName: and ${yName}:yName: goes with ${zName}:zName:, because places that differ in ${zName}:zName: tend to differ in both.`,
        );
        break;
      case 'hides':
        lines.push(
          $localize`:3D correlation reading; Z masks part of the X-Y association@@data.correlationPanel.reading3d.hides:${zName}:zName: hides part of the link: among places with similar ${zName}:zName:, ${xName}:xName: and ${yName}:yName: go together more closely.`,
        );
        break;
      case 'reverses':
        lines.push(
          $localize`:3D correlation reading; holding Z fixed reverses the X-Y association@@data.correlationPanel.reading3d.reverses:Holding ${zName}:zName: fixed reverses the direction of the link between ${xName}:xName: and ${yName}:yName:.`,
        );
        break;
      default:
        lines.push(
          $localize`:3D correlation reading; Z hardly changes the X-Y association@@data.correlationPanel.reading3d.little:${zName}:zName: changes little in the link between ${xName}:xName: and ${yName}:yName:.`,
        );
    }
  }
  if (t.rSquaredXZ !== null) {
    const both = formatPercent(t.rSquaredXZ);
    const alone = formatPercent(t.rSquaredX);
    lines.push(
      $localize`:3D correlation reading on R squared with two indicators@@data.correlationPanel.reading3d.rSquared:${xName}:xName: and ${zName}:zName: together account for ${both}:both: of the differences in ${yName}:yName: between these places (R²), against ${alone}:alone: for ${xName}:xName: alone.`,
    );
  }
  return lines;
}

export interface ReadingNames {
  readonly xName: string;
  readonly yName: string;
  readonly xUnit: string;
  readonly yUnit: string;
  readonly yDecimals: number;
}

/** A trend this flat says nothing in words (|r| below the "very weak" band's middle). */
const FLAT_R = 0.1;

/**
 * The reading of a scatter in plain sentences: the trend over a round step of X, how much of Y's spread the line
 * accounts for, whether the rank correlation tells another story, the place that moves r most, the places far from
 * the line and an axis squeezed by a few large values. Every number comes from the points.
 */
export function readingSentences(r: CorrelationReading, names: ReadingNames): string[] {
  const { xName, yName } = names;
  const lines: string[] = [];
  if (Math.abs(r.r) >= FLAT_R) {
    lines.push(trendSentence(r.step, names));
  } else {
    lines.push(
      $localize`:Correlation reading when r is close to 0@@data.correlationPanel.reading.flat:The trend line is almost flat: knowing a place's ${xName}:xName: says little about its ${yName}:yName: on a straight line.`,
    );
  }
  const share = formatPercent(r.rSquared);
  lines.push(
    $localize`:Correlation reading on R squared@@data.correlationPanel.reading.rSquared:The trend line accounts for ${share}:share: of the differences in ${yName}:yName: between these places (R²); other factors account for the rest.`,
  );
  if (r.rankDiffers && r.rho !== null) {
    const rho = formatNumber(r.rho, 2);
    const pearsonR = formatNumber(r.r, 2);
    lines.push(
      $localize`:Correlation reading when Spearman and Pearson disagree@@data.correlationPanel.reading.rankDiffers:The rank correlation (Spearman ρ = ${rho}:rho:) tells another story than r (${pearsonR}:r:): the pattern is curved, or a few places with extreme values pull r. Look at the places named below and sort the table.`,
    );
  }
  if (r.influential) {
    const name = r.influential.point.name;
    const without = formatNumber(r.influential.rWithout, 2);
    lines.push(
      $localize`:Correlation reading on the place that changes r most@@data.correlationPanel.reading.influential:Without ${name}:place:, r would be ${without}:r:.`,
    );
  }
  if (r.above.length > 0) {
    const places = joinPlaceNames(r.above.map((p) => p.name));
    lines.push(
      $localize`:Correlation reading listing places far above the trend line@@data.correlationPanel.reading.above:Well above the trend line (more ${yName}:yName: than their ${xName}:xName: suggests): ${places}:places:.`,
    );
  }
  if (r.below.length > 0) {
    const places = joinPlaceNames(r.below.map((p) => p.name));
    lines.push(
      $localize`:Correlation reading listing places far below the trend line@@data.correlationPanel.reading.below:Well below the trend line (less ${yName}:yName: than their ${xName}:xName: suggests): ${places}:places:.`,
    );
  }
  if (r.crowded) {
    const share = formatPercent(r.crowded.share);
    const axis = r.crowded.axis === 'x' ? xName : yName;
    lines.push(
      $localize`:Correlation reading when most places sit at the low end of an axis@@data.correlationPanel.reading.crowded:Most places (${share}:share:) sit in the lowest tenth of the range of ${axis}:indicator:, because a few large values stretch the axis. Sort the table to see them.`,
    );
  }
  return lines;
}

export interface AgreementNames {
  readonly xName: string;
  readonly yName: string;
  /** The periods of X and Y as shown ("2025-2026", "2026"). */
  readonly xPeriod: string;
  readonly yPeriod: string;
}

/**
 * The reading of a "same thing, two sources" chart (template `line: 'identity'`): how many places agree, how many sit
 * above and below the dashed 45° line, the places farthest from it, and the two periods. No r, no number but counts.
 */
export function agreementSentences(a: AgreementReading, names: AgreementNames): string[] {
  const { xName, yName, xPeriod, yPeriod } = names;
  const lines: string[] = [
    $localize`:Reading of a two-source chart; X and Y name the sources, the periods are such as 2025-2026@@templates.correlationPanel.agreement.periods:${xName}:xName: is for ${xPeriod}:xPeriod: and ${yName}:yName: for ${yPeriod}:yPeriod:: the two sources are not counts of the same day.`,
  ];
  const same = placeCount(a.same);
  const total = placeCount(a.n);
  lines.push(
    $localize`:Reading of a two-source chart; how many places have the same value in both@@templates.correlationPanel.agreement.same:Exactly the same value in both sources (on the dashed line): ${same}:same:. Compared: ${total}:total:.`,
  );
  const above = placeCount(a.above);
  const below = placeCount(a.below);
  lines.push(
    $localize`:Reading of a two-source chart; counts of places on each side of the line@@templates.correlationPanel.agreement.sides:Above the line (more in ${yName}:yName: than in ${xName}:xName:): ${above}:above:. Below the line (less in ${yName}:yName: than in ${xName}:xName:): ${below}:below:.`,
  );
  if (a.farAbove.length > 0) {
    const places = joinPlaceNames(a.farAbove.map((p) => p.name));
    lines.push(
      $localize`:Reading of a two-source chart; the places farthest above the line@@templates.correlationPanel.agreement.farAbove:Farthest above the line: ${places}:places:.`,
    );
  }
  if (a.farBelow.length > 0) {
    const places = joinPlaceNames(a.farBelow.map((p) => p.name));
    lines.push(
      $localize`:Reading of a two-source chart; the places farthest below the line@@templates.correlationPanel.agreement.farBelow:Farthest below the line: ${places}:places:.`,
    );
  }
  return lines;
}

/** Decimals that show a value to `significant` digits (at least 0, at most 4). */
function decimalsOf(value: number, significant = 1): number {
  if (!(value > 0)) {
    return 0;
  }
  return Math.min(4, Math.max(0, significant - 1 - Math.floor(Math.log10(value))));
}

/**
 * The trend over a step of X in words: a round step, or "twice as large" on a log X axis; Y's change in its unit, or
 * as a % change on a log Y axis (a step on a log axis multiplies the value).
 */
function trendSentence(step: TrendStep, names: ReadingNames): string {
  const { xName, yName } = names;
  const up = step.yPercent === null ? step.y >= 0 : step.yPercent >= 0;
  const change =
    step.yPercent === null
      ? differenceSize(
          step.y,
          names.yUnit,
          Math.max(names.yDecimals, decimalsOf(Math.abs(step.y), 2)),
        )
      : formatPercent(Math.abs(step.yPercent) / 100, decimalsOf(Math.abs(step.yPercent), 2));
  if (step.doubling) {
    if (step.yPercent === null) {
      return up
        ? $localize`:Correlation reading on a log X axis; X twice as large@@data.correlationPanel.reading.doubleUp:Along the trend line, ${xName}:xName: twice as large goes with ${yName}:yName: higher by ${change}:change: on average.`
        : $localize`:Correlation reading on a log X axis; X twice as large@@data.correlationPanel.reading.doubleDown:Along the trend line, ${xName}:xName: twice as large goes with ${yName}:yName: lower by ${change}:change: on average.`;
    }
    return up
      ? $localize`:Correlation reading on log X and log Y axes; change is a percentage such as 12%@@data.correlationPanel.reading.doublePercentUp:Along the trend line, ${xName}:xName: twice as large goes with ${yName}:yName: ${change}:change: higher on average.`
      : $localize`:Correlation reading on log X and log Y axes; change is a percentage such as 12%@@data.correlationPanel.reading.doublePercentDown:Along the trend line, ${xName}:xName: twice as large goes with ${yName}:yName: ${change}:change: lower on average.`;
  }
  // A step between two percentages is in percentage points: "10 %" would read as a relative change.
  const stepText = differenceSize(step.x, names.xUnit, decimalsOf(step.x));
  if (step.yPercent === null) {
    return up
      ? $localize`:Correlation reading; a place is higher on X by a round step@@data.correlationPanel.reading.trendUp:Along the trend line, ${xName}:xName: higher by ${stepText}:step: goes with ${yName}:yName: higher by ${change}:change: on average.`
      : $localize`:Correlation reading; a place is higher on X by a round step@@data.correlationPanel.reading.trendDown:Along the trend line, ${xName}:xName: higher by ${stepText}:step: goes with ${yName}:yName: lower by ${change}:change: on average.`;
  }
  return up
    ? $localize`:Correlation reading on a log Y axis; change is a percentage such as 12%@@data.correlationPanel.reading.trendPercentUp:Along the trend line, ${xName}:xName: higher by ${stepText}:step: goes with ${yName}:yName: ${change}:change: higher on average.`
    : $localize`:Correlation reading on a log Y axis; change is a percentage such as 12%@@data.correlationPanel.reading.trendPercentDown:Along the trend line, ${xName}:xName: higher by ${stepText}:step: goes with ${yName}:yName: ${change}:change: lower on average.`;
}

/**
 * The axis label of a % change computed by Clar (ADR-0030): "Population, % change 2014–2024 (computed)". Periods
 * are passed already formatted.
 */
export function changeLabel(name: string, from: string, to: string): string {
  return $localize`:Axis label and table header of a % change between two periods computed by Clar from published values (ADR-0030)@@data.correlationPanel.changeLabel:${name}:indicator:, % change ${from}:from:–${to}:to: (computed)`;
}

/**
 * The first line of the reading for an axis showing a computed % change: what was computed, from what, by which
 * formula, and that it is not a published value. Periods are passed already formatted.
 */
export function computedSentence(axis: string, name: string, from: string, to: string): string {
  return $localize`:Correlation reading on an axis showing a % change computed by Clar (ADR-0030); axis is X, Y or Z; formula is (b − a) / a × 100@@data.correlationPanel.reading.computed:${axis}:axis: axis: the % change of ${name}:indicator: from ${from}:from: to ${to}:to:, computed by Clar from the published values of both periods as ${PERCENT_CHANGE_FORMULA}:formula: (a = ${from}:from:, b = ${to}:to:). It is not a value the source publishes.`;
}

/** The places left out of a computed % change, one sentence per reason; the period already formatted. */
export function changeExclusions(
  name: string,
  from: string,
  missing: number,
  nonPositiveBase: number,
  broken: number,
  why: ChangeBreak | null,
): string[] {
  const lines: string[] = [];
  if (missing > 0) {
    const places = placeCount(missing);
    lines.push(
      $localize`:Caveat; places left out of a computed % change because one of the two values is missing; places such as 3 places@@data.correlationPanel.changeMissing:Left out of the % change of ${name}:indicator:: ${places}:places: with a value in only one of the two periods.`,
    );
  }
  if (nonPositiveBase > 0) {
    const places = placeCount(nonPositiveBase);
    lines.push(
      $localize`:Caveat; places left out of a computed % change because the earlier value is 0 or below; places such as 3 places@@data.correlationPanel.changeBase:Left out of the % change of ${name}:indicator:: ${places}:places: whose ${from}:from: value is 0 or below (a % change needs a base above 0).`,
    );
  }
  if (why) {
    const places = placeCount(broken);
    lines.push(
      $localize`:Caveat; places left out of a computed % change because the way of measuring changed between the two periods; places such as 3 places, why one or more sentences@@seriesBreaks.change.axis:Left out of the % change of ${name}:indicator:: ${places}:places:. ${why.text}:why:`,
    );
  }
  return lines;
}

/** The two published values a computed % change comes from, for the tooltip; values and periods already formatted. */
export function changeInputs(name: string, from: string, a: string, to: string, b: string): string {
  return $localize`:Tooltip line under a computed % change; the two published values it comes from@@data.correlationPanel.changeInputs:${name}:indicator:, published: ${a}:a: in ${from}:from:, ${b}:b: in ${to}:to:`;
}

/** The source flags a computed value carries from its inputs, for the tooltip ("provisional, 2024"). */
export function inputFlags(labels: string): string {
  return $localize`:Tooltip line; the source flags of the values a computed value comes from@@data.correlationPanel.inputFlags:Source flags of the inputs: ${labels}:flags:`;
}

/** The note that the statistics are of the logarithms on log axes; axes such as "X" or "X and Y". */
export function logSentence(axes: string): string {
  return $localize`:Correlation reading when an axis has a log scale; axes such as X, or X and Y@@data.correlationPanel.reading.log:On the log scale of ${axes}:axes:, r, R², the trend line and the places named are computed on the logarithms of the values, as plotted; Spearman ρ is the same on either scale.`;
}

/** "+2 years", "−1 year", "0 years": a lag in the plural form of the language. */
export function lagLabel(k: number): string {
  const n = `${k > 0 ? '+' : k < 0 ? '−' : ''}${formatNumber(Math.abs(k))}`;
  switch (pluralCategory(Math.abs(k))) {
    case 'one':
      return $localize`:A lag between the periods of X and Y, plural form "one", such as +1 year@@data.correlationPanel.lagOne:${n}:k: year`;
    case 'few':
      return $localize`:A lag between the periods of X and Y, plural form "few" (Romanian 0, 2–19; unused in English), such as +2 years@@data.correlationPanel.lagFew:${n}:k: years`;
    default:
      return $localize`:A lag between the periods of X and Y, plural form "other" (English 0, 2+; Romanian 20+, which takes "de")@@data.correlationPanel.lagOther:${n}:k: years`;
  }
}

/** Why a log scale is off for an axis: "A log scale on the X axis needs every value above 0 (0 or less at 3 places)." */
export function logBlockedText(axis: string, count: number): string {
  const places = placeCount(count);
  return $localize`:Hint next to a disabled log scale switch, and link notice; axis is X, Y or Z, places such as 3 places@@data.correlationPanel.logBlocked:A log scale on the ${axis}:axis: axis needs every value above 0 (0 or less at ${places}:places:).`;
}

/**
 * The paradox check's chip value (wave 19, area `residuals`): "18 of 21 counties", where `groups` is the count of the
 * parent places already in words ("21 counties").
 */
export function withinGroupsValue(same: number, groups: string): string {
  const n = formatNumber(same);
  return $localize`:Value of the chip that counts the parent places in which r has the same sign as across all places; groups such as 21 counties@@residuals.within.value:${n}:same: of ${groups}:groups:`;
}

/**
 * The one reading sentence of the paradox check, only when most parent places go the other way: a fact about the
 * computation, never a cause. `plural` is the parent level's plural in a sentence ("counties"), `groups` their count in
 * words ("21 counties").
 */
export function withinGroupsSentence(opposite: number, plural: string, groups: string): string {
  const n = formatNumber(opposite);
  return $localize`:Correlation reading when, inside most parent places, r has the opposite sign to r across all places; plural such as counties, groups such as 21 counties@@residuals.within.reversed:Inside most ${plural}:plural: the association goes the other way: r computed within each has the opposite sign in ${n}:opposite: of ${groups}:groups:.`;
}

/** The CSV note of the paradox check, with each group's r. */
export function withinGroupsCsvNote(same: number, groups: number, minSize: number): string {
  return $localize`:CSV note of the paradox check@@residuals.within.csv:Within parent places with at least ${minSize}:min: places: r has the same sign as across all places in ${same}:same: of ${groups}:groups:`;
}
