import { formatNumber, formatPeriod, unitLabel } from '../../../core/i18n/format';

/** The words of the Gaps tab (area `gaps`): measures, notes, reasons and link notices. Ask and point: never a verdict. */

export type GapMeasure = 'gini' | 'cv' | 'ratio' | 'gap' | 'sd';

export const MEASURE_LABELS: Record<GapMeasure, string> = {
  gini: $localize`:Measure of the Gaps tab; the Gini coefficient@@gaps.panel.measureGini:Gini`,
  cv: $localize`:Measure of the Gaps tab; standard deviation divided by the mean@@gaps.panel.measureCv:Coefficient of variation`,
  ratio: $localize`:Measure of the Gaps tab; the mean of the top fifth of places divided by the bottom fifth's@@gaps.panel.measureRatio:Top fifth ÷ bottom fifth`,
  gap: $localize`:Measure of the Gaps tab; the mean of the top fifth of places minus the bottom fifth's@@gaps.panel.measureGap:Top fifth − bottom fifth`,
  sd: $localize`:Measure of the Gaps tab; the standard deviation of the places' values@@gaps.panel.measureSd:Standard deviation`,
};

/** What a measure is, said under the measure switch. */
export const MEASURE_HINTS: Record<GapMeasure, string> = {
  gini: $localize`:Hint under the measure switch of the Gaps tab@@gaps.panel.hintGini:How unevenly the total is spread over the places: 0 when every place has the same value; nearer 1 the more of the total a few places hold.`,
  cv: $localize`:Hint under the measure switch of the Gaps tab@@gaps.panel.hintCv:How far apart the places are relative to their mean: the standard deviation over the places divided by the mean.`,
  ratio: $localize`:Hint under the measure switch of the Gaps tab@@gaps.panel.hintRatio:How many times larger the highest values are than the lowest: the mean of the fifth of places with the highest values divided by the mean of the fifth with the lowest.`,
  gap: $localize`:Hint under the measure switch of the Gaps tab@@gaps.panel.hintGap:How much larger the highest values are than the lowest, in the indicator's unit (percentage points for a percentage): the mean of the fifth of places with the highest values minus the mean of the fifth with the lowest.`,
  sd: $localize`:Hint under the measure switch of the Gaps tab@@gaps.panel.hintSd:How far the places' values lie from their mean, in the indicator's unit.`,
};

export const RANKED_ONLY_NOTE = $localize`:Note under the indicator picker of the Gaps tab@@gaps.panel.rankedOnly:Only indicators whose places may be ranked are offered: sensitive data (census identity, elections, justice) and categories such as the mayor's party are not.`;

export const INDICATOR_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article@@gaps.panel.indicatorNoun:indicator`;
export const LEVEL_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article@@gaps.panel.levelNoun:level of places`;
export const MEASURE_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article@@gaps.panel.measureNoun:measure`;
export const PERIOD_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article; the period of the Lorenz curve@@gaps.panel.periodNoun:period of the Lorenz curve`;
export const FROM_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article; the start of the catching-up scatter@@gaps.panel.fromNoun:start period`;
export const CHANGE_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article; how the change is measured@@gaps.panel.changeNoun:kind of change`;
export const CATCH_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article; the catching-up view@@gaps.panel.catchNoun:catching-up view`;

export const CHANGE_LABELS: Record<'diff' | 'pct', string> = {
  diff: $localize`:Switch option of the catching-up scatter; the change as a difference@@gaps.panel.changeDiff:Difference`,
  pct: $localize`:Switch option of the catching-up scatter; the change in percent@@gaps.panel.changePct:% change`,
};

/** "Each place counts once …": the ecological caveat with the level's noun. */
export function ecologicalNote(level: string): string {
  return $localize`:Caveat of the Gaps tab; level such as municipality@@gaps.panel.ecological:Each ${level}:level: counts once, whatever its population: these are gaps between places, not between people (taking one for the other is called the ecological fallacy).`;
}

export const FIFTHS_NOTE = $localize`:Caveat of the Gaps tab@@gaps.panel.fifths:The top and bottom fifths are the places with the highest and lowest values at each period, so the places in them can change from one period to the next.`;

/** Why Gini, the coefficient of variation and the ratio are not offered for an indicator. */
export function noRatioReason(unit: string): string {
  const u = unitLabel(unit);
  return $localize`:Reason in the Gaps tab; Gini needs a total or a rate; unit is the indicator's unit, e.g. years@@gaps.panel.noRatio:Gini, the Lorenz curve, the coefficient of variation and the top ÷ bottom ratio need a total or a rate (a value per something, a percentage); this indicator is in ${u}:unit:.`;
}

export function negativesNote(periods: string): string {
  return $localize`:Note in the Gaps tab; periods with a value below zero, e.g. 2012, 2013@@gaps.panel.negatives:Gini, the Lorenz curve, the coefficient of variation and the top ÷ bottom ratio need values of 0 or more: not computed for ${periods}:periods:.`;
}

