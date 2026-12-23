import { formatNumber, formatPeriod, formatValue } from '../../../core/i18n/format';
import { pluralCategory } from '../../../core/i18n/locale';
import { listInWords, lowerFirst } from '../../../core/i18n/text';
import { CountOf, countOfText, SMALL_GROUP } from '../../../shared/analytics/small-groups';
import { Reading } from '../overview/here/here-items';
import { TopBudgetParts } from '../views/budget/budget';
import { cutText, riseText } from '../views/generations/generation-texts';
import { Ages, AgesAt, ExamResult, RegisteredPeople } from './one-page';

/**
 * The sentences at the top of the printed page and in the Overview's "In short": fixed patterns filled with published numbers. Each says what is, beside the
 * place's own past or the country; never why, and nothing when a number is missing, flagged, too old or too small. The
 * place is "here", never named: a name would need its article and its gender in Romanian. Registered is said as registered.
 */

/** Two counts closer than this read "about as many". */
export const CLOSE = 0.03;

/** 2–19, 101–119: Romanian writes the noun without "de". */
const few = (n: number) => pluralCategory(n) === 'few';

const close = (a: number, b: number) => Math.abs(a - b) <= CLOSE * Math.max(a, b);

/** How the latest count of registered people stands beside the first year of the same area. */
export function peopleSentence({ years, now }: RegisteredPeople): string | null {
  const then = years[0];
  if (!now || then.value < SMALL_GROUP || now.value < SMALL_GROUP) {
    return null;
  }
  const year = now.year;
  const people = formatValue(now.value, 'persons');
  if (then.year === now.year) {
    return $localize`:Printed page of a place, only one year is known; PEOPLE e.g. 2,962 people@@placeSheet.say.peopleOnly:In ${year}:year:, ${people}:people: are registered here.`;
  }
  const from = then.year;
  const before = formatNumber(then.value);
  if (close(now.value, then.value)) {
    return $localize`:Printed page of a place; PEOPLE e.g. 2,962 people, FROM an earlier year, BEFORE the number then@@placeSheet.say.peopleClose:In ${year}:year:, ${people}:people: are registered here, about as many as in ${from}:from: (${before}:before:).`;
  }
  if (now.value >= 2 * then.value) {
    const ratio = Math.round((10 * now.value) / then.value) / 10;
    const times = formatNumber(ratio, Number.isInteger(ratio) ? 0 : 1);
    return $localize`:Printed page of a place; TIMES e.g. 5.1, BEFORE the number in the earlier year FROM@@placeSheet.say.peopleTimes:In ${year}:year:, ${people}:people: are registered here, ${times}:times: times as many as in ${from}:from: (${before}:before:).`;
  }
  const share = formatValue((100 * Math.abs(now.value - then.value)) / then.value, 'percent');
  return now.value < then.value
    ? $localize`:Printed page of a place; SHARE e.g. 17 %, BEFORE the number in the earlier year FROM@@placeSheet.say.peopleFewer:In ${year}:year:, ${people}:people: are registered here, ${share}:share: fewer than in ${from}:from: (${before}:before:).`
    : $localize`:Printed page of a place; SHARE e.g. 17 %, BEFORE the number in the earlier year FROM@@placeSheet.say.peopleMore:In ${year}:year:, ${people}:people: are registered here, ${share}:share: more than in ${from}:from: (${before}:before:).`;
}

/** What the reader must know about the years compared: a split place, a late first year, a sudden rise. */
export function peopleNotes({ years, now, cut, rise, tableStart }: RegisteredPeople): string[] {
  if (!now) {
    return [];
  }
  const first = years[0].year;
  return [
    ...(cut ? [cutText(cut)] : []),
    ...(!cut && first > tableStart
      ? [
          $localize`:Printed page of a place whose figures start later than the others'@@placeSheet.say.startsLate:The first figure for this place is of ${first}:year:.`,
        ]
      : []),
    ...(rise ? [riseText(rise)] : []),
  ];
}

/** The place's position by registered people; `places` e.g. "3,181 municipalities". */
export function rankSentence({ rank, now }: RegisteredPeople, places: string): string | null {
  if (!rank || !now) {
    return null;
  }
  const n = formatNumber(rank.rank);
  return $localize`:Printed page of a place, after the number of registered people; PLACES e.g. 3,181 municipalities@@placeSheet.say.rank:By number of people, it is number ${n}:rank: of ${places}:places: (number 1 has the most).`;
}

type Side = 'more' | 'same' | 'fewer';

/** People of 65 and over beside children; null when either is a small group. */
function olderSide({ children, older }: AgesAt): Side | null {
  if (children < SMALL_GROUP || older < SMALL_GROUP) {
    return null;
  }
  return close(children, older) ? 'same' : older > children ? 'more' : 'fewer';
}

