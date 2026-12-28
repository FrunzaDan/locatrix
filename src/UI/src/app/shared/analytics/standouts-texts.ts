import { formatNumber } from '../../core/i18n/format';
import type { StandoutClass, StandoutSense } from './standouts';

/**
 * Words of the stand-outs (ADR-0087, area `standouts`), shared by the place page's section and the Analytics tab. Ask and
 * point: they name what the numbers are, never a verdict or a cause. With a direction the sides are better or worse than
 * places of the same size and wealth usually show; without one only above or below.
 */

/** The name of a control of the links ("size", "wealth", "age"); another id is shown as it is. */
export function controlName(id: string): string {
  switch (id) {
    case 'size':
      return $localize`:Name of the size control of the stand-outs (population density)@@standouts.text.controlSize:Size`;
    case 'wealth':
      return $localize`:Name of the wealth control of the stand-outs (income or GDP per person)@@standouts.text.controlWealth:Wealth`;
    case 'age':
      return $localize`:Name of the age control of the stand-outs and links (the ageing index)@@standouts.text.controlAge:Age structure (ageing index)`;
    default:
      return id;
  }
}

/** Where a place sits against the fit, in words. */
export function standoutSideText(sense: StandoutSense): string {
  switch (sense) {
    case 'better':
      return $localize`:A place does better on an indicator with a direction than places of its size and wealth usually do@@standouts.text.better:Better than places of its size and wealth usually show`;
    case 'worse':
      return $localize`:A place does worse on an indicator with a direction than places of its size and wealth usually do@@standouts.text.worse:Worse than places of its size and wealth usually show`;
    case 'above':
      return $localize`:A place is higher on an indicator without a direction than places of its size and wealth usually are@@standouts.text.above:Above what places of its size and wealth usually show`;
    case 'below':
      return $localize`:A place is lower on an indicator without a direction than places of its size and wealth usually are@@standouts.text.below:Below what places of its size and wealth usually show`;
    default:
      return $localize`:A place is near what places of its size and wealth usually show@@standouts.text.close:Close to what places of its size and wealth usually show`;
  }
}

/** "+2.41" for a positive number (already formatted); a negative one keeps its sign. */
export function signedZ(z: number, decimals = 2): string {
  const text = formatNumber(z, decimals);
  return z > 0 ? `+${text}` : text;
}

/** The legend label of a z class: "Above what places … usually show: z 1 to 2", "within ±1". */
export function standoutClassLabel(c: StandoutClass): string {
  const from = formatNumber(c.from, Number.isInteger(c.from) ? 0 : 1);
  const to = formatNumber(c.to, Number.isInteger(c.to) ? 0 : 1);
  const range =
    c.side === 'close'
      ? $localize`:Range of the stand-out map's middle class, z between minus and plus TO@@standouts.text.within:z within ±${to}:to:`
      : c.to === Infinity
        ? $localize`:Range of the stand-out map's farthest classes; FROM is 2@@standouts.text.orMore:|z| ${from}:from: or more`
        : $localize`:Range of a class of the stand-out map, e.g. |z| 1 to 2@@standouts.text.range:|z| ${from}:from: to ${to}:to:`;
  return `${standoutSideText(c.sense)}: ${range}`;
}

/** Said with every stand-out (owner, ADR-0087): no verdict. */
export const STANDOUT_CAUTION = $localize`:Note with every stand-out (ADR-0087), never a verdict@@standouts.text.caution:A stand-out can be a data error, a one-off, a definition, or real: it says where to look, not why.`;

/** The ecological caution. */
export const STANDOUT_PLACES = $localize`:Note with the stand-outs (ecological fallacy)@@standouts.text.places:These are places, not people: a place far from what its size and wealth predict says nothing about any person living there.`;

