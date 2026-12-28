import { IndicatorDefinition } from '../../../interfaces/catalog';
import { LinksArtifact, LinkSide } from '../../../interfaces/links';
import { isModelled } from '../../../core/data/indicator-kind';
import { ChangeMode, PeriodSpread, RatioBasis } from '../../../shared/analytics/inequality';
import {
  differenceDecimals,
  differenceUnit,
  differenceUnitText,
  isPercentUnit,
} from '../../../shared/analytics/value-view-difference';
import { GapMeasure } from './gaps-texts';

/** The id of the links' control that holds size fixed (`links.json`, ADR-0058). */
export const SIZE_CONTROL = 'size';

/** The measures drawn over time: with a ratio basis Gini first, else the spread in the indicator's unit. */
export function offeredMeasures(basis: RatioBasis | null): GapMeasure[] {
  return basis ? ['gini', 'cv', 'ratio', 'gap'] : ['sd', 'gap'];
}

/** A measure's value at one period; null where it is not computed. */
export function measureValue(spread: PeriodSpread, measure: GapMeasure): number | null {
  switch (measure) {
    case 'gini':
      return spread.gini;
    case 'cv':
      return spread.cv;
    case 'ratio':
      return spread.ratio;
    case 'gap':
      return spread.gap;
    case 'sd':
      return spread.n >= 2 ? spread.sd : null;
  }
}

/** Whether a measure is in the indicator's unit (else a pure number). */
export function inUnit(measure: GapMeasure): boolean {
  return measure === 'gap' || measure === 'sd';
}

/**
 * How the change of the catching-up scatter is measured, as the value views do (ADR-0030): a total by its % change, a
 * modelled indicator by the difference only, any other by the difference or the % change.
 */
export function changeModes(
  indicator: Pick<IndicatorDefinition, 'aggregation' | 'kind'> | null | undefined,
): ChangeMode[] {
  if (!indicator) {
    return [];
  }
  if (isModelled(indicator)) {
    return ['diff'];
  }
  return indicator.aggregation === 'sum' ? ['pct'] : ['diff', 'pct'];
}

/** The size control the build's links use at a level, or null when none is published there. */
export function sizeControl(
  links: LinksArtifact | null | undefined,
  countryCode: string,
  level: string | null,
): LinkSide | null {
  const entry = links?.levels.find((l) => l.countryCode === countryCode && l.level === level);
  return entry?.controls.find((c) => c.id === SIZE_CONTROL)?.indicator ?? null;
}

/** The unit of a measure: percentage points for the gap between two percentages, none for a pure number. */
export function measureUnit(measure: GapMeasure | null, unit: string): string {
  if (!measure || !inUnit(measure)) {
    return '';
  }
  return measure === 'gap' ? differenceUnit(unit) : unit;
}

/** The words for the unit of the gaps when it is not the values' own (points between two percentages), else null. */
export function gapUnitText(unit: string): string | null {
  return isPercentUnit(unit) ? differenceUnitText(unit) : null;
}

/** Decimals of a measure: the indicator's (a difference's for the gap), 3 for Gini and the CV, 2 for the ratio. */
export function measureDecimals(
  measure: GapMeasure | null,
  indicator: Pick<IndicatorDefinition, 'decimals' | 'unit'> | undefined,
): number {
  switch (measure) {
    case 'gini':
    case 'cv':
      return 3;
    case 'ratio':
      return 2;
    case 'gap':
      return differenceDecimals(indicator?.unit ?? '', indicator?.decimals ?? 0);
    default:
      return indicator?.decimals ?? 0;
  }
}
