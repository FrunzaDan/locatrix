import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { SMALL_GROUP } from '../../../shared/analytics/small-groups';
import { YearsTogether, Rank, Verdict } from './claims';

/**
 * The sentences of "Check a claim". Each states published figures or a sum, difference or rank of them; none says why. Counts
 * stand after a colon or carry their unit (`formatValue`), so Romanian needs no plural of its own here.
 */

/** Above the figures of an exact claim. Never coloured: a claim that holds is neither good nor bad. */
export function leadText(verdict: Verdict | 'none'): string {
  switch (verdict) {
    case 'so':
      return $localize`:Above the figures of a claim that they bear out@@placeClaims.lead.so:By this figure, it is so`;
    case 'not':
      return $localize`:Above the figures of a claim that they do not bear out@@placeClaims.lead.not:Not by this figure`;
    case 'mixed':
      return $localize`:Above the figures of a claim when two years or two sources disagree@@placeClaims.lead.mixed:The figures do not say the same`;
    case 'none':
      return $localize`:Above a claim that no published figure can check@@placeClaims.lead.none:No published figure answers this`;
  }
}

/** "In 1992, 2,887 people were registered here. In 2026, 2,962 people." */
export function peopleText(from: string, before: number, to: string, after: number): string {
  const a = formatValue(before, 'persons');
  const b = formatValue(after, 'persons');
  return $localize`:People registered in a place in two years; A and B are e.g. 2,887 people@@placeClaims.line.people:In ${from}:from:, ${a}:a: were registered here. In ${to}:to:, ${b}:b:.`;
}

/** "In 2026, 2,962 people are registered here." */
export function peopleNowText(year: string, count: number): string {
  const n = formatValue(count, 'persons');
  return $localize`:People registered in a place in the latest year; N is e.g. 2,962 people@@placeClaims.line.peopleNow:In ${year}:year:, ${n}:n: are registered here.`;
}

/** "Compared with 2016 (3,097 people): −135 (−4.4 %)." */
export function againstText(year: string, before: number, after: number): string {
  const n = formatValue(before, 'persons');
  const change = changeText(before, after);
  return $localize`:The latest count of people against an earlier year; N is e.g. 3,097 people, CHANGE e.g. −135 (−4.4 %)@@placeClaims.line.against:Compared with ${year}:year: (${n}:n:): ${change}:change:.`;
}

/** "−135 (−4.4 %)"; without the percentage where it would be written 0.0. */
function changeText(before: number, after: number): string {
  const change = after - before;
  const sign = change < 0 ? '−' : change > 0 ? '+' : '';
  const percent = before > 0 ? (Math.abs(change) / before) * 100 : 0;
  const amount = `${sign}${formatNumber(Math.abs(change))}`;
  return percent < 0.05 ? amount : `${amount} (${sign}${formatValue(percent, '%', 1)})`;
}

/** "Difference: −997 (−69.5 %)." */
export function differenceText(before: number, after: number): string {
  if (before === after) {
    return $localize`:Two counts are equal@@placeClaims.line.same:The number is the same.`;
  }
  const change = changeText(before, after);
  return $localize`:The difference of two counts; CHANGE is e.g. −997 (−69.5 %)@@placeClaims.line.difference:Difference: ${change}:change:.`;
}

/** "Registered here, 2026: 458 people aged 65 and over, 430 people aged 0 to 14." */
export function pairText(
  where: string,
  period: string,
  first: { readonly value: number; readonly label: string },
  second: { readonly value: number; readonly label: string },
): string {
  const a = `${formatValue(first.value, 'persons')} ${first.label}`;
  const b = `${formatValue(second.value, 'persons')} ${second.label}`;
  return $localize`:Two counts of one source and year; WHERE is e.g. Registered here, A and B e.g. 458 people aged 65 and over@@placeClaims.line.pair:${where}:where:, ${period}:period:: ${a}:a:, ${b}:b:.`;
}

/** "Family doctors, 2025: 0." */
export function valueText(label: string, period: string, value: string): string {
  const when = formatPeriod(period);
  return $localize`:One figure; LABEL is what it is, e.g. Residents, VALUE the number with its unit@@placeClaims.line.value:${label}:label:, ${when}:period:: ${value}:value:.`;
}

/** "Births: 40 in 2015, 24 in 2025." */
export function twoYearsText(
  label: string,
  from: string,
  before: string,
  to: string,
  after: string,
): string {
  return $localize`:One figure in two years; LABEL is e.g. Births, A and B the values@@placeClaims.line.twoYears:${label}:label:: ${before}:a: in ${from}:from:, ${after}:b: in ${to}:to:.`;
}

