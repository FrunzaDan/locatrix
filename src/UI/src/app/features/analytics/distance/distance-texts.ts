import { formatNumber, formatPeriod } from '../../../core/i18n/format';
import { PERCENT_CHANGE_FORMULA } from '../../../shared/analytics/computed-values';
import { DistanceBand, MIN_BAND_PLACES } from '../../../shared/analytics/distance-bands';
import { SeriesBreak } from '../../../shared/analytics/flags';
import { breakYears } from '../../../shared/analytics/series-breaks';

/** The words of the Distance tab (ADR-0146). They ask and point: no verdict, no cause, places and not people. */

export const INDICATOR_NOUN = $localize`:Noun in the notice that the link's indicator is not available in the Distance tab@@distance.text.indicatorNoun:indicator`;
export const PERIOD_NOUN = $localize`:Noun in the notice that the link's later period is not available in the Distance tab@@distance.text.periodNoun:period`;
export const FROM_NOUN = $localize`:Noun in the notice that the link's earlier period is not available in the Distance tab@@distance.text.fromNoun:earlier period`;
export const SHOW_NOUN = $localize`:Noun in the notice that the link's choice between values and change is not available in the Distance tab@@distance.text.showNoun:way to show the values`;
export const CITY_NOUN = $localize`:Noun in the notice that the link's city is not available in the Distance tab@@distance.text.cityNoun:large city`;
export const TOWNS_NOUN = $localize`:Noun in the notice that the link's choice on towns is not available in the Distance tab@@distance.text.townsNoun:choice about towns`;

export const VALUES = $localize`:Option of the switch of the Distance tab, the values of each period@@distance.text.values:Values`;
/** Why "Change" cannot be chosen, also said of a link that asks for it. */
export const CHANGE_NEEDS_FROM = $localize`:Hint under the switch of the Distance tab when no earlier period is chosen@@distance.text.changeNeedsFrom:To see the change, choose an earlier year.`;

/** "10–15 km", "over 60 km". */
export function bandLabel(band: DistanceBand): string {
  const from = formatNumber(band.from);
  if (band.to === null) {
    return $localize`:The last band of distances from a large city; from is a number of km@@distance.text.bandOver:over ${from}:from: km`;
  }
  const to = formatNumber(band.to);
  return $localize`:A band of distances from a large city, in km@@distance.text.band:${from}:from:–${to}:to: km`;
}

/** A band under the axis, where the unit is said once: "10–15", "60+". */
export function bandTick(band: DistanceBand): string {
  return band.to === null
    ? `${formatNumber(band.from)}+`
    : `${formatNumber(band.from)}–${formatNumber(band.to)}`;
}

/** What the chart shows, over it and in the downloaded image. */
export function chartTitle(
  name: string,
  periods: readonly string[],
  change: boolean,
  city: string | null,
): string {
  const [first, last] = [formatPeriod(periods[0]), formatPeriod(periods.at(-1))];
  const what = change
    ? $localize`:Heading of the chart of the Distance tab showing a change; NAME is the indicator, FROM and TO are periods@@distance.text.titleChange:${name}:name:, % change ${first}:from:–${last}:to:`
    : periods.length > 1
      ? $localize`:Heading of the chart of the Distance tab with two periods; NAME is the indicator, FROM and TO are periods@@distance.text.titleTwo:${name}:name:, ${first}:from: and ${last}:to:`
      : $localize`:Heading of the chart of the Distance tab with one period; NAME is the indicator@@distance.text.titleOne:${name}:name:, ${last}:period:`;
  return city === null
    ? what
    : $localize`:Heading of the chart of the Distance tab for the places around one city; WHAT is the indicator with its periods@@distance.text.titleCity:${what}:what:, around ${city}:city:`;
}

export function changeName(from: string, to: string): string {
  const [a, b] = [formatPeriod(from), formatPeriod(to)];
  return $localize`:Name of the line of the Distance tab that shows a change; FROM and TO are periods@@distance.text.changeName:% change ${a}:from:–${b}:to:`;
}

export function chartLabel(title: string): string {
  return $localize`:Accessible name of the chart of the Distance tab; TITLE is its heading@@distance.text.chartLabel:Line chart of the middle place of each band of distance: ${title}:title:. The table below has the same values.`;
}

export const X_NAME = $localize`:Name of the horizontal axis of the chart of the Distance tab@@distance.text.xName:Km from the nearest large city`;