/** More older people than children, or the reverse; and whether it was the other way round in the first year. */
export function agesSentence({ first, last }: Ages): string | null {
  const side = olderSide(last);
  if (!side) {
    return null;
  }
  const year = last.year;
  const older = formatNumber(last.older);
  const children = formatNumber(last.children);
  const now =
    side === 'more'
      ? $localize`:Printed page of a place; the numbers of registered people of 65 and over and of children@@placeSheet.say.moreOlder:Among the people registered here in ${year}:year: there are more aged 65 and over (${older}:older:) than children up to 14 (${children}:children:).`
      : side === 'fewer'
        ? $localize`:Printed page of a place; the numbers of children and of registered people of 65 and over@@placeSheet.say.moreChildren:Among the people registered here in ${year}:year: there are more children up to 14 (${children}:children:) than people aged 65 and over (${older}:older:).`
        : $localize`:Printed page of a place; the numbers of registered people of 65 and over and of children are close@@placeSheet.say.agesClose:Among the people registered here in ${year}:year: there are about as many aged 65 and over (${older}:older:) as children up to 14 (${children}:children:).`;
  const before = first && olderSide(first);
  if (!first || !before || before === 'same' || side === 'same' || before === side) {
    return now;
  }
  const from = first.year;
  const a = formatNumber(side === 'more' ? first.older : first.children);
  const b = formatNumber(side === 'more' ? first.children : first.older);
  const reverse = $localize`:After a sentence that compares older people with children, in the same order; FROM an earlier year@@placeSheet.say.reverse:In ${from}:from: it was the other way round: ${a}:first: and ${b}:second:.`;
  return `${now} ${reverse}`;
}

function birthsText(n: number): string {
  const count = formatNumber(n);
  return few(n)
    ? $localize`:A count of births; Romanian form for 101–119, without "de"@@placeSheet.words.birthsFew:${count}:count: births`
    : $localize`:A count of births; Romanian form with "de"@@placeSheet.words.births:${count}:count: births`;
}

function deathsText(n: number): string {
  const count = formatNumber(n);
  return few(n)
    ? $localize`:A count of deaths; Romanian form for 101–119, without "de"@@placeSheet.words.deathsFew:${count}:count: deaths`
    : $localize`:A count of deaths; Romanian form with "de"@@placeSheet.words.deaths:${count}:count: deaths`;
}

/** Births and deaths of the same year; null when either is missing or below 20. */
export function birthsDeathsSentence(
  births: Reading | null,
  deaths: Reading | null,
): string | null {
  if (
    !births ||
    births.period !== deaths?.period ||
    births.value < SMALL_GROUP ||
    deaths.value < SMALL_GROUP
  ) {
    return null;
  }
  const year = formatPeriod(births.period);
  const born = birthsText(births.value);
  const died = deathsText(deaths.value);
  return $localize`:Printed page of a place; BIRTHS e.g. 24 births, DEATHS e.g. 28 deaths@@placeSheet.say.birthsDeaths:In ${year}:year:, ${born}:births: and ${died}:deaths: were counted among the people from here.`;
}

/**
 * How many candidates of the schools here did what the country's content says of the exam; for a small group, the last
 * three years together or nothing. `unit`: what is counted ("candidates").
 */
export function examSentence(exam: ExamResult, unit: string): string | null {
  const { pooled, small, counts, value, country, figure, series } = exam;
  const { indicator } = series;
  const of: CountOf | null = small ? pooled : counts;
  const did = (of?.count === 1 && figure.text('did-one')) || figure.text('did');
  if (!of || of.of < SMALL_GROUP || !did) {
    return null;
  }
  const who = countOfText(of, unit);
  const share = formatValue(pooled?.value ?? value, indicator.unit, indicator.decimals);
  if (pooled) {
    const from = formatPeriod(pooled.from);
    const to = formatPeriod(pooled.to);
    return $localize`:Printed page of a place, an exam of few candidates, three years added up; WHO e.g. 11 of 34 candidates, DID e.g. passed the exam@@placeSheet.say.examTogether:In ${from}:from:–${to}:to: together, ${who}:who: from the schools here ${did}:did: (${share}:share:).`;
  }
  const year = formatPeriod(exam.period);
  if (country === null) {
    return $localize`:Printed page of a place, an exam; WHO e.g. 11 of 34 candidates, DID e.g. passed the exam@@placeSheet.say.exam:In ${year}:year:, ${who}:who: from the schools here ${did}:did: (${share}:share:).`;
  }
  const all = formatValue(country, indicator.unit, indicator.decimals);
  return $localize`:Printed page of a place, an exam beside the whole country's share; WHO e.g. 11 of 34 candidates, DID e.g. passed the exam@@placeSheet.say.examCountry:In ${year}:year:, ${who}:who: from the schools here ${did}:did: (${share}:share:; in the whole country ${all}:country:).`;
}

/** "2023–2025", or the years one by one when one between them is missing. */
export function yearsText(years: readonly string[]): string {
  const first = years[0];
  const last = years[years.length - 1];
  return years.length > 1 && Number(last) - Number(first) === years.length - 1
    ? `${first}–${last}`
    : listInWords(years);
}

/** The largest parts of every hundred the local budget spent; `one`: the place has one budget, not several added up. */
export function budgetSentence(budget: TopBudgetParts, unit: string, one: boolean): string | null {
  if (budget.parts.length === 0) {
    return null;
  }
  const hundred = formatValue(100, unit);
  const years = yearsText(budget.years);
  const parts = listInWords(
    budget.parts.map((p) => `${lowerFirst(p.label)} (${formatNumber(p.perHundred)})`),
  );
  return one
    ? $localize`:Printed page of a place; HUNDRED e.g. 100 lei, YEARS e.g. 2023–2025, PARTS e.g. roads (34) and schools (12)@@placeSheet.say.budget:Of every ${hundred}:hundred: spent from the local budget in ${years}:years:, the most went to ${parts}:parts:.`
    : $localize`:Printed page of a county or the country, the local budgets added together; HUNDRED e.g. 100 lei, PARTS e.g. roads (34) and schools (12)@@placeSheet.say.budgets:Of every ${hundred}:hundred: spent from all the local budgets here in ${years}:years:, the most went to ${parts}:parts:.`;
}