/** "Three years together: 106 in 2015–2017, 60 in 2023–2025." */
export function threeYearsText(before: YearsTogether, after: YearsTogether): string {
  const a = formatNumber(before.value);
  const b = formatNumber(after.value);
  return $localize`:Births of three years added up, earlier and now; FROM and TO are e.g. 2015–2017@@placeClaims.line.threeYears:Three years together: ${a}:a: in ${yearsText(before)}:from:, ${b}:b: in ${yearsText(after)}:to:.`;
}

/** "2016–2025". */
export function yearsText({ from, to }: Pick<YearsTogether, 'from' | 'to'>): string {
  return `${from}–${to}`;
}

/** "Moved their registration here in 2025: 37. Moved it away: 40." */
export function movesText(when: string, arrivals: number, departures: number): string {
  const a = formatNumber(arrivals);
  const b = formatNumber(departures);
  return $localize`:People who moved their legal address to a place and away from it; WHEN is a year or years, e.g. 2016–2025@@placeClaims.line.moves:Moved their registration here in ${when}:when:: ${a}:arrivals:. Moved it away: ${b}:departures:.`;
}

/** "Place 31 of 64 among the municipalities of the county, counted from the lowest value." */
export function rankText({ place, of }: Rank, among: string, from: 'low' | 'high'): string {
  const n = formatNumber(place);
  const all = formatNumber(of);
  return from === 'low'
    ? $localize`:A place's rank from the lowest value; AMONG is e.g. the municipalities of the county@@placeClaims.rank.low:Place ${n}:place: of ${all}:of: among ${among}:among:, counted from the lowest value.`
    : $localize`:A place's rank from the highest value; AMONG is e.g. the municipalities of the county@@placeClaims.rank.high:Place ${n}:place: of ${all}:of: among ${among}:among:, counted from the highest value.`;
}

export function tiedText(others: number): string {
  const n = formatNumber(others);
  return $localize`:After a rank, how many other places have the same value@@placeClaims.rank.tied:Others with the same value: ${n}:count:.`;
}

/** "The values go from 13.8 to 100.0 %." */
export function rangeText(low: string, high: string): string {
  return $localize`:The lowest and the highest value of the places compared@@placeClaims.rank.range:The values go from ${low}:low: to ${high}:high:.`;
}

/** "The lowest value: Râu Sadului, 568 people." */
export function lowestText(names: string, value: string): string {
  return $localize`:Which place has the lowest value@@placeClaims.rank.lowest:The lowest value: ${names}:names:, ${value}:value:.`;
}

export function leftOutText(count: number): string {
  const n = formatNumber(count);
  return $localize`:How many places a rank leaves out@@placeClaims.rank.leftOut:Left out of the ranking, with no value or too few people: ${n}:count:.`;
}

export function noPeersText(): string {
  return $localize`:In place of a rank when a place has no other to be ranked with@@placeClaims.rank.alone:There is no other place to compare it with.`;
}

export function smallText(): string {
  const least = formatNumber(SMALL_GROUP);
  return $localize`:Why a share of few people is neither compared nor ranked; LEAST is 20@@placeClaims.note.small:This is about fewer than ${least}:least: people, so it is not compared or ranked: one more would change it a lot.`;
}

export function smallCountText(): string {
  return $localize`:Under yearly counts below 20@@placeClaims.note.smallCount:Numbers below 20 can change a lot from one year to the next.`;
}

export function noValueText(): string {
  return $localize`:In place of a claim's figures when the source has none for the place@@placeClaims.note.noValue:The source lists no figure for this place.`;
}

export function olderYearText(year: string): string {
  return $localize`:When a place's latest figure is older than the others'@@placeClaims.note.olderYear:The latest year with a figure for this place is ${year}:year:.`;
}

export function brokenText(): string {
  return $localize`:Why two years of a figure are not compared@@placeClaims.note.broken:The source changed its method in between, so the years are not compared.`;
}

/** The line the copy button writes: place, figures, source, address. */
export function copiedText(place: string, figures: string, source: string, link: string): string {
  return $localize`:The line copied for a post or an article; FIGURES are sentences, SOURCE the office, LINK the address@@placeClaims.copy.line:${place}:place:. ${figures}:figures: Source: ${source}:source:, through Clar. ${link}:link:`;
}