export function placesChangeNote(min: number, max: number): string {
  const a = formatNumber(min);
  const b = formatNumber(max);
  return $localize`:Note in the Gaps tab; the number of places with a value differs between periods@@gaps.panel.placesChange:The number of places with a value varies between ${a}:min: and ${b}:max: over the periods, so part of a change may come only from which places have a value.`;
}

export function gapsNote(places: string, labels: string): string {
  return $localize`:Note in the Gaps tab; values that are coverage gaps are left out; labels are the source's words@@gaps.panel.gaps:Left out, not a measurement (${labels}:labels:): ${places}:places: over all periods.`;
}

export function fewPlacesNote(periods: string): string {
  return $localize`:Note in the Gaps tab; periods with fewer than five places@@gaps.panel.fewPlaces:Fewer than 5 places with a value, no measures: ${periods}:periods:.`;
}

export function breakNote(periods: string): string {
  return $localize`:Note in the Gaps tab; periods at which the source marks a break in the series@@gaps.panel.break:The source marks a break in the series at ${periods}:periods:: values on either side may not compare.`;
}

export const SINGLE_PERIOD_NOTE = $localize`:Note in the Gaps tab when the indicator has one period only@@gaps.panel.singlePeriod:This indicator has one period at this level: there is nothing to follow over time.`;

export const CATCH_TITLE = $localize`:Title and button of the catching-up scatter; a question, never an answer@@gaps.panel.catchTitle:Did the places behind catch up?`;

export function catchQuestion(indicator: string, from: string, to: string): string {
  return $localize`:Question under the catching-up title; indicator name, start and end periods@@gaps.panel.catchQuestion:Each dot is a place: its ${indicator}:indicator: in ${from}:from: across, its change to ${to}:to: up. Did the places that started low rise more?`;
}

export const REGRESSION_NOTE = $localize`:Caveat of the catching-up scatter@@gaps.panel.regression:A start value that is high or low by chance tends to be followed by a more ordinary one (regression to the mean), so places that start low can seem to catch up even when nothing changed.`;

export const CATCH_NEEDS_TWO = $localize`:Reason the catching-up scatter is not offered@@gaps.panel.catchNeedsTwo:Catching up needs at least two periods of the indicator at this level.`;

export const PCT_MODELLED = $localize`:Hint of the catching-up scatter for a modelled indicator@@gaps.panel.pctModelled:Modelled values get no % change, only the difference.`;

export const PCT_SUMS = $localize`:Hint of the catching-up scatter for a total@@gaps.panel.pctSums:A total changes in %, as on the maps: a difference would follow the size of the place.`;

export function baseNotPositiveNote(places: string): string {
  return $localize`:Note of the catching-up scatter; places left out of a % change because their start value is 0 or less@@gaps.panel.baseNotPositive:No % change from a start of 0 or less, left out: ${places}:places:.`;
}

export function missingEndNote(places: string): string {
  return $localize`:Note of the catching-up scatter; places with a value at one end only@@gaps.panel.missingEnd:A value at one end only, left out: ${places}:places:.`;
}

export function controlNote(name: string, period: string, from: string): string {
  const p = formatPeriod(period);
  const f = formatPeriod(from);
  return $localize`:Note of the catching-up scatter; the size control, its period and the start period@@gaps.panel.control:Size held fixed with ${name}:name: of ${p}:period: (the nearest period at or before the start, ${f}:from:, else the earliest), as in the “Links found” tab.`;
}

export const NO_CONTROL = $localize`:Chip value of the catching-up scatter when no size control is published for the level@@gaps.panel.noControl:None at this level`;

export const CONTROL_FAILED = $localize`:Chip value of the catching-up scatter when the size control could not be loaded@@gaps.panel.controlFailed:Could not be loaded`;

export function changeAxis(from: string, to: string): string {
  const a = formatPeriod(from);
  const b = formatPeriod(to);
  return $localize`:Axis label of the catching-up scatter; the change between two periods, computed@@gaps.panel.changeAxis:Change ${a}:from:–${b}:to: (computed)`;
}

export function overTimeTitle(measure: string, indicator: string, level: string): string {
  return $localize`:Title of the downloaded image of the Gaps tab's line chart@@gaps.panel.overTimeTitle:${measure}:measure: of ${indicator}:indicator: across ${level}:level:`;
}

export function lorenzTitle(indicator: string, period: string, level: string): string {
  const p = formatPeriod(period);
  return $localize`:Title of the downloaded image of the Lorenz curve@@gaps.panel.lorenzTitle:Lorenz curve of ${indicator}:indicator:, ${p}:period:, across ${level}:level:`;
}

export function catchTitleImage(indicator: string, from: string, to: string): string {
  const a = formatPeriod(from);
  const b = formatPeriod(to);
  return $localize`:Title of the downloaded image of the catching-up scatter@@gaps.panel.catchImageTitle:${indicator}:indicator:: start ${a}:from: against change to ${b}:to:`;
}