export function tooFew(): string {
  const least = formatNumber(MIN_BAND_PLACES);
  return $localize`:Cell of the table of the Distance tab for a band with too few places@@distance.text.tooFew:fewer than ${least}:least: places`;
}

// ---- Notes ----

export const NO_CAUSE_NOTE = $localize`:Note of the Distance tab@@distance.text.noCause:Many things change with the distance from a city: roads, jobs, age, the size of the communes. A difference between the bands does not say what brings it about.`;

export function largeNote(names: string): string {
  return $localize`:Note of the Distance tab; NAMES are the large cities@@distance.text.largeNote:The large cities themselves are in no band: ${names}:names:.`;
}

export function townsNote(count: number): string {
  const n = formatNumber(count);
  return $localize`:Note of the Distance tab on towns left out; N is how many@@distance.text.townsNote:Towns left out, because they differ from communes at any distance: ${n}:n:. “Show the towns too” adds them.`;
}

export function unplacedNote(count: number): string {
  const n = formatNumber(count);
  return $localize`:Note of the Distance tab; N is how many places have no published distance@@distance.text.unplacedNote:Places without a distance, in no band: ${n}:n:.`;
}

export function missingNote(count: number, period: string): string {
  const [n, at] = [formatNumber(count), formatPeriod(period)];
  return $localize`:Note of the Distance tab; N is how many places of the bands have no value@@distance.text.missingNote:Places of the bands without a value in ${at}:period:: ${n}:n:.`;
}

export function gapsNote(count: number, period: string, labels: string): string {
  const [n, at] = [formatNumber(count), formatPeriod(period)];
  return $localize`:Note of the Distance tab on values left out as coverage gaps; LABELS are the source's words@@distance.text.gapsNote:Of these, in ${at}:period:, left out because the source's data are incomplete there (${labels}:labels:): ${n}:n:.`;
}

export function thinNote(bands: string): string {
  const least = formatNumber(MIN_BAND_PLACES);
  return $localize`:Note of the Distance tab; BANDS lists bands such as 0–10 km (2011)@@distance.text.thinNote:Bands with fewer than ${least}:least: places with a value are not drawn: ${bands}:bands:.`;
}

export function formulaNote(from: string, to: string): string {
  const [a, b] = [formatPeriod(from), formatPeriod(to)];
  return $localize`:Note of the Distance tab on how the change is computed; FROM and TO are periods@@distance.text.formulaNote:Computed by Clar for each place from the published values: ${PERCENT_CHANGE_FORMULA}:formula:, where a is the value of ${a}:from: and b that of ${b}:to:. The line shows the middle place of each band.`;
}

export function changeLeftOutNote(missing: number, base: number, gaps: number): string {
  const [m, z, g] = [formatNumber(missing), formatNumber(base), formatNumber(gaps)];
  return $localize`:Note of the Distance tab; numbers of places without a change, and why@@distance.text.changeLeftOut:Places of the bands without a change. No value in one of the two years: ${m}:missing:. An earlier value of 0 or below: ${z}:base:. Incomplete data at the source: ${g}:gaps:.`;
}

export function valuesBreakNote(breaks: readonly SeriesBreak[], from: string, to: string): string {
  const [a, b, years] = [formatPeriod(from), formatPeriod(to), breakYears(breaks)];
  const label = breaks.at(-1)?.flag.label ?? '';
  return $localize`:Note of the Distance tab when the way of measuring changed between its two lines; LABEL is the source's words@@distance.text.valuesBreak:The method changed in ${years}:years:, so the lines of ${a}:from: and ${b}:to: cannot be compared with each other. Each can still be read along the distance. Note on the data: ${label}:label:.`;
}

// ---- Map ----

export const LARGE_CITY = $localize`:Tooltip of a large city on the map of the Distance tab@@distance.text.largeCity:Large city, in no band`;
export const TOWN_LEFT_OUT = $localize`:Tooltip of a town left out on the map of the Distance tab@@distance.text.townLeftOut:Town, left out`;

export function distanceLine(km: string): string {
  return $localize`:Tooltip line of the map of the Distance tab; KM is a distance with its unit@@distance.text.distanceLine:Distance: ${km}:km:`;
}

export function nearestLine(city: string): string {
  return $localize`:Tooltip line of the map of the Distance tab@@distance.text.nearestLine:Nearest large city: ${city}:city:`;
}
