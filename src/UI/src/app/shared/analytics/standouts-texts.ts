import { formatNumber } from '../../core/i18n/format';
import type { StandoutClass, StandoutSense } from './standouts';

/**
 * Words of the stand-outs (ADR-0087, area `standouts`), shared by the place page's section and the Analytics tab. Ask and
 * point: they name what the numbers are, never a verdict or a cause. With a direction the sides are better or worse than
 * places of the same size and wealth usually show; without one only above or below.
 */

/** The name of a control of the links ("size", "wealth"); another id is shown as it is. */
export function controlName(id: string): string {
  switch (id) {
    case 'size':
      return $localize`:Name of the size control of the stand-outs (population density)@@standouts.text.controlSize:Size`;
    case 'wealth':
      return $localize`:Name of the wealth control of the stand-outs (income or GDP per person)@@standouts.text.controlWealth:Wealth`;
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
export const STANDOUT_METHOD = $localize`:Note on how stand-outs are computed (ADR-0087)@@standouts.text.method:Every value becomes a percentile rank among the places with the indicator and every control. The controls' ranks predict the indicator's rank (least squares); z is a place's distance from that prediction in residual standard deviations. R² is the share of the differences in rank the controls account for.`;

/** Coverage: who is left out. */
export const STANDOUT_COVERAGE = $localize`:Note on the places and indicators left out of the stand-outs (ADR-0087)@@standouts.text.coverage:A place without a value of the indicator or of a control is left out; an indicator with fewer than 30 such places or with one value shared by most of them, a sensitive one (elections, census identity, justice), category codes, projections and the controls' own datasets are not tested.`;