/** What the controls do. */
export const STANDOUT_METHOD = $localize`:Note on how stand-outs are computed (ADR-0087)@@standouts.text.method:“Size” here means population density. Every value becomes a percentile rank among the places with the indicator and every factor held equal. The factors' ranks predict the indicator's rank (least squares); z is a place's distance from that prediction in residual standard deviations. R² is the share of the differences in rank the factors account for.`;

/** Coverage: who is left out. */
export const STANDOUT_COVERAGE = $localize`:Note on the places and indicators left out of the stand-outs (ADR-0087)@@standouts.text.coverage:A place without a value of the indicator or of a factor held equal is left out; an indicator with fewer than 30 such places or with one value shared by most of them, a sensitive one (elections, census identity, justice), category codes, projections and the factors' own datasets are not tested.`;

/**
 * How a percentile rank (0 = the lowest value, 100 = the highest) is said (owner question 2 of wave F, assumed). Where the
 * catalog gives a direction the number becomes the share of places the place does better than ("ranks above 80 % of
 * places"; flipped for lower-is-better); without one (and always for sensitive indicators) it stays the value percentile,
 * with no better or worse in the words.
 */
export interface RankWording {
  /** The share of places done better than (the rank, or 100 − rank when lower is better); null without a direction. */
  readonly share: (rank: number) => number | null;
  /** The label of the place's own number. */
  readonly rankLabel: string;
  /** The label of the number its size and wealth predict. */
  readonly expectedLabel: string;
}

export function rankWording(
  direction: 'higher-is-better' | 'lower-is-better' | undefined,
): RankWording {
  if (!direction) {
    return {
      share: () => null,
      rankLabel: $localize`:Label of a place's value percentile on an indicator without a better side, 0 is the lowest value@@standouts.text.percentile:Value percentile (0 = lowest)`,
      expectedLabel: $localize`:Label of the value percentile its size and wealth predict, on an indicator without a better side@@standouts.text.expectedPercentile:Expected value percentile`,
    };
  }
  return {
    share: (rank) => (direction === 'lower-is-better' ? 100 - rank : rank),
    rankLabel: $localize`:Label of the share of places a place does better than on an indicator with a better side@@standouts.text.ranksAbove:Ranks above (% of places)`,
    expectedLabel: $localize`:Label of the share of places its size and wealth predict it to do better than@@standouts.text.expectedRanksAbove:Expected to rank above (% of places)`,
  };
}

/**
 * The rank as the table, place page and tooltip show it: the share of places for a direction, else the percentile. The
 * fit can expect a rank outside 0–100, which no place can have: shown as the end of the scale (the CSV keeps it raw).
 */
export function rankText(
  rank: number,
  direction: 'higher-is-better' | 'lower-is-better' | undefined,
): string {
  const share = rankWording(direction).share(rank);
  return formatNumber(Math.min(100, Math.max(0, share ?? rank)), share === null ? 1 : 0);
}

/** The map tooltip's line with the rank and the rank its controls predict. */
export function rankTooltip(
  rank: number,
  expected: number,
  direction: 'higher-is-better' | 'lower-is-better' | undefined,
): string {
  const own = rankText(rank, direction);
  const predicted = rankText(expected, direction);
  return direction
    ? $localize`:Tooltip line of the stand-out map on an indicator with a better side; SHARE and EXPECTED are percentages of places@@standouts.text.tooltipShare:Ranks above ${own}:share: % of places; expected ${predicted}:expected: %`
    : $localize`:Tooltip line of the stand-out map on an indicator without a better side; PERCENTILE and EXPECTED are value percentiles 0–100@@standouts.text.tooltipPercentile:Value percentile ${own}:percentile: (0 = lowest); expected ${predicted}:expected:`;
}

/** The name of the Stand-outs table's button that selects a place and frames it on the map. */
export function pickLabel(name: string): string {
  return $localize`:Button in the Stand-outs table that selects a place and frames it on the map; NAME is the place@@standouts.panel.pick:Show ${name}:name: on the map`;
}