export const LORENZ_EQUAL = $localize`:Legend of the Lorenz chart; the diagonal where every place has the same value@@gaps.panel.lorenzEqual:Every place equal`;
export const LORENZ_CURVE = $localize`:Legend of the Lorenz chart; the curve of the places' values@@gaps.panel.lorenzCurve:Lorenz curve`;
export const LORENZ_X = $localize`:Axis of the Lorenz chart; share of places from the smallest value@@gaps.panel.lorenzX:Share of places, smallest values first`;
export const LORENZ_Y = $localize`:Axis of the Lorenz chart; share of the sum of the values@@gaps.panel.lorenzY:Share of the total`;
export const LORENZ_ARIA = $localize`:Accessible name of the Lorenz chart; the table under it has the same numbers@@gaps.panel.lorenzAria:Lorenz curve; the table of periods has its Gini.`;

/** "The poorest 20 % of places hold 4 % of the total" in the Lorenz tooltip. */
export function lorenzTooltip(places: string, total: string): string {
  return $localize`:Tooltip of a point of the Lorenz curve; two percentages@@gaps.panel.lorenzTooltip:The ${places}:places: of places with the smallest values hold ${total}:total: of the total`;
}

// ---- Weight by population (wave 22) ----

export const WEIGHT_NOUN = $localize`:Noun in a link notice of the Gaps tab, without an article; the weighting by population@@gaps.panel.weightNoun:weighting by population`;

/** Why "Weight by population" is not offered, by `WeightReason`. */
export const WEIGHT_REASONS: Record<'rates-only' | 'no-population', string> = {
  'rates-only': $localize`:Reason the weighting by population is not offered in the Gaps tab@@gaps.panel.weightRatesOnly:Weighting by population is for rates (a value per something, a percentage): a total already grows with the population.`,
  'no-population': $localize`:Reason the weighting by population is not offered in the Gaps tab@@gaps.panel.weightNoPopulation:No population of the same year as this indicator's periods is published at this level, so there is nothing to weight by.`,
};

export const WEIGHT_HINT = $localize`:Hint under the switch that weights the Gaps tab by population@@gaps.panel.weightHint:A place with more inhabitants counts for more: Gini, the coefficient of variation, the mean and the Lorenz curve use its population of the same year. The fifths still count places.`;

/** "Gini (by population)": a measure's label while it is weighted. */
export function weightedLabel(label: string): string {
  return $localize`:A measure of the Gaps tab weighted by population, e.g. Gini (by population)@@gaps.panel.weightedLabel:${label}:measure: (by population)`;
}

/** The weighted view's caveat with the level's noun (instead of "each place counts once"). */
export function weightedNote(level: string): string {
  return $localize`:Caveat of the Gaps tab weighted by population; level such as municipality@@gaps.panel.weightedNote:Weighted by population: each ${level}:level: counts by its inhabitants in Gini, the coefficient of variation, the mean and the Lorenz curve. Everyone in it gets its value, so the gaps inside a place stay hidden (the ecological fallacy). The fifths, their ratio and their gap still count each place once.`;
}

export const WEIGHT_BASE_NOTE = $localize`:Caveat of the Gaps tab weighted by population@@gaps.panel.weightBase:The weights are the whole population, even where the indicator is about another group (workers, pupils, households).`;

/** Which population weights which periods. */
export function weightSourceNote(population: string, dataset: string, periods: string): string {
  return $localize`:Note of the Gaps tab weighted by population; the population indicator, its dataset and the periods it weights@@gaps.panel.weightSource:Weights: ${population}:population: (${dataset}:dataset:) of the same year, for ${periods}:periods:.`;
}

export function noWeightPeriodsNote(periods: string): string {
  return $localize`:Note of the Gaps tab weighted by population; periods without a population of the same year@@gaps.panel.noWeightPeriods:No population of the same year at this level, no weighted measures: ${periods}:periods:.`;
}

export function withoutWeightNote(places: string): string {
  return $localize`:Note of the Gaps tab weighted by population; places with a value but no population above 0, over all periods@@gaps.panel.withoutWeight:A value but no population above 0, left out of the weighted measures: ${places}:places: over all periods.`;
}

export const LORENZ_X_WEIGHTED = $localize`:Axis of the Lorenz chart weighted by population; share of the people, those in places with the smallest values first@@gaps.panel.lorenzXWeighted:Share of the population, smallest values first`;

/** "The 20 % of the population in the places with the smallest values hold 4 % of the total" (weighted tooltip). */
export function lorenzTooltipWeighted(people: string, total: string): string {
  return $localize`:Tooltip of a point of the Lorenz curve weighted by population; two percentages@@gaps.panel.lorenzTooltipWeighted:The ${people}:people: of the population in the places with the smallest values hold ${total}:total: of the total`;
}

export const WEIGHT_FAILED = $localize`:Hint of the Gaps tab when the population for the weighting could not be loaded@@gaps.panel.weightFailed:The population could not be loaded: the measures count each place once.`;
